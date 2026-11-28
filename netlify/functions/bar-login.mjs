import handler from '../handler.mjs';

export default handler;
export const config = {
  path: '/api/staff/login',
  rateLimit: { windowLimit: 15, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
