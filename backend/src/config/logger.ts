import pino from 'pino';
import { getEnv } from './env';

const env = getEnv();

export const logger = pino({
  level: env.NODE_ENV === 'production' ? 'info' : 'debug',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.managerPin',
      '*.managerPinHash',
      '*.token',
      '*.AWS_SECRET_ACCESS_KEY',
    ],
    censor: '[REDACTED]',
  },
});
