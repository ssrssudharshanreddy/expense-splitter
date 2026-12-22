import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { createHttpError, isValidObjectId } from '../utils/http.js';

export async function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(createHttpError(401, 'Missing or malformed Authorization header'));
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return next(createHttpError(401, 'Authentication token is required'));
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return next(createHttpError(500, 'Server misconfiguration: JWT_SECRET is not set'));
  }

  let payload;
  try {
    payload = jwt.verify(token, secret);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(createHttpError(401, 'Authentication token has expired'));
    }
    if (err.name === 'JsonWebTokenError') {
      return next(createHttpError(401, 'Invalid authentication token'));
    }
    return next(err);
  }

  if (!payload.sub || !isValidObjectId(payload.sub) || !payload.email || !payload.role) {
    return next(createHttpError(401, 'Invalid token payload'));
  }

  try {
    const dbUser = await User.findById(payload.sub).select('email role status').lean();
    if (!dbUser) {
      return next(createHttpError(401, 'User account no longer exists'));
    }
    if (dbUser.status === 'suspended') {
      return next(createHttpError(403, 'Account is suspended'));
    }

    req.user = {
      id: String(dbUser._id),
      email: dbUser.email,
      role: dbUser.role,
      status: dbUser.status || 'active',
    };
    return next();
  } catch (err) {
    return next(err);
  }
}
