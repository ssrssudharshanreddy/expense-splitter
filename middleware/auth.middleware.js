import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

function createAuthError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(createAuthError(401, 'Missing or malformed Authorization header'));
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return next(createAuthError(401, 'Authentication token is required'));
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return next(createAuthError(500, 'Server misconfiguration: JWT_SECRET is not set'));
  }

  try {
    const payload = jwt.verify(token, secret);

    if (
      !payload.sub ||
      !mongoose.isValidObjectId(payload.sub) ||
      !payload.email ||
      !payload.role
    ) {
      return next(createAuthError(401, 'Invalid token payload'));
    }

    req.user = {
      id: String(payload.sub),
      email: payload.email,
      role: payload.role,
    };

    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(createAuthError(401, 'Authentication token has expired'));
    }
    if (err.name === 'JsonWebTokenError') {
      return next(createAuthError(401, 'Invalid authentication token'));
    }
    return next(err);
  }
}
