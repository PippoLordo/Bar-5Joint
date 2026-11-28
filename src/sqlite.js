import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function createSqliteStore(database) {
  if (database !== ':memory:') mkdirSync(dirname(resolve(database)), { recursive: true });
  const db = new DatabaseSync(database);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL UNIQUE,
      state INTEGER NOT NULL DEFAULT 0 CHECK (state BETWEEN 0 AND 3),
      items TEXT NOT NULL,
      total INTEGER NOT NULL,
      created TEXT NOT NULL,
      recipient TEXT
    );
    CREATE TABLE IF NOT EXISTS unavailable (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), is_open INTEGER NOT NULL);
    INSERT OR IGNORE INTO settings VALUES (1, 1);
  `);
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!db.prepare('PRAGMA table_info(orders)').all().some(column => column.name === 'recipient')) {
      db.exec('ALTER TABLE orders ADD COLUMN recipient TEXT');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    db.close();
    throw error;
  }

  const find = db.prepare('SELECT * FROM orders WHERE token = ?');
  const insert = db.prepare('INSERT INTO orders (token, items, total, created, recipient) VALUES (?, ?, ?, ?, ?)');
  const active = db.prepare('SELECT * FROM orders WHERE state < 3 ORDER BY id');
  const completed = db.prepare('SELECT * FROM orders WHERE state = 3 ORDER BY id DESC LIMIT 20');
  const step = db.prepare('UPDATE orders SET state = ? WHERE id = ? AND state = ?');
  const unavailable = db.prepare('SELECT id FROM unavailable');
  const hideProduct = db.prepare('INSERT OR IGNORE INTO unavailable VALUES (?)');
  const showProduct = db.prepare('DELETE FROM unavailable WHERE id = ?');
  const readOpen = db.prepare('SELECT is_open FROM settings WHERE id = 1');
  const setOpen = db.prepare('UPDATE settings SET is_open = ? WHERE id = 1');
  const fromRow = row => row && { ...row, items: JSON.parse(row.items) };
  const getMenuState = () => ({
    open: Boolean(readOpen.get().is_open),
    unavailable: unavailable.all().map(row => row.id)
  });

  return {
    getMenuState,
    findOrder: token => fromRow(find.get(token)),
    listOrders: () => ({ active: active.all().map(fromRow), completed: completed.all().map(fromRow) }),
    stepOrder: (id, state) => Boolean(step.run(state, id, state - 1).changes),
    setAvailable: (id, available) => (available ? showProduct : hideProduct).run(id),
    setOpen: open => setOpen.run(Number(open)),
    close: () => db.close(),
    addOrder(token, build) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const existing = fromRow(find.get(token));
        if (existing) {
          db.exec('COMMIT');
          return { order: existing, created: false };
        }
        const order = build(getMenuState());
        const { lastInsertRowid } = insert.run(token, JSON.stringify(order.items), order.total, order.created, order.recipient ?? null);
        db.exec('COMMIT');
        return { order: { ...order, id: Number(lastInsertRowid), state: 0 }, created: true };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
  };
}
