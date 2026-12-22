import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { ZodError } from 'zod';
import { getLogDir } from '../utils/constants.js';

async function logErrorToFile(err, req, statusCode) {
  try {
    const logDir = getLogDir();
    await mkdir(logDir, { recursive: true });
    const entry = {
      timestamp: new Date().toISOString(),
      statusCode,
      method: req.method,
      path: req.originalUrl,
      userId: req.user?.id ?? null,
      code: err?.code ?? null,
      name: err?.name ?? 'Error',
      message: err?.message ?? 'Unknown error',
      stack: err?.stack ?? null,
    };
    await appendFile(path.join(logDir, 'error.log'), `${JSON.stringify(entry)}\n`, 'utf8');
  } catch (logErr) {
    console.error('Failed to write error log:', logErr.message);
  }
}

export async function errorHandler(err, req, res, _next) {
  let statusCode = 500;
  let errorMessage = 'Internal server error';
  let details;

  if (err instanceof ZodError) {
    statusCode = 400;
    errorMessage = 'Validation failed';
    details = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
  } else if (
    err?.type === 'entity.parse.failed' ||
    (err instanceof SyntaxError && err.status === 400 && 'body' in err)
  ) {
    statusCode = 400;
    errorMessage = 'Invalid JSON payload';
  } else if (err instanceof multer.MulterError) {
    statusCode = 400;
    errorMessage =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'CSV file exceeds the 10 MB size limit'
        : err.code === 'LIMIT_UNEXPECTED_FILE'
        ? 'Expected upload field named "file"'
        : err.message;
  } else if (err?.name === 'CastError') {
    statusCode = 400;
    errorMessage = `Invalid value for field "${err.path}"`;
  } else if (err?.code === 11000) {
    statusCode = 409;
    errorMessage = err.publicMessage || 'A record with that unique value already exists';
  } else if (err?.name === 'ValidationError' && err?.errors) {
    statusCode = 400;
    errorMessage = 'Validation failed';
    details = Object.values(err.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
  } else if (
    Number.isInteger(err?.statusCode) &&
    err.statusCode >= 400 &&
    err.statusCode < 600
  ) {
    statusCode = err.statusCode;
    errorMessage = err.message || errorMessage;
    details = err.details;
  }

  await logErrorToFile(err, req, statusCode);

  const payload = { success: false, error: errorMessage };
  if (details !== undefined) payload.details = details;

  if (statusCode === 500 && process.env.NODE_ENV !== 'production') {
    console.error('Unhandled error:', err.stack || err.message);
  }

  return res.status(statusCode).json(payload);
}
