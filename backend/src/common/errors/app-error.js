export class AppError extends Error {
  constructor(statusCode, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, AppError);
  }

  static badRequest(message = 'Bad request', details) {
    return new AppError(400, message, details);
  }

  static notFound(message = 'Not found') {
    return new AppError(404, message);
  }

  static unauthorized(message = 'Unauthorized') {
    return new AppError(401, message);
  }

  static forbidden(message = 'Forbidden') {
    return new AppError(403, message);
  }

  static conflict(message = 'Conflict') {
    return new AppError(409, message);
  }

  static unavailable(message = 'Service unavailable') {
    return new AppError(503, message);
  }

  static upstream(message = 'Upstream service failed') {
    return new AppError(502, message);
  }
}
