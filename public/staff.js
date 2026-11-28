import { api, el, errorText, euro, message } from './shared.js';

const byId = id => document.getElementById(id);
const login = byId('login');
const workspace = byId('workspace');
const logout = byId('logout');
const notice = byId('staff-message');
const actions = ['Inizia preparazione', 'Segna come pronto', 'Conferma ritiro'];
const time = new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' });
let working = false;
let refreshing = false;
let lastOrders;
let lastMenu;
let signedIn = false;

function switchView(isSignedIn) {
  signedIn = isSignedIn;
  login.hidden = isSignedIn;
  workspace.hidden = !isSignedIn;
  logout.hidden = !isSignedIn;
}

function renderOrders(orders, target, emptyMessage) {
  target.replaceChildren();
  if (!orders.length) target.append(el('p', 'muted', emptyMessage));
  for (const order of orders) {
    const article = el('article', 'panel order-card');
    const header = el('header', 'section-head');
    header.append(el('h3', 'order-code', `#${order.code}`), el('span', 'pill', order.status));
    const lines = el('ul');
    for (const item of order.items) lines.append(el('li', '', `${item.quantity} × ${item.name}`));
    const total = el('div', 'total');
    total.append(el('strong', '', euro(order.total)));
    if (order.state < 3) {
      const button = el('button', 'button primary', actions[order.state]);
      button.type = 'button';
      button.dataset.focus = `order-${order.code}`;
      button.setAttribute('aria-label', `${actions[order.state]} per l’ordine ${order.code}`);
      button.addEventListener('click', () =>
        mutate(`/api/staff/orders/${order.code}`, { state: order.state + 1 }, button));
      total.append(button);
    }
    article.append(header, el('p', 'muted', time.format(new Date(order.created))), lines, total);
    target.append(article);
  }
}

function renderStock(menu) {
  const status = byId('open-status');
  status.textContent = menu.open ? 'Prenotazioni aperte' : 'Prenotazioni sospese';
  status.classList.toggle('closed', !menu.open);
  const toggle = byId('toggle-open');
  toggle.textContent = menu.open ? 'Sospendi prenotazioni' : 'Riapri prenotazioni';
  toggle.onclick = () => mutate('/api/staff/settings', { open: !menu.open }, toggle);
  const target = byId('stock');
  target.replaceChildren();
  for (const category of menu.categories) {
    target.append(el('h3', '', category.name));
    for (const item of category.products) {
      const row = el('div', 'stock-row');
      const name = el('span', '', item.name);
      const button = el('button', 'button outline', item.available ? 'Segna esaurito' : 'Rendi disponibile');
      button.type = 'button';
      button.dataset.focus = `stock-${item.id}`;
      button.setAttribute('aria-label', `${button.textContent} · ${item.name}`);
      button.addEventListener('click', () =>
        mutate(`/api/staff/products/${item.id}`, { available: !item.available }, button));
      row.append(name, button);
      target.append(row);
    }
  }
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const [orders, menu] = await Promise.all([api('/api/staff/orders'), api('/api/menu')]);
    switchView(true);
    const focus = document.activeElement?.dataset.focus;
    const ordersVersion = JSON.stringify(orders);
    const menuVersion = JSON.stringify(menu);
    if (ordersVersion !== lastOrders) {
      lastOrders = ordersVersion;
      renderOrders(orders.active, byId('active'), 'Nessun ordine in coda.');
      renderOrders(orders.completed, byId('completed'), 'Nessun ordine ritirato.');
    }
    if (menuVersion !== lastMenu) {
      lastMenu = menuVersion;
      renderStock(menu);
    }
    if (focus) [...workspace.querySelectorAll('[data-focus]')].find(button => button.dataset.focus === focus)?.focus();
  } catch (error) {
    if (error.status === 401) {
      if (signedIn) message(notice, 'Sessione scaduta. Accedi di nuovo al banco.');
      switchView(false);
    } else {
      if (!signedIn) switchView(false);
      message(notice, errorText(error));
    }
  } finally {
    refreshing = false;
  }
}

async function mutate(path, body, button) {
  if (working || refreshing) return;
  working = true;
  button.disabled = true;
  message(notice);
  try {
    await api(path, { method: 'PATCH', body });
  } catch (error) {
    message(notice, errorText(error));
  } finally {
    await refresh();
    working = false;
    button.disabled = false;
  }
}

byId('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const password = byId('password');
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  message(notice);
  try {
    await api('/api/staff/login', { method: 'POST', body: { password: password.value } });
    password.value = '';
    await refresh();
  } catch (error) {
    message(notice, errorText(error));
  } finally {
    button.disabled = false;
  }
});

logout.addEventListener('click', async () => {
  if (working || refreshing) return;
  try {
    await api('/api/staff/logout', { method: 'POST', body: {} });
    switchView(false);
    message(notice);
    byId('password').focus();
  } catch (error) {
    if (error.status === 401) switchView(false);
    else message(notice, errorText(error));
  }
});
byId('reload').addEventListener('click', () => {
  if (working) return;
  message(notice);
  refresh();
});
await refresh();
setInterval(() => {
  if (signedIn && !document.hidden && !working) refresh();
}, 4000);
