import mongoose from 'mongoose';
import multer from 'multer';
import { AppError } from '../errors/app-error.js';

const normalizeError = (error) => {
  if (error instanceof AppError) return error;

  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') return new AppError(413, 'PDF exceeds the configured upload size limit');
    return new AppError(400, error.message);
  }

  if (error instanceof mongoose.Error.ValidationError) {
    const details = Object.values(error.errors).map(({ path, message }) => ({ path, message }));
    return new AppError(400, 'Request data failed validation', details);
  }

  if (error instanceof mongoose.Error.CastError) {
    return new AppError(400, 'Invalid resource identifier');
  }

  const requestStatus = error?.statusCode || error?.status;
  if (Number.isInteger(requestStatus) && requestStatus >= 400 && requestStatus < 500) {
    return new AppError(requestStatus, requestStatus === 413 ? 'Request payload is too large' : 'Invalid request');
  }

  if (error?.code === 11000) {
    return new AppError(409, 'A record with that value already exists');
  }

  if (Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode < 500) {
    return new AppError(error.statusCode, error.message);
  }

  return new AppError(500, 'Internal server error');
};

export const notFoundHandler = (req, res, next) => {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

export const errorHandler = (error, req, res, _next) => {
  const normalized = normalizeError(error);

  if (error?.retryable && error.retryAfterMs > 0 && !res.headersSent) {
    res.setHeader('Retry-After', String(Math.ceil(error.retryAfterMs / 1000)));
  }

  if (normalized.statusCode >= 500) {
    console.error(error);
  }

  const response = {
    success: false,
    message: normalized.message,
  };

  if (normalized.details !== undefined) response.details = normalized.details;

  res.status(normalized.statusCode).json(response);
};
