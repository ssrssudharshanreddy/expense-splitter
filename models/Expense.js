import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    payer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    amount: { type: Number, required: true, min: 0.01 },
    category: { type: String, required: true, enum: ['Food', 'Transport', 'Utilities', 'Rent', 'Entertainment', 'Shopping', 'Other'] },
    splitType: { type: String, enum: ['equal', 'custom'], default: 'equal' },
    source: { type: String, enum: ['manual', 'csv_import'], default: 'manual' },
    originalNarration: { type: String, trim: true, default: null },
    expenseDate: { type: Date, required: true },
  },
  { timestamps: true }
);

expenseSchema.index({ group: 1, expenseDate: -1 });

export default mongoose.model('Expense', expenseSchema);
