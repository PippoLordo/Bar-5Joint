import { getDeployStore, getStore } from '@netlify/blobs';
import { createApi } from '../src/api.js';
import { createBlobStorage } from '../src/blob-store.js';

export default (request, context) => {
  const name = 'bar-5joint-v1';
  const store = context.deploy.context === 'production'
    ? getStore({ name, consistency: 'strong' })
    : getDeployStore({ name, consistency: 'strong' });
  return createApi({
    ...createBlobStorage(store),
    password: process.env.BAR_PASSWORD,
    classPassword: process.env.CLASS_PASSWORD,
    classRoster: process.env.CLASS_ROSTER,
    secureCookie: true
  })(request);
};
