import { AppError } from '../../common/errors/app-error.js';

export class GeminiTemporaryError extends AppError {
  constructor(message, {
    retryAfterMs = 0,
    statusCode = 503,
    origin = 'application',
    providerStatus = null,
    providerCode = null,
    providerMessage = null,
    providerRetryAfter = null,
    attempt = null,
    maxAttempts = null,
    retryDelayMs = null,
    retriesExhausted = false,
    retryDeferred = false,
    streamStarted = false,
  } = {}) {
    super(statusCode, message);
    this.name = 'GeminiTemporaryError';
    this.code = 'GEMINI_TEMPORARY';
    this.retryable = true;
    this.retryAfterMs = Math.max(0, Number(retryAfterMs) || 0);
    this.origin = origin;
    this.providerStatus = providerStatus;
    this.providerCode = providerCode;
    this.providerMessage = providerMessage;
    this.providerRetryAfter = providerRetryAfter;
    this.attempt = attempt;
    this.maxAttempts = maxAttempts;
    this.retryDelayMs = retryDelayMs;
    this.retriesExhausted = retriesExhausted;
    this.retryDeferred = retryDeferred;
    this.streamStarted = streamStarted;
  }
}

export class GeminiPermanentError extends AppError {
  constructor(message, { statusCode = 502 } = {}) {
    super(statusCode, message);
    this.name = 'GeminiPermanentError';
    this.code = 'GEMINI_PERMANENT';
    this.permanent = true;
  }
}

export class GeminiIncompleteResponseError extends AppError {
  constructor(message) {
    super(502, message);
    this.code = 'GEMINI_INCOMPLETE_RESPONSE';
  }
}
