import { api, el, errorText, euro, message } from './shared.js';

const byId = id => document.getElementById(id);
const login = byId('login');
const workspace = byId('workspace');
const logout = byId('logout');
const notice = byId('staff-message');
const actions = ['Inizia preparazione', 'Segna come pronto', 'Conferma ritiro'];
const time = new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' });
let working = false;
let refreshInFlight;
let lastRefreshAt = 0;
let lastMenuAt = 0;
let lastOrders;
let lastMenu;
let signedIn = false;
const refreshInterval = 16_000;
const menuInterval = 90_000;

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
    article.append(header);
    if (order.recipient) article.append(el('p', 'order-recipient', `Da consegnare a ${order.recipient}`));
    article.append(el('p', 'muted', time.format(new Date(order.created))), lines, total);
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

function displayMenu(menu) {
  lastMenuAt = Date.now();
  const version = JSON.stringify(menu);
  if (version === lastMenu) return;
  lastMenu = version;
  renderStock(menu);
}

function refresh({ includeMenu = false } = {}) {
  if (refreshInFlight) return refreshInFlight;
  lastRefreshAt = Date.now();
  refreshInFlight = loadWorkspace(includeMenu).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function loadWorkspace(includeMenu) {
  try {
    const { menu, ...orders } = await api(includeMenu ? '/api/staff/orders?menu=1' : '/api/staff/orders');
    switchView(true);
    const focus = document.activeElement?.dataset.focus;
    const ordersVersion = JSON.stringify(orders);
    if (ordersVersion !== lastOrders) {
      lastOrders = ordersVersion;
      renderOrders(orders.active, byId('active'), 'Nessun ordine in coda.');
      renderOrders(orders.completed, byId('completed'), 'Nessun ordine ritirato.');
    }
    if (menu) displayMenu(menu);
    if (focus) [...workspace.querySelectorAll('[data-focus]')].find(button => button.dataset.focus === focus)?.focus();
  } catch (error) {
    if (error.status === 401) {
      if (signedIn) message(notice, 'Sessione scaduta. Accedi di nuovo alla gestione.');
      switchView(false);
    } else {
      if (!signedIn) switchView(false);
      message(notice, errorText(error));
    }
  }
}

async function mutate(path, body, button) {
  if (working) return;
  working = true;
  const moveOrder = path.startsWith('/api/staff/orders/');
  const focus = button.dataset.focus;
  button.disabled = true;
  message(notice);
  try {
    await refreshInFlight;
    if (!signedIn) return;
    const result = await api(path, { method: 'PATCH', body });
    if (moveOrder) await refresh();
    else displayMenu(result);
  } catch (error) {
    message(notice, errorText(error));
    if (error.status === 401) switchView(false);
    else if (error.status === 409) await refresh({ includeMenu: !moveOrder });
  } finally {
    working = false;
    button.disabled = false;
    if (focus) [...workspace.querySelectorAll('[data-focus]')].find(node => node.dataset.focus === focus)?.focus();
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
    await refresh({ includeMenu: true });
  } catch (error) {
    message(notice, errorText(error));
  } finally {
    button.disabled = false;
  }
});

logout.addEventListener('click', async () => {
  if (working) return;
  working = true;
  try {
    await refreshInFlight;
    await api('/api/staff/logout', { method: 'POST', body: {} });
    switchView(false);
    message(notice);
    byId('password').focus();
  } catch (error) {
    if (error.status === 401) switchView(false);
    else message(notice, errorText(error));
  } finally {
    working = false;
  }
});
byId('reload').addEventListener('click', async () => {
  if (working) return;
  working = true;
  message(notice);
  try {
    await refreshInFlight;
    await refresh({ includeMenu: true });
  } finally {
    working = false;
  }
});

function refreshVisibleQueue() {
  if (!signedIn || document.hidden || working) return;
  const now = Date.now();
  if (now - lastRefreshAt >= refreshInterval) {
    refresh({ includeMenu: now - lastMenuAt >= menuInterval });
  }
}

await refresh({ includeMenu: true });
setInterval(refreshVisibleQueue, 4000);
document.addEventListener('visibilitychange', refreshVisibleQueue);
