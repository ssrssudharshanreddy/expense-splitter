import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { closeDb, connectDb, getRuntimePaths, PROJECT_ROOT } from './db.js';

async function initDb() {
  const schemaPath = path.join(PROJECT_ROOT, 'config', 'schema.sql');
  const schemaSql = await readFile(schemaPath, 'utf8');

  const db = await connectDb();
  db.exec(schemaSql);

  // Safe idempotent migration for existing SQLite databases created before is_settled was added
  const shareColumns = db
    .prepare(`PRAGMA table_info(expense_shares)`)
    .all()
    .map((col) => col.name);
  if (!shareColumns.includes('is_settled')) {
    db.exec(
      `ALTER TABLE expense_shares ADD COLUMN is_settled INTEGER NOT NULL DEFAULT 0 CHECK (is_settled IN (0, 1))`
    );
    console.log('Migrated expense_shares: added is_settled column');
  }

  const tables = db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
    )
    .all()
    .map((row) => row.name);

  const { sqlitePath } = getRuntimePaths();
  console.log(`Database initialized at ${sqlitePath}`);
  console.log(`Tables ready (${tables.length}): ${tables.join(', ')}`);
}

try {
  await initDb();
} catch (err) {
  console.error('Failed to initialize database:', err.message);
  process.exitCode = 1;
} finally {
  closeDb();
}
