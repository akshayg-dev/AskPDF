import 'dotenv/config';

const parsePort = (value) => {
  const port = Number(value ?? 3000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  return port;
};

const mongoUri = process.env.MONGO_URI?.trim();

if (!mongoUri || !/^mongodb(?:\+srv)?:\/\//i.test(mongoUri)) {
  throw new Error('MONGO_URI is required and must be a MongoDB connection URI');
}

const nodeEnv = process.env.NODE_ENV || 'development';
if (!['development', 'test', 'production'].includes(nodeEnv)) {
  throw new Error('NODE_ENV must be development, test, or production');
}

const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

if (corsOrigins.length === 0) {
  throw new Error('CORS_ORIGIN must contain at least one origin or *');
}
if (corsOrigins.includes('*')) {
  throw new Error('CORS_ORIGIN must list exact origins because refresh cookies use credentials');
}

const jwtAccessSecret = process.env.JWT_ACCESS_SECRET?.trim();
const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET?.trim();
if (!jwtAccessSecret || jwtAccessSecret.length < 32) throw new Error('JWT_ACCESS_SECRET must contain at least 32 characters');
if (!jwtRefreshSecret || jwtRefreshSecret.length < 32) throw new Error('JWT_REFRESH_SECRET must contain at least 32 characters');

const redisUrl = process.env.REDIS_URL?.trim();
if (!redisUrl || !/^rediss?:\/\//i.test(redisUrl)) {
  throw new Error('REDIS_URL is required and must use redis:// or rediss://');
}
try {
  const parsed = new URL(redisUrl);
  if (!parsed.hostname || !['redis:', 'rediss:'].includes(parsed.protocol)) throw new Error();
  if (parsed.pathname.length > 1 && !/^\d+$/.test(parsed.pathname.slice(1))) throw new Error();
} catch {
  throw new Error('REDIS_URL must be a valid Redis URL with an optional numeric database path');
}

const required = (name) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
};

const maxUploadBytesConfig = Number(process.env.MAX_UPLOAD_BYTES || 10 * 1024 * 1024);
if (!Number.isInteger(maxUploadBytesConfig) || maxUploadBytesConfig < 1024 || maxUploadBytesConfig > 100 * 1024 * 1024) {
  throw new Error('MAX_UPLOAD_BYTES must be an integer from 1024 to 104857600');
}
const maxUploadBytes = Math.min(maxUploadBytesConfig, 10 * 1024 * 1024);

const boundedInteger = (name, fallback, minimum, maximum) => {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer from ${minimum} to ${maximum}`);
  }
  return value;
};
const geminiMaxRpm = boundedInteger('GEMINI_MAX_RPM', 60, 1, 60);
const geminiMaxTpm = boundedInteger('GEMINI_MAX_TPM', 23000, 10240, 25000);
const geminiMaxRpd = boundedInteger('GEMINI_MAX_RPD', 1000, 1, 1000);

const accessTokenTtlSeconds = Number(process.env.ACCESS_TOKEN_TTL_SECONDS || 900);
const refreshTokenTtlDays = Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30);
const llmTimeoutMs = Number(process.env.LLM_TIMEOUT_MS || 45000);
if (!Number.isInteger(accessTokenTtlSeconds) || accessTokenTtlSeconds < 60 || accessTokenTtlSeconds > 86400) {
  throw new Error('ACCESS_TOKEN_TTL_SECONDS must be between 60 and 86400');
}
if (!Number.isInteger(refreshTokenTtlDays) || refreshTokenTtlDays < 1 || refreshTokenTtlDays > 365) {
  throw new Error('REFRESH_TOKEN_TTL_DAYS must be between 1 and 365');
}
if (!Number.isInteger(llmTimeoutMs) || llmTimeoutMs < 1000 || llmTimeoutMs > 180000) {
  throw new Error('LLM_TIMEOUT_MS must be between 1000 and 180000');
}

const qdrantUrl = required('QDRANT_URL').replace(/\/+$/, '');
try {
  const parsed = new URL(qdrantUrl);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
} catch {
  throw new Error('QDRANT_URL must be a valid HTTP or HTTPS URL');
}

const retrievalScoreThreshold = Number(process.env.RETRIEVAL_SCORE_THRESHOLD || 0.35);
if (!Number.isFinite(retrievalScoreThreshold) || retrievalScoreThreshold < 0 || retrievalScoreThreshold > 1) {
  throw new Error('RETRIEVAL_SCORE_THRESHOLD must be between 0 and 1');
}

export const config = Object.freeze({
  nodeEnv,
  port: parsePort(process.env.PORT),
  mongoUri,
  corsOrigins,
  jwtAccessSecret,
  jwtRefreshSecret,
  accessTokenTtlSeconds,
  refreshTokenTtlDays,
  redisUrl,
  geminiApiKey: required('GEMINI_API_KEY'),
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
  qdrantUrl,
  qdrantApiKey: process.env.QDRANT_API_KEY?.trim() || undefined,
  qdrantCollection: process.env.QDRANT_COLLECTION || 'askpdf_chunks',
  retrievalScoreThreshold,
  maxUploadBytes,
  geminiMaxRpm,
  geminiMaxTpm,
  geminiMaxRpd,
  storageDir: process.env.STORAGE_DIR || 'uploads',
  llmTimeoutMs,
});
