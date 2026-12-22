import { Router } from 'express';
import {
  inviteMember,
  listGroupMembers,
  listMyInvitations,
  removeMember,
  respondToInvitation,
} from '../controllers/memberships.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireGroupRole } from '../middleware/rbac.middleware.js';

export const membershipsRouter = Router();

membershipsRouter.use(authenticate);

// Current user's pending invitations (registered before /:groupId routes)
membershipsRouter.get('/invitations/me', listMyInvitations);

// Invite member (creates pending membership; group_owner or admin only)
membershipsRouter.post('/:groupId/invitations', requireGroupRole('group_owner'), inviteMember);
membershipsRouter.post('/:groupId/memberships', requireGroupRole('group_owner'), inviteMember);

// Accept / decline own pending invitation
membershipsRouter.patch('/:groupId/invitations/respond', respondToInvitation);

// JOIN 1: List group members (active members, group_owner, or admin)
membershipsRouter.get(
  '/:groupId/memberships',
  requireGroupRole('group_owner', 'member'),
  listGroupMembers
);
membershipsRouter.get(
  '/:groupId/members',
  requireGroupRole('group_owner', 'member'),
  listGroupMembers
);

// Remove member / cancel pending invite (group_owner or admin only)
membershipsRouter.delete(
  '/:groupId/memberships/:userId',
  requireGroupRole('group_owner'),
  removeMember
);
