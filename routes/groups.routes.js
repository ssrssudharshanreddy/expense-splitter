import { Router } from 'express';
import {
  createGroup,
  deleteGroup,
  getGroupById,
  listGroups,
  updateGroup,
} from '../controllers/groups.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizeRoles, ensureGroupAccess } from '../middleware/rbac.middleware.js';
import { exportGroupCsv } from '../streams/exportCsv.stream.js';
import {
  importExpensesCsv,
  uploadCsvMiddleware,
} from '../streams/importCsv.stream.js';

export const groupsRouter = Router();

groupsRouter.use(authenticate);

groupsRouter.post('/', authorizeRoles('admin', 'group_owner'), createGroup);
groupsRouter.get('/', listGroups);
groupsRouter.get('/:id', ensureGroupAccess(), getGroupById);
groupsRouter.put('/:id', ensureGroupAccess({ ownerOnly: true }), updateGroup);
groupsRouter.delete('/:id', ensureGroupAccess({ ownerOnly: true }), deleteGroup);

// Phase 1 CSV stream endpoints (owner or admin only)
groupsRouter.post(
  '/:id/expenses/import',
  ensureGroupAccess({ ownerOnly: true }),
  uploadCsvMiddleware,
  importExpensesCsv
);
groupsRouter.get(
  '/:id/export',
  ensureGroupAccess({ ownerOnly: true }),
  exportGroupCsv
);
