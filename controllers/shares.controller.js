import mongoose from 'mongoose';
import { z } from 'zod';
import Expense from '../models/Expense.js';
import ExpenseShare from '../models/ExpenseShare.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';

const objectIdSchema = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v), 'Invalid ObjectId');

const idParamSchema = z.object({ id: objectIdSchema });

const replaceSharesSchema = z.object({
  shares: z
    .array(
      z.object({
        user: objectIdSchema,
        shareAmount: z.coerce.number().min(0, 'shareAmount cannot be negative'),
      })
    )
    .min(1, 'At least one share is required'),
});

const patchShareSchema = z.object({
  isSettled: z
    .union([z.boolean(), z.literal(0), z.literal(1)])
    .transform((value) => value === true || value === 1),
});

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function getGroupMemberIdSet(groupId) {
  const group = await Group.findById(groupId).select('_id owner name').lean();
  if (!group) return null;

  const memberships = await Membership.find({ group: groupId }).select('user').lean();
  const memberIds = new Set(memberships.map((m) => String(m.user)));
  memberIds.add(String(group.owner));
  return { group, memberIds };
}

function buildSuggestedSettlements(balances) {
  const debtors = balances
    .filter((b) => Math.round(b.net_balance * 100) < 0)
    .map((b) => ({
      user: b.user_id,
      name: b.name,
      remainingPaise: Math.abs(Math.round(b.net_balance * 100)),
    }))
    .sort((a, b) => b.remainingPaise - a.remainingPaise);

  const creditors = balances
    .filter((b) => Math.round(b.net_balance * 100) > 0)
    .map((b) => ({
      user: b.user_id,
      name: b.name,
      remainingPaise: Math.round(b.net_balance * 100),
    }))
    .sort((a, b) => b.remainingPaise - a.remainingPaise);

  const suggestions = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const transferPaise = Math.min(debtor.remainingPaise, creditor.remainingPaise);

    if (transferPaise > 0) {
      suggestions.push({
        from_user_id: debtor.user,
        from_user_name: debtor.name,
        to_user_id: creditor.user,
        to_user_name: creditor.name,
        amount: transferPaise / 100,
      });
    }

    debtor.remainingPaise -= transferPaise;
    creditor.remainingPaise -= transferPaise;

    if (debtor.remainingPaise === 0) i += 1;
    if (creditor.remainingPaise === 0) j += 1;
  }

  return suggestions;
}

export async function getExpenseShares(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const expense = await Expense.findById(params.id).select('_id group').lean();
    if (!expense) {
      return next(createHttpError(404, 'Expense not found'));
    }

    if (req.user.role !== 'admin') {
      const groupInfo = await getGroupMemberIdSet(String(expense.group));
      if (!groupInfo || !groupInfo.memberIds.has(req.user.id)) {
        return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
      }
    }

    const shares = await ExpenseShare.find({ expense: params.id })
      .populate('user', 'name email role')
      .sort({ _id: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: shares.map((s) => ({ ...s, id: String(s._id) })),
      message: 'Expense shares retrieved successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function replaceExpenseShares(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    const body = replaceSharesSchema.parse(req.body);
    req.validated = { params, body };

    const expense = await Expense.findById(params.id)
      .select('_id group createdBy amount')
      .lean();
    if (!expense) {
      return next(createHttpError(404, 'Expense not found'));
    }

    const groupInfo = await getGroupMemberIdSet(String(expense.group));
    const isAdmin = req.user.role === 'admin';
    const isOwner = String(groupInfo.group.owner) === req.user.id;
    const isCreator = String(expense.createdBy) === req.user.id;

    if (!isAdmin && !isOwner && !isCreator) {
      return next(
        createHttpError(403, 'Forbidden: only admin, group owner, or creator can update shares')
      );
    }

    const seen = new Set();
    let sumPaise = 0;
    const normalizedShares = [];

    for (const share of body.shares) {
      if (seen.has(share.user)) {
        return next(createHttpError(400, `Duplicate user ${share.user} in shares`));
      }
      if (!groupInfo.memberIds.has(share.user)) {
        return next(createHttpError(400, `User ${share.user} is not a member of this group`));
      }
      seen.add(share.user);
      const paise = Math.round(share.shareAmount * 100);
      sumPaise += paise;
      normalizedShares.push({
        expense: params.id,
        user: share.user,
        shareAmount: paise / 100,
        isSettled: false,
      });
    }

    const expensePaise = Math.round(expense.amount * 100);
    if (Math.abs(sumPaise - expensePaise) !== 0) {
      return next(
        createHttpError(
          400,
          `Sum of shareAmount (${(sumPaise / 100).toFixed(2)}) must equal expense amount (${(expensePaise / 100).toFixed(2)})`
        )
      );
    }

    await ExpenseShare.deleteMany({ expense: params.id });
    await ExpenseShare.insertMany(normalizedShares);
    await Expense.findByIdAndUpdate(
      params.id,
      { splitType: 'custom' },
      { runValidators: true }
    );

    const shares = await ExpenseShare.find({ expense: params.id })
      .populate('user', 'name email role')
      .sort({ _id: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: shares.map((s) => ({ ...s, id: String(s._id) })),
      message: 'Expense shares updated successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function getShareById(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const share = await ExpenseShare.findById(params.id)
      .populate('user', 'name email role')
      .populate('expense', 'group payer amount title')
      .lean();

    if (!share) {
      return next(createHttpError(404, 'Expense share not found'));
    }

    if (req.user.role !== 'admin') {
      const groupId = String(share.expense.group);
      const groupInfo = await getGroupMemberIdSet(groupId);
      if (!groupInfo || !groupInfo.memberIds.has(req.user.id)) {
        return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
      }
    }

    return res.status(200).json({
      success: true,
      data: { ...share, id: String(share._id) },
      message: 'Expense share retrieved successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateShareSettled(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    const body = patchShareSchema.parse(req.body);
    req.validated = { params, body };

    const share = await ExpenseShare.findById(params.id)
      .populate('expense', 'group payer')
      .lean();

    if (!share) {
      return next(createHttpError(404, 'Expense share not found'));
    }

    const group = await Group.findById(share.expense.group).select('owner').lean();
    const canToggle =
      req.user.role === 'admin' ||
      String(group?.owner) === req.user.id ||
      String(share.expense.payer) === req.user.id ||
      String(share.user) === req.user.id;

    if (!canToggle) {
      return next(
        createHttpError(
          403,
          'Forbidden: only admin, group owner, payer, or share owner can update settled status'
        )
      );
    }

    const updated = await ExpenseShare.findByIdAndUpdate(
      params.id,
      { isSettled: body.isSettled },
      { returnDocument: 'after', runValidators: true }
    )
      .populate('user', 'name email role')
      .populate('expense', 'group payer amount title')
      .lean();

    return res.status(200).json({
      success: true,
      data: { ...updated, id: String(updated._id) },
      message: 'Share settlement status updated successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function getGroupBalances(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const group = await Group.findById(params.id).select('_id name owner').lean();
    if (!group) {
      return next(createHttpError(404, 'Group not found'));
    }

    const [memberships, expenses, settlements] = await Promise.all([
      Membership.find({ group: params.id }).populate('user', 'name email role').lean(),
      Expense.find({ group: params.id }).select('_id payer amount').lean(),
      Settlement.find({ group: params.id }).select('fromUser toUser amount').lean(),
    ]);

    const expenseIds = expenses.map((e) => e._id);
    const shares = await ExpenseShare.find({ expense: { $in: expenseIds } })
      .select('user shareAmount')
      .lean();

    // Compute all totals in integer paise to prevent floating-point drift
    const paidPaise = new Map();
    const owedPaise = new Map();
    const sentPaise = new Map();
    const recvPaise = new Map();

    const add = (map, key, val) => {
      map.set(key, (map.get(key) ?? 0) + val);
    };

    for (const exp of expenses) {
      add(paidPaise, String(exp.payer), Math.round(exp.amount * 100));
    }
    for (const share of shares) {
      add(owedPaise, String(share.user), Math.round(share.shareAmount * 100));
    }
    for (const s of settlements) {
      const p = Math.round(s.amount * 100);
      add(sentPaise, String(s.fromUser), p);
      add(recvPaise, String(s.toUser), p);
    }

    const balances = memberships
      .filter((m) => m.user)
      .map((m) => {
        const uid = String(m.user._id);
        const totalPaid = paidPaise.get(uid) ?? 0;
        const totalOwed = owedPaise.get(uid) ?? 0;
        const sent = sentPaise.get(uid) ?? 0;
        const recv = recvPaise.get(uid) ?? 0;
        const net = totalPaid - totalOwed + sent - recv;

        return {
          user_id: uid,
          name: m.user.name,
          email: m.user.email,
          member_role: m.memberRole,
          total_paid: totalPaid / 100,
          total_owed: totalOwed / 100,
          settlements_sent: sent / 100,
          settlements_received: recv / 100,
          net_balance: net / 100,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const suggestedSettlements = buildSuggestedSettlements(balances);

    return res.status(200).json({
      success: true,
      data: {
        group_id: String(group._id),
        group_name: group.name,
        balances,
        suggested_settlements: suggestedSettlements,
      },
      message: 'Group balances calculated successfully',
    });
  } catch (err) {
    return next(err);
  }
}
