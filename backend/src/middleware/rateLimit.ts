import rateLimit from 'express-rate-limit';

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // Busy retail counters behind a single store NAT IP share this bucket; keep high for POS ops
  limit: 2000,
  skip: (req) => req.method === 'OPTIONS' || req.path === '/health' || req.path === '/health/ready',
  standardHeaders: 'draft-7',
  legacyHeaders: true,
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many requests. Please try again later.',
  },
});

export const sensitiveActionRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: true,
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many verification attempts. Please wait 15 minutes.',
  },
});
