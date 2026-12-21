import mongoose from 'mongoose';

const membershipSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    memberRole: { type: String, enum: ['group_owner', 'member'], default: 'member' },
    joinedAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

membershipSchema.index({ group: 1, user: 1 }, { unique: true });

export default mongoose.model('Membership', membershipSchema);
