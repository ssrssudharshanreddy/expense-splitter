import mongoose from 'mongoose';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(createHttpError(401, 'Authentication required'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        createHttpError(403, 'Forbidden: you do not have permission for this action')
      );
    }

    return next();
  };
}

export function ensureGroupAccess({ ownerOnly = false, paramName = 'id' } = {}) {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return next(createHttpError(401, 'Authentication required'));
      }

      const groupId = req.params[paramName];
      if (!mongoose.isValidObjectId(groupId)) {
        return next(createHttpError(400, `Invalid group id in parameter "${paramName}"`));
      }

      if (req.user.role === 'admin') {
        return next();
      }

      const group = await Group.findById(groupId).select('_id owner').lean();
      if (!group) {
        return next(createHttpError(404, 'Group not found'));
      }

      const isOwner = String(group.owner) === req.user.id;

      if (ownerOnly) {
        if (!isOwner) {
          return next(createHttpError(403, 'Forbidden: group owner access required'));
        }
        req.group = group;
        return next();
      }

      if (isOwner) {
        req.group = group;
        return next();
      }

      const membership = await Membership.exists({
        group: groupId,
        user: req.user.id,
      });

      if (!membership) {
        return next(createHttpError(403, 'Forbidden: you are not a member of this group'));
      }

      req.group = group;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
