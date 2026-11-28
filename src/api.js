import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import panini from './menu/panini.json' with { type: 'json' };
import merende from './menu/merende.json' with { type: 'json' };
import bevande from './menu/bevande.json' with { type: 'json' };
import speciali from './menu/speciali.json' with { type: 'json' };

const categories = [
  ['panini', 'Panini'], ['merende', 'Merende'], ['bevande', 'Bevande'], ['speciali', 'Speciali']
];
const catalog = [panini, merende, bevande, speciali].flatMap((items, index) =>
  items.map(product => ({
    ...product,
    category: categories[index][0],
    image: `/menu-images/${product.id}.webp`
  }))
);
const products = new Map(catalog.map(product => [product.id, product]));
const statuses = ['Ricevuto', 'In preparazione', 'Pronto', 'Ritirato'];
const tokenPattern = /^[a-f0-9]{48}$/;
const digest = value => createHash('sha256').update(value).digest();
export const newToken = () => randomBytes(24).toString('hex');

const publicOrder = row => ({
  code: row.id.toString().padStart(4, '0'),
  state: row.state,
  status: statuses[row.state],
  items: row.items,
  recipient: row.recipient ?? null,
  total: row.total,
  created: row.created
});

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function respond(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }
  });
}

async function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') ?? '')) {
    throw new HttpError(415, 'Formato della richiesta non valido.');
  }
  if (Number(req.headers.get('content-length')) > 8192) {
    throw new HttpError(413, 'Richiesta troppo grande.');
  }
  const chunks = [];
  let size = 0;
  const reader = req.body?.getReader();
  if (reader) {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 8192) throw new HttpError(413, 'Richiesta troppo grande.');
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new HttpError(400, 'Richiesta non valida.');
  }
}

function menu({ open, unavailable }) {
  const soldOut = new Set(unavailable);
  return {
    open,
    categories: categories.map(([id, name]) => ({
      id, name,
      products: catalog.filter(product => product.category === id)
        .map(product => ({ ...product, available: !soldOut.has(product.id) }))
    }))
  };
}

function buildOrder({ open, unavailable }, items) {
  if (!open) throw new HttpError(409, 'Il banco ha sospeso le prenotazioni.');
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
    throw new HttpError(400, 'Seleziona almeno un prodotto.');
  }
  const soldOut = new Set(unavailable);
  const seen = new Set();
  let total = 0;
  let count = 0;
  const lines = items.map(line => {
    const product = products.get(line?.id);
    const quantity = line?.quantity;
    if (!product || seen.has(product.id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      throw new HttpError(400, 'Prodotto o quantità non validi.');
    }
    if (soldOut.has(product.id)) throw new HttpError(409, `${product.name} è esaurito.`);
    seen.add(product.id);
    count += quantity;
    total += product.price * quantity;
    return { id: product.id, name: product.name, price: product.price, quantity };
  });
  if (count > 20) throw new HttpError(400, 'Puoi ordinare fino a 20 pezzi.');
  return { items: lines, total, created: new Date().toISOString() };
}

const hashPassword = value => typeof value === 'string' && value.length >= 12 && value.length <= 128
  ? digest(value) : null;
const matchesPassword = (value, hash) => typeof value === 'string' && timingSafeEqual(digest(value), hash);

function parseRecipients(value) {
  try {
    const names = JSON.parse(value);
    if (!Array.isArray(names) || !names.every(name => typeof name === 'string')) return [];
    return [...new Set(names.map(name => name.trim()).filter(Boolean))].sort(new Intl.Collator('it').compare);
  } catch {
    return [];
  }
}

export function createApi({ orders, sessions, password, classPassword, classRoster = '', secureCookie = false, limit = () => {} }) {
  const sessionDuration = 8 * 3600;
  const passwordHash = hashPassword(password);
  const classHash = hashPassword(classPassword);
  const recipients = parseRecipients(classRoster);
  const recipientNames = new Set(recipients);
  const checkoutConfigured = Boolean(
    passwordHash && classHash && recipients.length && !timingSafeEqual(passwordHash, classHash)
  );

  function requireClassPassword(value) {
    if (!checkoutConfigured) throw new HttpError(503, 'Le prenotazioni non sono ancora configurate.');
    if (!matchesPassword(value, classHash)) throw new HttpError(401, 'Password della classe errata.');
  }
  const currentMenu = async () => {
    const state = passwordHash ? await orders.getMenuState() : { unavailable: [], open: false };
    return menu({ ...state, open: checkoutConfigured && state.open });
  };

  const sessionKey = token => token && createHmac('sha256', passwordHash).update(token).digest('hex');

  async function requireStaff(token) {
    if ((await sessions.get(sessionKey(token)) ?? 0) <= Date.now()) {
      throw new HttpError(401, 'Accedi alla gestione per continuare.');
    }
  }

  function sessionCookie(token, age) {
    return `bar_session=${token}; HttpOnly; SameSite=Strict; Path=/api/staff; Max-Age=${age}${secureCookie ? '; Secure' : ''}`;
  }

  return async (req, ip) => {
    try {
      const { pathname: path, searchParams } = new URL(req.url);
      const method = req.method;
      if (method === 'GET' && path === '/api/menu') return respond(await currentMenu());
      if (method === 'POST' && path === '/api/orders/recipients') {
        limit(ip, 'order', 120, 60_000);
        const { classPassword: value } = await readBody(req);
        requireClassPassword(value);
        return respond({ recipients });
      }
      if (method === 'POST' && path === '/api/orders') {
        limit(ip, 'order', 120, 60_000);
        const { token, items, classPassword: value, recipient } = await readBody(req);
        requireClassPassword(value);
        if (typeof token !== 'string' || !tokenPattern.test(token)) throw new HttpError(400, 'Ordine non valido.');
        const { order, created } = await orders.addOrder(token, state => {
          if (!recipientNames.has(recipient)) throw new HttpError(400, 'Scegli un destinatario dall’elenco della classe.');
          return { ...buildOrder(state, items), recipient };
        });
        return respond(publicOrder(order), created ? 201 : 200);
      }
      if (method === 'GET' && path === '/api/orders/current') {
        const token = req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{48})$/)?.[1];
        const order = token && await orders.findOrder(token);
        if (!order) throw new HttpError(404, 'Ordine non trovato.');
        return respond(publicOrder(order));
      }

      if (path.startsWith('/api/staff/') && !passwordHash) throw new HttpError(503, 'La gestione ordini non è ancora configurata.');
      const session = /(?:^|;\s*)bar_session=([a-f0-9]{48})(?:;|$)/.exec(req.headers.get('cookie') ?? '')?.[1];
      if (method === 'POST' && path === '/api/staff/login') {
        limit(ip, 'login', 15, 5 * 60_000);
        const { password: value } = await readBody(req);
        if (!matchesPassword(value, passwordHash)) {
          throw new HttpError(401, 'Password di gestione errata.');
        }
        const token = newToken();
        await sessions.set(sessionKey(token), Date.now() + sessionDuration * 1000, sessionKey(session));
        return respond({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token, sessionDuration) });
      }
      if (path.startsWith('/api/staff/')) await requireStaff(session);
      if (method === 'POST' && path === '/api/staff/logout') {
        await readBody(req);
        await sessions.delete(sessionKey(session));
        return respond({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
      }
      if (method === 'GET' && path === '/api/staff/orders') {
        const { active, completed } = await orders.listOrders();
        const data = { active: active.map(publicOrder), completed: completed.map(publicOrder) };
        if (searchParams.get('menu') === '1') data.menu = await currentMenu();
        return respond(data);
      }
      const orderMatch = /^\/api\/staff\/orders\/([0-9]{1,15})$/.exec(path);
      if (method === 'PATCH' && orderMatch) {
        const { state } = await readBody(req);
        await requireStaff(session);
        if (!Number.isInteger(state) || state < 1 || state > 3) throw new HttpError(400, 'Stato non valido.');
        if (!await orders.stepOrder(Number(orderMatch[1]), state)) {
          throw new HttpError(409, 'Lo stato è già cambiato. Aggiorna la coda.');
        }
        return respond({ ok: true });
      }
      const productMatch = /^\/api\/staff\/products\/([a-z0-9-]+)$/.exec(path);
      if (method === 'PATCH' && productMatch) {
        const { available } = await readBody(req);
        await requireStaff(session);
        const id = productMatch[1];
        if (!products.has(id) || typeof available !== 'boolean') throw new HttpError(400, 'Prodotto non valido.');
        await orders.setAvailable(id, available);
        return respond(await currentMenu());
      }
      if (method === 'PATCH' && path === '/api/staff/settings') {
        const { open } = await readBody(req);
        await requireStaff(session);
        if (typeof open !== 'boolean') throw new HttpError(400, 'Impostazione non valida.');
        await orders.setOpen(open);
        return respond(await currentMenu());
      }
      throw new HttpError(404, 'Pagina non trovata.');
    } catch (error) {
      const status = error instanceof HttpError || [429, 503].includes(error.status) ? error.status : 500;
      if (status === 500) console.error(error);
      return respond({ error: status === 500 ? 'Errore del server. Riprova.' : error.message }, status);
    }
  };
}
