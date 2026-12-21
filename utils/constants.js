import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..');

export const ROLES = ['admin', 'group_owner', 'member'];
export const MEMBER_ROLES = ['group_owner', 'member'];
export const CATEGORIES = [
  'Food',
  'Transport',
  'Utilities',
  'Rent',
  'Entertainment',
  'Shopping',
  'Other',
];
export const SPLIT_TYPES = ['equal', 'custom'];
export const SOURCES = ['manual', 'csv_import'];
export const PAYMENT_METHODS = ['upi', 'cash', 'bank_transfer', 'card', 'other'];

export const SAFE_USER_FIELDS = 'name email role';

export function resolveFromRoot(targetPath) {
  return path.isAbsolute(targetPath)
    ? targetPath
    : path.resolve(PROJECT_ROOT, targetPath);
}

export function getLogDir() {
  return resolveFromRoot(process.env.LOG_DIR || 'logs');
}

export function getUploadTempDir() {
  return resolveFromRoot(process.env.UPLOAD_TEMP_DIR || 'tmp');
}
