import { Router } from 'express';
import {
  createGroup,
  deleteGroup,
  getGroupById,
  listGroups,
  transferOwnership,
  updateGroup,
} from '../controllers/groups.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireGroupRole } from '../middleware/rbac.middleware.js';
import { exportGroupCsv } from '../streams/exportCsv.stream.js';
import {
  importExpensesCsv,
  uploadCsvMiddleware,
} from '../streams/importCsv.stream.js';

export const groupsRouter = Router();

groupsRouter.use(authenticate);

// Any authenticated user can create a group (becomes its active group_owner)
groupsRouter.post('/', createGroup);
groupsRouter.get('/', listGroups);
groupsRouter.get('/:groupId', requireGroupRole('group_owner', 'member'), getGroupById);
groupsRouter.put('/:groupId', requireGroupRole('group_owner'), updateGroup);
groupsRouter.patch('/:groupId', requireGroupRole('group_owner'), updateGroup);
groupsRouter.delete('/:groupId', requireGroupRole('group_owner'), deleteGroup);

// Atomic ownership transfer (current group_owner or global admin)
groupsRouter.patch(
  '/:groupId/transfer-ownership',
  requireGroupRole('group_owner'),
  transferOwnership
);

// CSV stream endpoints strictly restricted to group_owner and admin
groupsRouter.post(
  '/:groupId/expenses/import',
  requireGroupRole('group_owner'),
  uploadCsvMiddleware,
  importExpensesCsv
);
groupsRouter.get(
  '/:groupId/export',
  requireGroupRole('group_owner'),
  exportGroupCsv
);
