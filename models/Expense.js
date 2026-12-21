import mongoose from 'mongoose';
import { CATEGORIES, SOURCES, SPLIT_TYPES } from '../utils/constants.js';

const expenseSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    payer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 500 },
    amount: { type: Number, required: true, min: 0.01 },
    category: { type: String, enum: CATEGORIES, default: 'Other' },
    splitType: { type: String, enum: SPLIT_TYPES, default: 'equal' },
    source: { type: String, enum: SOURCES, default: 'manual' },
    originalNarration: { type: String, trim: true, default: '' },
    expenseDate: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true }
);

expenseSchema.index({ group: 1, expenseDate: -1 });

export default mongoose.model('Expense', expenseSchema);
