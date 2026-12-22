import cors from 'cors';
import express from 'express';
import { errorHandler } from './middleware/error.middleware.js';
import { requestLogger } from './middleware/logger.middleware.js';
import { adminRouter } from './routes/admin.routes.js';
import { authRouter, usersRouter } from './routes/auth.routes.js';
import { expensesRouter, groupExpensesRouter } from './routes/expenses.routes.js';
import { groupsRouter } from './routes/groups.routes.js';
import { membershipsRouter } from './routes/memberships.routes.js';
import {
  groupSettlementsRouter,
  settlementsRouter,
} from './routes/settlements.routes.js';
import {
  expenseSharesRouter,
  groupBalancesRouter,
  sharesRouter,
} from './routes/shares.routes.js';

const app = express();

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  })
);
app.use(express.json());
app.use(requestLogger);

// Health check
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    data: { status: 'ok', phase: 'v2-mongodb' },
    message: 'API is running',
  });
});

// Mount resource routers (membershipsRouter first so /invitations/me matches before /:groupId)
app.use('/api/admin', adminRouter);
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/groups', membershipsRouter);
app.use('/api/groups', groupsRouter);
app.use('/api/groups', groupExpensesRouter);
app.use('/api/groups', groupBalancesRouter);
app.use('/api/groups', groupSettlementsRouter);
app.use('/api/expenses', expensesRouter);
app.use('/api/expenses', expenseSharesRouter);
app.use('/api/shares', sharesRouter);
app.use('/api/settlements', settlementsRouter);

// Express 5 safe 404 handler (never app.all('*'))
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Central error handler with async file logging
app.use(errorHandler);

export default app;
