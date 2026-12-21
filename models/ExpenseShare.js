import mongoose from 'mongoose';

const expenseShareSchema = new mongoose.Schema(
  {
    expense: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    shareAmount: { type: Number, required: true, min: 0 },
    isSettled: { type: Boolean, default: false },
  },
  { timestamps: false }
);

expenseShareSchema.index({ expense: 1, user: 1 }, { unique: true });

export default mongoose.model('ExpenseShare', expenseShareSchema);
