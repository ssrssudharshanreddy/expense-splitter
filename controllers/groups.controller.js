import mongoose from 'mongoose';
import { z } from 'zod';
import Expense from '../models/Expense.js';
import ExpenseShare from '../models/ExpenseShare.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';
import User from '../models/User.js';

const objectIdSchema = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v), 'Invalid ObjectId');

const createGroupSchema = z.object({
  name: z
    .string({ required_error: 'Group name is required' })
    .trim()
    .min(2, 'Group name must be at least 2 characters')
    .max(100, 'Group name must be at most 100 characters'),
  description: z.string().trim().max(500).nullable().optional(),
  owner: objectIdSchema.optional(),
});

const updateGroupSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: 'Provide at least one field to update (name or description)',
  });

const idParamSchema = z.object({ id: objectIdSchema });

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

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
      description: body.description ?? null,
      owner: ownerId,
    });

    await Membership.create({
      group: group._id,
      user: ownerId,
      memberRole: 'group_owner',
    });

    const populated = await Group.findById(group._id)
      .populate('owner', 'name email role')
      .lean();

    return res.status(201).json({
      success: true,
      data: { ...populated, id: String(populated._id), memberCount: 1 },
      message: 'Group created successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function listGroups(req, res, next) {
  try {
    let groups;
    if (req.user.role === 'admin') {
      groups = await Group.find()
        .populate('owner', 'name email role')
        .sort({ createdAt: -1 })
        .lean();
    } else {
      const memberGroupIds = await Membership.find({ user: req.user.id }).distinct('group');
      groups = await Group.find({
        $or: [{ owner: req.user.id }, { _id: { $in: memberGroupIds } }],
      })
        .populate('owner', 'name email role')
        .sort({ createdAt: -1 })
        .lean();
    }

    const groupIds = groups.map((g) => g._id);
    const counts = await Membership.aggregate([
      { $match: { group: { $in: groupIds } } },
      { $group: { _id: '$group', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));

    const data = groups.map((g) => ({
      ...g,
      id: String(g._id),
      memberCount: countMap.get(String(g._id)) ?? 0,
    }));

    return res.status(200).json({
      success: true,
      data,
      message: 'Groups retrieved successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function getGroupById(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const group = await Group.findById(params.id)
      .populate('owner', 'name email role')
      .lean();

    if (!group) {
      return next(createHttpError(404, 'Group not found'));
    }

    const memberCount = await Membership.countDocuments({ group: group._id });

    return res.status(200).json({
      success: true,
      data: { ...group, id: String(group._id), memberCount },
      message: 'Group retrieved successfully',
    });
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
      .populate('owner', 'name email role')
      .lean();

    if (!updated) {
      return next(createHttpError(404, 'Group not found'));
    }

    const memberCount = await Membership.countDocuments({ group: updated._id });

    return res.status(200).json({
      success: true,
      data: { ...updated, id: String(updated._id), memberCount },
      message: 'Group updated successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteGroup(req, res, next) {
  try {
    const params = idParamSchema.parse(req.params);
    req.validated = { params };

    const group = await Group.findById(params.id).select('_id').lean();
    if (!group) {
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
