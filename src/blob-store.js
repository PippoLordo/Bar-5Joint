import { setTimeout as delay } from 'node:timers/promises';

function atomicDocument(store, key, initial) {
  async function load() {
    return store.getWithMetadata(key, { type: 'json', consistency: 'strong' });
  }

  return {
    async read() {
      return (await load())?.data ?? initial();
    },
    async update(change) {
      for (let attempt = 0; attempt < 12; attempt++) {
        const version = await load();
        const value = version?.data ?? initial();
        const { output, modified = true } = change(value);
        if (!modified) return output;
        const saved = await store.setJSON(key, value,
          version ? { onlyIfMatch: version.etag } : { onlyIfNew: true });
        if (saved.modified) return output;
        await delay(15 * (attempt + 1) + Math.random() * 25);
      }
      const error = new Error('Il banco è occupato. Riprova la stessa richiesta.');
      error.status = 503;
      throw error;
    }
  };
}

export function createBlobStorage(store) {
  const orders = atomicDocument(store, 'orders-v1',
    () => ({ open: true, unavailable: [], sequence: 0, orders: {} }));
  const sessions = atomicDocument(store, 'sessions-v1', () => ({}));

  return {
    orders: {
      async getMenuState() {
        const { open, unavailable } = await orders.read();
        return { open, unavailable };
      },
      async findOrder(token) {
        return (await orders.read()).orders[token];
      },
      async listOrders() {
        const all = Object.values((await orders.read()).orders);
        return {
          active: all.filter(order => order.state < 3).sort((a, b) => a.id - b.id),
          completed: all.filter(order => order.state === 3).sort((a, b) => b.id - a.id).slice(0, 20)
        };
      },
      addOrder(token, build) {
        return orders.update(data => {
          const existing = data.orders[token];
          if (existing) return { modified: false, output: { order: existing, created: false } };
          const order = { ...build(data), id: ++data.sequence, state: 0 };
          data.orders[token] = order;
          return { output: { order, created: true } };
        });
      },
      stepOrder(id, state) {
        return orders.update(data => {
          const order = Object.values(data.orders).find(row => row.id === id);
          if (order?.state !== state - 1) return { modified: false, output: false };
          order.state = state;
          return { output: true };
        });
      },
      setAvailable(id, available) {
        return orders.update(data => {
          const list = new Set(data.unavailable);
          if (available) list.delete(id);
          else list.add(id);
          data.unavailable = [...list];
          return {};
        });
      },
      setOpen(open) {
        return orders.update(data => {
          data.open = open;
          return {};
        });
      }
    },
    sessions: {
      async get(token) {
        return token && (await sessions.read())[token];
      },
      set(token, expires, oldToken) {
        return sessions.update(data => {
          const now = Date.now();
          for (const [key, expiry] of Object.entries(data)) {
            if (expiry <= now || key === oldToken) delete data[key];
          }
          data[token] = expires;
          return {};
        });
      },
      delete(token) {
        return sessions.update(data => {
          if (!data[token]) return { modified: false };
          delete data[token];
          return {};
        });
      }
    }
  };
}
