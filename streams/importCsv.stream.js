import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import csvParser from 'csv-parser';
import mongoose from 'mongoose';
import multer from 'multer';
import { getRuntimePaths } from '../config/db.js';
import Expense from '../models/Expense.js';
import ExpenseShare from '../models/ExpenseShare.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_REJECTED_PREVIEW = 100;
const INSERT_BATCH_SIZE = 100;

const ALLOWED_MIME_TYPES = new Set([
  'text/csv',
  'application/csv',
  'text/x-csv',
  'application/vnd.ms-excel',
  'text/plain',
  'application/octet-stream',
]);

const CATEGORY_KEYWORDS = [
  {
    category: 'Food',
    keywords: [
      'swiggy', 'zomato', 'starbucks', 'zepto', 'restaurant', 'cafe',
      'biryani', 'pizza', 'dominos', 'kfc', 'mcdonalds', 'food',
      'dining', 'dinner', 'lunch', 'breakfast',
    ],
  },
  {
    category: 'Transport',
    keywords: [
      'uber', 'ola', 'metro', 'bmrcl', 'rapido', 'irctc', 'fuel',
      'petrol', 'diesel', 'cab', 'flight', 'airline', 'railway', 'bus', 'auto', 'toll',
    ],
  },
  {
    category: 'Utilities',
    keywords: [
      'bescom', 'electricity', 'power', 'airtel', 'jio', 'broadband',
      'fiber', 'wifi', 'indane', 'lpg', 'gas', 'water', 'recharge', 'bill',
    ],
  },
  {
    category: 'Rent',
    keywords: ['rent', 'landlord', 'society maintenance', 'maintenance', 'lease', 'hostel'],
  },
  {
    category: 'Entertainment',
    keywords: [
      'bookmyshow', 'netflix', 'pvr', 'inox', 'spotify', 'prime video',
      'hotstar', 'cinema', 'movie', 'concert', 'gaming', 'tickets',
    ],
  },
  {
    category: 'Shopping',
    keywords: [
      'amazon', 'flipkart', 'myntra', 'dmart', 'grocery', 'blinkit',
      'bigbasket', 'mall', 'ajio', 'meesho', 'fashion', 'store',
    ],
  },
];

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function categorizeNarration(narration) {
  const lower = String(narration || '').toLowerCase();
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return entry.category;
    }
  }
  return 'Other';
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function parseStrictNumber(raw) {
  if (raw === undefined || raw === null) return NaN;
  const trimmed = String(raw).trim();
  if (trimmed === '') return NaN;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : NaN;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const { uploadTempDir } = getRuntimePaths();
    mkdir(uploadTempDir, { recursive: true })
      .then(() => cb(null, uploadTempDir))
      .catch((err) => cb(err));
  },
  filename: (_req, _file, cb) => {
    cb(null, `import-${Date.now()}-${randomUUID()}.csv`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isCsvExt = ext === '.csv';
    const isAllowedMime = ALLOWED_MIME_TYPES.has((file.mimetype || '').toLowerCase());

    if (!isCsvExt || !isAllowedMime) {
      return cb(createHttpError(400, 'Only .csv files are allowed'));
    }
    return cb(null, true);
  },
});

export function uploadCsvMiddleware(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(createHttpError(400, 'CSV file exceeds the 10 MB size limit'));
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return next(createHttpError(400, 'Expected upload field named "file"'));
      }
      return next(createHttpError(400, err.message));
    }

    return next(err);
  });
}

function computeEqualSharesInPaise(expenseId, amountPaise, memberIds) {
  const count = memberIds.length;
  const basePaise = Math.floor(amountPaise / count);
  let remainder = amountPaise - basePaise * count;

  return memberIds.map((userId) => {
    const paise = basePaise + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    return { expense: expenseId, user: userId, shareAmount: paise / 100, isSettled: false };
  });
}

async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await unlink(filePath);
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      console.error('Failed to delete temp CSV file:', err.message);
    }
  }
}

export async function importExpensesCsv(req, res, next) {
  const tempFilePath = req.file?.path;

  try {
    if (!req.file) {
      return next(createHttpError(400, 'CSV file is required (field name: "file")'));
    }

    const groupId = req.params.id;
    if (!mongoose.isValidObjectId(groupId)) {
      return next(createHttpError(400, 'Invalid group id'));
    }

    const group = await Group.findById(groupId).select('_id owner').lean();
    if (!group) {
      return next(createHttpError(404, 'Group not found'));
    }

    const memberships = await Membership.find({ group: groupId }).select('user').lean();
    const memberIds = [
      ...new Set([String(group.owner), ...memberships.map((m) => String(m.user))]),
    ];

    let rowNumber = 0;
    let importedCount = 0;
    let skippedCreditCount = 0;
    let rejectedCount = 0;
    const rejectedRows = [];

    const recordRejection = (reason) => {
      rejectedCount += 1;
      if (rejectedRows.length < MAX_REJECTED_PREVIEW) {
        rejectedRows.push({ row: rowNumber, reason });
      }
    };

    const validatorTransform = new Transform({
      objectMode: true,
      transform(rawRow, _encoding, callback) {
        rowNumber += 1;

        const txnDate = String(rawRow.txn_date ?? '').trim();
        const narration = String(rawRow.narration ?? '').trim();
        const debit = parseStrictNumber(rawRow.debit);
        const credit = parseStrictNumber(rawRow.credit);

        if (!isValidIsoDate(txnDate)) {
          recordRejection('Invalid txn_date (expected YYYY-MM-DD)');
          return callback();
        }
        if (!narration) {
          recordRejection('Blank narration');
          return callback();
        }
        if (Number.isNaN(debit) || Number.isNaN(credit)) {
          recordRejection('Missing or non-numeric debit/credit');
          return callback();
        }
        if (debit < 0 || credit < 0) {
          recordRejection('Negative debit or credit amount');
          return callback();
        }

        if (credit > 0 && debit === 0) {
          skippedCreditCount += 1;
          return callback();
        }

        if (debit === 0) {
          recordRejection('Zero debit amount');
          return callback();
        }

        const amountPaise = Math.round(debit * 100);
        if (amountPaise <= 0) {
          recordRejection('Debit amount must be at least 0.01');
          return callback();
        }

        this.push({
          amountPaise,
          doc: {
            group: groupId,
            payer: req.user.id,
            createdBy: req.user.id,
            title: narration.slice(0, 80),
            description: narration,
            originalNarration: narration,
            amount: amountPaise / 100,
            category: categorizeNarration(narration),
            splitType: 'equal',
            source: 'csv_import',
            expenseDate: new Date(`${txnDate}T00:00:00.000Z`),
          },
        });

        return callback();
      },
    });

    let batch = [];
    const flushBatch = async () => {
      if (batch.length === 0) return;

      const current = batch;
      batch = [];

      const inserted = await Expense.insertMany(
        current.map((item) => item.doc),
        { ordered: true }
      );

      const shareDocs = [];
      for (let i = 0; i < inserted.length; i += 1) {
        shareDocs.push(
          ...computeEqualSharesInPaise(inserted[i]._id, current[i].amountPaise, memberIds)
        );
      }

      if (shareDocs.length > 0) {
        await ExpenseShare.insertMany(shareDocs, { ordered: true });
      }

      importedCount += inserted.length;
    };

    const dbWritable = new Writable({
      objectMode: true,
      write(item, _encoding, callback) {
        batch.push(item);
        if (batch.length >= INSERT_BATCH_SIZE) {
          flushBatch().then(() => callback(), (err) => callback(err));
        } else {
          callback();
        }
      },
      final(callback) {
        flushBatch().then(() => callback(), (err) => callback(err));
      },
    });

    const parserStream = csvParser({
      mapHeaders: ({ header }) => header.trim().toLowerCase(),
    });

    await pipeline(
      createReadStream(tempFilePath, { encoding: 'utf8' }),
      parserStream,
      validatorTransform,
      dbWritable
    );

    return res.status(201).json({
      success: true,
      data: {
        importedCount,
        skippedCreditCount,
        rejectedCount,
        rejectedRows,
      },
      message: 'CSV import completed',
    });
  } catch (err) {
    return next(err);
  } finally {
    await safeUnlink(tempFilePath);
  }
}
