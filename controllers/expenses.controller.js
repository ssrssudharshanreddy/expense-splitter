import { z } from 'zod';
import Expense from '../models/Expense.js';
import ExpenseShare from '../models/ExpenseShare.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import { CATEGORIES, SAFE_USER_FIELDS, SPLIT_TYPES } from '../utils/constants.js';
import {
  createHttpError,
  escapeRegex,
  getId,
  isValidIsoDate,
  isValidObjectId,
  parseDateBound,
  sendSuccess,
} from '../utils/http.js';
import { fromPaise, splitEqually, toPaise, validateCustomShares } from '../utils/money.js';

const objectIdSchema = z.string().refine(isValidObjectId, 'Invalid ObjectId');
const isoDateSchema = z.string().refine(isValidIsoDate, 'Date must be a valid YYYY-MM-DD');
const idParamSchema = z.object({ id: objectIdSchema });

const shareInputSchema = z.object({
  user: objectIdSchema,
  shareAmount: z.coerce.number().min(0, 'shareAmount cannot be negative'),
});

const createExpenseSchema = z.object({
  group: objectIdSchema,
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().min(1, 'Description is required').max(500),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  category: z.enum(CATEGORIES),
  splitType: z.enum(SPLIT_TYPES).default('equal'),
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
    splitType: z.enum(SPLIT_TYPES).optional(),
    expenseDate: isoDateSchema.optional(),
    payer: objectIdSchema.optional(),
    participants: z.array(objectIdSchema).min(1).optional(),
    shares: z.array(shareInputSchema).min(1).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update' });

const listQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  group: objectIdSchema.optional(),
  category: z.enum(CATEGORIES).optional(),
  payer: objectIdSchema.optional(),
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  sortBy: z.enum(['amount', 'date']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

async function getGroupMemberSet(groupId) {
  const group = await Group.findById(groupId).select('_id owner').lean();
  if (!group) return null;
  const memberships = await Membership.find({ group: groupId }).select('user').lean();
  const memberIds = new Set(memberships.map((m) => getId(m.user)));
  memberIds.add(getId(group.owner));
  return { group, memberIds };
}

async function getExpenseDetail(expenseId) {
  const expense = await Expense.findById(expenseId)
    .populate('group', 'name')
    .populate('payer', SAFE_USER_FIELDS)
    .populate('createdBy', SAFE_USER_FIELDS)
    .lean();
  if (!expense) return null;

  const shares = await ExpenseShare.find({ expense: expenseId })
    .populate('user', SAFE_USER_FIELDS)
    .sort({ _id: 1 })
    .lean();

  return {
    ...expense,
    id: getId(expense),
    shares: shares.map((s) => ({ ...s, id: getId(s) })),
  };
}

export async function createExpense(req, res, next) {
  try {
    const body = createExpenseSchema.parse(req.body);
    req.validated = { body };

    const groupInfo = await getGroupMemberSet(body.group);
    if (!groupInfo) return next(createHttpError(404, 'Group not found'));

    const { memberIds } = groupInfo;
    if (req.user.role !== 'admin' && !memberIds.has(req.user.id)) {
      return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
    }

    const payerId = body.payer ?? req.user.id;
    if (!memberIds.has(payerId)) {
      return next(createHttpError(400, 'payer must be a member of the group'));
    }

    const amountPaise = toPaise(body.amount);
    if (amountPaise <= 0) {
      return next(createHttpError(400, 'Amount must be at least 0.01'));
    }

    let resolvedShares;
    if (body.splitType === 'equal') {
      const participants = body.participants ? [...new Set(body.participants)] : [...memberIds];
      for (const uid of participants) {
        if (!memberIds.has(uid)) {
          return next(createHttpError(400, `Participant ${uid} is not a member of this group`));
        }
      }
      resolvedShares = splitEqually(amountPaise, participants);
    } else {
      resolvedShares = validateCustomShares(amountPaise, body.shares, memberIds);
    }

    const expense = await Expense.create({
      group: body.group,
      payer: payerId,
      createdBy: req.user.id,
      title: body.title || body.description.slice(0, 80),
      description: body.description,
      amount: fromPaise(amountPaise),
      category: body.category,
      splitType: body.splitType,
      source: 'manual',
      expenseDate: parseDateBound(body.expenseDate),
    });

    await ExpenseShare.insertMany(
      resolvedShares.map((s) => ({
        expense: expense._id,
        user: s.user,
        shareAmount: s.shareAmount,
        isSettled: false,
      }))
    );

    const created = await getExpenseDetail(expense._id);
    return sendSuccess(res, 201, created, 'Expense created successfully');
  } catch (err) {
    return next(err);
  }
}

export async function listExpenses(req, res, next) {
  try {
    const query = listQuerySchema.parse(req.query);
    req.validated = { query };

    if (query.startDate && query.endDate && query.startDate > query.endDate) {
      return next(createHttpError(400, 'startDate cannot be after endDate'));
    }

    const filter = {};
    if (req.user.role === 'admin') {
      if (query.group) filter.group = query.group;
    } else if (query.group) {
      const groupInfo = await getGroupMemberSet(query.group);
      if (!groupInfo) return next(createHttpError(404, 'Group not found'));
      if (!groupInfo.memberIds.has(req.user.id)) {
        return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
      }
      filter.group = query.group;
    } else {
      const [ownedIds, joinedIds] = await Promise.all([
        Group.find({ owner: req.user.id }).distinct('_id'),
        Membership.find({ user: req.user.id }).distinct('group'),
      ]);
      filter.group = { $in: [...new Set([...ownedIds, ...joinedIds].map(String))] };
    }

    if (query.category) filter.category = query.category;
    if (query.payer) filter.payer = query.payer;
    if (query.startDate || query.endDate) {
      filter.expenseDate = {};
      if (query.startDate) filter.expenseDate.$gte = parseDateBound(query.startDate);
      if (query.endDate) filter.expenseDate.$lte = parseDateBound(query.endDate, { endOfDay: true });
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
        .populate('payer', SAFE_USER_FIELDS)
        .sort({ [sortField]: sortDir, _id: sortDir })
        .skip(skip)
        .limit(query.limit)
        .lean(),
    ]);

    return sendSuccess(
      res,
      200,
      {
        items: items.map((item) => ({ ...item, id: getId(item) })),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit) || 0,
        },
      },
      'Expenses retrieved successfully'
    );
  } catch (err) {
    return next(err);
  }
}

export async function getExpenseById(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const expense = await getExpenseDetail(params.id);
    if (!expense) return next(createHttpError(404, 'Expense not found'));

    if (req.user.role !== 'admin') {
      const groupInfo = await getGroupMemberSet(getId(expense.group));
      if (!groupInfo || !groupInfo.memberIds.has(req.user.id)) {
        return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
      }
    }

    return sendSuccess(res, 200, expense, 'Expense retrieved successfully');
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
    if (!existing) return next(createHttpError(404, 'Expense not found'));

    const groupInfo = await getGroupMemberSet(getId(existing.group));
    const canEdit =
      req.user.role === 'admin' ||
      getId(groupInfo.group.owner) === req.user.id ||
      getId(existing.createdBy) === req.user.id;
    if (!canEdit) {
      return next(
        createHttpError(403, 'Forbidden: only admin, group owner, or creator can update this expense')
      );
    }

    const nextPayer = body.payer ?? getId(existing.payer);
    if (!groupInfo.memberIds.has(nextPayer)) {
      return next(createHttpError(400, 'payer must be a member of the group'));
    }

    const amountPaise = body.amount !== undefined ? toPaise(body.amount) : toPaise(existing.amount);
    if (amountPaise <= 0) {
      return next(createHttpError(400, 'Amount must be at least 0.01'));
    }

    const nextSplitType = body.splitType ?? existing.splitType;
    const recalcShares =
      body.amount !== undefined ||
      body.splitType !== undefined ||
      body.participants !== undefined ||
      body.shares !== undefined;

    let nextShares = null;
    if (recalcShares) {
      if (nextSplitType === 'equal') {
        let participants = body.participants;
        if (!participants) {
          const oldShares = await ExpenseShare.find({ expense: params.id }).select('user').lean();
          participants = oldShares.length > 0 ? oldShares.map((s) => getId(s.user)) : [...groupInfo.memberIds];
        }
        for (const uid of participants) {
          if (!groupInfo.memberIds.has(uid)) {
            return next(createHttpError(400, `Participant ${uid} is not a member of this group`));
          }
        }
        nextShares = splitEqually(amountPaise, participants);
      } else {
        const candidates =
          body.shares ??
          (await ExpenseShare.find({ expense: params.id }).select('user shareAmount').lean());
        nextShares = validateCustomShares(amountPaise, candidates, groupInfo.memberIds);
      }
    }

    const updates = {
      payer: nextPayer,
      title: body.title ?? (body.description !== undefined ? body.description.slice(0, 80) : existing.title),
      description: body.description ?? existing.description,
      amount: fromPaise(amountPaise),
      category: body.category ?? existing.category,
      splitType: nextSplitType,
      expenseDate: body.expenseDate ? parseDateBound(body.expenseDate) : existing.expenseDate,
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

    const updated = await getExpenseDetail(params.id);
    return sendSuccess(res, 200, updated, 'Expense updated successfully');
  } catch (err) {
    return next(err);
  }
}

export async function deleteExpense(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const existing = await Expense.findById(params.id).select('group createdBy').lean();
    if (!existing) return next(createHttpError(404, 'Expense not found'));

    const group = await Group.findById(existing.group).select('owner').lean();
    const canDelete =
      req.user.role === 'admin' ||
      getId(group?.owner) === req.user.id ||
      getId(existing.createdBy) === req.user.id;
    if (!canDelete) {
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
