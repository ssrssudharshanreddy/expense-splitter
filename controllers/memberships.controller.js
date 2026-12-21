import { z } from 'zod';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import User from '../models/User.js';
import { MEMBER_ROLES, SAFE_USER_FIELDS } from '../utils/constants.js';
import { createHttpError, getId, isValidObjectId, sendSuccess } from '../utils/http.js';

const objectIdSchema = z.string().refine(isValidObjectId, 'Invalid ObjectId');
const groupParamSchema = z.object({ id: objectIdSchema });
const removeMemberParamSchema = z.object({ id: objectIdSchema, userId: objectIdSchema });

const addMemberSchema = z.object({
  user: objectIdSchema,
  memberRole: z.enum(MEMBER_ROLES).default('member'),
});

function formatMembership(m) {
  return {
    id: getId(m),
    group: getId(m.group),
    user: m.user,
    memberRole: m.memberRole,
    joinedAt: m.joinedAt,
  };
}

export async function addMember(req, res, next) {
  try {
    const params = groupParamSchema.parse(req.params);
    const body = addMemberSchema.parse(req.body);
    req.validated = { params, body };

    const [group, user] = await Promise.all([
      Group.exists({ _id: params.id }),
      User.exists({ _id: body.user }),
    ]);

    if (!group) return next(createHttpError(404, 'Group not found'));
    if (!user) return next(createHttpError(404, 'User not found'));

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
      .populate('user', SAFE_USER_FIELDS)
      .lean();

    return sendSuccess(
      res,
      201,
      formatMembership(populated),
      'Member added to group successfully'
    );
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
      .populate('user', SAFE_USER_FIELDS)
      .sort({ joinedAt: 1 })
      .lean();

    return sendSuccess(
      res,
      200,
      members.map(formatMembership),
      'Group members retrieved successfully'
    );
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
    if (getId(group.owner) === params.userId) {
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
