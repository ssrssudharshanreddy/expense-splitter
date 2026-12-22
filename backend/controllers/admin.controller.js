import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import Group from '../models/Group.js';
import User from '../models/User.js';
import { getLogDir, SAFE_USER_FIELDS, USER_STATUSES } from '../utils/constants.js';
import { createHttpError, isValidObjectId, sendSuccess } from '../utils/http.js';

const objectIdSchema = z.string().refine(isValidObjectId, 'Invalid ObjectId');
const userIdParamSchema = z.object({ userId: objectIdSchema });

const updateStatusSchema = z.object({
  status: z.enum(USER_STATUSES, {
    errorMap: () => ({ message: "status must be 'active' or 'suspended'" }),
  }),
});

const logsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

function toSafeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status || 'active',
    createdAt: user.createdAt,
  };
}

// GET /api/admin/users — platform account list (never exposes passwordHash)
export async function listUsers(_req, res, next) {
  try {
    const users = await User.find()
      .select(`${SAFE_USER_FIELDS} createdAt`)
      .sort({ createdAt: 1 })
      .lean();

    return sendSuccess(res, 200, users.map(toSafeUser), 'Users retrieved successfully');
  } catch (err) {
    return next(err);
  }
}

// PATCH /api/admin/users/:userId/status — suspend or reactivate account
export async function updateUserStatus(req, res, next) {
  try {
    const params = userIdParamSchema.parse(req.params);
    const body = updateStatusSchema.parse(req.body);
    req.validated = { params, body };

    if (params.userId === req.user.id && body.status === 'suspended') {
      return next(createHttpError(400, 'Admin cannot suspend their own account'));
    }

    const updated = await User.findByIdAndUpdate(
      params.userId,
      { status: body.status },
      { returnDocument: 'after', runValidators: true }
    )
      .select(`${SAFE_USER_FIELDS} createdAt`)
      .lean();

    if (!updated) {
      return next(createHttpError(404, 'User not found'));
    }

    return sendSuccess(
      res,
      200,
      toSafeUser(updated),
      `User account marked as ${updated.status}`
    );
  } catch (err) {
    return next(err);
  }
}

// GET /api/admin/stats — aggregate platform health metrics ONLY (zero private financial data)
export async function getPlatformStats(_req, res, next) {
  try {
    const [totalUsers, activeUsers, suspendedUsers, totalGroups] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ status: 'active' }),
      User.countDocuments({ status: 'suspended' }),
      Group.countDocuments(),
    ]);

    return sendSuccess(
      res,
      200,
      { totalUsers, activeUsers, suspendedUsers, totalGroups },
      'Platform stats retrieved successfully'
    );
  } catch (err) {
    return next(err);
  }
}

// GET /api/admin/logs — async read of recent error.log entries via node:fs/promises
export async function getErrorLogs(req, res, next) {
  try {
    const query = logsQuerySchema.parse(req.query);
    req.validated = { query };

    const logFile = path.join(getLogDir(), 'error.log');
    let raw = '';
    try {
      raw = await readFile(logFile, 'utf8');
    } catch (err) {
      if (err?.code === 'ENOENT') {
        return sendSuccess(res, 200, { entries: [], total: 0 }, 'No error logs recorded yet');
      }
      throw err;
    }

    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const recent = lines.slice(-query.limit).reverse().map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return { raw: line };
      }
    });

    return sendSuccess(
      res,
      200,
      { entries: recent, total: lines.length },
      'Error logs retrieved successfully'
    );
  } catch (err) {
    return next(err);
  }
}
