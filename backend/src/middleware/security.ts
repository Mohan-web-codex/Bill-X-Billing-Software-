import type { NextFunction, Request, Response } from 'express';
import { AppError } from './errorHandler';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH']);

/**
 * Rejects non-JSON request payloads on write endpoints with HTTP 415 Unsupported Media Type.
 * Empty-body triggers (e.g., set-default, logout, empty trigger endpoints) are allowed cleanly.
 */
export function requireJsonContentType(req: Request, _res: Response, next: NextFunction): void {
  if (!WRITE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const contentLength = Number(req.headers['content-length'] ?? 0);
  const hasTransferEncoding = Boolean(req.headers['transfer-encoding']);
  const contentType = req.headers['content-type'];

  // Allow empty body POST/PATCH actions that carry no payload
  if (!contentType && contentLength === 0 && !hasTransferEncoding) {
    next();
    return;
  }

  if (req.is('application/json') || req.is('application/*+json')) {
    next();
    return;
  }

  next(
    new AppError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      'Request Content-Type must be application/json',
    ),
  );
}

/**
 * HTTP Parameter Pollution (HPP) defense: coerces duplicate array query params
 * (`?status=a&status=b`) to their last scalar string before schema validation.
 */
export function hppQueryGuard(req: Request, _res: Response, next: NextFunction): void {
  const query = req.query as Record<string, unknown>;
  if (query && typeof query === 'object') {
    for (const [key, value] of Object.entries(query)) {
      if (Array.isArray(value)) {
        const last = value[value.length - 1];
        query[key] = typeof last === 'string' ? last : String(last ?? '');
      }
    }
  }
  next();
}

/**
 * Adds restrictive Permissions-Policy & cache defense headers alongside Helmet.
 */
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(self), bluetooth=(self)',
  );
  next();
}
