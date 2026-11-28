import { createServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const categories = [
  ['panini', 'Panini'], ['merende', 'Merende'], ['bevande', 'Bevande']
];
const catalog = categories.flatMap(([category]) =>
  JSON.parse(readFileSync(new URL(`./menu/${category}.json`, import.meta.url), 'utf8'))
    .map(product => ({ ...product, category }))
);
const products = new Map(catalog.map(product => [product.id, product]));
const statuses = ['Ricevuto', 'In preparazione', 'Pronto', 'Ritirato'];
const tokenPattern = /^[a-f0-9]{48}$/;
const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/banco', ['banco.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/shared.js', ['shared.js', 'text/javascript; charset=utf-8']],
  ['/student.js', ['student.js', 'text/javascript; charset=utf-8']],
  ['/staff.js', ['staff.js', 'text/javascript; charset=utf-8']]
].map(([path, [file, contentType]]) => [
  path, [readFileSync(new URL(`../public/${file}`, import.meta.url)), contentType]
]));
const digest = value => createHash('sha256').update(value).digest();
const newToken = () => randomBytes(24).toString('hex');
const publicOrder = row => ({
  code: row.id.toString().padStart(4, '0'),
  state: row.state,
  status: statuses[row.state],
  items: JSON.parse(row.items),
  total: row.total,
  created: row.created
});

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function respond(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    throw new HttpError(415, 'Formato della richiesta non valido.');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 8192) {
      req.resume();
      throw new HttpError(413, 'Richiesta troppo grande.');
    }
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new HttpError(400, 'Richiesta non valida.');
  }
}

export function createBar({ database, password, secureCookie = false, trustProxy = false }) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new Error('BAR_PASSWORD deve avere tra 12 e 128 caratteri.');
  }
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
      created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS unavailable (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), is_open INTEGER NOT NULL);
    INSERT OR IGNORE INTO settings VALUES (1, 1);
  `);
  const findOrder = db.prepare('SELECT * FROM orders WHERE token = ?');
  const insertOrder = db.prepare('INSERT INTO orders (token, items, total, created) VALUES (?, ?, ?, ?)');
  const listOrders = db.prepare('SELECT * FROM orders WHERE state < 3 ORDER BY id');
  const completedOrders = db.prepare('SELECT * FROM orders WHERE state = 3 ORDER BY id DESC LIMIT 20');
  const stepOrder = db.prepare('UPDATE orders SET state = ? WHERE id = ? AND state = ?');
  const unavailable = db.prepare('SELECT id FROM unavailable');
  const findUnavailable = db.prepare('SELECT 1 FROM unavailable WHERE id = ?');
  const hideProduct = db.prepare('INSERT OR IGNORE INTO unavailable VALUES (?)');
  const showProduct = db.prepare('DELETE FROM unavailable WHERE id = ?');
  const readOpen = db.prepare('SELECT is_open FROM settings WHERE id = 1');
  const setOpen = db.prepare('UPDATE settings SET is_open = ? WHERE id = 1');
  const sessionDuration = 8 * 3600;
  const sessions = new Map();
  const attempts = new Map();
  const passwordHash = digest(password);
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [token, expiry] of sessions) if (expiry <= now) sessions.delete(token);
    for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
  }, 60_000).unref();

  function menu() {
    const soldOut = new Set(unavailable.all().map(row => row.id));
    return {
      open: Boolean(readOpen.get().is_open),
      categories: categories.map(([id, name]) => ({
        id, name,
        products: catalog.filter(product => product.category === id)
          .map(product => ({ ...product, available: !soldOut.has(product.id) }))
      }))
    };
  }

  function limit(req, action, max, window) {
    const forwarded = req.headers['x-forwarded-for'];
    const ip = (trustProxy && typeof forwarded === 'string' && forwarded.split(',').at(-1).trim())
      || req.socket.remoteAddress;
    const key = `${action}:${ip}`;
    const now = Date.now();
    let entry = attempts.get(key);
    if (!entry || entry.until <= now) {
      entry = { count: 0, until: now + window };
      attempts.set(key, entry);
    }
    if (++entry.count > max) throw new HttpError(429, 'Troppe richieste. Riprova fra poco.');
  }

  function sessionToken(req) {
    return /(?:^|;\s*)bar_session=([a-f0-9]{48})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
  }

  function requireStaff(req) {
    if ((sessions.get(sessionToken(req)) ?? 0) <= Date.now()) {
      throw new HttpError(401, 'Accedi al banco per continuare.');
    }
  }

  function sessionCookie(token, age) {
    return `bar_session=${token}; HttpOnly; SameSite=Strict; Path=/api/staff; Max-Age=${age}${secureCookie ? '; Secure' : ''}`;
  }

  function saveOrder({ token, items }) {
    if (typeof token !== 'string' || !tokenPattern.test(token)) {
      throw new HttpError(400, 'Ordine non valido.');
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = findOrder.get(token);
      if (existing) {
        db.exec('COMMIT');
        return [200, publicOrder(existing)];
      }
      if (!readOpen.get().is_open) throw new HttpError(409, 'Il banco ha sospeso le prenotazioni.');
      if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
        throw new HttpError(400, 'Seleziona almeno un prodotto.');
      }
      const seen = new Set();
      let total = 0;
      let count = 0;
      const lines = items.map(line => {
        const product = products.get(line?.id);
        const quantity = line?.quantity;
        if (!product || seen.has(product.id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
          throw new HttpError(400, 'Prodotto o quantità non validi.');
        }
        if (findUnavailable.get(product.id)) throw new HttpError(409, `${product.name} è esaurito.`);
        seen.add(product.id);
        count += quantity;
        total += product.price * quantity;
        return { id: product.id, name: product.name, price: product.price, quantity };
      });
      if (count > 20) throw new HttpError(400, 'Puoi ordinare fino a 20 pezzi.');
      insertOrder.run(token, JSON.stringify(lines), total, new Date().toISOString());
      const order = publicOrder(findOrder.get(token));
      db.exec('COMMIT');
      return [201, order];
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      const method = req.method;

      if (method === 'GET' && staticFiles.has(path)) {
        const [content, type] = staticFiles.get(path);
        res.writeHead(200, { 'Content-Type': type });
        return res.end(content);
      }
      if (method === 'GET' && path === '/api/menu') return respond(res, 200, menu());
      if (method === 'POST' && path === '/api/orders') {
        limit(req, 'order', 120, 60_000);
        return respond(res, ...saveOrder(await readBody(req)));
      }
      if (method === 'GET' && path === '/api/orders/current') {
        const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{48})$/)?.[1];
        const order = token && findOrder.get(token);
        if (!order) throw new HttpError(404, 'Ordine non trovato.');
        return respond(res, 200, publicOrder(order));
      }
      if (method === 'POST' && path === '/api/staff/login') {
        limit(req, 'login', 15, 5 * 60_000);
        const { password: value } = await readBody(req);
        if (typeof value !== 'string' || !timingSafeEqual(digest(value), passwordHash)) {
          throw new HttpError(401, 'Password del banco errata.');
        }
        sessions.delete(sessionToken(req));
        const token = newToken();
        sessions.set(token, Date.now() + sessionDuration * 1000);
        return respond(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(token, sessionDuration) });
      }
      if (path.startsWith('/api/staff/')) requireStaff(req);
      if (method === 'POST' && path === '/api/staff/logout') {
        await readBody(req);
        sessions.delete(sessionToken(req));
        return respond(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
      }
      if (method === 'GET' && path === '/api/staff/orders') {
        return respond(res, 200, { active: listOrders.all().map(publicOrder), completed: completedOrders.all().map(publicOrder) });
      }
      const orderMatch = /^\/api\/staff\/orders\/([0-9]{1,15})$/.exec(path);
      if (method === 'PATCH' && orderMatch) {
        const { state } = await readBody(req);
        requireStaff(req);
        if (!Number.isInteger(state) || state < 1 || state > 3) {
          throw new HttpError(400, 'Stato non valido.');
        }
        if (!stepOrder.run(state, Number(orderMatch[1]), state - 1).changes) {
          throw new HttpError(409, 'Lo stato è già cambiato. Aggiorna la coda.');
        }
        return respond(res, 200, { ok: true });
      }
      const productMatch = /^\/api\/staff\/products\/([a-z0-9-]+)$/.exec(path);
      if (method === 'PATCH' && productMatch) {
        const { available } = await readBody(req);
        requireStaff(req);
        const id = productMatch[1];
        if (!products.has(id) || typeof available !== 'boolean') throw new HttpError(400, 'Prodotto non valido.');
        (available ? showProduct : hideProduct).run(id);
        return respond(res, 200, menu());
      }
      if (method === 'PATCH' && path === '/api/staff/settings') {
        const { open } = await readBody(req);
        requireStaff(req);
        if (typeof open !== 'boolean') throw new HttpError(400, 'Impostazione non valida.');
        setOpen.run(Number(open));
        return respond(res, 200, menu());
      }
      throw new HttpError(404, 'Pagina non trovata.');
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      if (!res.headersSent && !res.destroyed) {
        respond(res, error.status ?? 500, { error: error.status ? error.message : 'Errore del server. Riprova.' });
      }
    }
  });
  server.once('close', () => {
    clearInterval(cleanup);
    db.close();
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const password = process.env.BAR_PASSWORD ?? newToken().slice(0, 20);
  const host = process.env.BAR_HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 3000);
  const server = createBar({
    database: process.env.BAR_DB ?? 'data/bar.sqlite',
    password,
    secureCookie: process.env.BAR_SECURE_COOKIE === '1',
    trustProxy: process.env.BAR_TRUST_PROXY === '1'
  });
  server.listen(port, host, () => {
    console.log(`Bar scolastico in ascolto su http://${host}:${server.address().port}`);
    if (!process.env.BAR_PASSWORD) console.log(`Password temporanea del banco: ${password}`);
  });
}
