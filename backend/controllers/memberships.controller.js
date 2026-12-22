import { z } from 'zod';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import User from '../models/User.js';
import { SAFE_USER_FIELDS } from '../utils/constants.js';
import { createHttpError, getId, isValidObjectId, sendSuccess } from '../utils/http.js';

const objectIdSchema = z.string().refine(isValidObjectId, 'Invalid ObjectId');
const groupParamSchema = z.object({ groupId: objectIdSchema });
const removeMemberParamSchema = z.object({ groupId: objectIdSchema, userId: objectIdSchema });

const inviteMemberSchema = z.object({
  user: objectIdSchema,
});

const respondInviteSchema = z.object({
  action: z.enum(['accept', 'decline'], {
    errorMap: () => ({ message: "action must be 'accept' or 'decline'" }),
  }),
});

function formatMembership(m) {
  return {
    id: getId(m),
    group: typeof m.group === 'object' && m.group?.name ? m.group : getId(m.group),
    user: m.user,
    role: m.role,
    status: m.status,
    joinedAt: m.joinedAt,
  };
}

// List pending invitations addressed to the currently authenticated user
export async function listMyInvitations(req, res, next) {
  try {
    const invitations = await Membership.find({
      user: req.user.id,
      status: 'pending',
    })
      .populate({
        path: 'group',
        select: 'name description owner',
        populate: { path: 'owner', select: SAFE_USER_FIELDS },
      })
      .sort({ createdAt: -1 })
      .lean();

    return sendSuccess(
      res,
      200,
      invitations.filter((m) => m.group).map(formatMembership),
      'Pending invitations retrieved successfully'
    );
  } catch (err) {
    return next(err);
  }
}

// Invite a user (always creates role: 'member', status: 'pending')
export async function inviteMember(req, res, next) {
  try {
    const params = groupParamSchema.parse(req.params);
    const body = inviteMemberSchema.parse(req.body);
    req.validated = { params, body };

    const [group, user] = await Promise.all([
      Group.exists({ _id: params.groupId }),
      User.exists({ _id: body.user }),
    ]);

    if (!group) return next(createHttpError(404, 'Group not found'));
    if (!user) return next(createHttpError(404, 'User not found'));

    const existing = await Membership.findOne({
      group: params.groupId,
      user: body.user,
    }).lean();
    if (existing) {
      const msg =
        existing.status === 'pending'
          ? 'User already has a pending invitation for this group'
          : 'User is already an active member of this group';
      return next(createHttpError(409, msg));
    }

    let membership;
    try {
      membership = await Membership.create({
        group: params.groupId,
        user: body.user,
        role: 'member',
        status: 'pending',
      });
    } catch (dbErr) {
      if (dbErr?.code === 11000) {
        dbErr.publicMessage = 'User is already invited or a member of this group';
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
      'Invitation sent successfully'
    );
  } catch (err) {
    return next(err);
  }
}

// Accept or decline own pending invitation
export async function respondToInvitation(req, res, next) {
  try {
    const params = groupParamSchema.parse(req.params);
    const body = respondInviteSchema.parse(req.body);
    req.validated = { params, body };

    const invite = await Membership.findOne({
      group: params.groupId,
      user: req.user.id,
      status: 'pending',
    });

    if (!invite) {
      return next(createHttpError(404, 'No pending invitation found for this group'));
    }

    if (body.action === 'decline') {
      await Membership.deleteOne({ _id: invite._id });
      return sendSuccess(
        res,
        200,
        { group: params.groupId, declined: true },
        'Invitation declined'
      );
    }

    invite.status = 'active';
    invite.joinedAt = new Date();
    await invite.save();

    const populated = await Membership.findById(invite._id)
      .populate('user', SAFE_USER_FIELDS)
      .lean();

    return sendSuccess(
      res,
      200,
      formatMembership(populated),
      'Invitation accepted — you are now an active member'
    );
  } catch (err) {
    return next(err);
  }
}

// JOIN 1: populate memberships with safe user fields
// Group owners see active + pending; regular members see active members only
export async function listGroupMembers(req, res, next) {
  try {
    const params = groupParamSchema.parse(req.params);
    req.validated = { params };

    const groupExists = await Group.exists({ _id: params.groupId });
    if (!groupExists) {
      return next(createHttpError(404, 'Group not found'));
    }

    const canSeePending = req.groupMembership?.role === 'group_owner';
    const filter = canSeePending
      ? { group: params.groupId }
      : { group: params.groupId, status: 'active' };

    const members = await Membership.find(filter)
      .populate('user', SAFE_USER_FIELDS)
      .sort({ status: 1, joinedAt: 1 })
      .lean();

    return sendSuccess(
      res,
      200,
      members.filter((m) => m.user).map(formatMembership),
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

    const group = await Group.findById(params.groupId).select('_id owner').lean();
    if (!group) {
      return next(createHttpError(404, 'Group not found'));
    }
    if (getId(group.owner) === params.userId) {
      return next(
        createHttpError(
          400,
          'Group owner cannot be removed — transfer ownership first'
        )
      );
    }

    const deleted = await Membership.findOneAndDelete({
      group: params.groupId,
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
