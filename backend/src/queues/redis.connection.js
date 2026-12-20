import { config } from '../common/config/env.js';

const redisUrl = new URL(config.redisUrl);
export const redisConnection = {
  host: redisUrl.hostname,
  port: Number(redisUrl.port || 6379),
  ...(redisUrl.username ? { username: decodeURIComponent(redisUrl.username) } : {}),
  ...(redisUrl.password ? { password: decodeURIComponent(redisUrl.password) } : {}),
  ...(redisUrl.pathname.length > 1 ? { db: Number(redisUrl.pathname.slice(1)) || 0 } : {}),
  ...(redisUrl.protocol === 'rediss:' ? { tls: {} } : {}),
  maxRetriesPerRequest: null,
  connectTimeout: 5000,
  retryStrategy(attempt) {
    if (attempt > 5) return null;
    return Math.min(attempt * 500, 2500);
  },
};
