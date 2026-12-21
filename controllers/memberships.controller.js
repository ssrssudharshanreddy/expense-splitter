import mongoose from 'mongoose';
import { z } from 'zod';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import User from '../models/User.js';

const objectIdSchema = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v), 'Invalid ObjectId');

const groupParamSchema = z.object({ id: objectIdSchema });
const removeMemberParamSchema = z.object({ id: objectIdSchema, userId: objectIdSchema });

const addMemberSchema = z.object({
  user: objectIdSchema,
  memberRole: z
    .enum(['group_owner', 'member'], {
      errorMap: () => ({ message: "memberRole must be 'group_owner' or 'member'" }),
    })
    .default('member'),
});

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export async function addMember(req, res, next) {
  try {
    const params = groupParamSchema.parse(req.params);
    const body = addMemberSchema.parse(req.body);
    req.validated = { params, body };

    const [group, user] = await Promise.all([
      Group.findById(params.id).select('_id').lean(),
      User.findById(body.user).select('_id').lean(),
    ]);

    if (!group) {
      return next(createHttpError(404, 'Group not found'));
    }
    if (!user) {
      return next(createHttpError(404, 'User not found'));
    }

    const existing = await Membership.exists({ group: params.id, user: body.user });
    if (existing) {
      return next(createHttpError(409, 'User is already a member of this group'));
    }

    let membership;
    try {
      membership = await Membership.create({
        group: params.id,
        user: body.user,
        memberRole: body.memberRole,
      });
    } catch (dbErr) {
      if (dbErr?.code === 11000) {
        dbErr.publicMessage = 'User is already a member of this group';
      }
      throw dbErr;
    }

    const populated = await Membership.findById(membership._id)
      .populate('user', 'name email role')
      .lean();

    return res.status(201).json({
      success: true,
      data: {
        id: String(populated._id),
        group: String(populated.group),
        user: populated.user,
        memberRole: populated.memberRole,
        joinedAt: populated.joinedAt,
      },
      message: 'Member added to group successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function listGroupMembers(req, res, next) {
  try {
    const params = groupParamSchema.parse(req.params);
    req.validated = { params };

    const groupExists = await Group.exists({ _id: params.id });
    if (!groupExists) {
      return next(createHttpError(404, 'Group not found'));
    }

    const members = await Membership.find({ group: params.id })
      .populate('user', 'name email role')
      .sort({ joinedAt: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: members.map((m) => ({
        id: String(m._id),
        group: String(m.group),
        user: m.user,
        memberRole: m.memberRole,
        joinedAt: m.joinedAt,
      })),
      message: 'Group members retrieved successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function removeMember(req, res, next) {
  try {
    const params = removeMemberParamSchema.parse(req.params);
    req.validated = { params };

    const group = await Group.findById(params.id).select('_id owner').lean();
    if (!group) {
      return next(createHttpError(404, 'Group not found'));
    }

    if (String(group.owner) === params.userId) {
      return next(createHttpError(400, 'Cannot remove the group owner from the group'));
    }

    const deleted = await Membership.findOneAndDelete({
      group: params.id,
      user: params.userId,
    });

    if (!deleted) {
      return next(createHttpError(404, 'Membership not found in this group'));
    }

    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}
