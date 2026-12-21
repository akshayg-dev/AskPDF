import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { config } from '../../common/config/env.js';
import { redisConnection } from '../../queues/redis.connection.js';
import { AppError } from '../../common/errors/app-error.js';
import { GeminiTemporaryError } from './gemini.errors.js';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

export const reserveGeminiQuotaScript = `
local nowParts = redis.call('TIME')
local now = (tonumber(nowParts[1]) * 1000) + math.floor(tonumber(nowParts[2]) / 1000)
local rpmLimit = tonumber(ARGV[2])
local tpmLimit = tonumber(ARGV[3])
local rpdLimit = tonumber(ARGV[4])
local tokenCost = tonumber(ARGV[5])
local minute = 60000
local day = 86400000

redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - minute)
local expiredTokens = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', now - minute)
for _, id in ipairs(expiredTokens) do
  redis.call('ZREM', KEYS[2], id)
  redis.call('HDEL', KEYS[3], id)
end
redis.call('ZREMRANGEBYSCORE', KEYS[4], '-inf', now - day)

local waitMs = 0
local rpmCount = redis.call('ZCARD', KEYS[1])
if rpmCount >= rpmLimit then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  waitMs = math.max(waitMs, tonumber(oldest[2]) + minute - now + 1)
end

local tokenEvents = redis.call('ZRANGE', KEYS[2], 0, -1, 'WITHSCORES')
local activeTokens = 0
for index = 1, #tokenEvents, 2 do
  activeTokens = activeTokens + tonumber(redis.call('HGET', KEYS[3], tokenEvents[index]) or '0')
end
if activeTokens + tokenCost > tpmLimit then
  local remaining = activeTokens
  for index = 1, #tokenEvents, 2 do
    remaining = remaining - tonumber(redis.call('HGET', KEYS[3], tokenEvents[index]) or '0')
    if remaining + tokenCost <= tpmLimit then
      waitMs = math.max(waitMs, tonumber(tokenEvents[index + 1]) + minute - now + 1)
      break
    end
  end
end

local dailyCount = redis.call('ZCARD', KEYS[4])
if dailyCount >= rpdLimit then
  local oldest = redis.call('ZRANGE', KEYS[4], 0, 0, 'WITHSCORES')
  waitMs = math.max(waitMs, tonumber(oldest[2]) + day - now + 1)
end

if waitMs > 0 then return {0, waitMs} end
local requestId = ARGV[1]
redis.call('ZADD', KEYS[1], now, requestId)
redis.call('ZADD', KEYS[2], now, requestId)
redis.call('HSET', KEYS[3], requestId, tokenCost)
redis.call('ZADD', KEYS[4], now, requestId)
redis.call('PEXPIRE', KEYS[1], 120000)
redis.call('PEXPIRE', KEYS[2], 120000)
redis.call('PEXPIRE', KEYS[3], 120000)
redis.call('PEXPIRE', KEYS[4], 90000000)
return {1, 0}
`;

const defaultSleep = (milliseconds, signal) => new Promise((resolve, reject) => {
  let timer;
  const finish = () => { signal?.removeEventListener('abort', abort); resolve(); };
  const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(signal.reason || new DOMException('Aborted', 'AbortError')); };
  timer = setTimeout(finish, milliseconds);
  if (signal) {
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  }
});

const waitWithSignal = (sleep, milliseconds, signal) => new Promise((resolve, reject) => {
  const abort = () => reject(signal.reason || new DOMException('Aborted', 'AbortError'));
  if (signal.aborted) { abort(); return; }
  signal.addEventListener('abort', abort, { once: true });
  Promise.resolve(sleep(milliseconds, signal)).then(
    (value) => { signal.removeEventListener('abort', abort); resolve(value); },
    (error) => { signal.removeEventListener('abort', abort); reject(error); },
  );
});
let redisClient;

const getRedisClient = () => {
  if (!redisClient) {
    redisClient = new Redis({ ...redisConnection, maxRetriesPerRequest: 1 });
    redisClient.on('error', (error) => console.error('Gemini quota Redis error:', error.message));
  }
  return redisClient;
};

export const createRedisGeminiQuotaReserver = ({
  redis,
  getRedis,
  keyPrefix,
  limits = { rpm: config.geminiMaxRpm, tpm: config.geminiMaxTpm, rpd: config.geminiMaxRpd },
  createId = randomUUID,
}) => async (tokenCost) => {
  try {
    const client = getRedis ? getRedis() : redis;
    const result = await client.eval(
      reserveGeminiQuotaScript,
      4,
      `${keyPrefix}:rpm`, `${keyPrefix}:tpm`, `${keyPrefix}:tpm-cost`, `${keyPrefix}:rpd`,
      createId(), limits.rpm, limits.tpm, limits.rpd, tokenCost,
    );
    return Number(result[0]) === 1 ? 0 : Math.max(1, Number(result[1]) || 1);
  } catch {
    throw new GeminiTemporaryError('Gemini quota coordination is temporarily unavailable', { retryAfterMs: 5_000, providerCode: 'QUOTA_COORDINATION' });
  }
};

const reserveFromRedis = createRedisGeminiQuotaReserver({
  getRedis: getRedisClient,
  keyPrefix: `askpdf:gemini-quota:${config.geminiEmbeddingModel.replace(/[^a-z\d_-]/gi, '_')}`,
});

export const createGeminiQuotaLimiter = ({
  reserve = reserveFromRedis,
  sleep = defaultSleep,
  maxTokens = config.geminiMaxTpm,
  maxInlineWaitMs = 60_500,
  random = Math.random,
} = {}) => ({
  async acquire(tokenCost, signal, onWait) {
    if (!Number.isInteger(tokenCost) || tokenCost < 1 || tokenCost > maxTokens) {
      throw AppError.badRequest(`Gemini request exceeds the configured ${maxTokens} token budget`);
    }
    while (true) {
      signal?.throwIfAborted();
      const waitMs = await reserve(tokenCost);
      if (waitMs <= 0) return;
      await onWait?.(waitMs);
      if (waitMs > maxInlineWaitMs) {
        throw new GeminiTemporaryError('Gemini daily request quota is temporarily exhausted', { retryAfterMs: waitMs, providerCode: 'DAILY_QUOTA_EXHAUSTED' });
      }
      const delay = waitMs + Math.floor(random() * Math.min(100, Math.max(1, waitMs * 0.05)));
      if (!signal) await sleep(delay);
      else await waitWithSignal(sleep, delay, signal);
    }
  },
});

export const geminiQuotaLimiter = createGeminiQuotaLimiter();

export const closeGeminiQuotaStore = async () => {
  if (!redisClient) return;
  const client = redisClient;
  redisClient = undefined;
  if (client.status === 'ready') await client.quit();
  else client.disconnect();
};

export const geminiQuotaWindows = Object.freeze({ minuteMs: MINUTE_MS, dayMs: DAY_MS });
