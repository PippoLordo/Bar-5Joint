import handler from '../handler.mjs';

export default handler;
export const config = {
  path: [
    '/api/menu',
    '/api/orders/current',
    '/api/staff/logout',
    '/api/staff/orders',
    '/api/staff/orders/:id',
    '/api/staff/products/:id',
    '/api/staff/settings'
  ]
};
