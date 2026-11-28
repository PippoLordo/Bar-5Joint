import { api, el, errorText, euro, message } from './shared.js';

const byId = id => document.getElementById(id);
const cart = new Map();
const products = new Map();
const checkout = byId('checkout');
const classPassword = byId('class-password');
const unlockRecipients = byId('unlock-recipients');
const recipientField = byId('recipient-field');
const recipientSelect = byId('recipient');
const reloadMenu = byId('reload-menu');
const cartShortcut = byId('cart-shortcut');
const tracking = byId('ordine');
const forgetOrder = byId('forget-order');
const limits = { quantity: 10, pieces: 20 };
const readSaved = key => {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
};
const persist = (key, value) => {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The page still works when the browser blocks browser storage.
  }
};

let menu;
let menuVersion;
let menuFetchedAt = 0;
let menuRefresh;
let orderRefresh;
let checkedOrderAt = 0;
const menuInterval = 90_000;
const orderInterval = 12_000;
let pending = readSaved('bar5joint.pending');
const historySelect = byId('order-history');
let history = readSaved('bar5joint.history') ?? [];
let previous = history.find(entry => entry.token === readSaved('bar5joint.selected')) ?? history[0];
let placing = false;
let recipientsUnlocked = false;
let loadingRecipients = false;

function canAdd(id) {
  return menu?.open && !pending && !placing && products.get(id)?.available &&
    (cart.get(id) ?? 0) < limits.quantity &&
    [...cart.values()].reduce((sum, quantity) => sum + quantity, 0) < limits.pieces;
}

function adjust(id, delta) {
  if (pending || placing || (delta > 0 && !canAdd(id))) return;
  const quantity = (cart.get(id) ?? 0) + delta;
  if (quantity > 0) cart.set(id, quantity);
  else cart.delete(id);
  renderCart();
}

function quantityButton(id, delta) {
  const name = products.get(id).name;
  const button = el('button', 'button outline', delta < 0 ? '−' : '+');
  button.type = 'button';
  button.dataset.adjust = `${id}/${delta}`;
  button.disabled = Boolean(pending) || placing || (delta > 0 && !canAdd(id));
  button.setAttribute('aria-label', `${delta < 0 ? 'Togli' : 'Aggiungi'} una porzione di ${name}`);
  button.addEventListener('click', () => adjust(id, delta));
  return button;
}

function renderCart() {
  const focusKey = document.activeElement?.dataset.adjust;
  const lines = byId('cart-lines');
  let total = 0;
  let pieces = 0;
  let unavailable = false;
  lines.replaceChildren();
  for (const [id, quantity] of cart) {
    const item = products.get(id);
    if (!item) continue;
    const row = el('li');
    const controls = el('div', 'qty');
    controls.append(quantityButton(id, -1), el('span', '', quantity), quantityButton(id, 1));
    unavailable ||= !item.available;
    row.append(el('span', '', item.available ? item.name : `${item.name} · esaurito`), controls);
    lines.append(row);
    total += quantity * item.price;
    pieces += quantity;
  }
  byId('cart-empty').hidden = cart.size > 0;
  byId('cart-total').textContent = euro(total);
  cartShortcut.hidden = pieces === 0;
  byId('cart-shortcut-count').textContent = pieces ? `· ${pieces} ${pieces === 1 ? 'articolo' : 'articoli'}` : '';
  byId('cart-shortcut-total').textContent = euro(total);
  const orderable = pending || (menu?.open && cart.size > 0 && !unavailable);
  classPassword.disabled = placing;
  unlockRecipients.hidden = recipientsUnlocked;
  unlockRecipients.disabled = placing || loadingRecipients || !orderable || !classPassword.value;
  unlockRecipients.textContent = loadingRecipients ? 'Verifica in corso…' : 'Mostra destinatari';
  recipientSelect.disabled = placing || !recipientsUnlocked || Boolean(pending?.recipient);
  checkout.disabled = placing || !orderable || !recipientsUnlocked || !(pending?.recipient || recipientSelect.value);
  checkout.textContent = placing ? 'Invio in corso…' : pending ? 'Riprova lo stesso ordine' : 'Prenota l’ordine';
  for (const button of byId('menu-groups').querySelectorAll('button[data-id]')) {
    button.disabled = !canAdd(button.dataset.id);
  }
  if (focusKey) [...lines.querySelectorAll('button')].find(button => button.dataset.adjust === focusKey)?.focus();
}

function renderMenu() {
  const focusId = document.activeElement?.dataset.id;
  const navigation = byId('categories');
  const groups = byId('menu-groups');
  navigation.replaceChildren();
  groups.replaceChildren();
  const status = byId('menu-status');
  status.textContent = menu.open ? 'Prenotazioni aperte' : 'Prenotazioni sospese';
  status.classList.toggle('closed', !menu.open);

  for (const category of menu.categories) {
    const link = el('a', '', category.name);
    link.href = `#${category.id}`;
    navigation.append(link);

    const group = el('section', 'group');
    group.id = category.id;
    const cards = el('div', 'product-grid');
    group.append(el('h3', '', category.name), cards);
    for (const item of category.products) {
      const row = el('article', 'product');
      const image = el('img', 'product-image');
      image.src = item.image;
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      const intro = el('div', 'product-intro');
      intro.append(el('h4', '', item.name), el('p', '', item.description));
      const controls = el('div', 'product-side');
      const button = el('button', 'button outline', item.available ? 'Aggiungi' : 'Esaurito');
      button.type = 'button';
      button.dataset.id = item.id;
      button.setAttribute('aria-label', `${item.available ? 'Aggiungi' : 'Esaurito'} ${item.name}`);
      button.addEventListener('click', () => adjust(item.id, 1));
      controls.append(el('strong', '', euro(item.price)), button);
      row.append(image, intro, controls);
      cards.append(row);
    }
    groups.append(group);
  }
  renderCart();
  if (focusId) [...groups.querySelectorAll('button')].find(button => button.dataset.id === focusId)?.focus();
}

function refreshMenu() {
  if (menuRefresh) return menuRefresh;
  reloadMenu.disabled = true;
  menuFetchedAt = Date.now();
  menuRefresh = loadMenu().finally(() => {
    menuRefresh = null;
    reloadMenu.disabled = false;
  });
  return menuRefresh;
}

async function loadMenu() {
  try {
    const latest = await api('/api/menu');
    const version = JSON.stringify(latest);
    if (version !== menuVersion) {
      menuVersion = version;
      menu = latest;
      products.clear();
      for (const category of menu.categories) for (const product of category.products) products.set(product.id, product);
      for (const id of cart.keys()) if (!products.has(id)) cart.delete(id);
      if (cart.size === 0 && pending) {
        for (const line of pending.items) if (products.has(line.id)) cart.set(line.id, line.quantity);
      }
      renderMenu();
    }
    message(byId('menu-error'));
  } catch (error) {
    if (!menu) byId('menu-status').textContent = 'Menù non disponibile';
    message(byId('menu-error'), errorText(error));
  }
}

function renderHistory() {
  historySelect.replaceChildren();
  for (const entry of history) {
    const option = el('option', '', `Ordine #${entry.order.code}`);
    option.value = entry.token;
    historySelect.append(option);
  }
  historySelect.value = previous?.token ?? '';
  historySelect.hidden = history.length < 2;
  byId('history-label').hidden = history.length < 2;
}

function saveHistory() {
  persist('bar5joint.history', history);
  persist('bar5joint.selected', previous?.token ?? null);
}

function showOrder(order) {
  tracking.hidden = false;
  byId('order-code').textContent = `#${order.code}`;
  byId('order-status').textContent = order.status;
  message(byId('order-recipient'), order.recipient ? `Da consegnare a ${order.recipient}` : '');
  byId('order-instructions').textContent = order.state === 3
    ? 'Il banco ha registrato il ritiro.'
    : order.state === 2 ? 'Mostra questo numero per il ritiro. Il pagamento si fa a Vitty o al Presidente.'
      : 'Lascia questa pagina aperta o riaprila sullo stesso dispositivo per controllare lo stato.';
  forgetOrder.hidden = order.state !== 3;
}

function refreshOrder() {
  if (!previous || previous.order.state === 3) return;
  const token = previous.token;
  if (orderRefresh?.token === token) return orderRefresh.promise;
  checkedOrderAt = Date.now();
  const promise = loadOrder(token).finally(() => {
    if (orderRefresh?.promise === promise) orderRefresh = null;
  });
  orderRefresh = { token, promise };
  return promise;
}

async function loadOrder(token) {
  try {
    const order = await api('/api/orders/current', { token });
    if (previous?.token !== token || order.state < previous.order.state) return;
    previous.order = order;
    saveHistory();
    showOrder(order);
  } catch (error) {
    if (error.status === 404 && previous?.token === token) {
      message(byId('order-message'), 'Questo ordine non è più disponibile sul server.');
    }
  }
}

function displayRecipients(names = []) {
  const selected = pending?.recipient ?? recipientSelect.value;
  recipientsUnlocked = names.length > 0;
  recipientField.hidden = !recipientsUnlocked;
  recipientSelect.replaceChildren(new Option('Scegli un nome', ''));
  if (!recipientsUnlocked) return;
  for (const name of names) recipientSelect.add(new Option(name, name));
  if (pending?.recipient && !names.includes(pending.recipient)) {
    recipientSelect.add(new Option(pending.recipient, pending.recipient));
  }
  recipientSelect.value = selected;
}

classPassword.addEventListener('input', () => {
  displayRecipients();
  classPassword.removeAttribute('aria-invalid');
  message(byId('order-message'));
  renderCart();
});

unlockRecipients.addEventListener('click', async () => {
  if (unlockRecipients.disabled) return;
  const value = classPassword.value;
  loadingRecipients = true;
  renderCart();
  message(byId('order-message'));
  try {
    const { recipients } = await api('/api/orders/recipients', { method: 'POST', body: { classPassword: value } });
    if (classPassword.value !== value) return;
    displayRecipients(recipients);
  } catch (error) {
    if (classPassword.value !== value) return;
    if (error.status === 401) {
      classPassword.setAttribute('aria-invalid', 'true');
      classPassword.select();
    }
    message(byId('order-message'), errorText(error));
  } finally {
    loadingRecipients = false;
    renderCart();
    if (recipientsUnlocked && !recipientSelect.disabled) recipientSelect.focus();
  }
});

recipientSelect.addEventListener('change', renderCart);

byId('checkout-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (placing) return;
  if (!recipientsUnlocked) {
    if (!unlockRecipients.disabled) unlockRecipients.click();
    return;
  }
  if (checkout.disabled) return;
  classPassword.removeAttribute('aria-invalid');
  const retrying = Boolean(pending);
  if (!pending) {
    pending = {
      token: Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, '0')).join(''),
      items: Array.from(cart, ([id, quantity]) => ({ id, quantity })),
      recipient: recipientSelect.value
    };
  }
  pending.recipient ||= recipientSelect.value;
  persist('bar5joint.pending', pending);
  placing = true;
  renderCart();
  message(byId('order-message'));
  try {
    const body = { ...pending, classPassword: classPassword.value };
    const order = await api('/api/orders', { method: 'POST', body });
    classPassword.value = '';
    previous = { token: pending.token, order };
    history.unshift(previous);
    saveHistory();
    renderHistory();
    pending = null;
    persist('bar5joint.pending', null);
    displayRecipients();
    cart.clear();
    showOrder(order);
    tracking.scrollIntoView({ block: 'start' });
  } catch (error) {
    if ([400, 409].includes(error.status) || (error.status === 401 && !retrying)) {
      pending = null;
      persist('bar5joint.pending', null);
      if (error.status !== 401) await refreshMenu();
    }
    if (error.status === 401) {
      displayRecipients();
      classPassword.disabled = false;
      classPassword.setAttribute('aria-invalid', 'true');
      classPassword.select();
    }
    message(byId('order-message'), errorText(error));
  } finally {
    placing = false;
    renderCart();
  }
});

function selectOrder(entry) {
  previous = entry;
  saveHistory();
  renderHistory();
  tracking.hidden = !previous;
  if (previous) {
    showOrder(previous.order);
    refreshOrder();
  }
}

historySelect.addEventListener('change', () => {
  selectOrder(history.find(entry => entry.token === historySelect.value));
});

forgetOrder.addEventListener('click', () => {
  history = history.filter(entry => entry.token !== previous.token);
  selectOrder(history[0]);
});

document.querySelector('a[href="#ordine"]').addEventListener('click', event => {
  if (tracking.hidden) {
    event.preventDefault();
    byId('cart-title').scrollIntoView();
    message(byId('order-message'), 'Il numero comparirà qui dopo la prenotazione.');
  }
});

renderHistory();
if (previous) showOrder(previous.order);
reloadMenu.addEventListener('click', refreshMenu);

const cartObserver = new IntersectionObserver(([entry]) => {
  cartShortcut.classList.toggle('cart-visible', entry.isIntersecting);
});
cartObserver.observe(byId('cart-title'));

function refreshVisiblePage() {
  if (document.hidden) return;
  const now = Date.now();
  if (now - menuFetchedAt >= menuInterval) refreshMenu();
  if (now - checkedOrderAt >= orderInterval) refreshOrder();
}

await Promise.all([refreshMenu(), refreshOrder()]);
setInterval(refreshVisiblePage, 4000);
document.addEventListener('visibilitychange', refreshVisiblePage);
