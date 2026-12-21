import { Router } from 'express';
import {
  addMember,
  listGroupMembers,
  removeMember,
} from '../controllers/memberships.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { ensureGroupAccess } from '../middleware/rbac.middleware.js';

export const membershipsRouter = Router();

membershipsRouter.use(authenticate);

membershipsRouter.post('/:id/members', ensureGroupAccess({ ownerOnly: true }), addMember);
membershipsRouter.get('/:id/members', ensureGroupAccess(), listGroupMembers);
membershipsRouter.delete(
  '/:id/members/:userId',
  ensureGroupAccess({ ownerOnly: true }),
  removeMember
);
