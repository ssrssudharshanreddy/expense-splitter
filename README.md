# Group Expense Splitter

Backend REST API for **Group Expense Splitter** (Section 223 / S-016, Group LG-3) — built with Node.js (ES Modules), Express 5, Zod, JWT + `bcrypt` RBAC, async file logging, and streaming CSV import/export pipelines.

## Architecture & Phases
- **Phase 1 (`v1-sqlite`):** SQLite (`better-sqlite3`) backend with normalized schema (`config/schema.sql`), parameterized `?` queries, `PRAGMA foreign_keys = ON`, `WAL` mode, 2 JOIN endpoints, JWT/RBAC, and streaming CSV import/export.
- **Phase 2 (`v2-mongodb`, current):** MongoDB + Mongoose backend (`models/` with ObjectId refs + `.populate()`), protected `GET /api/expenses` query API (ReDoS-safe search, filters, inclusive date range, sort, pagination), integer-paise balance calculation, streaming cursor export & batched `insertMany` import, plus Postman collection and docs.
- **Planned (V2 Frontend):** Separate React + Vite + Tailwind CSS client inside `client/`.

---

## Setup Instructions

### Prerequisites
- Node.js **20+ LTS** (tested on Node `v26.8.2`)
- MongoDB running locally (`mongodb://127.0.0.1:27017/expense_splitter`) **or** a MongoDB Atlas cluster URI
- Postman (optional, for importing the provided collection)

### 1. Install Dependencies
```bash
npm install
```
> **npm 12+ troubleshooting:** If npm logs `install-scripts` warnings for `bcrypt` or `better-sqlite3` on a fresh clone, approve them with:
> ```bash
> npm install-scripts approve bcrypt better-sqlite3
> ```

### 2. Configure Environment
Copy `.env.example` to `.env` and fill in your values (never commit `.env`):
```bash
# PowerShell
Copy-Item .env.example .env

# macOS / Linux
cp .env.example .env
```

> **MongoDB Atlas note:** If you use an `mongodb+srv://` Atlas URI and encounter `SSL alert number 80` (`tlsv1 alert internal error`), add your current public IP under **Atlas → Network Access → IP Access List** and confirm the cluster is active.

### 3. Seed Sample Data (Idempotent)
```bash
# MongoDB (v2-mongodb, current)
npm run db:seed:mongo

# SQLite (v1-sqlite reference scripts)
npm run db:init
npm run db:seed
```
Dev-only seed accounts created (password hashing with `bcrypt` cost 10 — never use in production):
- `admin`: `admin@expense-splitter.dev` / `DevAdmin!Login1`
- `group_owner`: `dinesh@expense-splitter.dev` / `DevOwner!Login1`, `irfan@expense-splitter.dev` / `DevOwner!Login2`
- `member`: `prasanna@expense-splitter.dev` / `DevMember!Login1`, `kishore@expense-splitter.dev` / `DevMember!Login2`, `anshu@expense-splitter.dev` / `DevMember!Login3`

### 4. Run the Server
```bash
npm run dev    # watch mode (node --watch server.js)
npm start      # standard mode (node server.js)
```
Health check: `GET http://localhost:5000/api/health` → `{ "success": true, "data": { "status": "ok", "phase": "v2-mongodb" }, "message": "API is running" }`

### 5. Import Postman Collection
1. Open Postman → **Import**.
2. Select [postman/GroupExpenseSplitter.postman_collection.json](postman/GroupExpenseSplitter.postman_collection.json) and [postman/local.postman_environment.json](postman/local.postman_environment.json).
3. Select the **Group Expense Splitter (Local)** environment in the top-right dropdown.
4. Run **02 Auth & Users → Login** requests first to auto-populate `adminToken`, `ownerToken`, `memberToken`, and `memberUserId`.

---

## Environment Variables (`.env.example`)
| Variable | Default / Example | Description |
|---|---|---|
| `PORT` | `5000` | HTTP server port |
| `NODE_ENV` | `development` | Runtime mode (`development` / `production` / `test`) |
| `SQLITE_PATH` | `./data/expense_splitter.db` | SQLite database file path (`v1-sqlite`) |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/expense_splitter` | MongoDB connection string (`v2-mongodb`) |
| `JWT_SECRET` | `replace_with_a_long_random_secret` | Secret key used to sign/verify JWT tokens |
| `JWT_EXPIRES_IN` | `1h` | JWT expiry duration |
| `LOG_DIR` | `./logs` | Directory for async error log files (`error.log`) |
| `UPLOAD_TEMP_DIR` | `./tmp` | Temporary upload/generated CSV directory |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin for CORS |

---

## API Endpoint Reference
Uniform JSON response envelope across every endpoint:
- Success: `{ "success": true, "data": ..., "message": "..." }`
- Error: `{ "success": false, "error": "...", "details": [...] }`

| Method | Path | Allowed Roles | Purpose | Owner |
|---|---|---|---|---|
| `GET` | `/api/health` | Public | API health & active phase check | Somula Sudharshan Reddy |
| `POST` | `/api/auth/register` | Public | Register `member` or `group_owner` (`admin` blocked) | Somula Sudharshan Reddy |
| `POST` | `/api/auth/login` | Public | Verify credentials and issue JWT | Somula Sudharshan Reddy |
| `GET` | `/api/auth/me` | Authenticated | Return current user profile (no `passwordHash`) | Somula Sudharshan Reddy |
| `GET` | `/api/users` | `admin` | List all users (no `passwordHash`) | Somula Sudharshan Reddy |
| `POST` | `/api/groups` | `admin`, `group_owner` | Create group & auto-add owner membership | Setipalli Dinesh Kumar |
| `GET` | `/api/groups` | Authenticated | List all (`admin`) or owned/joined groups | Setipalli Dinesh Kumar |
| `GET` | `/api/groups/:id` | Group member / owner / `admin` | Get group details & member count | Setipalli Dinesh Kumar |
| `PUT` | `/api/groups/:id` | Group owner / `admin` | Update group `name` / `description` | Setipalli Dinesh Kumar |
| `DELETE` | `/api/groups/:id` | Group owner / `admin` | Delete group and cascading records (`204`) | Setipalli Dinesh Kumar |
| `POST` | `/api/groups/:id/members` | Group owner / `admin` | Add user to group (`409` duplicate) | Shaik Irfan Basha |
| `GET` | `/api/groups/:id/members` | Group member / owner / `admin` | **JOIN:** list members populated with user info | Shaik Irfan Basha |
| `DELETE` | `/api/groups/:id/members/:userId` | Group owner / `admin` | Remove member (owner cannot be removed) | Shaik Irfan Basha |
| `POST` | `/api/expenses` | Group member / owner / `admin` | Create expense + auto-create equal/custom shares | Siddi Lakshmi Prasanna |
| `GET` | `/api/expenses` | Authenticated (scoped) | Search, filter, date range, sort & paginate | Siddi Lakshmi Prasanna |
| `GET` | `/api/expenses/:id` | Group member / owner / `admin` | Get expense populated with payer & shares | Siddi Lakshmi Prasanna |
| `PUT` | `/api/expenses/:id` | Creator / owner / `admin` | Update expense & recalculate shares | Siddi Lakshmi Prasanna |
| `DELETE` | `/api/expenses/:id` | Creator / owner / `admin` | Delete expense and its shares (`204`) | Siddi Lakshmi Prasanna |
| `POST` | `/api/groups/:id/expenses/import` | Group owner / `admin` | Stream-import bank-statement CSV (`multipart/form-data`, field `file`) | Siddi Lakshmi Prasanna |
| `GET` | `/api/groups/:id/export` | Group owner / `admin` | Stream-export group ledger CSV (formula-safe) | Setipalli Dinesh Kumar |
| `GET` | `/api/expenses/:id/shares` | Group member / owner / `admin` | List shares for an expense | Sirigineedi Venkata Rama Kishore |
| `PUT` | `/api/expenses/:id/shares` | Creator / owner / `admin` | Replace shares (sum validated in paise) | Sirigineedi Venkata Rama Kishore |
| `GET` | `/api/shares/:id` | Group member / owner / `admin` | Get single share | Sirigineedi Venkata Rama Kishore |
| `PATCH` | `/api/shares/:id` | Share user / payer / owner / `admin` | Toggle `isSettled` boolean | Sirigineedi Venkata Rama Kishore |
| `GET` | `/api/groups/:id/balances` | Group member / owner / `admin` | **JOIN:** compute `net_balance` + `suggested_settlements` | Sirigineedi Venkata Rama Kishore |
| `POST` | `/api/settlements` | Group member / owner / `admin` | Record settlement (`fromUser !== toUser`) | Vemula Anshu |
| `GET` | `/api/groups/:id/settlements` | Group member / owner / `admin` | List group settlements populated with users | Vemula Anshu |
| `GET` | `/api/settlements/:id` | Group member / owner / `admin` | Get settlement by ID | Vemula Anshu |
| `PUT` | `/api/settlements/:id` | Involved user / owner / `admin` | Update settlement (re-validates users) | Vemula Anshu |
| `DELETE` | `/api/settlements/:id` | Group owner / `admin` | Delete settlement (`204`) | Vemula Anshu |

---

## Bank Statement CSV Format & Testing
`POST /api/groups/:id/expenses/import` expects a `.csv` upload (max 10 MB, field name **`file`**) with **exact 4 columns and NO `category` column**:

```csv
txn_date,narration,debit,credit
2026-12-02,UPI/SWIGGY BANGALORE/41202001,645.50,0
2026-12-07,UPI/SALARY REIMBURSEMENT CREDIT/41207001,0,3500.00
```

- Categories (`Food`, `Transport`, `Utilities`, `Rent`, `Entertainment`, `Shopping`, `Other`) are derived automatically by keyword matching on `narration`.
- Credit-only rows (`credit > 0 && debit === 0`) are skipped (`skippedCreditCount`).
- Bad rows (invalid `YYYY-MM-DD`, blank narration, negative/non-numeric amounts) are recorded without crashing the stream (`rejectedCount`, preview capped at 100 entries in `rejectedRows`).
- **Included test fixtures:**
  - `samples/bank_statement.csv`: 25 rows → `importedCount: 20`, `skippedCreditCount: 2`, `rejectedCount: 3`.
  - Generate 10,000-row stream benchmark CSV into `tmp/large_bank_statement.csv`:
    ```bash
    node samples/generate_large_csv.js
    ```

---

## Team Ownership & Contributions (Group LG-3)
See [CONTRIBUTION.md](CONTRIBUTION.md) for the full file-by-file breakdown and viva mapping.

| # | Member | Owned Area |
|---|---|---|
| 1 | Somula Sudharshan Reddy | Auth/Users, core server, DB config, JWT/RBAC, request & async error logging |
| 2 | Setipalli Dinesh Kumar | Groups CRUD & CSV ledger export stream |
| 3 | Shaik Irfan Basha | Memberships CRUD & member listing JOIN |
| 4 | Siddi Lakshmi Prasanna | Expenses CRUD, query API & bank-statement CSV import stream |
| 5 | Sirigineedi Venkata Rama Kishore | Expense shares split engine & balances JOIN |
| 6 | Vemula Anshu | Settlements CRUD, Postman collection & README |

---

## Git Tags (`v1-sqlite` vs `v2-mongodb`)
Once both phases are committed and tagged:
```bash
git tag -l                  # list available tags
git checkout v1-sqlite      # inspect SQLite implementation
git checkout v2-mongodb     # inspect MongoDB + Mongoose implementation
```
*(Note: No tags have been created yet in this workspace.)*
