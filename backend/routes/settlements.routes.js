import { Router } from 'express';
import {
  createSettlement,
  deleteSettlement,
  getSettlementById,
  listGroupSettlements,
  updateSettlement,
} from '../controllers/settlements.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireGroupRole } from '../middleware/rbac.middleware.js';

export const settlementsRouter = Router();
export const groupSettlementsRouter = Router();

// Top-level /api/settlements routes
settlementsRouter.use(authenticate);
settlementsRouter.post('/', requireGroupRole('group_owner', 'member'), createSettlement);
settlementsRouter.get(
  '/:settlementId',
  requireGroupRole('group_owner', 'member'),
  getSettlementById
);
settlementsRouter.put(
  '/:settlementId',
  requireGroupRole('group_owner', 'member'),
  updateSettlement
);
settlementsRouter.patch(
  '/:settlementId',
  requireGroupRole('group_owner', 'member'),
  updateSettlement
);
settlementsRouter.delete(
  '/:settlementId',
  requireGroupRole('group_owner', 'member'),
  deleteSettlement
);

// Nested /api/groups/:groupId/settlements routes
groupSettlementsRouter.use(authenticate);
groupSettlementsRouter.get(
  '/:groupId/settlements',
  requireGroupRole('group_owner', 'member'),
  listGroupSettlements
);
groupSettlementsRouter.post(
  '/:groupId/settlements',
  requireGroupRole('group_owner', 'member'),
  createSettlement
);
groupSettlementsRouter.patch(
  '/:groupId/settlements/:settlementId',
  requireGroupRole('group_owner', 'member'),
  updateSettlement
);
groupSettlementsRouter.put(
  '/:groupId/settlements/:settlementId',
  requireGroupRole('group_owner', 'member'),
  updateSettlement
);
groupSettlementsRouter.delete(
  '/:groupId/settlements/:settlementId',
  requireGroupRole('group_owner', 'member'),
  deleteSettlement
);
