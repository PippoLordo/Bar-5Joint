import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createBar } from '../src/server.js';

const password = 'prova-banco-24';
const classPassword = 'prova-classe-24';
async function start(database) {
  const server = createBar({ database, password, classPassword, classRoster: '["Rossi Anna"]' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let cookie;
  return {
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
    async request(path, { method = 'GET', body, staff, token } = {}) {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (staff && cookie) headers.Cookie = cookie;
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method, headers, body: JSON.stringify(body)
      });
      if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      const data = response.headers.get('content-type').includes('application/json')
        ? await response.json() : await response.text();
      return [response.status, data];
    }
  };
}

test('menù, coda su due client, riavvio e ritiro', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'bar5joint-test-'));
  const database = join(directory, 'bar.sqlite');
  let bar = await start(database);
  t.after(async () => {
    await bar.close();
    await rm(directory, { recursive: true, force: true });
  });
  const req = (...args) => bar.request(...args);
  const [, home] = await req('/');
  assert.match(home, /Il menù/);
  assert.match(home, /href="#ordine">Il tuo ordine<\/a>\s*<a[^>]+href="\/banco">Gestione ordini<\/a>/);
  assert.match((await req('/banco'))[1], /Password di gestione/);
  const [menuStatus, menu] = await req('/api/menu');
  assert.equal(menuStatus, 200);
  assert.deepEqual(menu.categories.map(category => category.id), ['panini', 'merende', 'bevande', 'speciali']);
  assert.deepEqual(menu.categories.map(category => category.products.length), [6, 8, 3, 3]);
  assert.equal(menu.categories[0].products.find(product => product.id === 'prosciutto').price, 170);
  assert.equal(menu.categories[1].products.find(product => product.id === 'masticante').price, 20);
  assert.equal(menu.categories[2].products.find(product => product.id === 'acqua-2l').price, 150);
  assert.deepEqual(menu.categories[3].products.map(({ id, price }) => [id, price]), [
    ['gta-6', 7999], ['ps5', 64999], ['doddis-special', 10000]
  ]);
  for (const item of menu.categories.flatMap(category => category.products)) {
    assert.match(item.image, /^\/menu-images\/[a-z0-9-]+\.webp$/);
    assert.equal((await req(item.image))[0], 200);
  }

  const token = 'a'.repeat(48);
  const body = { token, classPassword, recipient: 'Rossi Anna', items: [{ id: 'prosciutto', quantity: 2, price: 1 }, { id: 'acqua-2l', quantity: 1 }] };
  const responses = await Promise.all([
    req('/api/orders', { method: 'POST', body }),
    req('/api/orders', { method: 'POST', body })
  ]);
  assert.deepEqual(responses.map(result => result[0]).sort(), [200, 201]);
  const order = responses[0][1];
  assert.equal(order.total, 490);
  assert.equal(order.recipient, 'Rossi Anna');
  assert.equal(order.code, responses[1][1].code);
  assert.equal((await req('/api/orders/current', { token: 'b'.repeat(48) }))[0], 404);
  assert.equal((await req('/api/staff/orders'))[0], 401);
  assert.equal((await req('/api/staff/login', { method: 'POST', body: { password: 'sbagliata' } }))[0], 401);
  const login = () => req('/api/staff/login', { method: 'POST', body: { password } });
  const update = (path, body) => req(path, { method: 'PATCH', staff: true, body });
  const step = state => update(`/api/staff/orders/${order.code}`, { state });
  assert.equal((await login())[0], 200);
  assert.deepEqual((await req('/api/staff/orders', { staff: true }))[1].active.map(row => row.code), [order.code]);
  assert.equal((await step(2))[0], 409);
  assert.equal((await step(1))[0], 200);
  await bar.close();
  bar = await start(database);

  assert.equal((await req('/api/orders/current', { token }))[1].status, 'In preparazione');
  assert.equal((await login())[0], 200);
  assert.equal((await step(2))[0], 200);
  assert.equal((await req('/api/orders/current', { token }))[1].status, 'Pronto');
  assert.equal((await step(3))[0], 200);
  assert.equal((await req('/api/orders/current', { token }))[1].state, 3);
  const closed = (await req('/api/staff/orders', { staff: true }))[1];
  assert.deepEqual(closed.active, []);
  assert.equal(closed.completed[0].code, order.code);
  assert.equal((await update('/api/staff/products/acqua-2l', { available: false }))[0], 200);
  assert.equal((await req('/api/orders', { method: 'POST', body: { ...body, token: 'c'.repeat(48) } }))[0], 409);
  assert.equal((await update('/api/staff/products/acqua-2l', { available: true }))[0], 200);
  assert.equal((await update('/api/staff/settings', { open: false }))[0], 200);
  assert.equal((await req('/api/orders', { method: 'POST', body: { ...body, token: 'd'.repeat(48) } }))[0], 409);
  assert.equal((await req('/api/orders', { method: 'POST', body }))[0], 200);
  assert.equal((await update('/api/staff/settings', { open: true }))[0], 200);
  assert.equal((await req('/api/staff/logout', { method: 'POST', staff: true, body: {} }))[0], 200);
  assert.equal((await req('/api/staff/orders', { staff: true }))[0], 401);
});
