import cors from 'cors';
import express from 'express';
import { errorHandler } from './middleware/error.middleware.js';
import { requestLogger } from './middleware/logger.middleware.js';
import { adminRouter } from './routes/admin.routes.js';
import { authRouter } from './routes/auth.routes.js';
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

app.disable('x-powered-by');

// Minimal HTTP security headers (no extra dependency needed)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

const rawOrigins = process.env.CORS_ORIGIN || process.env.CLIENT_URL || '';
const allowedOrigins = rawOrigins
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

if (allowedOrigins.length === 0 && process.env.NODE_ENV !== 'production') {
  allowedOrigins.push('http://localhost:5173');
}

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser requests (health checks, curl, server-to-server)
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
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
