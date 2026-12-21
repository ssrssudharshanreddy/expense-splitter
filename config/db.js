import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { getLogDir, getUploadTempDir, PROJECT_ROOT } from '../utils/constants.js';

dotenv.config({ path: path.join(PROJECT_ROOT, '.env'), quiet: true });

function hasExplicitDbName(uri) {
  const afterHost = uri.replace(/^mongodb(?:\+srv)?:\/\/[^/]+/, '');
  const pathPart = afterHost.split('?')[0];
  return pathPart.length > 1;
}

export async function ensureRuntimeDirs() {
  const logDir = getLogDir();
  const uploadTempDir = getUploadTempDir();
  await Promise.all([
    mkdir(logDir, { recursive: true }),
    mkdir(uploadTempDir, { recursive: true }),
  ]);
  return { logDir, uploadTempDir };
}

export async function connectDb() {
  await ensureRuntimeDirs();

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set in environment variables');
  }

  const options = hasExplicitDbName(uri) ? {} : { dbName: 'expense_splitter' };
  await mongoose.connect(uri, options);
  return mongoose.connection;
}

export async function closeDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
