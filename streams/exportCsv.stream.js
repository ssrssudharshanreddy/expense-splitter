import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import Expense from '../models/Expense.js';
import Group from '../models/Group.js';

const CSV_HEADER =
  'id,expense_date,description,category,amount,split_type,source,payer_name,payer_email\n';

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function escapeCsvCell(value, { isText = false } = {}) {
  let str = value === null || value === undefined ? '' : String(value);

  // Neutralize spreadsheet formula injection on text cells
  if (isText && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDate(dateValue) {
  if (!dateValue) return '';
  return new Date(dateValue).toISOString().slice(0, 10);
}

export async function exportGroupCsv(req, res, next) {
  try {
    const groupId = req.params.id;
    if (!mongoose.isValidObjectId(groupId)) {
      return next(createHttpError(400, 'Invalid group id'));
    }

    const groupExists = await Group.exists({ _id: groupId });
    if (!groupExists) {
      return next(createHttpError(404, 'Group not found'));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="group-${groupId}-ledger.csv"`
    );

    const cursor = Expense.find({ group: groupId })
      .populate('payer', 'name email')
      .sort({ expenseDate: -1, _id: -1 })
      .lean()
      .cursor();

    let headerSent = false;
    const csvFormatter = new Transform({
      writableObjectMode: true,
      transform(row, _encoding, callback) {
        let chunk = '';
        if (!headerSent) {
          chunk += CSV_HEADER;
          headerSent = true;
        }

        const line = [
          escapeCsvCell(String(row._id)),
          escapeCsvCell(formatDate(row.expenseDate), { isText: true }),
          escapeCsvCell(row.description, { isText: true }),
          escapeCsvCell(row.category, { isText: true }),
          escapeCsvCell(Number(row.amount).toFixed(2)),
          escapeCsvCell(row.splitType, { isText: true }),
          escapeCsvCell(row.source, { isText: true }),
          escapeCsvCell(row.payer?.name ?? '', { isText: true }),
          escapeCsvCell(row.payer?.email ?? '', { isText: true }),
        ].join(',');

        this.push(`${chunk}${line}\n`);
        callback();
      },
      flush(callback) {
        if (!headerSent) {
          this.push(CSV_HEADER);
          headerSent = true;
        }
        callback();
      },
    });

    await pipeline(cursor, csvFormatter, res);
    return undefined;
  } catch (err) {
    if (
      err?.code === 'ERR_STREAM_PREMATURE_CLOSE' ||
      res.destroyed ||
      res.headersSent
    ) {
      return undefined;
    }
    return next(err);
  }
}
