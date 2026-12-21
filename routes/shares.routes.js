import { Router } from 'express';
import {
  getExpenseShares,
  getGroupBalances,
  getShareById,
  replaceExpenseShares,
  updateShareSettled,
} from '../controllers/shares.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { ensureGroupAccess } from '../middleware/rbac.middleware.js';

export const expenseSharesRouter = Router();
export const sharesRouter = Router();
export const groupBalancesRouter = Router();

expenseSharesRouter.use(authenticate);
expenseSharesRouter.get('/:id/shares', getExpenseShares);
expenseSharesRouter.put('/:id/shares', replaceExpenseShares);

sharesRouter.use(authenticate);
sharesRouter.get('/:id', getShareById);
sharesRouter.patch('/:id', updateShareSettled);

groupBalancesRouter.use(authenticate);
groupBalancesRouter.get('/:id/balances', ensureGroupAccess(), getGroupBalances);
