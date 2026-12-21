import { Router } from 'express';
import { getMe, listUsers, login, register } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/rbac.middleware.js';

export const authRouter = Router();
export const usersRouter = Router();

authRouter.post('/register', register);
authRouter.post('/login', login);
authRouter.get('/me', authenticate, getMe);

usersRouter.get('/', authenticate, authorizeRoles('admin'), listUsers);
