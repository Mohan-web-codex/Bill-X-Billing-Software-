import crypto from 'node:crypto';
import argon2 from 'argon2';
import type { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { UserRole, type UserProfile } from '@prisma/client';
import { getEnv } from '../config/env';
import {
  clearPinAttemptFailures,
  getCachedUserProfile,
  getPinLockoutState,
  recordFailedPinAttempt,
  resetAllPinLockouts,
  setCachedUserProfile,
} from '../lib/cache';
import { recordSecurityAudit } from '../lib/audit';
import { prisma } from '../lib/prisma';
import { AppError } from './errorHandler';

export interface AuthContext {
  authUserId: string;
  userProfile: UserProfile;
  tokenPayload: JWTPayload;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

let cachedJwksUrl: string | null = null;
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks(): ReturnType<typeof createRemoteJWKSet> {
  const jwksUrl = getEnv().NEON_AUTH_JWKS_URL;
  if (!jwksUrl) {
    throw new AppError(503, 'AUTH_NOT_CONFIGURED', 'NEON_AUTH_JWKS_URL is not configured');
  }
  if (!cachedJwks || cachedJwksUrl !== jwksUrl) {
    cachedJwks = createRemoteJWKSet(new URL(jwksUrl), {
      timeoutDuration: 15_000,
      cooldownDuration: 30_000,
      cacheMaxAge: 600_000,
    });
    cachedJwksUrl = jwksUrl;
  }
  return cachedJwks;
}

export function resetJwksCache(): void {
  cachedJwks = null;
  cachedJwksUrl = null;
}

export type TokenVerifierFn = (token: string) => Promise<JWTPayload>;

let customTokenVerifier: TokenVerifierFn | null = null;

/** Allows unit/integration tests to override JWKS network calls safely in test mode. */
export function setTestTokenVerifier(verifier: TokenVerifierFn | null): void {
  if (getEnv().NODE_ENV !== 'test' && verifier !== null) {
    throw new Error('Test token verifier may only be set in NODE_ENV=test');
  }
  customTokenVerifier = verifier;
}

/** Constant-time string comparison via fixed-length SHA-256 digests. */
export function timingSafeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function resetPinLockouts(): void {
  resetAllPinLockouts();
}

export async function verifyAccessToken(token: string): Promise<JWTPayload> {
  if (customTokenVerifier && getEnv().NODE_ENV === 'test') {
    const payload = await customTokenVerifier(token);
    if (typeof payload.sub !== 'string' || payload.sub.trim().length === 0) {
      throw new Error('Missing JWT sub claim');
    }
    return payload;
  }
  const jwks = getJwks();
  const { payload } = await jwtVerify(token, jwks, {
    clockTolerance: 30,
    requiredClaims: ['sub'],
  });

  if (typeof payload.sub !== 'string' || payload.sub.trim().length === 0) {
    throw new Error('Missing JWT sub claim');
  }
  if (typeof payload.exp !== 'number') {
    throw new Error('Missing JWT exp claim');
  }

  const authUrl = getEnv().NEON_AUTH_URL;
  if (authUrl && typeof payload.iss === 'string' && payload.iss.length > 0) {
    let expectedOrigin: string;
    let actualOrigin: string;
    try {
      expectedOrigin = new URL(authUrl).origin;
      actualOrigin = new URL(payload.iss).origin;
    } catch {
      throw new Error('Invalid JWT issuer claim');
    }
    if (!timingSafeStringEqual(actualOrigin, expectedOrigin)) {
      throw new Error('JWT issuer mismatch');
    }
  }

  return payload;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token.length > 0) return token;
  }
  const cookieToken = req.cookies?.billix_access_token;
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }
  return null;
}

async function resolveOrProvisionUserProfile(payload: JWTPayload): Promise<UserProfile> {
  const authUserId = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  if (!authUserId) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid authentication token');
  }

  const cached = getCachedUserProfile(authUserId);
  if (cached) {
    return cached;
  }

  const existingByAuthId = await prisma.userProfile.findUnique({
    where: { authUserId },
  });
  if (existingByAuthId) {
    setCachedUserProfile(existingByAuthId);
    return existingByAuthId;
  }

  const rawEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!rawEmail) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authenticated profile is missing email claim');
  }

  const existingByEmail = await prisma.userProfile.findUnique({
    where: { email: rawEmail },
  });
  if (existingByEmail) {
    // Link existing pre-created staff/seed profile on first Better Auth login
    const linked = await prisma.userProfile.update({
      where: { id: existingByEmail.id },
      data: { authUserId },
    });
    setCachedUserProfile(linked);
    return linked;
  }

  const displayName =
    typeof payload.name === 'string' && payload.name.trim().length >= 2
      ? payload.name.trim().slice(0, 100)
      : rawEmail.split('@')[0]?.slice(0, 100) || 'Store Owner';

  const created = await prisma.userProfile.create({
    data: {
      authUserId,
      email: rawEmail,
      name: displayName,
      role: UserRole.OWNER,
    },
  });
  setCachedUserProfile(created);
  return created;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    let payload: JWTPayload;
    try {
      payload = await verifyAccessToken(token);
    } catch {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
    }

    const userProfile = await resolveOrProvisionUserProfile(payload);
    req.auth = {
      authUserId: userProfile.authUserId,
      userProfile,
      tokenPayload: payload,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireStore(req: Request, _res: Response, next: NextFunction): void {
  const auth = req.auth;
  if (!auth) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    return;
  }

  const profileStoreId = auth.userProfile.storeId;
  if (!profileStoreId) {
    next(new AppError(403, 'STORE_ONBOARDING_REQUIRED', 'Complete store onboarding first'));
    return;
  }

  const requestedStoreId =
    (typeof req.params?.storeId === 'string' && req.params.storeId) ||
    (typeof req.query?.storeId === 'string' && req.query.storeId) ||
    (typeof req.body?.storeId === 'string' && req.body.storeId) ||
    null;

  if (requestedStoreId && requestedStoreId !== profileStoreId) {
    next(new AppError(403, 'FORBIDDEN_STORE_ACCESS', 'Access to this store is forbidden'));
    return;
  }

  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const auth = req.auth;
    if (!auth) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }
    if (!roles.includes(auth.userProfile.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Insufficient role permissions'));
      return;
    }
    next();
  };
}

/**
 * Verifies a 4–6 digit Manager/Owner PIN using Argon2 against authorized profiles in the store.
 * Enforces per-actor brute-force lockout (5 failures -> 15-minute cooldown) and returns the
 * approving UserProfile so audit records trace who authorized the override.
 */
export async function verifyManagerPin(
  storeId: string,
  pin: string,
  actorProfile?: UserProfile,
): Promise<UserProfile> {
  const lockKey = `${storeId}:${actorProfile?.id ?? 'store'}`;
  const lockState = getPinLockoutState(lockKey);
  if (lockState.locked) {
    const mins = Math.max(1, Math.ceil(lockState.remainingMs / 60_000));
    throw new AppError(
      423,
      'MANAGER_PIN_LOCKED',
      `Too many failed Manager PIN attempts. Try again in ${mins} minute(s).`,
      { retryAfterSeconds: Math.ceil(lockState.remainingMs / 1000) },
    );
  }

  if (
    actorProfile &&
    actorProfile.storeId === storeId &&
    (actorProfile.role === UserRole.OWNER || actorProfile.role === UserRole.MANAGER) &&
    actorProfile.managerPinHash
  ) {
    const actorMatches = await argon2.verify(actorProfile.managerPinHash, pin);
    if (actorMatches) {
      clearPinAttemptFailures(lockKey);
      return actorProfile;
    }
  }

  const managers = await prisma.userProfile.findMany({
    where: {
      storeId,
      role: { in: [UserRole.OWNER, UserRole.MANAGER] },
      managerPinHash: { not: null },
    },
  });

  for (const manager of managers) {
    if (!manager.managerPinHash) continue;
    if (await argon2.verify(manager.managerPinHash, pin)) {
      clearPinAttemptFailures(lockKey);
      return manager;
    }
  }

  const failure = recordFailedPinAttempt(lockKey);
  if (failure.locked) {
    void recordSecurityAudit({
      storeId,
      actorProfileId: actorProfile?.id ?? null,
      action: 'MANAGER_PIN_LOCKED',
      resourceType: 'UserProfile',
      resourceId: actorProfile?.id ?? null,
      metadata: { attempts: 5 },
    });
    const mins = Math.max(1, Math.ceil(failure.remainingMs / 60_000));
    throw new AppError(
      423,
      'MANAGER_PIN_LOCKED',
      `Too many failed Manager PIN attempts. Try again in ${mins} minute(s).`,
      { retryAfterSeconds: Math.ceil(failure.remainingMs / 1000) },
    );
  }

  void recordSecurityAudit({
    storeId,
    actorProfileId: actorProfile?.id ?? null,
    action: 'MANAGER_PIN_FAILED',
    resourceType: 'UserProfile',
    resourceId: actorProfile?.id ?? null,
    metadata: { remainingAttempts: failure.remainingAttempts },
  });

  throw new AppError(
    403,
    'INVALID_MANAGER_PIN',
    `Invalid Manager PIN (${failure.remainingAttempts} attempt(s) remaining)`,
    { remainingAttempts: failure.remainingAttempts },
  );
}
