import mongoose from 'mongoose';
import { z } from 'zod';
import Expense from '../models/Expense.js';
import ExpenseShare from '../models/ExpenseShare.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';
import { SAFE_USER_FIELDS } from '../utils/constants.js';
import { createHttpError, getId, isValidObjectId, sendSuccess } from '../utils/http.js';

const objectIdSchema = z.string().refine(isValidObjectId, 'Invalid ObjectId');
const groupParamSchema = z.object({ groupId: objectIdSchema });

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

const transferOwnershipSchema = z.object({
  newOwnerId: objectIdSchema,
});

function isReplicaSetTopology() {
  try {
    const type = mongoose.connection.getClient()?.topology?.description?.type || '';
    return type.includes('ReplicaSet') || type === 'Sharded';
  } catch {
    return false;
  }
}

export async function createGroup(req, res, next) {
  try {
    const body = createGroupSchema.parse(req.body);
    req.validated = { body };

    // Privacy-first: creator is always the sole initial owner (no admin override)
    const ownerId = req.user.id;

    const group = await Group.create({
      name: body.name,
      description: body.description ?? '',
      owner: ownerId,
    });

    await Membership.create({
      group: group._id,
      user: ownerId,
      role: 'group_owner',
      status: 'active',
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
    // Privacy-first: every user (including admin) only sees groups they actively belong to
    const activeGroupIds = await Membership.find({
      user: req.user.id,
      status: 'active',
    }).distinct('group');

    const groups = await Group.find({ _id: { $in: activeGroupIds } })
      .populate('owner', SAFE_USER_FIELDS)
      .sort({ createdAt: -1 })
      .lean();

    const counts = await Membership.aggregate([
      { $match: { group: { $in: groups.map((g) => g._id) }, status: 'active' } },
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
    const params = groupParamSchema.parse(req.params);
    req.validated = { params };

    const group = await Group.findById(params.groupId)
      .populate('owner', SAFE_USER_FIELDS)
      .lean();
    if (!group) {
      return next(createHttpError(404, 'Group not found'));
    }

    const memberCount = await Membership.countDocuments({
      group: group._id,
      status: 'active',
    });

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
    const params = groupParamSchema.parse(req.params);
    const body = updateGroupSchema.parse(req.body);
    req.validated = { params, body };

    const updates = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.description !== undefined) updates.description = body.description;

    const updated = await Group.findByIdAndUpdate(params.groupId, updates, {
      returnDocument: 'after',
      runValidators: true,
    })
      .populate('owner', SAFE_USER_FIELDS)
      .lean();

    if (!updated) {
      return next(createHttpError(404, 'Group not found'));
    }

    const memberCount = await Membership.countDocuments({
      group: updated._id,
      status: 'active',
    });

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
    const params = groupParamSchema.parse(req.params);
    req.validated = { params };

    const exists = await Group.exists({ _id: params.groupId });
    if (!exists) {
      return next(createHttpError(404, 'Group not found'));
    }

    const expenseIds = await Expense.find({ group: params.groupId }).distinct('_id');
    await Promise.all([
      ExpenseShare.deleteMany({ expense: { $in: expenseIds } }),
      Expense.deleteMany({ group: params.groupId }),
      Settlement.deleteMany({ group: params.groupId }),
      Membership.deleteMany({ group: params.groupId }),
      Group.deleteOne({ _id: params.groupId }),
    ]);

    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

export async function transferOwnership(req, res, next) {
  try {
    const params = groupParamSchema.parse(req.params);
    const body = transferOwnershipSchema.parse(req.body);
    req.validated = { params, body };

    const group = await Group.findById(params.groupId).lean();
    if (!group) {
      return next(createHttpError(404, 'Group not found'));
    }

    const previousOwnerId = getId(group.owner);
    if (body.newOwnerId === previousOwnerId) {
      return next(createHttpError(400, 'Selected user is already the group owner'));
    }

    const targetMembership = await Membership.findOne({
      group: params.groupId,
      user: body.newOwnerId,
    }).lean();

    if (!targetMembership) {
      return next(createHttpError(404, 'Target user is not a member of this group'));
    }
    if (targetMembership.status !== 'active') {
      return next(
        createHttpError(400, 'Ownership can only be transferred to an active member')
      );
    }

    // Use a MongoDB transaction on replica sets (Atlas); ordered swap with rollback on standalone
    if (isReplicaSetTopology()) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          await Membership.updateOne(
            { group: params.groupId, user: previousOwnerId },
            { $set: { role: 'member' } },
            { session }
          );
          await Membership.updateOne(
            { group: params.groupId, user: body.newOwnerId },
            { $set: { role: 'group_owner', status: 'active' } },
            { session }
          );
          await Group.updateOne(
            { _id: params.groupId },
            { $set: { owner: body.newOwnerId } },
            { session }
          );
        });
      } finally {
        await session.endSession();
      }
    } else {
      // Demote old owner first so uniq_active_group_owner partial index stays satisfied
      await Membership.updateOne(
        { group: params.groupId, user: previousOwnerId },
        { $set: { role: 'member' } }
      );
      try {
        await Membership.updateOne(
          { group: params.groupId, user: body.newOwnerId },
          { $set: { role: 'group_owner', status: 'active' } }
        );
        await Group.updateOne(
          { _id: params.groupId },
          { $set: { owner: body.newOwnerId } }
        );
      } catch (swapErr) {
        // Best-effort rollback on standalone MongoDB
        await Membership.updateOne(
          { group: params.groupId, user: body.newOwnerId },
          { $set: { role: 'member' } }
        );
        await Membership.updateOne(
          { group: params.groupId, user: previousOwnerId },
          { $set: { role: 'group_owner', status: 'active' } }
        );
        await Group.updateOne(
          { _id: params.groupId },
          { $set: { owner: previousOwnerId } }
        );
        throw swapErr;
      }
    }

    const updated = await Group.findById(params.groupId)
      .populate('owner', SAFE_USER_FIELDS)
      .lean();
    const memberCount = await Membership.countDocuments({
      group: updated._id,
      status: 'active',
    });

    return sendSuccess(
      res,
      200,
      { ...updated, id: getId(updated), memberCount },
      'Group ownership transferred successfully'
    );
  } catch (err) {
    return next(err);
  }
}
