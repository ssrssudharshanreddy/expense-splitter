import mongoose from 'mongoose';
import { z } from 'zod';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';

const PAYMENT_METHODS = ['upi', 'cash', 'bank_transfer', 'card', 'other'];

const objectIdSchema = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v), 'Invalid ObjectId');

const idParamSchema = z.object({ id: objectIdSchema });

const createSettlementSchema = z.object({
  group: objectIdSchema,
  fromUser: objectIdSchema,
  toUser: objectIdSchema,
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  paymentMethod: z.enum(PAYMENT_METHODS).default('upi'),
  note: z.string().trim().max(300).nullable().optional(),
  settledAt: z.string().datetime().optional(),
});

const updateSettlementSchema = z
  .object({
    fromUser: objectIdSchema.optional(),
    toUser: objectIdSchema.optional(),
    amount: z.coerce.number().positive('Amount must be greater than 0').optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    note: z.string().trim().max(300).nullable().optional(),
    settledAt: z.string().datetime().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
  });

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function getGroupMemberIdSet(groupId) {
  const group = await Group.findById(groupId).select('_id owner').lean();
  if (!group) return null;

  const memberships = await Membership.find({ group: groupId }).select('user').lean();
  const memberIds = new Set(memberships.map((m) => String(m.user)));
  memberIds.add(String(group.owner));
  return { group, memberIds };
}

async function getPopulatedSettlement(id) {
  const s = await Settlement.findById(id)
    .populate('fromUser', 'name email role')
    .populate('toUser', 'name email role')
    .lean();
  if (!s) return null;
  return { ...s, id: String(s._id) };
}

export async function createSettlement(req, res, next) {
  try {
    const body = createSettlementSchema.parse(req.body);
    req.validated = { body };

    const groupInfo = await getGroupMemberIdSet(body.group);
    if (!groupInfo) {
      return next(createHttpError(404, 'Group not found'));
    }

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

    const normalizedAmount = Math.round(body.amount * 100) / 100;
    if (Math.round(normalizedAmount * 100) <= 0) {
      return next(createHttpError(400, 'Amount must be at least 0.01'));
    }

    const settlement = await Settlement.create({
      group: body.group,
      fromUser: body.fromUser,
      toUser: body.toUser,
      amount: normalizedAmount,
      paymentMethod: body.paymentMethod,
      note: body.note ?? null,
      settledAt: body.settledAt ? new Date(body.settledAt) : new Date(),
    });

    const data = await getPopulatedSettlement(settlement._id);

    return res.status(201).json({
      success: true,
      data,
      message: 'Settlement recorded successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function listGroupSettlements(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const groupExists = await Group.exists({ _id: params.id });
    if (!groupExists) {
      return next(createHttpError(404, 'Group not found'));
    }

    const settlements = await Settlement.find({ group: params.id })
      .populate('fromUser', 'name email role')
      .populate('toUser', 'name email role')
      .sort({ settledAt: -1, _id: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: settlements.map((s) => ({ ...s, id: String(s._id) })),
      message: 'Group settlements retrieved successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function getSettlementById(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const settlement = await getPopulatedSettlement(params.id);
    if (!settlement) {
      return next(createHttpError(404, 'Settlement not found'));
    }

    if (req.user.role !== 'admin') {
      const groupInfo = await getGroupMemberIdSet(String(settlement.group));
      if (!groupInfo || !groupInfo.memberIds.has(req.user.id)) {
        return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
      }
    }

    return res.status(200).json({
      success: true,
      data: settlement,
      message: 'Settlement retrieved successfully',
    });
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
    if (!existing) {
      return next(createHttpError(404, 'Settlement not found'));
    }

    const groupInfo = await getGroupMemberIdSet(String(existing.group));
    const canEdit =
      req.user.role === 'admin' ||
      String(groupInfo.group.owner) === req.user.id ||
      String(existing.fromUser) === req.user.id ||
      String(existing.toUser) === req.user.id;

    if (!canEdit) {
      return next(
        createHttpError(
          403,
          'Forbidden: only admin, group owner, or involved users can update this settlement'
        )
      );
    }

    const nextFrom = body.fromUser ?? String(existing.fromUser);
    const nextTo = body.toUser ?? String(existing.toUser);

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
      const normalizedAmount = Math.round(body.amount * 100) / 100;
      if (Math.round(normalizedAmount * 100) <= 0) {
        return next(createHttpError(400, 'Amount must be at least 0.01'));
      }
      updates.amount = normalizedAmount;
    }

    await Settlement.findByIdAndUpdate(params.id, updates, {
      returnDocument: 'after',
      runValidators: true,
    });

    const data = await getPopulatedSettlement(params.id);

    return res.status(200).json({
      success: true,
      data,
      message: 'Settlement updated successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteSettlement(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const existing = await Settlement.findById(params.id).select('group').lean();
    if (!existing) {
      return next(createHttpError(404, 'Settlement not found'));
    }

    const group = await Group.findById(existing.group).select('owner').lean();
    if (req.user.role !== 'admin' && String(group?.owner) !== req.user.id) {
      return next(
        createHttpError(403, 'Forbidden: only admin or group owner can delete settlements')
      );
    }

    await Settlement.deleteOne({ _id: params.id });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}
