import mongoose from 'mongoose';
import { GROUP_ROLES, MEMBERSHIP_STATUSES } from '../utils/constants.js';

const membershipSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: GROUP_ROLES, default: 'member' },
    status: { type: String, enum: MEMBERSHIP_STATUSES, default: 'pending' },
    joinedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// One membership record (pending or active) per user per group
membershipSchema.index({ group: 1, user: 1 }, { unique: true });

// Sole Owner Rule: at most ONE active group_owner per group at any time
membershipSchema.index(
  { group: 1 },
  {
    name: 'uniq_active_group_owner',
    unique: true,
    partialFilterExpression: { role: 'group_owner', status: 'active' },
  }
);

export default mongoose.model('Membership', membershipSchema);
