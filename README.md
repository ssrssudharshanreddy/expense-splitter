# Group Expense Splitter

Full-stack MERN application (**Section 223, Group LG-3**) implementing **privacy-first admin**, **dynamic per-group ownership**, invite/accept memberships, strict RBAC, Zod validation, JWT + `bcrypt` auth, account suspension, async error logging, and streaming CSV import/export pipelines.

## Privacy-First Role & Permission Model
- **`admin` (Platform Maintenance Only):** Manages user accounts (`active` / `suspended`), reads aggregate health stats, and reads `logs/error.log`. **Cannot** bypass group membership or snoop on/modify any private group's data.
- **`group_owner` (Per-Group Sole Owner):** Full control over their own group — edit/delete group, invite/remove members, transfer ownership, edit/delete any expense or settlement in the group, and run CSV import/export streams.
- **`member` (Per-Group Active Member):** View group/expenses/balances/settlements, add expenses, edit/delete **own** expenses (`createdBy` / `payer`), and create/edit/delete **own** settlements (`fromUser === self`).
- **`pending` / non-member:** Blocked with `403 Forbidden` on all group resources until they accept their invitation.

### Permission Matrix
| Action | `admin` (non-member) | `group_owner` | `member` (active) | `pending` / non-member |
|---|---|---|---|---|
| `GET /api/admin/users` | ✅ | ❌ `403` | ❌ `403` | ❌ `403` |
| `PATCH /api/admin/users/:userId/status` | ✅ (not self) | ❌ `403` | ❌ `403` | ❌ `403` |
| `GET /api/admin/stats` (aggregates only) | ✅ | ❌ `403` | ❌ `403` | ❌ `403` |
| `GET /api/admin/logs` (async `error.log`) | ✅ | ❌ `403` | ❌ `403` | ❌ `403` |
| Create group (`POST /api/groups`) | ✅ (own group) | ✅ (own group) | ✅ (own group) | ✅ (own group) |
| View private group / expenses / balances | ❌ `403` | ✅ | ✅ | ❌ `403` |
| Edit / delete private group | ❌ `403` | ✅ | ❌ `403` | ❌ `403` |
| Transfer ownership | ❌ `403` | ✅ | ❌ `403` | ❌ `403` |
| Invite / remove member | ❌ `403` | ✅ (not self) | ❌ `403` | ❌ `403` |
| Accept / decline own invite | — | — | — | ✅ (invited user only) |
| Add expense | ❌ `403` | ✅ | ✅ | ❌ `403` |
| Edit / delete expense | ❌ `403` | ✅ (any) | ✅ (own only) | ❌ `403` |
| CSV import / export streams | ❌ `403` | ✅ | ❌ `403` | ❌ `403` |
| Record / edit / delete settlement | ❌ `403` | ✅ (anyone) | ✅ (own `fromUser` only) | ❌ `403` |

---

## Setup Instructions (PowerShell)
```powershell
cd backend; npm install; cd ..
cd frontend; npm install; cd ..

Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env

# Seed demo data (local MongoDB override if Atlas IP is not allowlisted)
cd backend
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017/expense_splitter'
npm run db:seed:mongo

# Terminal 1 (API: http://localhost:5000)
cd backend
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017/expense_splitter'
npm run dev

# Terminal 2 (UI: http://localhost:5173)
cd frontend; npm run dev
```

### Demo Seed Accounts (dev only)
| Global Role | Name | Email | Password | Status | Seeded Group Role |
|---|---|---|---|---|---|
| `admin` | Somula Sudharshan Reddy | `admin@expense-splitter.dev` | `DevAdmin!Login1` | `active` | Maintenance only (no group access) |
| `user` | Setipalli Dinesh Kumar | `dinesh@expense-splitter.dev` | `DevOwner!Login1` | `active` | Owner of `Flat 302`, member of `Goa Trip` |
| `user` | Shaik Irfan Basha | `irfan@expense-splitter.dev` | `DevOwner!Login2` | `active` | Owner of `Goa Trip` |
| `user` | Siddi Lakshmi Prasanna | `prasanna@expense-splitter.dev` | `DevMember!Login1` | `active` | Member of both |
| `user` | Sirigineedi Venkata Rama Kishore | `kishore@expense-splitter.dev` | `DevMember!Login2` | `active` | Member of both |
| `user` | Vemula Anshu | `anshu@expense-splitter.dev` | `DevMember!Login3` | `active` | Member of `Flat 302` |

---

## Endpoint Reference
- **Admin Maintenance (`/api/admin`):** `GET /users`, `PATCH /users/:userId/status`, `GET /stats`, `GET /logs`
- **Auth (`/api/auth`):** `POST /register`, `POST /login` (blocks `suspended` with `403`), `GET /me`
- **Groups (`/api/groups`):** `POST /`, `GET /`, `GET /:groupId`, `PUT`/`PATCH /:groupId`, `DELETE /:groupId`, `PATCH /:groupId/transfer-ownership`
- **Invitations & Memberships:** `GET /api/groups/invitations/me`, `POST /api/groups/:groupId/invitations` (alias `/memberships`), `PATCH /api/groups/:groupId/invitations/respond`, `GET /api/groups/:groupId/memberships` (alias `/members`), `DELETE /api/groups/:groupId/memberships/:userId`
- **Expenses & Query API:** `POST`/`GET /api/groups/:groupId/expenses`, `POST`/`GET /api/expenses`, `GET`/`PUT`/`PATCH`/`DELETE /api/expenses/:expenseId`
- **Shares & Balances:** `GET`/`PUT /api/expenses/:expenseId/shares`, `GET`/`PATCH /api/shares/:id`, `GET /api/groups/:groupId/balances`
- **Settlements:** `GET`/`POST /api/groups/:groupId/settlements`, `PATCH`/`PUT`/`DELETE /api/groups/:groupId/settlements/:settlementId`, plus `/api/settlements/*`
- **CSV Streams:** `POST /api/groups/:groupId/expenses/import`, `GET /api/groups/:groupId/export`

See [CONTRIBUTION.md](CONTRIBUTION.md) for the 6-member LG-3 ownership table.
