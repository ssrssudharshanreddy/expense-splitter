import bcrypt from 'bcrypt';
import Expense from '../models/Expense.js';
import ExpenseShare from '../models/ExpenseShare.js';
import Group from '../models/Group.js';
import Membership from '../models/Membership.js';
import Settlement from '../models/Settlement.js';
import User from '../models/User.js';
import { splitEqually, toPaise } from '../utils/money.js';
import { closeDb, connectDb } from './db.js';

const BCRYPT_ROUNDS = 10;

// Demo-only seed accounts: 1 global admin + 5 regular global users
// Ownership is assigned per group via Membership.role ('group_owner' | 'member')
const SEED_USERS = [
  { name: 'Somula Sudharshan Reddy', email: 'admin@expense-splitter.dev', devPassword: 'DevAdmin!Login1', role: 'admin' },
  { name: 'Setipalli Dinesh Kumar', email: 'dinesh@expense-splitter.dev', devPassword: 'DevOwner!Login1', role: 'user' },
  { name: 'Shaik Irfan Basha', email: 'irfan@expense-splitter.dev', devPassword: 'DevOwner!Login2', role: 'user' },
  { name: 'Siddi Lakshmi Prasanna', email: 'prasanna@expense-splitter.dev', devPassword: 'DevMember!Login1', role: 'user' },
  { name: 'Sirigineedi Venkata Rama Kishore', email: 'kishore@expense-splitter.dev', devPassword: 'DevMember!Login2', role: 'user' },
  { name: 'Vemula Anshu', email: 'anshu@expense-splitter.dev', devPassword: 'DevMember!Login3', role: 'user' },
];

async function migrateLegacyDocs() {
  // Upgrade any pre-refactor global roles ('group_owner'/'member' -> 'user') and default status
  await User.collection.updateMany(
    { role: { $in: ['group_owner', 'member'] } },
    { $set: { role: 'user' } }
  );
  await User.collection.updateMany(
    { status: { $exists: false } },
    { $set: { status: 'active' } }
  );

  // Upgrade any pre-refactor memberships (memberRole -> role, add status: 'active')
  const legacyMemberships = await Membership.collection
    .find({ $or: [{ role: { $exists: false } }, { status: { $exists: false } }] })
    .toArray();

  for (const doc of legacyMemberships) {
    const nextRole = doc.role || doc.memberRole || 'member';
    const nextStatus = doc.status || 'active';
    await Membership.collection.updateOne(
      { _id: doc._id },
      { $set: { role: nextRole, status: nextStatus }, $unset: { memberRole: '' } }
    );
  }
}

async function seedMongo() {
  await connectDb();
  await migrateLegacyDocs();
  await Membership.syncIndexes();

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
    } else if (user.role !== userDef.role) {
      user.role = userDef.role;
      await user.save();
    }
    userIds.set(userDef.email, user._id);
  }

  const groupDefs = [
    {
      name: 'Flat 302',
      description: 'Shared apartment rent, groceries, and utilities',
      ownerEmail: 'dinesh@expense-splitter.dev',
      members: [
        { email: 'dinesh@expense-splitter.dev', role: 'group_owner', status: 'active' },
        { email: 'prasanna@expense-splitter.dev', role: 'member', status: 'active' },
        { email: 'kishore@expense-splitter.dev', role: 'member', status: 'active' },
        { email: 'anshu@expense-splitter.dev', role: 'member', status: 'active' },
      ],
    },
    {
      name: 'Goa Trip',
      description: 'Weekend trip travel, stay, and food expenses',
      ownerEmail: 'irfan@expense-splitter.dev',
      members: [
        { email: 'irfan@expense-splitter.dev', role: 'group_owner', status: 'active' },
        { email: 'dinesh@expense-splitter.dev', role: 'member', status: 'active' },
        { email: 'prasanna@expense-splitter.dev', role: 'member', status: 'active' },
        { email: 'kishore@expense-splitter.dev', role: 'member', status: 'active' },
      ],
    },
  ];

  const groupIds = new Map();
  for (const gDef of groupDefs) {
    const owner = userIds.get(gDef.ownerEmail);
    let group = await Group.findOne({ name: gDef.name, owner });
    if (!group) {
      group = await Group.create({ name: gDef.name, description: gDef.description, owner });
    }
    groupIds.set(gDef.name, group._id);

    for (const member of gDef.members) {
      await Membership.updateOne(
        { group: group._id, user: userIds.get(member.email) },
        { $setOnInsert: { role: member.role, status: member.status } },
        { upsert: true }
      );
    }
  }

  const flatIds = [
    userIds.get('dinesh@expense-splitter.dev'),
    userIds.get('prasanna@expense-splitter.dev'),
    userIds.get('kishore@expense-splitter.dev'),
    userIds.get('anshu@expense-splitter.dev'),
  ];
  const tripIds = [
    userIds.get('irfan@expense-splitter.dev'),
    userIds.get('dinesh@expense-splitter.dev'),
    userIds.get('prasanna@expense-splitter.dev'),
    userIds.get('kishore@expense-splitter.dev'),
  ];

  const expenseDefs = [
    {
      groupName: 'Flat 302', payerEmail: 'dinesh@expense-splitter.dev', createdByEmail: 'dinesh@expense-splitter.dev',
      title: 'Monthly Apartment Rent', description: 'December rent for Flat 302', originalNarration: '',
      amount: 24000, category: 'Rent', splitType: 'equal', source: 'manual',
      expenseDate: new Date('2026-12-01T00:00:00.000Z'),
      shares: splitEqually(toPaise(24000), flatIds),
    },
    {
      groupName: 'Flat 302', payerEmail: 'prasanna@expense-splitter.dev', createdByEmail: 'prasanna@expense-splitter.dev',
      title: 'Electricity & Water Bill', description: 'BESCOM electricity plus maintenance water', originalNarration: 'UPI/BESCOM BANGALORE/412202601',
      amount: 2500, category: 'Utilities', splitType: 'equal', source: 'csv_import',
      expenseDate: new Date('2026-12-04T00:00:00.000Z'),
      shares: splitEqually(toPaise(2500), flatIds),
    },
    {
      groupName: 'Flat 302', payerEmail: 'kishore@expense-splitter.dev', createdByEmail: 'kishore@expense-splitter.dev',
      title: 'Swiggy Dinner Order', description: 'Weekend biryani and starters', originalNarration: 'UPI/SWIGGY INSTAMART/412202608',
      amount: 1000, category: 'Food', splitType: 'custom', source: 'csv_import',
      expenseDate: new Date('2026-12-06T00:00:00.000Z'),
      shares: [
        { user: userIds.get('dinesh@expense-splitter.dev'), shareAmount: 200 },
        { user: userIds.get('prasanna@expense-splitter.dev'), shareAmount: 250 },
        { user: userIds.get('kishore@expense-splitter.dev'), shareAmount: 300 },
        { user: userIds.get('anshu@expense-splitter.dev'), shareAmount: 250 },
      ],
    },
    {
      groupName: 'Flat 302', payerEmail: 'anshu@expense-splitter.dev', createdByEmail: 'anshu@expense-splitter.dev',
      title: 'DMart Household Shopping', description: 'Cleaning supplies and pantry staples', originalNarration: '',
      amount: 1200, category: 'Shopping', splitType: 'equal', source: 'manual',
      expenseDate: new Date('2026-12-09T00:00:00.000Z'),
      shares: splitEqually(toPaise(1200), flatIds),
    },
    {
      groupName: 'Goa Trip', payerEmail: 'irfan@expense-splitter.dev', createdByEmail: 'irfan@expense-splitter.dev',
      title: 'Airport Cab & Scooters', description: 'Uber airport drop plus scooter rentals', originalNarration: '',
      amount: 3200, category: 'Transport', splitType: 'equal', source: 'manual',
      expenseDate: new Date('2026-12-11T00:00:00.000Z'),
      shares: splitEqually(toPaise(3200), tripIds),
    },
    {
      groupName: 'Goa Trip', payerEmail: 'dinesh@expense-splitter.dev', createdByEmail: 'dinesh@expense-splitter.dev',
      title: 'Movie & Live Show Tickets', description: 'BookMyShow group tickets', originalNarration: '',
      amount: 1800, category: 'Entertainment', splitType: 'custom', source: 'manual',
      expenseDate: new Date('2026-12-12T00:00:00.000Z'),
      shares: [
        { user: userIds.get('irfan@expense-splitter.dev'), shareAmount: 450 },
        { user: userIds.get('dinesh@expense-splitter.dev'), shareAmount: 450 },
        { user: userIds.get('prasanna@expense-splitter.dev'), shareAmount: 500 },
        { user: userIds.get('kishore@expense-splitter.dev'), shareAmount: 400 },
      ],
    },
    {
      groupName: 'Goa Trip', payerEmail: 'prasanna@expense-splitter.dev', createdByEmail: 'prasanna@expense-splitter.dev',
      title: 'First-Aid & Sunscreen Pack', description: 'Misc medical and travel essentials', originalNarration: '',
      amount: 600, category: 'Other', splitType: 'equal', source: 'manual',
      expenseDate: new Date('2026-12-13T00:00:00.000Z'),
      shares: splitEqually(toPaise(600), tripIds),
    },
  ];

  for (const expDef of expenseDefs) {
    const group = groupIds.get(expDef.groupName);
    let expense = await Expense.findOne({
      group,
      title: expDef.title,
      expenseDate: expDef.expenseDate,
      amount: expDef.amount,
    });

    if (!expense) {
      expense = await Expense.create({
        group,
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
        { expense: expense._id, user: s.user },
        { $setOnInsert: { shareAmount: s.shareAmount, isSettled: false } },
        { upsert: true }
      );
    }
  }

  const settlementDefs = [
    { groupName: 'Flat 302', fromEmail: 'prasanna@expense-splitter.dev', toEmail: 'dinesh@expense-splitter.dev', amount: 5000, paymentMethod: 'upi', note: 'Partial December rent transfer', settledAt: new Date('2026-12-05T10:30:00.000Z') },
    { groupName: 'Flat 302', fromEmail: 'anshu@expense-splitter.dev', toEmail: 'dinesh@expense-splitter.dev', amount: 6000, paymentMethod: 'bank_transfer', note: 'December rent share', settledAt: new Date('2026-12-07T14:15:00.000Z') },
    { groupName: 'Goa Trip', fromEmail: 'kishore@expense-splitter.dev', toEmail: 'irfan@expense-splitter.dev', amount: 800, paymentMethod: 'cash', note: 'Cab and scooter share', settledAt: new Date('2026-12-14T09:00:00.000Z') },
  ];

  for (const sDef of settlementDefs) {
    const group = groupIds.get(sDef.groupName);
    const fromUser = userIds.get(sDef.fromEmail);
    const toUser = userIds.get(sDef.toEmail);
    const exists = await Settlement.exists({ group, fromUser, toUser, amount: sDef.amount, settledAt: sDef.settledAt });
    if (!exists) {
      await Settlement.create({ group, fromUser, toUser, amount: sDef.amount, paymentMethod: sDef.paymentMethod, note: sDef.note, settledAt: sDef.settledAt });
    }
  }

  const [users, groups, memberships, expenses, expenseShares, settlements] = await Promise.all([
    User.countDocuments(),
    Group.countDocuments(),
    Membership.countDocuments(),
    Expense.countDocuments(),
    ExpenseShare.countDocuments(),
    Settlement.countDocuments(),
  ]);

  console.log('MongoDB seed complete:', JSON.stringify({ users, groups, memberships, expenses, expenseShares, settlements }));
}

try {
  await seedMongo();
} catch (err) {
  console.error('MongoDB seed failed:', err.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
