import { createHmac, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

const tokenHash = (value) => createHmac('sha256', config.jwtRefreshSecret).update(value).digest('hex');
export const hashPassword = (password) => bcrypt.hash(password, 12);
export const verifyPassword = (password, stored) => bcrypt.compare(password, stored || '');

export const issueAccessToken = (userId) => {
  return jwt.sign({ id: userId }, config.jwtAccessSecret, {
    expiresIn: `${config.accessTokenTtlSeconds}s`,
    algorithm: 'HS256',
  });
};

export const verifyAccessToken = (token) => {
  if (typeof token !== 'string' || token.length > 4096) return null;
  try {
    const payload = jwt.verify(token, config.jwtAccessSecret, { algorithms: ['HS256'] });
    return typeof payload.id === 'string' ? { id: payload.id } : null;
  } catch {
    return null;
  }
};

export const createRefreshToken = () => randomBytes(48).toString('base64url');
export const hashToken = (token) => tokenHash(token);
