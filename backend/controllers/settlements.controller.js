import { z } from 'zod';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';
import { PAYMENT_METHODS, SAFE_USER_FIELDS } from '../utils/constants.js';
import { createHttpError, getId, isValidObjectId, sendSuccess } from '../utils/http.js';
import { fromPaise, toPaise } from '../utils/money.js';

const objectIdSchema = z.string().refine(isValidObjectId, 'Invalid ObjectId');
const settlementParamSchema = z.object({ settlementId: objectIdSchema });
const groupParamSchema = z.object({ groupId: objectIdSchema });

const createSettlementSchema = z.object({
  group: objectIdSchema.optional(),
  fromUser: objectIdSchema,
  toUser: objectIdSchema,
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  paymentMethod: z.enum(PAYMENT_METHODS).default('upi'),
  note: z.string().trim().max(300).optional(),
  settledAt: z.string().datetime().optional(),
});

const updateSettlementSchema = z
  .object({
    fromUser: objectIdSchema.optional(),
    toUser: objectIdSchema.optional(),
    amount: z.coerce.number().positive('Amount must be greater than 0').optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    note: z.string().trim().max(300).optional(),
    settledAt: z.string().datetime().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update' });

async function getActiveGroupMemberSet(groupId) {
  const group = await Group.findById(groupId).select('_id owner').lean();
  if (!group) return null;
  const memberships = await Membership.find({ group: groupId, status: 'active' })
    .select('user')
    .lean();
  const memberIds = new Set(memberships.map((m) => getId(m.user)));
  memberIds.add(getId(group.owner));
  return { group, memberIds };
}

async function getPopulatedSettlement(id) {
  const s = await Settlement.findById(id)
    .populate('fromUser', SAFE_USER_FIELDS)
    .populate('toUser', SAFE_USER_FIELDS)
    .lean();
  return s ? { ...s, id: getId(s) } : null;
}

function isGroupOwner(req) {
  return req.groupMembership?.role === 'group_owner';
}

export async function createSettlement(req, res, next) {
  try {
    const body = createSettlementSchema.parse(req.body);
    req.validated = { body };

    const groupId = req.params.groupId || body.group;
    if (!groupId || !isValidObjectId(groupId)) {
      return next(createHttpError(400, 'Valid group id is required'));
    }

    const groupInfo = await getActiveGroupMemberSet(groupId);
    if (!groupInfo) return next(createHttpError(404, 'Group not found'));

    const { memberIds } = groupInfo;
    if (body.fromUser === body.toUser) {
      return next(createHttpError(400, 'fromUser and toUser must be different'));
    }
    if (!memberIds.has(body.fromUser) || !memberIds.has(body.toUser)) {
      return next(
        createHttpError(400, 'Both fromUser and toUser must be active members of the group')
      );
    }

    // Strict RBAC: regular members can ONLY settle their own owed amount (fromUser === req.user.id)
    if (!isGroupOwner(req) && body.fromUser !== req.user.id) {
      return next(
        createHttpError(403, 'Forbidden: members can only record settlements for their own debt')
      );
    }

    const amountPaise = toPaise(body.amount);
    if (amountPaise <= 0) {
      return next(createHttpError(400, 'Amount must be at least 0.01'));
    }

    const created = await Settlement.create({
      group: groupId,
      fromUser: body.fromUser,
      toUser: body.toUser,
      amount: fromPaise(amountPaise),
      paymentMethod: body.paymentMethod,
      note: body.note ?? '',
      settledAt: body.settledAt ? new Date(body.settledAt) : new Date(),
    });

    const data = await getPopulatedSettlement(created._id);
    return sendSuccess(res, 201, data, 'Settlement recorded successfully');
  } catch (err) {
    return next(err);
  }
}

export async function listGroupSettlements(req, res, next) {
  try {
    const params = groupParamSchema.parse(req.params);
    req.validated = { params };

    const exists = await Group.exists({ _id: params.groupId });
    if (!exists) return next(createHttpError(404, 'Group not found'));

    const settlements = await Settlement.find({ group: params.groupId })
      .populate('fromUser', SAFE_USER_FIELDS)
      .populate('toUser', SAFE_USER_FIELDS)
      .sort({ settledAt: -1, _id: -1 })
      .lean();

    return sendSuccess(
      res,
      200,
      settlements.map((s) => ({ ...s, id: getId(s) })),
      'Group settlements retrieved successfully'
    );
  } catch (err) {
    return next(err);
  }
}

export async function getSettlementById(req, res, next) {
  try {
    const params = settlementParamSchema.parse(req.params);
    req.validated = { params };

    const settlement = await getPopulatedSettlement(params.settlementId);
    if (!settlement) return next(createHttpError(404, 'Settlement not found'));
    if (req.params.groupId && getId(settlement.group) !== req.params.groupId) {
      return next(createHttpError(404, 'Settlement not found in this group'));
    }

    return sendSuccess(res, 200, settlement, 'Settlement retrieved successfully');
  } catch (err) {
    return next(err);
  }
}

export async function updateSettlement(req, res, next) {
  try {
    const params = settlementParamSchema.parse(req.params);
    const body = updateSettlementSchema.parse(req.body);
    req.validated = { params, body };

    const existing = await Settlement.findById(params.settlementId).lean();
    if (!existing) return next(createHttpError(404, 'Settlement not found'));
    if (req.params.groupId && getId(existing.group) !== req.params.groupId) {
      return next(createHttpError(404, 'Settlement not found in this group'));
    }

    if (!isGroupOwner(req) && getId(existing.fromUser) !== req.user.id) {
      return next(
        createHttpError(403, 'Forbidden: members can only edit their own settlements')
      );
    }

    const nextFrom = body.fromUser ?? getId(existing.fromUser);
    const nextTo = body.toUser ?? getId(existing.toUser);

    if (!isGroupOwner(req) && nextFrom !== req.user.id) {
      return next(
        createHttpError(403, 'Forbidden: members cannot reassign a settlement payer')
      );
    }

    if (nextFrom === nextTo) {
      return next(createHttpError(400, 'fromUser and toUser must be different'));
    }

    const groupInfo = await getActiveGroupMemberSet(getId(existing.group));
    if (!groupInfo.memberIds.has(nextFrom) || !groupInfo.memberIds.has(nextTo)) {
      return next(
        createHttpError(400, 'Both fromUser and toUser must be active members of the group')
      );
    }

    const updates = {
      fromUser: nextFrom,
      toUser: nextTo,
      paymentMethod: body.paymentMethod ?? existing.paymentMethod,
      note: body.note !== undefined ? body.note : existing.note,
      settledAt: body.settledAt ? new Date(body.settledAt) : existing.settledAt,
    };

    if (body.amount !== undefined) {
      const amountPaise = toPaise(body.amount);
      if (amountPaise <= 0) {
        return next(createHttpError(400, 'Amount must be at least 0.01'));
      }
      updates.amount = fromPaise(amountPaise);
    }

    await Settlement.findByIdAndUpdate(params.settlementId, updates, {
      returnDocument: 'after',
      runValidators: true,
    });

    const data = await getPopulatedSettlement(params.settlementId);
    return sendSuccess(res, 200, data, 'Settlement updated successfully');
  } catch (err) {
    return next(err);
  }
}

export async function deleteSettlement(req, res, next) {
  try {
    const params = settlementParamSchema.parse(req.params);
    req.validated = { params };

    const existing = await Settlement.findById(params.settlementId)
      .select('group fromUser')
      .lean();
    if (!existing) return next(createHttpError(404, 'Settlement not found'));
    if (req.params.groupId && getId(existing.group) !== req.params.groupId) {
      return next(createHttpError(404, 'Settlement not found in this group'));
    }

    if (!isGroupOwner(req) && getId(existing.fromUser) !== req.user.id) {
      return next(
        createHttpError(403, 'Forbidden: members can only delete their own settlements')
      );
    }

    await Settlement.deleteOne({ _id: params.settlementId });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}
