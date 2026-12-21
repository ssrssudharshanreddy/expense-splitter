import mongoose from 'mongoose';
import { z } from 'zod';
import Expense from '../models/Expense.js';
import ExpenseShare from '../models/ExpenseShare.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';

const CATEGORIES = [
  'Food',
  'Transport',
  'Utilities',
  'Rent',
  'Entertainment',
  'Shopping',
  'Other',
];

const objectIdSchema = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v), 'Invalid ObjectId');

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
  .refine((val) => {
    const [y, m, d] = val.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  }, 'Invalid calendar date');

const shareInputSchema = z.object({
  user: objectIdSchema,
  shareAmount: z.coerce.number().min(0, 'shareAmount cannot be negative'),
});

const createExpenseSchema = z.object({
  group: objectIdSchema,
  title: z.string().trim().min(1).max(120).optional(),
  description: z
    .string({ required_error: 'Description is required' })
    .trim()
    .min(1, 'Description is required')
    .max(500, 'Description must be at most 500 characters'),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  category: z.enum(CATEGORIES),
  splitType: z.enum(['equal', 'custom']).default('equal'),
  expenseDate: isoDateSchema,
  payer: objectIdSchema.optional(),
  participants: z.array(objectIdSchema).min(1).optional(),
  shares: z.array(shareInputSchema).min(1).optional(),
});

const updateExpenseSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().min(1).max(500).optional(),
    amount: z.coerce.number().positive('Amount must be greater than 0').optional(),
    category: z.enum(CATEGORIES).optional(),
    splitType: z.enum(['equal', 'custom']).optional(),
    expenseDate: isoDateSchema.optional(),
    payer: objectIdSchema.optional(),
    participants: z.array(objectIdSchema).min(1).optional(),
    shares: z.array(shareInputSchema).min(1).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
  });

const listExpensesQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  group: objectIdSchema.optional(),
  category: z.enum(CATEGORIES).optional(),
  payer: objectIdSchema.optional(),
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  sortBy: z.enum(['amount', 'date']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const idParamSchema = z.object({ id: objectIdSchema });

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function getGroupMemberIdSet(groupId) {
  const group = await Group.findById(groupId).select('_id owner').lean();
  if (!group) return null;

  const memberships = await Membership.find({ group: groupId }).select('user').lean();
  const memberIds = new Set(memberships.map((m) => String(m.user)));
  memberIds.add(String(group.owner));
  return { group, memberIds };
}

function computeEqualSharesInPaise(amount, participantIds) {
  const uniqueIds = [...new Set(participantIds.map(String))];
  const totalPaise = Math.round(amount * 100);
  const basePaise = Math.floor(totalPaise / uniqueIds.length);
  let remainder = totalPaise - basePaise * uniqueIds.length;

  return uniqueIds.map((userId) => {
    const paise = basePaise + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    return { user: userId, shareAmount: paise / 100 };
  });
}

function validateAndNormalizeCustomShares(amount, shares, memberIds) {
  if (!shares || shares.length === 0) {
    throw createHttpError(400, 'shares array is required for custom split');
  }

  const seen = new Set();
  let sumPaise = 0;
  const normalized = [];

  for (const item of shares) {
    const uid = String(item.user);
    if (seen.has(uid)) {
      throw createHttpError(400, `Duplicate user ${uid} in shares`);
    }
    if (!memberIds.has(uid)) {
      throw createHttpError(400, `User ${uid} is not a member of this group`);
    }
    seen.add(uid);
    const paise = Math.round(item.shareAmount * 100);
    sumPaise += paise;
    normalized.push({ user: uid, shareAmount: paise / 100 });
  }

  const amountPaise = Math.round(amount * 100);
  if (Math.abs(sumPaise - amountPaise) !== 0) {
    throw createHttpError(
      400,
      `Sum of shareAmount (${(sumPaise / 100).toFixed(2)}) must equal expense amount (${(amountPaise / 100).toFixed(2)})`
    );
  }

  return normalized;
}

async function getExpenseWithDetails(expenseId) {
  const expense = await Expense.findById(expenseId)
    .populate('group', 'name')
    .populate('payer', 'name email role')
    .populate('createdBy', 'name email role')
    .lean();

  if (!expense) return null;

  const shares = await ExpenseShare.find({ expense: expenseId })
    .populate('user', 'name email role')
    .sort({ _id: 1 })
    .lean();

  return {
    ...expense,
    id: String(expense._id),
    shares: shares.map((s) => ({ ...s, id: String(s._id) })),
  };
}

export async function createExpense(req, res, next) {
  try {
    const body = createExpenseSchema.parse(req.body);
    req.validated = { body };

    const groupInfo = await getGroupMemberIdSet(body.group);
    if (!groupInfo) {
      return next(createHttpError(404, 'Group not found'));
    }

    const { memberIds } = groupInfo;
    if (req.user.role !== 'admin' && !memberIds.has(req.user.id)) {
      return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
    }

    const payerId = body.payer ?? req.user.id;
    if (!memberIds.has(payerId)) {
      return next(createHttpError(400, 'payer must be a member of the group'));
    }

    const amountPaise = Math.round(body.amount * 100);
    if (amountPaise <= 0) {
      return next(createHttpError(400, 'Amount must be at least 0.01'));
    }
    const normalizedAmount = amountPaise / 100;

    let resolvedShares;
    if (body.splitType === 'equal') {
      const participants = body.participants ? [...new Set(body.participants)] : [...memberIds];
      for (const uid of participants) {
        if (!memberIds.has(uid)) {
          return next(createHttpError(400, `Participant ${uid} is not a member of this group`));
        }
      }
      resolvedShares = computeEqualSharesInPaise(normalizedAmount, participants);
    } else {
      resolvedShares = validateAndNormalizeCustomShares(
        normalizedAmount,
        body.shares,
        memberIds
      );
    }

    const expense = await Expense.create({
      group: body.group,
      payer: payerId,
      createdBy: req.user.id,
      title: body.title || body.description.slice(0, 80),
      description: body.description,
      amount: normalizedAmount,
      category: body.category,
      splitType: body.splitType,
      source: 'manual',
      expenseDate: new Date(`${body.expenseDate}T00:00:00.000Z`),
    });

    await ExpenseShare.insertMany(
      resolvedShares.map((s) => ({
        expense: expense._id,
        user: s.user,
        shareAmount: s.shareAmount,
        isSettled: false,
      }))
    );

    const created = await getExpenseWithDetails(expense._id);

    return res.status(201).json({
      success: true,
      data: created,
      message: 'Expense created successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function listExpenses(req, res, next) {
  try {
    const query = listExpensesQuerySchema.parse(req.query);
    req.validated = { query };

    if (query.startDate && query.endDate && query.startDate > query.endDate) {
      return next(createHttpError(400, 'startDate cannot be after endDate'));
    }

    const filter = {};

    if (req.user.role === 'admin') {
      if (query.group) {
        filter.group = query.group;
      }
    } else {
      if (query.group) {
        const groupInfo = await getGroupMemberIdSet(query.group);
        if (!groupInfo) {
          return next(createHttpError(404, 'Group not found'));
        }
        if (!groupInfo.memberIds.has(req.user.id)) {
          return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
        }
        filter.group = query.group;
      } else {
        const [ownedIds, joinedIds] = await Promise.all([
          Group.find({ owner: req.user.id }).distinct('_id'),
          Membership.find({ user: req.user.id }).distinct('group'),
        ]);
        const allowedGroupIds = [...new Set([...ownedIds, ...joinedIds].map(String))];
        filter.group = { $in: allowedGroupIds };
      }
    }

    if (query.category) filter.category = query.category;
    if (query.payer) filter.payer = query.payer;

    if (query.startDate || query.endDate) {
      filter.expenseDate = {};
      if (query.startDate) {
        filter.expenseDate.$gte = new Date(`${query.startDate}T00:00:00.000Z`);
      }
      if (query.endDate) {
        filter.expenseDate.$lte = new Date(`${query.endDate}T23:59:59.999Z`);
      }
    }

    if (query.search) {
      const safeRegex = new RegExp(escapeRegex(query.search), 'i');
      filter.$or = [{ description: safeRegex }, { title: safeRegex }];
    }

    const sortField = query.sortBy === 'amount' ? 'amount' : 'expenseDate';
    const sortDir = query.order === 'asc' ? 1 : -1;
    const skip = (query.page - 1) * query.limit;

    const [total, items] = await Promise.all([
      Expense.countDocuments(filter),
      Expense.find(filter)
        .populate('group', 'name')
        .populate('payer', 'name email role')
        .sort({ [sortField]: sortDir, _id: sortDir })
        .skip(skip)
        .limit(query.limit)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        items: items.map((item) => ({ ...item, id: String(item._id) })),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit) || 0,
        },
      },
      message: 'Expenses retrieved successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function getExpenseById(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const expense = await getExpenseWithDetails(params.id);
    if (!expense) {
      return next(createHttpError(404, 'Expense not found'));
    }

    if (req.user.role !== 'admin') {
      const groupId = String(expense.group?._id ?? expense.group);
      const groupInfo = await getGroupMemberIdSet(groupId);
      if (!groupInfo || !groupInfo.memberIds.has(req.user.id)) {
        return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
      }
    }

    return res.status(200).json({
      success: true,
      data: expense,
      message: 'Expense retrieved successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateExpense(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    const body = updateExpenseSchema.parse(req.body);
    req.validated = { params, body };

    const existing = await Expense.findById(params.id).lean();
    if (!existing) {
      return next(createHttpError(404, 'Expense not found'));
    }

    const groupInfo = await getGroupMemberIdSet(String(existing.group));
    const isAdmin = req.user.role === 'admin';
    const isOwner = String(groupInfo.group.owner) === req.user.id;
    const isCreator = String(existing.createdBy) === req.user.id;

    if (!isAdmin && !isOwner && !isCreator) {
      return next(
        createHttpError(403, 'Forbidden: only admin, group owner, or creator can update this expense')
      );
    }

    const nextPayer = body.payer ?? String(existing.payer);
    if (!groupInfo.memberIds.has(nextPayer)) {
      return next(createHttpError(400, 'payer must be a member of the group'));
    }

    const nextAmount =
      body.amount !== undefined ? Math.round(body.amount * 100) / 100 : existing.amount;
    if (Math.round(nextAmount * 100) <= 0) {
      return next(createHttpError(400, 'Amount must be at least 0.01'));
    }

    const nextSplitType = body.splitType ?? existing.splitType;
    const shouldRecalcShares =
      body.amount !== undefined ||
      body.splitType !== undefined ||
      body.participants !== undefined ||
      body.shares !== undefined;

    let nextShares = null;
    if (shouldRecalcShares) {
      if (nextSplitType === 'equal') {
        let participants = body.participants;
        if (!participants) {
          const existingShares = await ExpenseShare.find({ expense: params.id })
            .select('user')
            .lean();
          participants =
            existingShares.length > 0
              ? existingShares.map((s) => String(s.user))
              : [...groupInfo.memberIds];
        }
        for (const uid of participants) {
          if (!groupInfo.memberIds.has(uid)) {
            return next(createHttpError(400, `Participant ${uid} is not a member of this group`));
          }
        }
        nextShares = computeEqualSharesInPaise(nextAmount, participants);
      } else {
        const candidateShares =
          body.shares ??
          (await ExpenseShare.find({ expense: params.id }).select('user shareAmount').lean());
        nextShares = validateAndNormalizeCustomShares(
          nextAmount,
          candidateShares,
          groupInfo.memberIds
        );
      }
    }

    const updates = {
      payer: nextPayer,
      title:
        body.title ??
        (body.description !== undefined ? body.description.slice(0, 80) : existing.title),
      description: body.description ?? existing.description,
      amount: nextAmount,
      category: body.category ?? existing.category,
      splitType: nextSplitType,
      expenseDate: body.expenseDate
        ? new Date(`${body.expenseDate}T00:00:00.000Z`)
        : existing.expenseDate,
    };

    await Expense.findByIdAndUpdate(params.id, updates, {
      returnDocument: 'after',
      runValidators: true,
    });

    if (nextShares) {
      await ExpenseShare.deleteMany({ expense: params.id });
      await ExpenseShare.insertMany(
        nextShares.map((s) => ({
          expense: params.id,
          user: s.user,
          shareAmount: s.shareAmount,
          isSettled: false,
        }))
      );
    }

    const updated = await getExpenseWithDetails(params.id);

    return res.status(200).json({
      success: true,
      data: updated,
      message: 'Expense updated successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteExpense(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const existing = await Expense.findById(params.id)
      .select('group createdBy')
      .lean();
    if (!existing) {
      return next(createHttpError(404, 'Expense not found'));
    }

    const group = await Group.findById(existing.group).select('owner').lean();
    const isAdmin = req.user.role === 'admin';
    const isOwner = String(group?.owner) === req.user.id;
    const isCreator = String(existing.createdBy) === req.user.id;

    if (!isAdmin && !isOwner && !isCreator) {
      return next(
        createHttpError(403, 'Forbidden: only admin, group owner, or creator can delete this expense')
      );
    }

    await Promise.all([
      ExpenseShare.deleteMany({ expense: params.id }),
      Expense.deleteOne({ _id: params.id }),
    ]);

    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}
