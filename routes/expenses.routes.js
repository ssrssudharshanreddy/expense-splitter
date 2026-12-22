import { Router } from 'express';
import {
  createExpense,
  deleteExpense,
  getExpenseById,
  listExpenses,
  updateExpense,
} from '../controllers/expenses.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireGroupRole } from '../middleware/rbac.middleware.js';

export const expensesRouter = Router();
export const groupExpensesRouter = Router();

// Top-level /api/expenses routes
expensesRouter.use(authenticate);
expensesRouter.post('/', requireGroupRole('group_owner', 'member'), createExpense);
expensesRouter.get('/', listExpenses);
expensesRouter.get('/:expenseId', requireGroupRole('group_owner', 'member'), getExpenseById);
expensesRouter.put('/:expenseId', requireGroupRole('group_owner', 'member'), updateExpense);
expensesRouter.patch('/:expenseId', requireGroupRole('group_owner', 'member'), updateExpense);
expensesRouter.delete('/:expenseId', requireGroupRole('group_owner', 'member'), deleteExpense);

// Nested /api/groups/:groupId/expenses routes
groupExpensesRouter.use(authenticate);
groupExpensesRouter.post(
  '/:groupId/expenses',
  requireGroupRole('group_owner', 'member'),
  createExpense
);
groupExpensesRouter.get(
  '/:groupId/expenses',
  requireGroupRole('group_owner', 'member'),
  listExpenses
);
