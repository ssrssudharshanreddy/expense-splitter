import { z } from 'zod';
import Expense from '../models/Expense.js';
import ExpenseShare from '../models/ExpenseShare.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';
import User from '../models/User.js';
import { SAFE_USER_FIELDS } from '../utils/constants.js';
import { createHttpError, getId, isValidObjectId, sendSuccess } from '../utils/http.js';

const objectIdSchema = z.string().refine(isValidObjectId, 'Invalid ObjectId');
const idParamSchema = z.object({ id: objectIdSchema });

const createGroupSchema = z.object({
  name: z.string().trim().min(2, 'Group name must be at least 2 characters').max(100),
  description: z.string().trim().max(500).optional(),
  owner: objectIdSchema.optional(),
});

const updateGroupSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(500).optional(),
  })
  .refine((d) => d.name !== undefined || d.description !== undefined, {
    message: 'Provide at least one field to update (name or description)',
  });

export async function createGroup(req, res, next) {
  try {
    const body = createGroupSchema.parse(req.body);
    req.validated = { body };

    const ownerId =
      req.user.role === 'admin' && body.owner !== undefined ? body.owner : req.user.id;

    if (req.user.role === 'admin' && body.owner !== undefined) {
      const ownerExists = await User.exists({ _id: ownerId });
      if (!ownerExists) {
        return next(createHttpError(404, 'Specified owner user not found'));
      }
    }

    const group = await Group.create({
      name: body.name,
      description: body.description ?? '',
      owner: ownerId,
    });

    await Membership.create({
      group: group._id,
      user: ownerId,
      memberRole: 'group_owner',
    });

    const populated = await Group.findById(group._id)
      .populate('owner', SAFE_USER_FIELDS)
      .lean();

    return sendSuccess(
      res,
      201,
      { ...populated, id: getId(populated), memberCount: 1 },
      'Group created successfully'
    );
  } catch (err) {
    return next(err);
  }
}

export async function listGroups(req, res, next) {
  try {
    let groups;
    if (req.user.role === 'admin') {
      groups = await Group.find()
        .populate('owner', SAFE_USER_FIELDS)
        .sort({ createdAt: -1 })
        .lean();
    } else {
      const joinedIds = await Membership.find({ user: req.user.id }).distinct('group');
      groups = await Group.find({
        $or: [{ owner: req.user.id }, { _id: { $in: joinedIds } }],
      })
        .populate('owner', SAFE_USER_FIELDS)
        .sort({ createdAt: -1 })
        .lean();
    }

    const counts = await Membership.aggregate([
      { $match: { group: { $in: groups.map((g) => g._id) } } },
      { $group: { _id: '$group', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));

    const data = groups.map((g) => ({
      ...g,
      id: getId(g),
      memberCount: countMap.get(getId(g)) ?? 0,
    }));

    return sendSuccess(res, 200, data, 'Groups retrieved successfully');
  } catch (err) {
    return next(err);
  }
}

export async function getGroupById(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const group = await Group.findById(params.id)
      .populate('owner', SAFE_USER_FIELDS)
      .lean();
    if (!group) {
      return next(createHttpError(404, 'Group not found'));
    }

    const memberCount = await Membership.countDocuments({ group: group._id });
    return sendSuccess(
      res,
      200,
      { ...group, id: getId(group), memberCount },
      'Group retrieved successfully'
    );
  } catch (err) {
    return next(err);
  }
}

export async function updateGroup(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    const body = updateGroupSchema.parse(req.body);
    req.validated = { params, body };

    const updates = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.description !== undefined) updates.description = body.description;

    const updated = await Group.findByIdAndUpdate(params.id, updates, {
      returnDocument: 'after',
      runValidators: true,
    })
      .populate('owner', SAFE_USER_FIELDS)
      .lean();

    if (!updated) {
      return next(createHttpError(404, 'Group not found'));
    }

    const memberCount = await Membership.countDocuments({ group: updated._id });
    return sendSuccess(
      res,
      200,
      { ...updated, id: getId(updated), memberCount },
      'Group updated successfully'
    );
  } catch (err) {
    return next(err);
  }
}

export async function deleteGroup(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const exists = await Group.exists({ _id: params.id });
    if (!exists) {
      return next(createHttpError(404, 'Group not found'));
    }

    const expenseIds = await Expense.find({ group: params.id }).distinct('_id');
    await Promise.all([
      ExpenseShare.deleteMany({ expense: { $in: expenseIds } }),
      Expense.deleteMany({ group: params.id }),
      Settlement.deleteMany({ group: params.id }),
      Membership.deleteMany({ group: params.id }),
      Group.deleteOne({ _id: params.id }),
    ]);

    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}
