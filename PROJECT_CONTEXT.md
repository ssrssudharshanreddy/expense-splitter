# PROJECT_CONTEXT — Group Expense Splitter

Master reference for Section 223 / S-016 (Group LG-3). Keep all future phases consistent with this document.

## 1. Project Phases & Git Tags
- **Phase 0 (Foundation):** Flat root backend skeleton, SQLite schema, DB init & idempotent seed, `/api/health`, CSV samples.
- **Phase 1 (`v1-sqlite`):** Express + SQLite (`better-sqlite3`) full CRUD, Zod validation, 2+ JOIN endpoints (`members`, `balances`), bcrypt + JWT auth, 3-role RBAC, request logger, async file error logging (`logs/error.log`), and stream pipelines for CSV import/export.
- **Phase 2 (`v2-mongodb`):** Port data layer to MongoDB + Mongoose (`models/` with ObjectId refs + `.populate()`), add protected `GET /api/expenses` query API (case-insensitive search, filters, sort, pagination), re-verify JWT/RBAC, deliver Postman collection + final README.
- **Later (V2 Frontend):** React + Vite + Tailwind CSS in a separate `client/` folder (not part of backend Phase 0).

## 2. Team & Resource Ownership (6 Members)
| # | Member | Owned Module(s) | Key Endpoints |
|---|---|---|---|
| 1 | Somula Sudharshan Reddy | `users` / Auth, core setup, RBAC, central error handler & async file logger | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| 2 | Setipalli Dinesh Kumar | `groups` CRUD + group ledger CSV export stream | `/api/groups`, `GET /api/groups/:id/export` |
| 3 | Shaik Irfan Basha | `memberships` CRUD + member listing JOIN | `/api/groups/:id/members`, `/api/memberships` |
| 4 | Siddi Lakshmi Prasanna | `expenses` CRUD + MongoDB query API + bank-statement CSV import stream | `/api/expenses`, `GET /api/expenses`, `POST /api/groups/:id/expenses/import` |
| 5 | Sirigineedi Venkata Rama Kishore | `expense_shares` (equal & custom split engine, sum validation) + balances JOIN | `/api/expenses/:id/shares`, `GET /api/groups/:id/balances` |
| 6 | Vemula Anshu | `settlements` CRUD + Postman collection + README | `/api/settlements`, Postman JSON, docs |

## 3. Roles & Permissions
Exact DB/code enum values: `admin`, `group_owner`, `member`
- **`admin`**: global read/write/delete across all users and groups.
- **`group_owner`**: manages own groups, memberships, CSV import/export, and expenses inside own group(s).
- **`member`**: views joined groups, creates expenses/settlements in joined groups, edits/deletes own expenses only.

## 4. Target Folder Structure (Flat Root Backend)
```text
group-expense-splitter/
├── .env                  # Local only (gitignored)
├── .env.example          # Committed template
├── .gitignore
├── PROJECT_CONTEXT.md
├── README.md
├── package.json          # ESM ("type": "module"), scripts, Phase 1 deps
├── server.js             # Entry point: loads .env, connects DB, starts HTTP server
├── app.js                # Express app, middleware registration, /api/health, 404, error handler
├── config/
│   ├── db.js             # SQLite connection (v1) — FK ON + WAL + async dir ensure (Mongoose in v2)
│   ├── schema.sql        # 6 normalized SQLite tables, constraints & indexes
│   ├── initDb.js         # Reads & runs schema.sql asynchronously
│   └── seed.js           # Idempotent dev seed (6 users, 2 groups, balanced ledger)
├── routes/               # Phase 1: auth.routes.js, groups.routes.js, memberships.routes.js, expenses.routes.js, shares.routes.js, settlements.routes.js
├── controllers/          # Phase 1: business logic + inline Zod schemas per resource
├── middleware/           # Phase 2: auth.middleware.js, rbac.middleware.js, logger.middleware.js, error.middleware.js
├── streams/              # Phase 3: importCsv.stream.js, exportCsv.stream.js
├── models/               # Phase 4 (v2-mongodb): Mongoose schemas with ObjectId refs
├── data/                 # Runtime: SQLite DB files (gitignored, created via fs/promises)
├── logs/                 # Runtime: error.log (gitignored, created via fs/promises)
├── tmp/                  # Runtime: Multer uploads & large CSVs (gitignored, created via fs/promises)
└── samples/
    ├── bank_statement.csv      # ~25 rows, header `txn_date,narration,debit,credit` ONLY (no category)
    └── generate_large_csv.js   # Stream-writes 10,000 rows to tmp/large_bank_statement.csv
```

> Do NOT add `server/`, `src/`, `repositories/`, `validators/`, `utils/`, or `.gitkeep` placeholder files.

## 5. Non-Negotiable Coding Rules
1. **ES Modules:** `"type": "module"` in `package.json`. Target Node.js LTS (20+).
2. **Uniform JSON responses (inline helpers, no `utils/` folder):**
   - Success: `{ "success": true, "data": ..., "message": "..." }`
   - Error: `{ "success": false, "error": "..." }` (optional `"details"` for validation errors)
3. **Strict HTTP status codes:** `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `500`.
4. **SQLite rules:**
   - `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`.
   - Parameterized `?` queries only (zero string interpolation for values).
   - Quote `"groups"` everywhere because `GROUPS` is a reserved SQL keyword.
5. **Async file I/O:** Use `node:fs/promises` + `async/await` (no `fs.*Sync` calls anywhere).
6. **Streams (Phase 3):** Use `node:stream/promises` `pipeline` + `Transform` (no `fs.readFile` for large CSVs and no `multer.memoryStorage()`).
7. **Security:** Secrets strictly in `.env` (gitignored); commit `.env.example`; never commit real credentials, `*.db`, `data/`, `logs/`, or `tmp/`.
8. **Express 5 conventions:**
   - Attach Zod-validated payloads to `req.validated` (do **not** reassign `req.query`, which is a getter in Express 5).
   - Use `app.use((req, res) => ...)` for the 404 handler (do **not** use `app.all('*')`, which breaks under `path-to-regexp` v8).
9. **Path resolution:** Resolve `.env`, `SQLITE_PATH`, `LOG_DIR`, and `UPLOAD_TEMP_DIR` relative to the repository root via `import.meta.url`, never `process.cwd()`.
10. **Viva readiness:** Keep code modular, clear, and beginner-readable so every member can explain and live-edit their own module.

## 6. SQLite Schema Summary (`config/schema.sql`)
- `users`: `id`, `name`, `email` (`UNIQUE`), `password_hash`, `role` (`admin` | `group_owner` | `member`), `created_at`
- `"groups"`: `id`, `name`, `description`, `currency`, `owner_id` (FK `users.id` `RESTRICT`), `created_at`
- `memberships`: `id`, `group_id` (FK `"groups".id` `CASCADE`), `user_id` (FK `users.id` `CASCADE`), `member_role` (`group_owner` | `member`), `joined_at`, `UNIQUE(group_id, user_id)`
- `expenses`: `id`, `group_id` (FK `"groups".id` `CASCADE`), `payer_id` (FK `users.id` `RESTRICT`), `created_by` (FK `users.id` `RESTRICT`), `title`, `description`, `original_narration`, `amount > 0`, `category` (`Food` | `Transport` | `Utilities` | `Rent` | `Entertainment` | `Shopping` | `Other`), `split_type` (`equal` | `custom`), `source` (`manual` | `csv_import`), `expense_date`, `created_at`
- `expense_shares`: `id`, `expense_id` (FK `expenses.id` `CASCADE`), `user_id` (FK `users.id` `RESTRICT`), `share_amount >= 0`, `UNIQUE(expense_id, user_id)`
- `settlements`: `id`, `group_id` (FK `"groups".id` `CASCADE`), `from_user_id` (FK `users.id` `RESTRICT`), `to_user_id` (FK `users.id` `RESTRICT`), `amount > 0`, `payment_method` (`upi` | `cash` | `bank_transfer` | `card` | `other`), `note`, `settled_at`, `CHECK (from_user_id <> to_user_id)`

> Cross-row invariant: `SUM(expense_shares.share_amount) = expenses.amount` is enforced in application transactions (and honored by `config/seed.js`).
