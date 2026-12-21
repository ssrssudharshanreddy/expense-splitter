import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ensureRuntimeDirs } from '../config/db.js';

const ROW_COUNT = 10_000;

const MERCHANTS = [
  'UPI/SWIGGY ORDER',
  'UPI/ZOMATO FOOD',
  'UPI/UBER INDIA',
  'UPI/OLA CABS',
  'UPI/BESCOM POWER',
  'UPI/AIRTEL FIBER',
  'UPI/FLAT RENT TRANSFER',
  'UPI/BOOKMYSHOW',
  'UPI/AMAZON PAY',
  'UPI/DMART READY',
  'UPI/APOLLO PHARMACY',
];

function* generateCsvLines(rowCount) {
  yield 'txn_date,narration,debit,credit\n';

  for (let i = 1; i <= rowCount; i += 1) {
    const day = String(((i - 1) % 28) + 1).padStart(2, '0');
    const month = String((((i - 1) % 12) + 1)).padStart(2, '0');
    const txnDate = `2026-${month}-${day}`;
    const merchant = MERCHANTS[i % MERCHANTS.length];
    const ref = String(i).padStart(6, '0');

    // Every 25th row is a credit row to mimic realistic bank statements
    if (i % 25 === 0) {
      const credit = ((i % 9) * 150 + 200).toFixed(2);
      yield `${txnDate},UPI/REFUND CREDIT/${ref},0,${credit}\n`;
    } else {
      const debit = (((i * 73) % 4500) + 50 + (i % 99) / 100).toFixed(2);
      yield `${txnDate},${merchant}/${ref},${debit},0\n`;
    }
  }
}

async function main() {
  const { uploadTempDir } = await ensureRuntimeDirs();
  const outputPath = path.join(uploadTempDir, 'large_bank_statement.csv');

  await pipeline(
    Readable.from(generateCsvLines(ROW_COUNT)),
    createWriteStream(outputPath, { encoding: 'utf8' })
  );

  console.log(`Generated ${ROW_COUNT} rows at ${outputPath}`);
}

main().catch((err) => {
  console.error('Failed to generate large CSV:', err.message);
  process.exit(1);
});
