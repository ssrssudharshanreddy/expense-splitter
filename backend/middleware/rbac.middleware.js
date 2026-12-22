import Expense from '../models/Expense.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';
import { createHttpError, getId, isValidObjectId } from '../utils/http.js';

export function requireAdmin(req, _res, next) {
  if (!req.user) {
    return next(createHttpError(401, 'Authentication required'));
  }
  if (req.user.role !== 'admin') {
    return next(createHttpError(403, 'Forbidden: admin access required'));
  }
  return next();
}

async function resolveGroupId(req) {
  if (req.params.groupId) {
    return { groupId: req.params.groupId };
  }

  const expenseParam =
    req.params.expenseId ||
    (req.baseUrl?.endsWith('/expenses') && req.params.id ? req.params.id : null);
  if (expenseParam) {
    if (!isValidObjectId(expenseParam)) {
      throw createHttpError(400, 'Invalid expense id');
    }
    const expense = await Expense.findById(expenseParam).select('_id group createdBy payer').lean();
    if (!expense) {
      throw createHttpError(404, 'Expense not found');
    }
    req.expense = expense;
    return { groupId: getId(expense.group) };
  }

  const settlementParam =
    req.params.settlementId ||
    (req.baseUrl?.endsWith('/settlements') && req.params.id ? req.params.id : null);
  if (settlementParam) {
    if (!isValidObjectId(settlementParam)) {
      throw createHttpError(400, 'Invalid settlement id');
    }
    const settlement = await Settlement.findById(settlementParam)
      .select('_id group fromUser toUser')
      .lean();
    if (!settlement) {
      throw createHttpError(404, 'Settlement not found');
    }
    req.settlement = settlement;
    return { groupId: getId(settlement.group) };
  }

  if (req.params.id) {
    return { groupId: req.params.id };
  }
  if (req.body?.group) {
    return { groupId: req.body.group };
  }

  throw createHttpError(400, 'Group identifier is required');
}

// Privacy-first RBAC: NO admin bypass on private group data.
// Every caller (including admin) must hold an 'active' membership matching allowedGroupRoles.
export function requireGroupRole(...allowedGroupRoles) {
  return async (req, _res, next) => {
    try {
      if (!req.user) {
        return next(createHttpError(401, 'Authentication required'));
      }

      const { groupId } = await resolveGroupId(req);
      if (!isValidObjectId(groupId)) {
        return next(createHttpError(400, 'Invalid group id'));
      }

      const group = await Group.findById(groupId).select('_id owner name').lean();
      if (!group) {
        return next(createHttpError(404, 'Group not found'));
      }

      const membership = await Membership.findOne({
        group: groupId,
        user: req.user.id,
        status: 'active',
      }).lean();

      if (!membership) {
        return next(
          createHttpError(403, 'Forbidden: active group membership required')
        );
      }

      if (allowedGroupRoles.length > 0 && !allowedGroupRoles.includes(membership.role)) {
        return next(
          createHttpError(
            403,
            `Forbidden: requires group role ${allowedGroupRoles.join(' or ')}`
          )
        );
      }

      req.group = group;
      req.groupMembership = membership;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
