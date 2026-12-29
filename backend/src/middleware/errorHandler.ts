import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodIssue } from 'zod';
import { getEnv } from '../config/env';
import { logger } from '../config/logger';

export interface ValidationIssueItem {
  path: string;
  message: string;
  code: string;
}

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown,
    fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.fieldErrors = fieldErrors;
  }
}

export function formatZodValidationError(err: ZodError): {
  error: string;
  code: 'VALIDATION_ERROR';
  message: string;
  fieldErrors: Record<string, string>;
  issues: ValidationIssueItem[];
  details: ReturnType<ZodError['flatten']>;
} {
  const fieldErrors: Record<string, string> = {};
  const issues: ValidationIssueItem[] = err.issues.map((issue: ZodIssue) => {
    const path = issue.path.length > 0 ? issue.path.map(String).join('.') : '_root';
    if (!fieldErrors[path]) {
      fieldErrors[path] = issue.message;
    }
    const topKey = issue.path[0] !== undefined ? String(issue.path[0]) : null;
    if (topKey && !fieldErrors[topKey]) {
      fieldErrors[topKey] = issue.message;
    }
    return {
      path,
      message: issue.message,
      code: issue.code,
    };
  });

  const firstReadableIssue = issues[0]?.message || 'Please check your input values';

  return {
    error: 'Please fix the highlighted fields',
    code: 'VALIDATION_ERROR',
    message: firstReadableIssue,
    fieldErrors,
    issues,
    details: err.flatten(),
  };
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
      code: err.code,
      message: err.message,
      ...(err.fieldErrors ? { fieldErrors: err.fieldErrors } : {}),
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
    const formatted = formatZodValidationError(err as ZodError);
    res.status(400).json(formatted);
    return;
  }

  if (err instanceof Error && (err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({
      error: 'PAYLOAD_TOO_LARGE',
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload exceeds allowed size limit',
    });
    return;
  }

  if (err instanceof SyntaxError && (err as { status?: number }).status === 400) {
    res.status(400).json({
      error: 'INVALID_JSON',
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body',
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
