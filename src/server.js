import { createServer } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pipeline, Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { createApi, newToken } from './api.js';
import { createSqliteStore } from './sqlite.js';

const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/banco', ['banco.html', 'text/html; charset=utf-8']],
  ['/favicon.png', ['favicon.png', 'image/png']],
  ['/brand-mark.png', ['brand-mark.png', 'image/png']],
  ['/hero-bar.webp', ['hero-bar.webp', 'image/webp']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/shared.js', ['shared.js', 'text/javascript; charset=utf-8']],
  ['/student.js', ['student.js', 'text/javascript; charset=utf-8']],
  ['/staff.js', ['staff.js', 'text/javascript; charset=utf-8']]
].map(([path, [file, contentType]]) => [
  path, [readFileSync(new URL(`../public/${file}`, import.meta.url)), contentType]
]));

const thumbnailDirectory = new URL('../public/menu-images/', import.meta.url);
for (const file of readdirSync(thumbnailDirectory)) {
  if (!file.endsWith('.webp')) continue;
  staticFiles.set(`/menu-images/${file}`, [
    readFileSync(new URL(file, thumbnailDirectory)), 'image/webp'
  ]);
}

export function createBar({ database, password, classPassword, classRoster, secureCookie = false, trustProxy = false }) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new Error('BAR_PASSWORD deve avere tra 12 e 128 caratteri.');
  }
  const orders = createSqliteStore(database);
  const sessions = new Map();
  const attempts = new Map();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [token, expiry] of sessions) if (expiry <= now) sessions.delete(token);
    for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
  }, 60_000).unref();

  const api = createApi({
    orders, password, classPassword, classRoster, secureCookie,
    sessions: {
      get: token => sessions.get(token),
      set(token, expires, oldToken) {
        sessions.delete(oldToken);
        sessions.set(token, expires);
      },
      delete: token => sessions.delete(token)
    },
    limit(ip, action, max, window) {
      const key = `${action}:${ip}`;
      const now = Date.now();
      let entry = attempts.get(key);
      if (!entry || entry.until <= now) {
        entry = { count: 0, until: now + window };
        attempts.set(key, entry);
      }
      if (++entry.count > max) {
        const error = new Error('Troppe richieste. Riprova fra poco.');
        error.status = 429;
        throw error;
      }
    }
  });

  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && staticFiles.has(url.pathname)) {
        const [content, type] = staticFiles.get(url.pathname);
        res.writeHead(200, { 'Content-Type': type });
        return res.end(content);
      }
      const forwarded = req.headers['x-forwarded-for'];
      const ip = (trustProxy && typeof forwarded === 'string' && forwarded.split(',').at(-1).trim())
        || req.socket.remoteAddress;
      const incoming = new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(!['GET', 'HEAD'].includes(req.method) && { body: Readable.toWeb(req), duplex: 'half' })
      });
      const result = await api(incoming, ip);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      pipeline(Readable.fromWeb(result.body), res, error => {
        if (error && !req.destroyed) console.error(error);
      });
    } catch (error) {
      console.error(error);
      if (!res.headersSent && !res.destroyed) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Errore del server. Riprova.' }));
      }
    }
  });
  server.once('close', () => {
    clearInterval(cleanup);
    orders.close();
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const password = process.env.BAR_PASSWORD ?? newToken().slice(0, 20);
  const classPassword = process.env.CLASS_PASSWORD ?? newToken().slice(0, 20);
  const host = process.env.BAR_HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 3000);
  const server = createBar({
    database: process.env.BAR_DB ?? 'data/bar.sqlite',
    password,
    classPassword,
    classRoster: process.env.CLASS_ROSTER ?? '["Alunno di prova"]',
    secureCookie: process.env.BAR_SECURE_COOKIE === '1',
    trustProxy: process.env.BAR_TRUST_PROXY === '1'
  });
  server.listen(port, host, () => {
    console.log(`Bar scolastico in ascolto su http://${host}:${server.address().port}`);
    if (!process.env.CLASS_PASSWORD) console.log(`Password temporanea della classe: ${classPassword}`);
    if (!process.env.BAR_PASSWORD) console.log(`Password temporanea del banco: ${password}`);
  });
}
