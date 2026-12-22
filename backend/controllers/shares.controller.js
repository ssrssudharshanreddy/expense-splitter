import { z } from 'zod';
import Expense from '../models/Expense.js';
import ExpenseShare from '../models/ExpenseShare.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';
import { SAFE_USER_FIELDS } from '../utils/constants.js';
import { createHttpError, getId, isValidObjectId, sendSuccess } from '../utils/http.js';
import { fromPaise, toPaise, validateCustomShares } from '../utils/money.js';

const objectIdSchema = z.string().refine(isValidObjectId, 'Invalid ObjectId');
const expenseParamSchema = z.object({ expenseId: objectIdSchema });
const groupParamSchema = z.object({ groupId: objectIdSchema });
const shareParamSchema = z.object({ id: objectIdSchema });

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
    .transform((v) => v === true || v === 1),
});

async function getActiveGroupMemberSet(groupId) {
  const group = await Group.findById(groupId).select('_id owner name').lean();
  if (!group) return null;
  const memberships = await Membership.find({ group: groupId, status: 'active' })
    .select('user')
    .lean();
  const memberIds = new Set(memberships.map((m) => getId(m.user)));
  memberIds.add(getId(group.owner));
  return { group, memberIds };
}

function buildSuggestedSettlements(balances) {
  const debtors = balances
    .filter((b) => toPaise(b.net_balance) < 0)
    .map((b) => ({ user: b.user_id, name: b.name, remaining: Math.abs(toPaise(b.net_balance)) }))
    .sort((a, b) => b.remaining - a.remaining);

  const creditors = balances
    .filter((b) => toPaise(b.net_balance) > 0)
    .map((b) => ({ user: b.user_id, name: b.name, remaining: toPaise(b.net_balance) }))
    .sort((a, b) => b.remaining - a.remaining);

  const suggestions = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const transfer = Math.min(debtors[i].remaining, creditors[j].remaining);
    if (transfer > 0) {
      suggestions.push({
        from_user_id: debtors[i].user,
        from_user_name: debtors[i].name,
        to_user_id: creditors[j].user,
        to_user_name: creditors[j].name,
        amount: fromPaise(transfer),
      });
    }
    debtors[i].remaining -= transfer;
    creditors[j].remaining -= transfer;
    if (debtors[i].remaining === 0) i += 1;
    if (creditors[j].remaining === 0) j += 1;
  }
  return suggestions;
}

export async function getExpenseShares(req, res, next) {
  try {
    const params = expenseParamSchema.parse(req.params);
    req.validated = { params };

    const shares = await ExpenseShare.find({ expense: params.expenseId })
      .populate('user', SAFE_USER_FIELDS)
      .sort({ _id: 1 })
      .lean();

    return sendSuccess(
      res,
      200,
      shares.map((s) => ({ ...s, id: getId(s) })),
      'Expense shares retrieved successfully'
    );
  } catch (err) {
    return next(err);
  }
}

export async function replaceExpenseShares(req, res, next) {
  try {
    const params = expenseParamSchema.parse(req.params);
    const body = replaceSharesSchema.parse(req.body);
    req.validated = { params, body };

    const expense = await Expense.findById(params.expenseId)
      .select('_id group createdBy payer amount')
      .lean();
    if (!expense) return next(createHttpError(404, 'Expense not found'));

    const canEdit =
      req.groupMembership?.role === 'group_owner' ||
      getId(expense.createdBy) === req.user.id ||
      getId(expense.payer) === req.user.id;
    if (!canEdit) {
      return next(
        createHttpError(
          403,
          'Forbidden: only group owner, creator, or payer can update shares'
        )
      );
    }

    const groupInfo = await getActiveGroupMemberSet(getId(expense.group));
    const normalized = validateCustomShares(
      toPaise(expense.amount),
      body.shares,
      groupInfo.memberIds
    );

    await ExpenseShare.deleteMany({ expense: params.expenseId });
    await ExpenseShare.insertMany(
      normalized.map((s) => ({
        expense: params.expenseId,
        user: s.user,
        shareAmount: s.shareAmount,
        isSettled: false,
      }))
    );
    await Expense.findByIdAndUpdate(
      params.expenseId,
      { splitType: 'custom' },
      { returnDocument: 'after', runValidators: true }
    );

    const shares = await ExpenseShare.find({ expense: params.expenseId })
      .populate('user', SAFE_USER_FIELDS)
      .sort({ _id: 1 })
      .lean();

    return sendSuccess(
      res,
      200,
      shares.map((s) => ({ ...s, id: getId(s) })),
      'Expense shares updated successfully'
    );
  } catch (err) {
    return next(err);
  }
}

export async function getShareById(req, res, next) {
  try {
    const params = shareParamSchema.parse(req.params);
    req.validated = { params };

    const share = await ExpenseShare.findById(params.id)
      .populate('user', SAFE_USER_FIELDS)
      .populate('expense', 'group payer amount title')
      .lean();
    if (!share) return next(createHttpError(404, 'Expense share not found'));
    if (!share.expense) return next(createHttpError(404, 'Associated expense not found'));

    const groupInfo = await getActiveGroupMemberSet(getId(share.expense.group));
    if (!groupInfo || !groupInfo.memberIds.has(req.user.id)) {
      return next(createHttpError(403, 'Forbidden: active group membership required'));
    }

    return sendSuccess(res, 200, { ...share, id: getId(share) }, 'Expense share retrieved successfully');
  } catch (err) {
    return next(err);
  }
}

export async function updateShareSettled(req, res, next) {
  try {
    const params = shareParamSchema.parse(req.params);
    const body = patchShareSchema.parse(req.body);
    req.validated = { params, body };

    const share = await ExpenseShare.findById(params.id)
      .populate('expense', 'group payer')
      .lean();
    if (!share) return next(createHttpError(404, 'Expense share not found'));
    if (!share.expense) return next(createHttpError(404, 'Associated expense not found'));

    const membership = await Membership.findOne({
      group: share.expense.group,
      user: req.user.id,
      status: 'active',
    }).lean();

    const isOwner = membership?.role === 'group_owner';
    if (!membership) {
      return next(createHttpError(403, 'Forbidden: active group membership required'));
    }

    const canToggle =
      isOwner ||
      getId(share.expense.payer) === req.user.id ||
      getId(share.user) === req.user.id;
    if (!canToggle) {
      return next(
        createHttpError(
          403,
          'Forbidden: only group owner, payer, or share owner can update settled status'
        )
      );
    }

    const updated = await ExpenseShare.findByIdAndUpdate(
      params.id,
      { isSettled: body.isSettled },
      { returnDocument: 'after', runValidators: true }
    )
      .populate('user', SAFE_USER_FIELDS)
      .populate('expense', 'group payer amount title')
      .lean();

    return sendSuccess(
      res,
      200,
      { ...updated, id: getId(updated) },
      'Share settlement status updated successfully'
    );
  } catch (err) {
    return next(err);
  }
}

// JOIN 2: aggregate balances strictly across ACTIVE memberships
export async function getGroupBalances(req, res, next) {
  try {
    const params = groupParamSchema.parse(req.params);
    req.validated = { params };

    const group = await Group.findById(params.groupId).select('_id name owner').lean();
    if (!group) return next(createHttpError(404, 'Group not found'));

    const [memberships, expenses, settlements] = await Promise.all([
      Membership.find({ group: params.groupId, status: 'active' })
        .populate('user', SAFE_USER_FIELDS)
        .lean(),
      Expense.find({ group: params.groupId }).select('_id payer amount').lean(),
      Settlement.find({ group: params.groupId }).select('fromUser toUser amount').lean(),
    ]);

    const shares = await ExpenseShare.find({ expense: { $in: expenses.map((e) => e._id) } })
      .select('user shareAmount')
      .lean();

    const paidPaise = new Map();
    const owedPaise = new Map();
    const sentPaise = new Map();
    const recvPaise = new Map();
    const add = (map, key, val) => map.set(key, (map.get(key) ?? 0) + val);

    for (const exp of expenses) add(paidPaise, getId(exp.payer), toPaise(exp.amount));
    for (const sh of shares) add(owedPaise, getId(sh.user), toPaise(sh.shareAmount));
    for (const s of settlements) {
      const p = toPaise(s.amount);
      add(sentPaise, getId(s.fromUser), p);
      add(recvPaise, getId(s.toUser), p);
    }

    const balances = memberships
      .filter((m) => m.user)
      .map((m) => {
        const uid = getId(m.user);
        const totalPaid = paidPaise.get(uid) ?? 0;
        const totalOwed = owedPaise.get(uid) ?? 0;
        const sent = sentPaise.get(uid) ?? 0;
        const recv = recvPaise.get(uid) ?? 0;
        return {
          user_id: uid,
          name: m.user.name,
          email: m.user.email,
          member_role: m.role,
          total_paid: fromPaise(totalPaid),
          total_owed: fromPaise(totalOwed),
          settlements_sent: fromPaise(sent),
          settlements_received: fromPaise(recv),
          net_balance: fromPaise(totalPaid - totalOwed + sent - recv),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    return sendSuccess(
      res,
      200,
      {
        group_id: getId(group),
        group_name: group.name,
        balances,
        suggested_settlements: buildSuggestedSettlements(balances),
      },
      'Group balances calculated successfully'
    );
  } catch (err) {
    return next(err);
  }
}
