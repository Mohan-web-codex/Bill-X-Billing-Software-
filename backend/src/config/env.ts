import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_URL: z.string().min(1).default('http://localhost:3000'),
  DATABASE_URL: z.string().url().optional(),
  DIRECT_URL: z.string().url().optional(),
  NEON_AUTH_URL: z.string().url().optional(),
  NEON_AUTH_BASE_URL: z.string().url().optional(),
  NEON_AUTH_JWKS_URL: z.string().url().optional(),
  AWS_ENDPOINT_URL_S3: z.string().url().optional(),
  AWS_ACCESS_KEY_ID: z.string().min(1).optional(),
  AWS_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  AWS_REGION: z.string().min(1).default('ap-southeast-1'),
  S3_BUCKET_NAME: z.string().min(1).default('uploads'),
  NEON_REALTIME_URL: z.string().min(1).optional(),
  NEON_REALTIME_SECRET: z.string().min(1).optional(),
});

export type AppEnv = z.infer<typeof envSchema> & {
  NEON_AUTH_URL: string | undefined;
};

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const formatted = parsed.error.flatten().fieldErrors;
    throw new Error(`Invalid environment configuration: ${JSON.stringify(formatted)}`);
  }
  const resolvedAuthUrl = parsed.data.NEON_AUTH_URL ?? parsed.data.NEON_AUTH_BASE_URL;
  cachedEnv = {
    ...parsed.data,
    NEON_AUTH_URL: resolvedAuthUrl,
    NEON_AUTH_BASE_URL: parsed.data.NEON_AUTH_BASE_URL ?? resolvedAuthUrl,
  };
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}

export function getAllowedOrigins(): string[] {
  return getEnv()
    .CLIENT_URL.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => {
      if (!origin || origin === '*') return false;
      try {
        const parsed = new URL(origin);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    });
}
