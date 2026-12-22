export const CATEGORIES = [
  'Food',
  'Transport',
  'Utilities',
  'Rent',
  'Entertainment',
  'Shopping',
  'Other',
];

export const PAYMENT_METHODS = ['upi', 'cash', 'bank_transfer', 'card', 'other'];

export const ROLE_BADGE_STYLES = {
  admin: 'bg-purple-100 text-purple-800 border-purple-200',
  user: 'bg-slate-100 text-slate-700 border-slate-200',
  group_owner: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  member: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

export const USER_STATUS_BADGE_STYLES = {
  active: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  suspended: 'bg-red-100 text-red-700 border-red-200',
};

export const CATEGORY_BADGE_STYLES = {
  Food: 'bg-orange-50 text-orange-700 border-orange-200',
  Transport: 'bg-sky-50 text-sky-700 border-sky-200',
  Utilities: 'bg-amber-50 text-amber-700 border-amber-200',
  Rent: 'bg-violet-50 text-violet-700 border-violet-200',
  Entertainment: 'bg-pink-50 text-pink-700 border-pink-200',
  Shopping: 'bg-teal-50 text-teal-700 border-teal-200',
  Other: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function getId(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    if (value._id) return String(value._id);
    if (value.id) return String(value.id);
  }
  return String(value);
}

export function toPaise(amount) {
  const num = Number(amount);
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
}

export function fromPaise(paise) {
  return paise / 100;
}

export function computeEqualPreview(amountPaise, count) {
  if (amountPaise <= 0 || count <= 0) return { base: 0, remainder: 0 };
  const basePaise = Math.floor(amountPaise / count);
  return { base: fromPaise(basePaise), remainder: amountPaise - basePaise * count };
}

export function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

export function formatDateInput(dateValue) {
  if (!dateValue) return '';
  return String(dateValue).slice(0, 10);
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function isGroupManager(user, group) {
  if (!user || !group) return false;
  return getId(group.owner) === getId(user);
}
