import mongoose from 'mongoose';

const settlementSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    fromUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    toUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 0.01 },
    paymentMethod: { type: String, enum: ['upi', 'cash', 'bank_transfer', 'card', 'other'], default: 'upi' },
    note: { type: String, trim: true, maxlength: 300, default: null },
    settledAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

settlementSchema.index({ group: 1, settledAt: -1 });

export default mongoose.model('Settlement', settlementSchema);
