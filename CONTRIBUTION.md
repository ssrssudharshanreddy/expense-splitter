# Team Contribution & Viva Guide — Group LG-3

**Project:** Group Expense Splitter (Section 223, Group LG-3)

Each team member owns their respective backend and frontend files and is responsible for explaining their endpoints during the individual viva.

| # | Member Name | Backend Files | Frontend Files | Viva Endpoints |
|---|---|---|---|---|
| 1 | **Somula Sudharshan Reddy** | `server.js`, `app.js`, `config/db.js`, `config/seedMongo.js`, `utils/{constants,money,http}.js`, `models/User.js`, `controllers/auth.controller.js`, `routes/auth.routes.js`, `middleware/{auth,rbac,logger,error}.middleware.js` | `src/lib/{api,format}.js`, `src/context/AuthContext.jsx`, `src/components/{Navbar,ProtectedRoute,Modal,Alert,EmptyState}.jsx`, `src/pages/{LoginPage,RegisterPage}.jsx` | `GET /api/health`, `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/users` |
| 2 | **Setipalli Dinesh Kumar** | `models/Group.js`, `controllers/groups.controller.js`, `routes/groups.routes.js`, `streams/exportCsv.stream.js` | `src/pages/{GroupsPage,GroupDetailPage}.jsx`, `src/components/CsvPanel.jsx` | `POST /api/groups`, `GET /api/groups`, `GET /api/groups/:id`, `PUT /api/groups/:id`, `DELETE /api/groups/:id`, `GET /api/groups/:id/export` |
| 3 | **Shaik Irfan Basha** | `models/Membership.js`, `controllers/memberships.controller.js`, `routes/memberships.routes.js` | `src/components/MembersTab.jsx` | `POST /api/groups/:id/members`, `GET /api/groups/:id/members` (**JOIN 1**), `DELETE /api/groups/:id/members/:userId` |
| 4 | **Siddi Lakshmi Prasanna** | `models/Expense.js`, `controllers/expenses.controller.js`, `routes/expenses.routes.js`, `streams/importCsv.stream.js`, `samples/bank_statement.csv`, `samples/generate_large_csv.js` | `src/components/{ExpensesTab,ExpenseFilters,ExpenseModal}.jsx` | `POST /api/expenses`, `GET /api/expenses` (Query API), `GET /api/expenses/:id`, `PUT /api/expenses/:id`, `DELETE /api/expenses/:id`, `POST /api/groups/:id/expenses/import` |
| 5 | **Sirigineedi Venkata Rama Kishore** | `models/ExpenseShare.js`, `controllers/shares.controller.js`, `routes/shares.routes.js` | `src/components/BalancesTab.jsx` | `GET /api/expenses/:id/shares`, `PUT /api/expenses/:id/shares`, `GET /api/shares/:id`, `PATCH /api/shares/:id`, `GET /api/groups/:id/balances` (**JOIN 2**) |
| 6 | **Vemula Anshu** | `models/Settlement.js`, `controllers/settlements.controller.js`, `routes/settlements.routes.js`, `postman/*.json`, `README.md`, `CONTRIBUTION.md` | `src/components/SettleUpModal.jsx` | `POST /api/settlements`, `GET /api/groups/:id/settlements`, `GET /api/settlements/:id`, `PUT /api/settlements/:id`, `DELETE /api/settlements/:id` |

## Shared Engineering Standards
- ES Modules (`"type": "module"`), Express 5 (`req.validated`, `app.use` 404), Mongoose (`returnDocument: 'after'`).
- Uniform JSON responses: `{ success: true, data, message }` / `{ success: false, error, details? }`.
- Integer-paise math (`backend/utils/money.js` and `frontend/src/lib/format.js`).
- Zero `fs.*Sync`, zero `multer.memoryStorage()`, zero `fs.readFile` on CSVs, zero `passwordHash` leaks.
