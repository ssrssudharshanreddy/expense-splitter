import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import User from '../models/User.js';

const BCRYPT_ROUNDS = 10;

const registerSchema = z.object({
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Please provide a valid email address')
    .transform((value) => value.toLowerCase()),
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
  role: z
    .enum(['member', 'group_owner'], {
      errorMap: () => ({ message: "Role must be 'member' or 'group_owner'" }),
    })
    .default('member'),
});

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Please provide a valid email address')
    .transform((value) => value.toLowerCase()),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required'),
});

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function toSafeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function register(req, res, next) {
  try {
    const parsed = registerSchema.parse(req.body);
    req.validated = { body: parsed };

    const { name, email, password, role } = parsed;

    const existing = await User.exists({ email });
    if (existing) {
      return next(createHttpError(409, 'An account with this email already exists'));
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    let user;
    try {
      user = await User.create({ name, email, passwordHash, role });
    } catch (dbErr) {
      if (dbErr?.code === 11000) {
        dbErr.publicMessage = 'An account with this email already exists';
      }
      throw dbErr;
    }

    return res.status(201).json({
      success: true,
      data: toSafeUser(user),
      message: 'User registered successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const parsed = loginSchema.parse(req.body);
    req.validated = { body: parsed };

    const { email, password } = parsed;

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      return next(createHttpError(401, 'Invalid email or password'));
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      return next(createHttpError(401, 'Invalid email or password'));
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return next(createHttpError(500, 'Server misconfiguration: JWT_SECRET is not set'));
    }

    const token = jwt.sign(
      { sub: String(user._id), email: user.email, role: user.role },
      secret,
      { expiresIn: process.env.JWT_EXPIRES_IN || '1h' }
    );

    return res.status(200).json({
      success: true,
      data: { token, user: toSafeUser(user) },
      message: 'Login successful',
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMe(req, res, next) {
  try {
    const user = await User.findById(req.user.id).select('name email role createdAt updatedAt');
    if (!user) {
      return next(createHttpError(404, 'User not found'));
    }

    return res.status(200).json({
      success: true,
      data: toSafeUser(user),
      message: 'Profile retrieved successfully',
    });
  } catch (err) {
    return next(err);
  }
}

export async function listUsers(req, res, next) {
  try {
    const users = await User.find()
      .select('name email role createdAt updatedAt')
      .sort({ createdAt: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: users.map(toSafeUser),
      message: 'Users retrieved successfully',
    });
  } catch (err) {
    return next(err);
  }
}
