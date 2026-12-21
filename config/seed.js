import bcrypt from 'bcrypt';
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

// Helper: split total evenly in paise so SUM(share_amount) === amount exactly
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

async function seed() {
  const db = await connectDb();

  // Pre-hash passwords outside the synchronous SQLite transaction
  const usersWithHashes = await Promise.all(
    SEED_USERS.map(async (user) => ({
      ...user,
      passwordHash: await bcrypt.hash(user.devPassword, BCRYPT_ROUNDS),
    }))
  );

  const runSeed = db.transaction(() => {
    const findUserByEmail = db.prepare(`SELECT id FROM users WHERE email = ?`);
    const insertUser = db.prepare(
      `INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)`
    );

    const userIds = new Map();
    for (const user of usersWithHashes) {
      let row = findUserByEmail.get(user.email);
      if (!row) {
        const result = insertUser.run(
          user.name,
          user.email,
          user.passwordHash,
          user.role
        );
        row = { id: Number(result.lastInsertRowid) };
      }
      userIds.set(user.email, row.id);
    }

    const findGroup = db.prepare(
      `SELECT id FROM "groups" WHERE name = ? AND owner_id = ?`
    );
    const insertGroup = db.prepare(
      `INSERT INTO "groups" (name, description, currency, owner_id) VALUES (?, ?, ?, ?)`
    );

    const groupDefs = [
      {
        name: 'Flat 302',
        description: 'Shared apartment rent, groceries, and utilities',
        currency: 'INR',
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
        currency: 'INR',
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
    const insertMembership = db.prepare(
      `INSERT OR IGNORE INTO memberships (group_id, user_id, member_role) VALUES (?, ?, ?)`
    );

    for (const group of groupDefs) {
      const ownerId = userIds.get(group.ownerEmail);
      let row = findGroup.get(group.name, ownerId);
      if (!row) {
        const result = insertGroup.run(
          group.name,
          group.description,
          group.currency,
          ownerId
        );
        row = { id: Number(result.lastInsertRowid) };
      }
      groupIds.set(group.name, row.id);

      for (const member of group.members) {
        insertMembership.run(row.id, userIds.get(member.email), member.memberRole);
      }
    }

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
        expenseDate: '2026-12-01',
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
        expenseDate: '2026-12-04',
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
        expenseDate: '2026-12-06',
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
        expenseDate: '2026-12-09',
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
        expenseDate: '2026-12-11',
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
        expenseDate: '2026-12-12',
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
        expenseDate: '2026-12-13',
        shares: buildEqualShares(600, tripMembers),
      },
    ];

    const findExpense = db.prepare(
      `SELECT id FROM expenses WHERE group_id = ? AND title = ? AND expense_date = ? AND amount = ?`
    );
    const insertExpense = db.prepare(
      `INSERT INTO expenses
        (group_id, payer_id, created_by, title, description, original_narration, amount, category, split_type, source, expense_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertShare = db.prepare(
      `INSERT OR IGNORE INTO expense_shares (expense_id, user_id, share_amount) VALUES (?, ?, ?)`
    );

    for (const exp of expenseDefs) {
      const shareSumPaise = exp.shares.reduce(
        (sum, s) => sum + Math.round(s.shareAmount * 100),
        0
      );
      if (shareSumPaise !== Math.round(exp.amount * 100)) {
        throw new Error(`Unbalanced shares for expense "${exp.title}"`);
      }

      const groupId = groupIds.get(exp.groupName);
      let row = findExpense.get(groupId, exp.title, exp.expenseDate, exp.amount);
      if (!row) {
        const result = insertExpense.run(
          groupId,
          userIds.get(exp.payerEmail),
          userIds.get(exp.createdByEmail),
          exp.title,
          exp.description,
          exp.originalNarration,
          exp.amount,
          exp.category,
          exp.splitType,
          exp.source,
          exp.expenseDate
        );
        row = { id: Number(result.lastInsertRowid) };
      }

      for (const share of exp.shares) {
        insertShare.run(row.id, userIds.get(share.email), share.shareAmount);
      }
    }

    const settlementDefs = [
      {
        groupName: 'Flat 302',
        fromEmail: 'prasanna@expense-splitter.dev',
        toEmail: 'dinesh@expense-splitter.dev',
        amount: 5000,
        paymentMethod: 'upi',
        note: 'Partial December rent transfer',
        settledAt: '2026-12-05T10:30:00Z',
      },
      {
        groupName: 'Flat 302',
        fromEmail: 'anshu@expense-splitter.dev',
        toEmail: 'dinesh@expense-splitter.dev',
        amount: 6000,
        paymentMethod: 'bank_transfer',
        note: 'December rent share',
        settledAt: '2026-12-07T14:15:00Z',
      },
      {
        groupName: 'Goa Trip',
        fromEmail: 'kishore@expense-splitter.dev',
        toEmail: 'irfan@expense-splitter.dev',
        amount: 800,
        paymentMethod: 'cash',
        note: 'Cab and scooter share',
        settledAt: '2026-12-14T09:00:00Z',
      },
    ];

    const findSettlement = db.prepare(
      `SELECT id FROM settlements
       WHERE group_id = ? AND from_user_id = ? AND to_user_id = ? AND amount = ? AND settled_at = ?`
    );
    const insertSettlement = db.prepare(
      `INSERT INTO settlements (group_id, from_user_id, to_user_id, amount, payment_method, note, settled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    for (const s of settlementDefs) {
      const groupId = groupIds.get(s.groupName);
      const fromId = userIds.get(s.fromEmail);
      const toId = userIds.get(s.toEmail);
      if (!findSettlement.get(groupId, fromId, toId, s.amount, s.settledAt)) {
        insertSettlement.run(
          groupId,
          fromId,
          toId,
          s.amount,
          s.paymentMethod,
          s.note,
          s.settledAt
        );
      }
    }
  });

  runSeed();

  const counts = {
    users: db.prepare(`SELECT COUNT(*) AS count FROM users`).get().count,
    groups: db.prepare(`SELECT COUNT(*) AS count FROM "groups"`).get().count,
    memberships: db.prepare(`SELECT COUNT(*) AS count FROM memberships`).get().count,
    expenses: db.prepare(`SELECT COUNT(*) AS count FROM expenses`).get().count,
    expense_shares: db.prepare(`SELECT COUNT(*) AS count FROM expense_shares`).get().count,
    settlements: db.prepare(`SELECT COUNT(*) AS count FROM settlements`).get().count,
  };

  console.log('Seed complete (idempotent). Row counts:', JSON.stringify(counts));
}

try {
  await seed();
} catch (err) {
  console.error('Seed failed:', err.message);
  process.exitCode = 1;
} finally {
  closeDb();
}
