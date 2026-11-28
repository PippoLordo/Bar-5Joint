import handler from '../handler.mjs';

export default handler;
export const config = {
  path: '/api/orders',
  rateLimit: { windowLimit: 240, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
