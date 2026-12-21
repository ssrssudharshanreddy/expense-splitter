import { Router } from 'express';
import {
  createSettlement,
  deleteSettlement,
  getSettlementById,
  listGroupSettlements,
  updateSettlement,
} from '../controllers/settlements.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { ensureGroupAccess } from '../middleware/rbac.middleware.js';

export const settlementsRouter = Router();
export const groupSettlementsRouter = Router();

settlementsRouter.use(authenticate);
settlementsRouter.post('/', createSettlement);
settlementsRouter.get('/:id', getSettlementById);
settlementsRouter.put('/:id', updateSettlement);
settlementsRouter.delete('/:id', deleteSettlement);

groupSettlementsRouter.use(authenticate);
groupSettlementsRouter.get(
  '/:id/settlements',
  ensureGroupAccess(),
  listGroupSettlements
);
