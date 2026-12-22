import mongoose from 'mongoose';

export function createHttpError(statusCode, message, details) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (details !== undefined) err.details = details;
  return err;
}

export function isValidObjectId(value) {
  return mongoose.isValidObjectId(value);
}

export function getId(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    if (value._id) return String(value._id);
    if (value.id) return String(value.id);
  }
  return String(value);
}

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseDateBound(dateStr, { endOfDay = false } = {}) {
  if (!dateStr) return null;
  const time = endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
  return new Date(`${dateStr}${time}`);
}

export function sendSuccess(res, statusCode, data, message) {
  return res.status(statusCode).json({
    success: true,
    data,
    message,
  });
}
