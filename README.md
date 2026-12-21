# Group Expense Splitter

Full-stack MERN application (**Section 223, Group LG-3**) built with ES Modules, Express 5, MongoDB + Mongoose, Zod validation, JWT + `bcrypt` 3-role RBAC, async error logging, streaming CSV import/export pipelines, and a React + Vite + Tailwind CSS client.

## Architecture
```text
.
├── app.js / server.js          # Express 5 app + graceful MongoDB startup/shutdown
├── config/                     # db.js (Mongoose) + seedMongo.js (idempotent demo seed)
├── utils/                      # constants.js, money.js (integer paise), http.js
├── models/                     # User, Group, Membership, Expense, ExpenseShare, Settlement
├── middleware/                 # logger, error (async logs/error.log), auth (JWT), rbac
├── routes/ & controllers/      # auth, groups, memberships, expenses, shares, settlements
├── streams/                    # importCsv.stream.js (batched) & exportCsv.stream.js (cursor)
├── samples/                    # bank_statement.csv (25 rows) & generate_large_csv.js (10k rows)
├── postman/                    # v2.1 collection (63 requests) & local environment JSON
└── client/                     # React 19 + Vite + Tailwind v4 SPA
    └── src/{lib,context,components,pages}/
```

---

## Setup Instructions

### Prerequisites
- Node.js **20+ LTS** (tested on Node `v26.8.2`)
- MongoDB running locally (`mongodb://127.0.0.1:27017/expense_splitter`) **or** MongoDB Atlas

### 1. Install Backend & Frontend Dependencies
```bash
npm install
cd client && npm install && cd ..
```
> **npm 12+ troubleshooting:** If npm reports blocked install scripts for `bcrypt` or `esbuild`, approve them:
> ```bash
> npm install-scripts approve bcrypt
> cd client && npm install-scripts approve esbuild
> ```

### 2. Configure Environment Files
Copy `.env.example` → `.env` at the root, and `client/.env.example` → `client/.env`:
```powershell
# PowerShell
Copy-Item .env.example .env
Copy-Item client\.env.example client\.env
```

> **MongoDB Atlas note:** If an `mongodb+srv://` Atlas URI throws `SSL alert number 80` (`tlsv1 alert internal error`), allowlist your current public IP under **Atlas → Network Access → IP Access List** and confirm the cluster is active.
> To run immediately against local MongoDB without editing `.env`:
> ```powershell
> $env:MONGODB_URI = 'mongodb://127.0.0.1:27017/expense_splitter'; npm run dev
> ```

### 3. Seed Demo Data (Idempotent)
```bash
npm run db:seed:mongo
```
Creates `6` users, `2` groups (`Flat 302`, `Goa Trip`), `8` memberships, `7` expenses, `28` balanced shares, and `3` settlements.

| Role | Name | Email | Password (dev only) |
|---|---|---|---|
| `admin` | Somula Sudharshan Reddy | `admin@expense-splitter.dev` | `DevAdmin!Login1` |
| `group_owner` | Setipalli Dinesh Kumar | `dinesh@expense-splitter.dev` | `DevOwner!Login1` |
| `group_owner` | Shaik Irfan Basha | `irfan@expense-splitter.dev` | `DevOwner!Login2` |
| `member` | Siddi Lakshmi Prasanna | `prasanna@expense-splitter.dev` | `DevMember!Login1` |
| `member` | Sirigineedi Venkata Rama Kishore | `kishore@expense-splitter.dev` | `DevMember!Login2` |
| `member` | Vemula Anshu | `anshu@expense-splitter.dev` | `DevMember!Login3` |

### 4. Start Backend & Frontend
```bash
# Terminal 1 (API: http://localhost:5000)
npm run dev

# Terminal 2 (UI: http://localhost:5173)
cd client && npm run dev
```

Health check: `GET http://localhost:5000/api/health` → `{ "success": true, "data": { "status": "ok", "phase": "v2-mongodb" }, "message": "API is running" }`

---

## Environment Variables
### Backend (`.env.example`)
| Variable | Default / Example | Description |
|---|---|---|
| `PORT` | `5000` | HTTP server port |
| `NODE_ENV` | `development` | Runtime mode (`development` / `production`) |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/expense_splitter` | MongoDB connection string |
| `JWT_SECRET` | `replace_with_a_long_random_secret_min_32_chars` | JWT signing secret |
| `JWT_EXPIRES_IN` | `7d` | JWT lifetime |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `UPLOAD_TEMP_DIR` | `tmp` | Temporary directory for CSV uploads/generation |

### Frontend (`client/.env.example`)
| Variable | Default / Example | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:5000/api` | Backend API base URL |

---

## API Endpoint Reference
Uniform JSON envelope: `{ "success": true, "data": ..., "message": "..." }` or `{ "success": false, "error": "...", "details": [...] }` (`DELETE` returns `204`).
All payloads use **camelCase** except `GET /api/groups/:id/balances` (**snake_case**).

| Method | Path | Roles | Purpose | Owner |
|---|---|---|---|---|
| `GET` | `/api/health` | Public | Health & active phase check | Somula Sudharshan Reddy |
| `POST` | `/api/auth/register` | Public | Register `member` or `group_owner` (`admin` blocked) | Somula Sudharshan Reddy |
| `POST` | `/api/auth/login` | Public | Authenticate & issue JWT | Somula Sudharshan Reddy |
| `GET` | `/api/auth/me` | Auth | Current user profile | Somula Sudharshan Reddy |
| `GET` | `/api/users` | `admin` | List all users (no `passwordHash`) | Somula Sudharshan Reddy |
| `POST` | `/api/groups` | `admin`, `group_owner` | Create group + auto owner membership | Setipalli Dinesh Kumar |
| `GET` | `/api/groups` | Auth | List all (`admin`) or owned/joined groups | Setipalli Dinesh Kumar |
| `GET` | `/api/groups/:id` | Member / Owner / `admin` | Group details + `memberCount` | Setipalli Dinesh Kumar |
| `PUT` | `/api/groups/:id` | Owner / `admin` | Update `name` / `description` | Setipalli Dinesh Kumar |
| `DELETE` | `/api/groups/:id` | Owner / `admin` | Cascade delete group (`204`) | Setipalli Dinesh Kumar |
| `POST` | `/api/groups/:id/members` | Owner / `admin` | Add member (`409` duplicate) | Shaik Irfan Basha |
| `GET` | `/api/groups/:id/members` | Member / Owner / `admin` | **JOIN 1:** populated group members | Shaik Irfan Basha |
| `DELETE` | `/api/groups/:id/members/:userId` | Owner / `admin` | Remove member (owner blocked) | Shaik Irfan Basha |
| `POST` | `/api/expenses` | Member / Owner / `admin` | Create expense + balanced shares | Siddi Lakshmi Prasanna |
| `GET` | `/api/expenses` | Auth (scoped) | Search, filter, date range, sort & paginate | Siddi Lakshmi Prasanna |
| `GET` | `/api/expenses/:id` | Member / Owner / `admin` | Expense details + populated shares | Siddi Lakshmi Prasanna |
| `PUT` | `/api/expenses/:id` | Creator / Owner / `admin` | Update & recalculate shares | Siddi Lakshmi Prasanna |
| `DELETE` | `/api/expenses/:id` | Creator / Owner / `admin` | Delete expense & shares (`204`) | Siddi Lakshmi Prasanna |
| `POST` | `/api/groups/:id/expenses/import` | Owner / `admin` | Stream-import CSV (`file`, max 10 MB) | Siddi Lakshmi Prasanna |
| `GET` | `/api/groups/:id/export` | Owner / `admin` | Stream-export ledger CSV (formula-safe) | Setipalli Dinesh Kumar |
| `GET` | `/api/expenses/:id/shares` | Member / Owner / `admin` | Expense share list | Sirigineedi Venkata Rama Kishore |
| `PUT` | `/api/expenses/:id/shares` | Creator / Owner / `admin` | Replace shares (exact paise sum) | Sirigineedi Venkata Rama Kishore |
| `GET` | `/api/shares/:id` | Member / Owner / `admin` | Get single share | Sirigineedi Venkata Rama Kishore |
| `PATCH` | `/api/shares/:id` | Share user / Payer / Owner / `admin` | Toggle `isSettled` | Sirigineedi Venkata Rama Kishore |
| `GET` | `/api/groups/:id/balances` | Member / Owner / `admin` | **JOIN 2:** `net_balance` + `suggested_settlements` | Sirigineedi Venkata Rama Kishore |
| `POST` | `/api/settlements` | Member / Owner / `admin` | Record settlement (`fromUser !== toUser`) | Vemula Anshu |
| `GET` | `/api/groups/:id/settlements` | Member / Owner / `admin` | Group settlement history | Vemula Anshu |
| `GET` | `/api/settlements/:id` | Member / Owner / `admin` | Single settlement | Vemula Anshu |
| `PUT` | `/api/settlements/:id` | Involved / Owner / `admin` | Update settlement | Vemula Anshu |
| `DELETE` | `/api/settlements/:id` | Owner / `admin` | Delete settlement (`204`) | Vemula Anshu |

---

## CSV Import & Testing
Upload `.csv` (`multipart/form-data`, field **`file`**) with **4 columns only (no `category`)**:
```csv
txn_date,narration,debit,credit
2026-12-02,UPI/SWIGGY BANGALORE/41202001,645.50,0
2026-12-07,UPI/SALARY REIMBURSEMENT CREDIT/41207001,0,3500.00
```
- `samples/bank_statement.csv`: 25 rows → `importedCount: 20` (all 7 categories), `skippedCreditCount: 2`, `rejectedCount: 3`.
- Generate 10,000-row benchmark CSV:
  ```bash
  npm run csv:generate
  ```
- Import Postman suite: `postman/GroupExpenseSplitter.postman_collection.json` + `postman/local.postman_environment.json`.

---

## Team Summary (Group LG-3)
See [CONTRIBUTION.md](CONTRIBUTION.md) for full file-to-member mapping and viva endpoints.

| # | Member | Ownership |
|---|---|---|
| 1 | Somula Sudharshan Reddy | Auth/Users, core server, DB, `utils/`, middleware, shared UI shell |
| 2 | Setipalli Dinesh Kumar | Groups CRUD, CSV export stream, `GroupsPage`/`GroupDetailPage`/`CsvPanel` |
| 3 | Shaik Irfan Basha | Memberships CRUD (JOIN 1), `MembersTab` |
| 4 | Siddi Lakshmi Prasanna | Expenses CRUD, Query API, CSV import stream, `ExpensesTab`/`ExpenseFilters`/`ExpenseModal` |
| 5 | Sirigineedi Venkata Rama Kishore | Shares & balances (JOIN 2), `BalancesTab` |
| 6 | Vemula Anshu | Settlements CRUD, `SettleUpModal`, Postman suite, docs |
