import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..');

// Always load .env relative to the repository root, not process.cwd()
dotenv.config({ path: path.join(PROJECT_ROOT, '.env'), quiet: true });

export function resolveProjectPath(targetPath) {
  return path.isAbsolute(targetPath)
    ? targetPath
    : path.resolve(PROJECT_ROOT, targetPath);
}

export function getRuntimePaths() {
  return {
    logDir: resolveProjectPath(process.env.LOG_DIR || './logs'),
    uploadTempDir: resolveProjectPath(process.env.UPLOAD_TEMP_DIR || './tmp'),
  };
}

export async function ensureRuntimeDirs() {
  const { logDir, uploadTempDir } = getRuntimePaths();
  await Promise.all([
    mkdir(logDir, { recursive: true }),
    mkdir(uploadTempDir, { recursive: true }),
  ]);
  return { logDir, uploadTempDir };
}

function hasExplicitDbName(uri) {
  const afterHost = uri.replace(/^mongodb(?:\+srv)?:\/\/[^/]+/, '');
  const pathPart = afterHost.split('?')[0];
  return pathPart.length > 1;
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
