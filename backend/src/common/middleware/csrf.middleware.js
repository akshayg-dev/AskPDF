import { config } from '../config/env.js';
import { AppError } from '../errors/app-error.js';

export const requireTrustedOrigin = (req, _res, next) => {
  const origin = req.get('origin');
  if (!origin || !config.corsOrigins.includes(origin.replace(/\/$/, ''))) {
    return next(AppError.forbidden('A trusted Origin header is required'));
  }
  return next();
};
