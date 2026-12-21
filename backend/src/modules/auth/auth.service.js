import User from '../user/user.model.js';
import { AppError } from '../../common/errors/app-error.js';
import { createRefreshToken, hashPassword, hashToken, issueAccessToken, verifyPassword } from '../../common/utils/crypto.js';
import { config } from '../../common/config/env.js';
import { publicUser } from '../user/user.service.js';

const session = (user, refreshToken) => ({
  user: publicUser(user),
  accessToken: issueAccessToken(user._id.toString()),
  refreshToken,
});

export const register = async ({ email, name, password }) => {
  try {
    const user = await User.create({ email, name, passwordHash: await hashPassword(password) });
    return publicUser(user);
  } catch (error) {
    if (error.code === 11000) throw AppError.conflict('An account with this email already exists');
    throw error;
  }
};

export const login = async ({ email, password }) => {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw AppError.unauthorized('Invalid email or password');
  }

  const refreshToken = createRefreshToken();
  user.refreshTokenHash = hashToken(refreshToken);
  user.refreshTokenExpiresAt = new Date(Date.now() + config.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
  await user.save();
  return session(user, refreshToken);
};

export const refresh = async (token) => {
  if (!token) throw AppError.unauthorized('Refresh token missing');
  const oldHash = hashToken(token);
  const user = await User.findOne({
    refreshTokenHash: oldHash,
    refreshTokenExpiresAt: { $gt: new Date() },
  }).select('+refreshTokenHash');
  if (!user) throw AppError.unauthorized('Invalid refresh token');

  const newToken = createRefreshToken();
  const updated = await User.findOneAndUpdate(
    { _id: user._id, refreshTokenHash: oldHash, refreshTokenExpiresAt: { $gt: new Date() } },
    { $set: {
      refreshTokenHash: hashToken(newToken),
      refreshTokenExpiresAt: new Date(Date.now() + config.refreshTokenTtlDays * 24 * 60 * 60 * 1000),
    } },
    { returnDocument: 'after' },
  );
  if (!updated) throw AppError.unauthorized('Refresh token has already been rotated');
  return session(updated, newToken);
};

export const logout = async (userId) => {
  await User.findByIdAndUpdate(userId, { $unset: { refreshTokenHash: 1, refreshTokenExpiresAt: 1 } });
};

export const changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await User.findById(userId).select('+passwordHash +refreshTokenHash +refreshTokenExpiresAt');
  if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw AppError.unauthorized('Current password is incorrect');
  }
  user.passwordHash = await hashPassword(newPassword);
  user.refreshTokenHash = undefined;
  user.refreshTokenExpiresAt = undefined;
  await user.save();
};

export const refreshCookieOptions = {
  httpOnly: true,
  secure: config.nodeEnv === 'production',
  sameSite: config.nodeEnv === 'production' ? 'none' : 'lax',
  path: '/api/auth',
  maxAge: config.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
};

export const readRefreshCookie = (req) => {
  const cookies = (req.headers.cookie || '').split(';');
  const pair = cookies.map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith('refreshToken='));
  if (!pair) return undefined;
  try {
    return decodeURIComponent(pair.slice('refreshToken='.length));
  } catch {
    return undefined;
  }
};
