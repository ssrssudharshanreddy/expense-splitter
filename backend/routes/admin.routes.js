import { Router } from 'express';
import {
  getErrorLogs,
  getPlatformStats,
  listUsers,
  updateUserStatus,
} from '../controllers/admin.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireAdmin } from '../middleware/rbac.middleware.js';

export const adminRouter = Router();

// Strictly platform maintenance only (admin role required)
adminRouter.use(authenticate, requireAdmin);

adminRouter.get('/users', listUsers);
adminRouter.patch('/users/:userId/status', updateUserStatus);
adminRouter.get('/stats', getPlatformStats);
adminRouter.get('/logs', getErrorLogs);
