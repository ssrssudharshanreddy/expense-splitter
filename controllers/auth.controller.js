import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import User from '../models/User.js';
import { SAFE_USER_FIELDS } from '../utils/constants.js';
import { createHttpError, sendSuccess } from '../utils/http.js';

const BCRYPT_ROUNDS = 10;

// Public registration only creates standard global 'user' accounts
// (group ownership is dynamic per group via Membership.role)
const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email is required').transform((v) => v.toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  role: z
    .enum(['user'], {
      errorMap: () => ({ message: "Global role must be 'user' on self-registration" }),
    })
    .default('user'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Password is required'),
});

function toSafeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status || 'active',
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function register(req, res, next) {
  try {
    const body = registerSchema.parse(req.body);
    req.validated = { body };

    const exists = await User.exists({ email: body.email });
    if (exists) {
      return next(createHttpError(409, 'An account with this email already exists'));
    }

    const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
    let user;
    try {
      user = await User.create({
        name: body.name,
        email: body.email,
        passwordHash,
        role: 'user',
      });
    } catch (dbErr) {
      if (dbErr?.code === 11000) {
        dbErr.publicMessage = 'An account with this email already exists';
      }
      throw dbErr;
    }

    return sendSuccess(res, 201, toSafeUser(user), 'User registered successfully');
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const body = loginSchema.parse(req.body);
    req.validated = { body };

    const user = await User.findOne({ email: body.email }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
      return next(createHttpError(401, 'Invalid email or password'));
    }
    if (user.status === 'suspended') {
      return next(createHttpError(403, 'Account is suspended'));
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return next(createHttpError(500, 'Server misconfiguration: JWT_SECRET is not set'));
    }

    const token = jwt.sign(
      { sub: String(user._id), email: user.email, role: user.role },
      secret,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    return sendSuccess(res, 200, { token, user: toSafeUser(user) }, 'Login successful');
  } catch (err) {
    return next(err);
  }
}

export async function getMe(req, res, next) {
  try {
    const user = await User.findById(req.user.id)
      .select(`${SAFE_USER_FIELDS} createdAt updatedAt`)
      .lean();
    if (!user) {
      return next(createHttpError(404, 'User not found'));
    }
    return sendSuccess(res, 200, toSafeUser(user), 'Profile retrieved successfully');
  } catch (err) {
    return next(err);
  }
}

export async function listUsers(_req, res, next) {
  try {
    const users = await User.find()
      .select(`${SAFE_USER_FIELDS} createdAt updatedAt`)
      .sort({ createdAt: 1 })
      .lean();
    return sendSuccess(res, 200, users.map(toSafeUser), 'Users retrieved successfully');
  } catch (err) {
    return next(err);
  }
}
