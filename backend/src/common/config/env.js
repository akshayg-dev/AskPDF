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

const corsOrigins = (process.env.CORS_ORIGIN || '*')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

if (corsOrigins.length === 0) {
  throw new Error('CORS_ORIGIN must contain at least one origin or *');
}

export const config = Object.freeze({
  nodeEnv,
  port: parsePort(process.env.PORT),
  mongoUri,
  corsOrigins,
});
