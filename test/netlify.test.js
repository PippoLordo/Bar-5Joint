import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../src/api.js';
import { createBlobStorage } from '../src/blob-store.js';

function blobService() {
  const documents = new Map();
  let revision = 0;
  return {
    async getWithMetadata(key, options) {
      assert.equal(options.consistency, 'strong');
      return structuredClone(documents.get(key)) ?? null;
    },
    async setJSON(key, value, { onlyIfNew, onlyIfMatch }) {
      const current = documents.get(key);
      const allowed = onlyIfNew ? !current : current?.etag === onlyIfMatch;
      if (!allowed) return { modified: false };
      documents.set(key, { etag: `"${++revision}"`, data: structuredClone(value) });
      return { modified: true };
    }
  };
}

const password = 'password-test-netlify';
const classPassword = 'classe-test-netlify';
const base = 'https://bar.example';
const token = number => number.toString(16).padStart(48, '0');

function call(handler, path, { body, method = 'GET', headers = {} } = {}) {
  const request = new Request(base + path, {
    method,
    headers: { ...headers, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    body: JSON.stringify(body)
  });
  return handler(request);
}

test('Netlify: istanze separate condividono ordini, disponibilità e sessioni', async () => {
  const store = blobService();
  const instance = () => createApi({ ...createBlobStorage(store), password, classPassword, secureCookie: true });
  const staff = instance();
  const login = await call(staff, '/api/staff/login', { method: 'POST', body: { password } });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly; SameSite=Strict; Path=\/api\/staff; Max-Age=28800; Secure$/);

  const place = id => call(instance(), '/api/orders', {
    method: 'POST',
    body: { token: token(id), classPassword, items: [{ id: 'acqua-2l', quantity: 2 }, { id: 'doddis-special', quantity: 1 }] }
  });
  const concurrent = await Promise.all([place(1), place(1), place(2), place(3)]);
  assert.deepEqual(concurrent.map(response => response.status).sort(), [200, 201, 201, 201]);
  const data = await Promise.all(concurrent.map(response => response.json()));
  assert.equal(data[0].code, data[1].code);
  assert.equal(data[0].total, 10300);

  const headers = { Cookie: cookie.split(';')[0] };
  const response = await call(instance(), '/api/staff/orders?menu=1', { headers });
  const { active: queue, menu } = await response.json();
  assert.equal(menu.open, true);
  assert.deepEqual(menu.categories.map(category => category.id), ['panini', 'merende', 'bevande', 'speciali']);
  const ordersOnly = await call(instance(), '/api/staff/orders', { headers });
  assert.equal((await ordersOnly.json()).menu, undefined);
  assert.deepEqual(queue.map(order => order.code), ['0001', '0002', '0003']);
  for (let state = 1; state <= 3; state++) {
    const step = await call(instance(), `/api/staff/orders/${data[0].code}`, {
      method: 'PATCH', body: { state }, headers
    });
    assert.equal(step.status, 200);
  }

  const status = await call(instance(), '/api/orders/current', { headers: { Authorization: `Bearer ${token(1)}` } });
  assert.equal((await status.json()).status, 'Ritirato');
  await call(instance(), '/api/staff/products/acqua-2l', { method: 'PATCH', headers, body: { available: false } });
  assert.equal((await place(4)).status, 409);
  await call(instance(), '/api/staff/settings', { method: 'PATCH', headers, body: { open: false } });
  assert.equal((await (await call(instance(), '/api/menu')).json()).open, false);
  assert.equal((await call(instance(), '/api/staff/logout', { method: 'POST', headers, body: {} })).status, 200);
  assert.equal((await call(instance(), '/api/staff/orders', { headers })).status, 401);
});

test('Netlify: un deploy senza password mostra il listino e sospende gli ordini', async () => {
  const handler = createApi({ ...createBlobStorage(blobService()), secureCookie: true });
  const response = await call(handler, '/api/menu');
  const menu = await response.json();
  assert.equal(menu.open, false);
  assert.equal(menu.categories.length, 4);
  const order = await call(handler, '/api/orders', { method: 'POST', body: {} });
  assert.equal(order.status, 503);
});

test('gli ordini richiedono la password della classe, distinta da quella della gestione', async () => {
  const store = blobService();
  const instance = (secret = classPassword) => createApi({
    ...createBlobStorage(store), password, classPassword: secret, secureCookie: true
  });
  const request = (handler, fields = {}) => call(handler, '/api/orders', {
    method: 'POST', body: { token: token(1), items: [{ id: 'acqua-2l', quantity: 1 }], ...fields }
  });
  const handler = instance();
  assert.equal((await request(handler)).status, 401);
  assert.equal((await request(handler, { classPassword: password })).status, 401);
  assert.equal((await request(instance(password), { classPassword: password })).status, 503);
  assert.equal((await request(handler, { classPassword })).status, 201);
  assert.equal((await request(handler, { classPassword: 'password-vecchia' })).status, 401);
  assert.equal((await request(handler, { classPassword })).status, 200);
  const login = await call(handler, '/api/staff/login', { method: 'POST', body: { password: classPassword } });
  assert.equal(login.status, 401);
});
