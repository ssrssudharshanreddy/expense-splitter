import bcrypt from 'bcrypt';
import Expense from '../models/Expense.js';
import ExpenseShare from '../models/ExpenseShare.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';
import User from '../models/User.js';
import { closeDb, connectDb } from './db.js';

const BCRYPT_ROUNDS = 10;

// Dev-only seed accounts (never use these credentials in production)
const SEED_USERS = [
  {
    name: 'Somula Sudharshan Reddy',
    email: 'admin@expense-splitter.dev',
    devPassword: 'DevAdmin!Login1',
    role: 'admin',
  },
  {
    name: 'Setipalli Dinesh Kumar',
    email: 'dinesh@expense-splitter.dev',
    devPassword: 'DevOwner!Login1',
    role: 'group_owner',
  },
  {
    name: 'Shaik Irfan Basha',
    email: 'irfan@expense-splitter.dev',
    devPassword: 'DevOwner!Login2',
    role: 'group_owner',
  },
  {
    name: 'Siddi Lakshmi Prasanna',
    email: 'prasanna@expense-splitter.dev',
    devPassword: 'DevMember!Login1',
    role: 'member',
  },
  {
    name: 'Sirigineedi Venkata Rama Kishore',
    email: 'kishore@expense-splitter.dev',
    devPassword: 'DevMember!Login2',
    role: 'member',
  },
  {
    name: 'Vemula Anshu',
    email: 'anshu@expense-splitter.dev',
    devPassword: 'DevMember!Login3',
    role: 'member',
  },
];

function buildEqualShares(totalAmount, emails) {
  const totalPaise = Math.round(totalAmount * 100);
  const count = emails.length;
  const basePaise = Math.floor(totalPaise / count);
  let remainder = totalPaise - basePaise * count;

  return emails.map((email) => {
    const sharePaise = basePaise + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    return { email, shareAmount: sharePaise / 100 };
  });
}

async function seedMongo() {
  await connectDb();

  // 1. Seed users (idempotent)
  const userIds = new Map();
  for (const userDef of SEED_USERS) {
    let user = await User.findOne({ email: userDef.email });
    if (!user) {
      const passwordHash = await bcrypt.hash(userDef.devPassword, BCRYPT_ROUNDS);
      user = await User.create({
        name: userDef.name,
        email: userDef.email,
        passwordHash,
        role: userDef.role,
      });
    }
    userIds.set(userDef.email, user._id);
  }

  // 2. Seed groups & memberships (idempotent)
  const groupDefs = [
    {
      name: 'Flat 302',
      description: 'Shared apartment rent, groceries, and utilities',
      ownerEmail: 'dinesh@expense-splitter.dev',
      members: [
        { email: 'dinesh@expense-splitter.dev', memberRole: 'group_owner' },
        { email: 'prasanna@expense-splitter.dev', memberRole: 'member' },
        { email: 'kishore@expense-splitter.dev', memberRole: 'member' },
        { email: 'anshu@expense-splitter.dev', memberRole: 'member' },
      ],
    },
    {
      name: 'Goa Trip',
      description: 'Weekend trip travel, stay, and food expenses',
      ownerEmail: 'irfan@expense-splitter.dev',
      members: [
        { email: 'irfan@expense-splitter.dev', memberRole: 'group_owner' },
        { email: 'dinesh@expense-splitter.dev', memberRole: 'member' },
        { email: 'prasanna@expense-splitter.dev', memberRole: 'member' },
        { email: 'kishore@expense-splitter.dev', memberRole: 'member' },
      ],
    },
  ];

  const groupIds = new Map();
  for (const gDef of groupDefs) {
    const ownerId = userIds.get(gDef.ownerEmail);
    let group = await Group.findOne({ name: gDef.name, owner: ownerId });
    if (!group) {
      group = await Group.create({
        name: gDef.name,
        description: gDef.description,
        owner: ownerId,
      });
    }
    groupIds.set(gDef.name, group._id);

    for (const member of gDef.members) {
      await Membership.updateOne(
        { group: group._id, user: userIds.get(member.email) },
        { $setOnInsert: { memberRole: member.memberRole } },
        { upsert: true }
      );
    }
  }

  // 3. Seed expenses & balanced shares (idempotent)
  const flatMembers = [
    'dinesh@expense-splitter.dev',
    'prasanna@expense-splitter.dev',
    'kishore@expense-splitter.dev',
    'anshu@expense-splitter.dev',
  ];
  const tripMembers = [
    'irfan@expense-splitter.dev',
    'dinesh@expense-splitter.dev',
    'prasanna@expense-splitter.dev',
    'kishore@expense-splitter.dev',
  ];

  const expenseDefs = [
    {
      groupName: 'Flat 302',
      payerEmail: 'dinesh@expense-splitter.dev',
      createdByEmail: 'dinesh@expense-splitter.dev',
      title: 'Monthly Apartment Rent',
      description: 'December rent for Flat 302',
      originalNarration: null,
      amount: 24000,
      category: 'Rent',
      splitType: 'equal',
      source: 'manual',
      expenseDate: new Date('2026-12-01T00:00:00.000Z'),
      shares: buildEqualShares(24000, flatMembers),
    },
    {
      groupName: 'Flat 302',
      payerEmail: 'prasanna@expense-splitter.dev',
      createdByEmail: 'prasanna@expense-splitter.dev',
      title: 'Electricity & Water Bill',
      description: 'BESCOM electricity plus maintenance water',
      originalNarration: 'UPI/BESCOM BANGALORE/412202601',
      amount: 2500,
      category: 'Utilities',
      splitType: 'equal',
      source: 'csv_import',
      expenseDate: new Date('2026-12-04T00:00:00.000Z'),
      shares: buildEqualShares(2500, flatMembers),
    },
    {
      groupName: 'Flat 302',
      payerEmail: 'kishore@expense-splitter.dev',
      createdByEmail: 'kishore@expense-splitter.dev',
      title: 'Swiggy Dinner Order',
      description: 'Weekend biryani and starters',
      originalNarration: 'UPI/SWIGGY INSTAMART/412202608',
      amount: 1000,
      category: 'Food',
      splitType: 'custom',
      source: 'csv_import',
      expenseDate: new Date('2026-12-06T00:00:00.000Z'),
      shares: [
        { email: 'dinesh@expense-splitter.dev', shareAmount: 200 },
        { email: 'prasanna@expense-splitter.dev', shareAmount: 250 },
        { email: 'kishore@expense-splitter.dev', shareAmount: 300 },
        { email: 'anshu@expense-splitter.dev', shareAmount: 250 },
      ],
    },
    {
      groupName: 'Flat 302',
      payerEmail: 'anshu@expense-splitter.dev',
      createdByEmail: 'anshu@expense-splitter.dev',
      title: 'DMart Household Shopping',
      description: 'Cleaning supplies and pantry staples',
      originalNarration: null,
      amount: 1200,
      category: 'Shopping',
      splitType: 'equal',
      source: 'manual',
      expenseDate: new Date('2026-12-09T00:00:00.000Z'),
      shares: buildEqualShares(1200, flatMembers),
    },
    {
      groupName: 'Goa Trip',
      payerEmail: 'irfan@expense-splitter.dev',
      createdByEmail: 'irfan@expense-splitter.dev',
      title: 'Airport Cab & Scooters',
      description: 'Uber airport drop plus scooter rentals',
      originalNarration: null,
      amount: 3200,
      category: 'Transport',
      splitType: 'equal',
      source: 'manual',
      expenseDate: new Date('2026-12-11T00:00:00.000Z'),
      shares: buildEqualShares(3200, tripMembers),
    },
    {
      groupName: 'Goa Trip',
      payerEmail: 'dinesh@expense-splitter.dev',
      createdByEmail: 'dinesh@expense-splitter.dev',
      title: 'Movie & Live Show Tickets',
      description: 'BookMyShow group tickets',
      originalNarration: null,
      amount: 1800,
      category: 'Entertainment',
      splitType: 'custom',
      source: 'manual',
      expenseDate: new Date('2026-12-12T00:00:00.000Z'),
      shares: [
        { email: 'irfan@expense-splitter.dev', shareAmount: 450 },
        { email: 'dinesh@expense-splitter.dev', shareAmount: 450 },
        { email: 'prasanna@expense-splitter.dev', shareAmount: 500 },
        { email: 'kishore@expense-splitter.dev', shareAmount: 400 },
      ],
    },
    {
      groupName: 'Goa Trip',
      payerEmail: 'prasanna@expense-splitter.dev',
      createdByEmail: 'prasanna@expense-splitter.dev',
      title: 'First-Aid & Sunscreen Pack',
      description: 'Misc medical and travel essentials',
      originalNarration: null,
      amount: 600,
      category: 'Other',
      splitType: 'equal',
      source: 'manual',
      expenseDate: new Date('2026-12-13T00:00:00.000Z'),
      shares: buildEqualShares(600, tripMembers),
    },
  ];

  for (const expDef of expenseDefs) {
    const shareSumPaise = expDef.shares.reduce(
      (sum, s) => sum + Math.round(s.shareAmount * 100),
      0
    );
    if (shareSumPaise !== Math.round(expDef.amount * 100)) {
      throw new Error(`Unbalanced shares for "${expDef.title}"`);
    }

    const groupId = groupIds.get(expDef.groupName);
    let expense = await Expense.findOne({
      group: groupId,
      title: expDef.title,
      expenseDate: expDef.expenseDate,
      amount: expDef.amount,
    });

    if (!expense) {
      expense = await Expense.create({
        group: groupId,
        payer: userIds.get(expDef.payerEmail),
        createdBy: userIds.get(expDef.createdByEmail),
        title: expDef.title,
        description: expDef.description,
        originalNarration: expDef.originalNarration,
        amount: expDef.amount,
        category: expDef.category,
        splitType: expDef.splitType,
        source: expDef.source,
        expenseDate: expDef.expenseDate,
      });
    }

    for (const s of expDef.shares) {
      await ExpenseShare.updateOne(
        { expense: expense._id, user: userIds.get(s.email) },
        { $setOnInsert: { shareAmount: s.shareAmount, isSettled: false } },
        { upsert: true }
      );
    }
  }

  // 4. Seed settlements (idempotent)
  const settlementDefs = [
    {
      groupName: 'Flat 302',
      fromEmail: 'prasanna@expense-splitter.dev',
      toEmail: 'dinesh@expense-splitter.dev',
      amount: 5000,
      paymentMethod: 'upi',
      note: 'Partial December rent transfer',
      settledAt: new Date('2026-12-05T10:30:00.000Z'),
    },
    {
      groupName: 'Flat 302',
      fromEmail: 'anshu@expense-splitter.dev',
      toEmail: 'dinesh@expense-splitter.dev',
      amount: 6000,
      paymentMethod: 'bank_transfer',
      note: 'December rent share',
      settledAt: new Date('2026-12-07T14:15:00.000Z'),
    },
    {
      groupName: 'Goa Trip',
      fromEmail: 'kishore@expense-splitter.dev',
      toEmail: 'irfan@expense-splitter.dev',
      amount: 800,
      paymentMethod: 'cash',
      note: 'Cab and scooter share',
      settledAt: new Date('2026-12-14T09:00:00.000Z'),
    },
  ];

  for (const sDef of settlementDefs) {
    const groupId = groupIds.get(sDef.groupName);
    const fromUser = userIds.get(sDef.fromEmail);
    const toUser = userIds.get(sDef.toEmail);
    const exists = await Settlement.exists({
      group: groupId,
      fromUser,
      toUser,
      amount: sDef.amount,
      settledAt: sDef.settledAt,
    });
    if (!exists) {
      await Settlement.create({
        group: groupId,
        fromUser,
        toUser,
        amount: sDef.amount,
        paymentMethod: sDef.paymentMethod,
        note: sDef.note,
        settledAt: sDef.settledAt,
      });
    }
  }

  const [users, groups, memberships, expenses, expenseShares, settlements] =
    await Promise.all([
      User.countDocuments(),
      Group.countDocuments(),
      Membership.countDocuments(),
      Expense.countDocuments(),
      ExpenseShare.countDocuments(),
      Settlement.countDocuments(),
    ]);

  console.log(
    'MongoDB seed complete (idempotent). Counts:',
    JSON.stringify({ users, groups, memberships, expenses, expenseShares, settlements })
  );
}

try {
  await seedMongo();
} catch (err) {
  console.error('MongoDB seed failed:', err.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
