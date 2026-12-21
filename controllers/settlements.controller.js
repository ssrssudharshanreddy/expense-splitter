import { z } from 'zod';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';
import { PAYMENT_METHODS, SAFE_USER_FIELDS } from '../utils/constants.js';
import { createHttpError, getId, isValidObjectId, sendSuccess } from '../utils/http.js';
import { fromPaise, toPaise } from '../utils/money.js';

const objectIdSchema = z.string().refine(isValidObjectId, 'Invalid ObjectId');
const idParamSchema = z.object({ id: objectIdSchema });

const createSettlementSchema = z.object({
  group: objectIdSchema,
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

async function getGroupMemberSet(groupId) {
  const group = await Group.findById(groupId).select('_id owner').lean();
  if (!group) return null;
  const memberships = await Membership.find({ group: groupId }).select('user').lean();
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

export async function createSettlement(req, res, next) {
  try {
    const body = createSettlementSchema.parse(req.body);
    req.validated = { body };

    const groupInfo = await getGroupMemberSet(body.group);
    if (!groupInfo) return next(createHttpError(404, 'Group not found'));

    const { memberIds } = groupInfo;
    if (req.user.role !== 'admin' && !memberIds.has(req.user.id)) {
      return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
    }
    if (body.fromUser === body.toUser) {
      return next(createHttpError(400, 'fromUser and toUser must be different'));
    }
    if (!memberIds.has(body.fromUser) || !memberIds.has(body.toUser)) {
      return next(createHttpError(400, 'Both fromUser and toUser must be members of the group'));
    }

    const amountPaise = toPaise(body.amount);
    if (amountPaise <= 0) {
      return next(createHttpError(400, 'Amount must be at least 0.01'));
    }

    const created = await Settlement.create({
      group: body.group,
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
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const exists = await Group.exists({ _id: params.id });
    if (!exists) return next(createHttpError(404, 'Group not found'));

    const settlements = await Settlement.find({ group: params.id })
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
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const settlement = await getPopulatedSettlement(params.id);
    if (!settlement) return next(createHttpError(404, 'Settlement not found'));

    if (req.user.role !== 'admin') {
      const groupInfo = await getGroupMemberSet(getId(settlement.group));
      if (!groupInfo || !groupInfo.memberIds.has(req.user.id)) {
        return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
      }
    }

    return sendSuccess(res, 200, settlement, 'Settlement retrieved successfully');
  } catch (err) {
    return next(err);
  }
}

export async function updateSettlement(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    const body = updateSettlementSchema.parse(req.body);
    req.validated = { params, body };

    const existing = await Settlement.findById(params.id).lean();
    if (!existing) return next(createHttpError(404, 'Settlement not found'));

    const groupInfo = await getGroupMemberSet(getId(existing.group));
    const canEdit =
      req.user.role === 'admin' ||
      getId(groupInfo.group.owner) === req.user.id ||
      getId(existing.fromUser) === req.user.id ||
      getId(existing.toUser) === req.user.id;
    if (!canEdit) {
      return next(
        createHttpError(403, 'Forbidden: only admin, group owner, or involved users can update this settlement')
      );
    }

    const nextFrom = body.fromUser ?? getId(existing.fromUser);
    const nextTo = body.toUser ?? getId(existing.toUser);
    if (nextFrom === nextTo) {
      return next(createHttpError(400, 'fromUser and toUser must be different'));
    }
    if (!groupInfo.memberIds.has(nextFrom) || !groupInfo.memberIds.has(nextTo)) {
      return next(createHttpError(400, 'Both fromUser and toUser must be members of the group'));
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

    await Settlement.findByIdAndUpdate(params.id, updates, {
      returnDocument: 'after',
      runValidators: true,
    });

    const data = await getPopulatedSettlement(params.id);
    return sendSuccess(res, 200, data, 'Settlement updated successfully');
  } catch (err) {
    return next(err);
  }
}

export async function deleteSettlement(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const existing = await Settlement.findById(params.id).select('group').lean();
    if (!existing) return next(createHttpError(404, 'Settlement not found'));

    const group = await Group.findById(existing.group).select('owner').lean();
    if (req.user.role !== 'admin' && getId(group?.owner) !== req.user.id) {
      return next(createHttpError(403, 'Forbidden: only admin or group owner can delete settlements'));
    }

    await Settlement.deleteOne({ _id: params.id });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}
