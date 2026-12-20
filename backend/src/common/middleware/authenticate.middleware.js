import { AppError } from '../errors/app-error.js';
import { verifyAccessToken } from '../utils/crypto.js';
import User from '../../modules/user/user.model.js';

export const authenticate = async (req, _res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = token && verifyAccessToken(token);
  if (!decoded) return next(AppError.unauthorized('Invalid or expired access token'));
  if (!(await User.exists({ _id: decoded.id }))) return next(AppError.unauthorized('User account no longer exists'));
  req.user = { id: decoded.id };
  return next();
};
