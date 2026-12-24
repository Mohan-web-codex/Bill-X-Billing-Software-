import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { getEnv } from '../config/env';
import { logger } from '../config/logger';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, 'NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const isProd = getEnv().NODE_ENV === 'production';

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }

  if (
    err instanceof ZodError ||
    (err instanceof Error &&
      err.name === 'ZodError' &&
      typeof (err as ZodError).flatten === 'function')
  ) {
    res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: (err as ZodError).flatten(),
    });
    return;
  }

  if (err instanceof Error && err.message.includes('not allowed by CORS policy')) {
    res.status(403).json({
      error: 'CORS_FORBIDDEN',
      message: err.message,
    });
    return;
  }

  logger.error({ err, method: req.method, path: req.originalUrl }, 'Unhandled server error');

  res.status(500).json({
    error: 'INTERNAL_SERVER_ERROR',
    message: isProd
      ? 'An unexpected error occurred'
      : err instanceof Error
        ? err.message
        : 'Unknown error',
  });
}
