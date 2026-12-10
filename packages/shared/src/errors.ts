export class AppError extends Error {
  constructor(
    message: string,
    readonly code: string = 'INTERNAL_ERROR',
    readonly status: 401 | 403 | 404 | 409 | 422 | 429 | 500 | 503 = 500,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', details?: unknown) {
    super(message, 'NOT_FOUND', 404, details);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super(message, 'VALIDATION_ERROR', 422, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', details?: unknown) {
    super(message, 'UNAUTHORIZED', 401, details);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Not allowed', details?: unknown) {
    super(message, 'FORBIDDEN', 403, details);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflict', details?: unknown) {
    super(message, 'CONFLICT', 409, details);
  }
}

export class UnavailableError extends AppError {
  constructor(message = 'Temporarily unavailable', details?: unknown) {
    super(message, 'UNAVAILABLE', 503, details);
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests', details?: { retryAfterS: number }) {
    super(message, 'RATE_LIMITED', 429, details);
  }
}
