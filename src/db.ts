import * as SQLite from 'expo-sqlite';
import type { NewTransaction, Transaction } from './types';

const db = SQLite.openDatabaseSync('budget.db');

export function initDb(): void {
  db.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN ('expense','income')),
      amount INTEGER NOT NULL,
      category TEXT NOT NULL,
      memo TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      createdAt INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date);
  `);
}

/** month: 'YYYY-MM' */
export async function getTransactionsByMonth(month: string): Promise<Transaction[]> {
  return db.getAllAsync<Transaction>(
    `SELECT * FROM transactions WHERE substr(date,1,7) = ? ORDER BY date DESC, createdAt DESC`,
    [month],
  );
}

export async function addTransaction(tx: NewTransaction): Promise<void> {
  await db.runAsync(
    `INSERT INTO transactions (type, amount, category, memo, date, createdAt) VALUES (?,?,?,?,?,?)`,
    [tx.type, tx.amount, tx.category, tx.memo, tx.date, Date.now()],
  );
}

export async function updateTransaction(id: number, tx: NewTransaction): Promise<void> {
  await db.runAsync(
    `UPDATE transactions SET type=?, amount=?, category=?, memo=?, date=? WHERE id=?`,
    [tx.type, tx.amount, tx.category, tx.memo, tx.date, id],
  );
}

export async function deleteTransaction(id: number): Promise<void> {
  await db.runAsync(`DELETE FROM transactions WHERE id=?`, [id]);
}
