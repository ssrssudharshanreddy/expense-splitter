import { createHttpError } from './http.js';

export function toPaise(amount) {
  return Math.round(Number(amount) * 100);
}

export function fromPaise(paise) {
  return paise / 100;
}

export function splitEqually(amountPaise, userIds) {
  const uniqueIds = [...new Set(userIds.map(String))];
  if (uniqueIds.length === 0) {
    throw createHttpError(400, 'At least one participant is required');
  }
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw createHttpError(400, 'Amount must be at least 0.01');
  }

  const basePaise = Math.floor(amountPaise / uniqueIds.length);
  let remainder = amountPaise - basePaise * uniqueIds.length;

  return uniqueIds.map((userId) => {
    const sharePaise = basePaise + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    return { user: userId, shareAmount: fromPaise(sharePaise) };
  });
}

export function validateCustomShares(amountPaise, shares, allowedMemberIds = null) {
  if (!Array.isArray(shares) || shares.length === 0) {
    throw createHttpError(400, 'shares array is required for custom split');
  }

  const seen = new Set();
  let sumPaise = 0;
  const normalized = [];

  for (const item of shares) {
    const uid = String(item.user);
    if (seen.has(uid)) {
      throw createHttpError(400, `Duplicate user ${uid} in shares`);
    }
    if (allowedMemberIds && !allowedMemberIds.has(uid)) {
      throw createHttpError(400, `User ${uid} is not a member of this group`);
    }

    const sharePaise = toPaise(item.shareAmount);
    if (!Number.isInteger(sharePaise) || sharePaise < 0) {
      throw createHttpError(400, 'shareAmount must be a non-negative number');
    }

    seen.add(uid);
    sumPaise += sharePaise;
    normalized.push({ user: uid, shareAmount: fromPaise(sharePaise) });
  }

  if (sumPaise !== amountPaise) {
    throw createHttpError(
      400,
      `Sum of shareAmount (${fromPaise(sumPaise).toFixed(2)}) must equal expense amount (${fromPaise(amountPaise).toFixed(2)})`
    );
  }

  return normalized;
}
