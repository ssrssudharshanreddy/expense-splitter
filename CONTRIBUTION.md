# Team Contribution & Viva Guide — Group LG-3

**Project:** Group Expense Splitter (Section 223 / S-016)

Each member owns their respective files, validation rules, error handling, and viva demonstration endpoints.

| # | Member Name | Owned Files / Resources | Endpoints to Explain in Viva |
|---|---|---|---|
| 1 | **Somula Sudharshan Reddy** | `server.js`, `app.js`, `config/db.js`, `config/seed.js`, `config/seedMongo.js`, `models/User.js`, `controllers/auth.controller.js`, `routes/auth.routes.js`, `middleware/auth.middleware.js`, `middleware/rbac.middleware.js`, `middleware/logger.middleware.js`, `middleware/error.middleware.js` | `GET /api/health`, `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/users` |
| 2 | **Setipalli Dinesh Kumar** | `models/Group.js`, `controllers/groups.controller.js`, `routes/groups.routes.js`, `streams/exportCsv.stream.js` | `POST /api/groups`, `GET /api/groups`, `GET /api/groups/:id`, `PUT /api/groups/:id`, `DELETE /api/groups/:id`, `GET /api/groups/:id/export` |
| 3 | **Shaik Irfan Basha** | `models/Membership.js`, `controllers/memberships.controller.js`, `routes/memberships.routes.js` | `POST /api/groups/:id/members`, `GET /api/groups/:id/members` (**JOIN**), `DELETE /api/groups/:id/members/:userId` |
| 4 | **Siddi Lakshmi Prasanna** | `models/Expense.js`, `controllers/expenses.controller.js`, `routes/expenses.routes.js`, `streams/importCsv.stream.js`, `samples/bank_statement.csv`, `samples/generate_large_csv.js` | `POST /api/expenses`, `GET /api/expenses` (search/filter/sort/paginate), `GET /api/expenses/:id`, `PUT /api/expenses/:id`, `DELETE /api/expenses/:id`, `POST /api/groups/:id/expenses/import` |
| 5 | **Sirigineedi Venkata Rama Kishore** | `models/ExpenseShare.js`, `controllers/shares.controller.js`, `routes/shares.routes.js` | `GET /api/expenses/:id/shares`, `PUT /api/expenses/:id/shares`, `GET /api/shares/:id`, `PATCH /api/shares/:id`, `GET /api/groups/:id/balances` (**JOIN**) |
| 6 | **Vemula Anshu** | `models/Settlement.js`, `controllers/settlements.controller.js`, `routes/settlements.routes.js`, `postman/GroupExpenseSplitter.postman_collection.json`, `postman/local.postman_environment.json`, `README.md`, `CONTRIBUTION.md` | `POST /api/settlements`, `GET /api/groups/:id/settlements`, `GET /api/settlements/:id`, `PUT /api/settlements/:id`, `DELETE /api/settlements/:id` |

## Shared Standards Followed by All Members
- ES Modules (`"type": "module"`) and inline Zod validation (`req.validated`).
- Uniform JSON responses: `{ success: true, data, message }` / `{ success: false, error, details? }`.
- Strict HTTP status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `500`).
- Zero `fs.*Sync` calls, zero `multer.memoryStorage()`, and zero hardcoded secrets or `passwordHash` leaks.
