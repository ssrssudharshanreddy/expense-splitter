import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import Expense from '../models/Expense.js';
import Group from '../models/Group.js';
import { createHttpError, isValidObjectId } from '../utils/http.js';

const CSV_HEADER =
  'id,expense_date,description,category,amount,split_type,source,payer_name,payer_email\n';

function escapeCsvCell(value, { isText = false } = {}) {
  let str = value === null || value === undefined ? '' : String(value);
  if (isText && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportGroupCsv(req, res, next) {
  try {
    const groupId = req.params.groupId || req.params.id;
    if (!isValidObjectId(groupId)) {
      return next(createHttpError(400, 'Invalid group id'));
    }

    const groupExists = await Group.exists({ _id: groupId });
    if (!groupExists) {
      return next(createHttpError(404, 'Group not found'));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="group-${groupId}-ledger.csv"`);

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
        const dateStr = row.expenseDate ? new Date(row.expenseDate).toISOString().slice(0, 10) : '';
        const line = [
          escapeCsvCell(String(row._id)),
          escapeCsvCell(dateStr, { isText: true }),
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
    if (err?.code === 'ERR_STREAM_PREMATURE_CLOSE' || res.destroyed || res.headersSent) {
      return undefined;
    }
    return next(err);
  }
}
