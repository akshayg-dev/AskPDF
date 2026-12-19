import mongoose from 'mongoose';
import multer from 'multer';
import { AppError } from '../errors/app-error.js';

const normalizeError = (error) => {
  if (error instanceof AppError) return error;

  if (error instanceof multer.MulterError) {
    return new AppError(400, error.message);
  }

  if (error instanceof mongoose.Error.ValidationError) {
    return new AppError(400, 'Request data failed validation', error.errors);
  }

  if (error instanceof mongoose.Error.CastError) {
    return new AppError(400, 'Invalid resource identifier');
  }

  if (error?.status === 400 || error?.statusCode === 400) {
    return new AppError(400, 'Invalid request');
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
