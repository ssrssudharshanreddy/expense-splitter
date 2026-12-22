import { Router } from 'express';
import {
  getExpenseShares,
  getGroupBalances,
  getShareById,
  replaceExpenseShares,
  updateShareSettled,
} from '../controllers/shares.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireGroupRole } from '../middleware/rbac.middleware.js';

export const expenseSharesRouter = Router();
export const sharesRouter = Router();
export const groupBalancesRouter = Router();

expenseSharesRouter.use(authenticate);
expenseSharesRouter.get(
  '/:expenseId/shares',
  requireGroupRole('group_owner', 'member'),
  getExpenseShares
);
expenseSharesRouter.put(
  '/:expenseId/shares',
  requireGroupRole('group_owner', 'member'),
  replaceExpenseShares
);

sharesRouter.use(authenticate);
sharesRouter.get('/:id', getShareById);
sharesRouter.patch('/:id', updateShareSettled);

groupBalancesRouter.use(authenticate);
groupBalancesRouter.get(
  '/:groupId/balances',
  requireGroupRole('group_owner', 'member'),
  getGroupBalances
);
