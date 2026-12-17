import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { bookTitle, businessDeadline, policy, price, scenarioDefinitions } from './policy.mjs';

export function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + '.' + scryptSync(password, salt, 64).toString('hex');
}
export function passwordMatches(password, saved) {
  const [salt, key] = saved.split('.');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(key, 'hex'));
}

export function openStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, passwordHash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), expiresAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scenarios (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL UNIQUE REFERENCES users(id), practicePassword TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, amount INTEGER NOT NULL,
      status TEXT NOT NULL, createdAt TEXT NOT NULL, consentAt TEXT NOT NULL, policySnapshot TEXT NOT NULL,
      scenario TEXT REFERENCES scenarios(id), scenarioNow TEXT, paymentKey TEXT UNIQUE,
      confirmNonce TEXT NOT NULL, cancelNonce TEXT NOT NULL, providerApprovedAt TEXT, paidAt TEXT, provisionDueAt TEXT,
      availableAt TEXT, firstOpenedAt TEXT, reviewRequestedAt TEXT, refundRequestedAt TEXT,
      refundDueAt TEXT, refundedAt TEXT, recordedDecision TEXT, recordedReason TEXT, customerReason TEXT
    );
    CREATE INDEX IF NOT EXISTS orders_by_owner ON orders(userId, createdAt);
  `);
  db.exec('BEGIN IMMEDIATE');
  try {
    const fields = new Set(db.prepare('PRAGMA table_info(orders)').all().map(row => row.name));
    for (const [column,type] of [['providerCanceledAt','TEXT'],['providerCancelTransactionKey','TEXT'],['providerBalanceAmount','INTEGER'],['disclosureConfirmedAt','TEXT']]) {
      if (!fields.has(column)) db.exec('ALTER TABLE orders ADD COLUMN '+column+' '+type);
    }
    // Refresh only untouched, synthetic starter fixtures made by the first classroom build.
    db.prepare(`UPDATE orders SET policySnapshot=? WHERE scenario IS NOT NULL AND status='PAID'
      AND json_extract(policySnapshot,'$.version')='2026-12-17.1' AND json_extract(policySnapshot,'$.terms') IS NULL`).run(JSON.stringify(policy));
    for (const [index, [id]] of scenarioDefinitions.entries()) {
      if (db.prepare('SELECT id FROM scenarios WHERE id = ?').get(id)) continue;
      const userId = randomUUID();
      const password = randomBytes(12).toString('base64url');
      db.prepare('INSERT INTO users VALUES (?, ?, ?, ?)').run(userId, id.toLowerCase() + '@book.local', id + ' 실습 독자', passwordHash(password));
      db.prepare('INSERT INTO scenarios VALUES (?, ?, ?)').run(id, userId, password);
      const paid = '2026-12-14T01:00:00.000Z';
      const due = businessDeadline(paid, 1);
      const available = index < 2 ? null : index % 2 === 0 ? '2026-12-15T04:00:00.000Z' : '2026-12-16T01:00:00.000Z';
      const opened = index < 4 ? null : new Date(Date.parse(available) + 1800000).toISOString();
      const now = index === 0 ? '2026-12-15T06:00:00.000Z' : '2026-12-17T01:00:00.000Z';
      db.prepare(`INSERT INTO orders
        (id,userId,title,amount,status,createdAt,consentAt,policySnapshot,scenario,scenarioNow,
         confirmNonce,cancelNonce,paidAt,provisionDueAt,availableAt,firstOpenedAt)
        VALUES (?,?,?,?,'PAID',?,?,?,?,?,?,?,?,?,?,?)`).run(
        'practice-' + randomUUID(), userId, bookTitle, price, paid, paid, JSON.stringify(policy),
        id, now, randomUUID(), randomUUID(), paid, due, available, opened);
    }
    db.prepare('UPDATE orders SET disclosureConfirmedAt=consentAt WHERE scenario IS NOT NULL AND disclosureConfirmedAt IS NULL').run();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    db.close();
    throw error;
  }
  return db;
}
