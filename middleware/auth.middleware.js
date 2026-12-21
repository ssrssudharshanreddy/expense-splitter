import jwt from 'jsonwebtoken';
import { createHttpError, isValidObjectId } from '../utils/http.js';

export function authenticate(req, _res, next) {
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

  try {
    const payload = jwt.verify(token, secret);
    if (!payload.sub || !isValidObjectId(payload.sub) || !payload.email || !payload.role) {
      return next(createHttpError(401, 'Invalid token payload'));
    }

    req.user = {
      id: String(payload.sub),
      email: payload.email,
      role: payload.role,
    };
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(createHttpError(401, 'Authentication token has expired'));
    }
    if (err.name === 'JsonWebTokenError') {
      return next(createHttpError(401, 'Invalid authentication token'));
    }
    return next(err);
  }
}
