import { Router } from 'express';
import {
  createExpense,
  deleteExpense,
  getExpenseById,
  listExpenses,
  updateExpense,
} from '../controllers/expenses.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

export const expensesRouter = Router();

expensesRouter.use(authenticate);

expensesRouter.post('/', createExpense);
expensesRouter.get('/', listExpenses);
expensesRouter.get('/:id', getExpenseById);
expensesRouter.put('/:id', updateExpense);
expensesRouter.delete('/:id', deleteExpense);
