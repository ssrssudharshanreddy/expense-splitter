import mongoose from 'mongoose';
import { PAYMENT_METHODS } from '../utils/constants.js';

const settlementSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    fromUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    toUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 0.01 },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'upi' },
    note: { type: String, trim: true, maxlength: 300, default: '' },
    settledAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

settlementSchema.index({ group: 1, settledAt: -1 });

export default mongoose.model('Settlement', settlementSchema);
