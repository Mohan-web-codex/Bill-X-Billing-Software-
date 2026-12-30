import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import argon2 from 'argon2';
import { Router } from 'express';
import { UserRole } from '@prisma/client';
import {
  emailPasswordLoginSchema,
  emailPasswordSignupSchema,
  forgotPasswordSchema,
  refreshTokenSchema,
  resetPasswordSchema,
  setManagerPinSchema,
  verifyManagerPinSchema,
  verifyRecoveryCodeSchema,
  type UserProfileDTO,
} from '@billix/shared';
import { getAllowedOrigins, getEnv } from '../config/env';
import { recordSecurityAudit } from '../lib/audit';
import {
  getCachedStoreBundle,
  invalidateUserProfileCache,
  setCachedStoreBundle,
} from '../lib/cache';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, requireStore, verifyManagerPin } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { sensitiveActionRateLimiter } from '../middleware/rateLimit';
import { validateRequest } from '../middleware/validate';
import { sanitizeText } from '../utils/sanitize';

export const authRouter = Router();

export function toUserProfileDTO(profile: {
  id: string;
  authUserId: string;
  email: string;
  name: string;
  role: UserRole;
  storeId: string | null;
  managerPinHash: string | null;
  createdAt: Date;
  updatedAt: Date;
}): UserProfileDTO {
  return {
    id: profile.id,
    authUserId: profile.authUserId,
    email: profile.email,
    name: profile.name,
    role: profile.role,
    storeId: profile.storeId,
    hasManagerPin: Boolean(profile.managerPinHash),
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

function generatePlainRecoveryCodes(count = 8): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let chars = '';
    for (let j = 0; j < 8; j++) {
      chars += alphabet[bytes[j]! % alphabet.length];
    }
    codes.push(`${chars.slice(0, 4)}-${chars.slice(4)}`);
  }
  return codes;
}

async function createRecoveryCodesForUser(userProfileId: string): Promise<string[]> {
  const plainCodes = generatePlainRecoveryCodes(8);
  const hashes = await Promise.all(
    plainCodes.map((code) => argon2.hash(code.replace(/-/g, '').toUpperCase(), { type: argon2.argon2id })),
  );

  await prisma.$transaction([
    prisma.recoveryCode.deleteMany({ where: { userProfileId, usedAt: null } }),
    prisma.recoveryCode.createMany({
      data: hashes.map((codeHash) => ({
        userProfileId,
        codeHash,
      })),
    }),
  ]);

  return plainCodes;
}

function sendJsonRequest(
  targetUrl: string,
  options: { method: string; headers: Record<string, string>; body?: string; timeoutMs: number },
): Promise<{ status: number; data: Record<string, unknown>; cookies: string[] }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const transport = parsed.protocol === 'http:' ? http : https;
    const req = transport.request(
      parsed,
      {
        method: options.method,
        headers: options.headers,
        timeout: options.timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let data: Record<string, unknown> = {};
          try {
            data = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
          } catch {
            data = {};
          }
          const setCookieHeader = res.headers['set-cookie'];
          const cookies = Array.isArray(setCookieHeader)
            ? setCookieHeader
            : typeof setCookieHeader === 'string'
              ? [setCookieHeader]
              : [];
          resolve({ status: res.statusCode ?? 500, data, cookies });
        });
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error(`Auth upstream timeout after ${options.timeoutMs}ms`));
    });
    req.on('error', reject);
    if (options.body !== undefined) {
      req.write(options.body);
    }
    req.end();
  });
}

async function callBetterAuth(
  path: string,
  options: { method?: string; body?: unknown; cookieHeader?: string; authorization?: string } = {},
): Promise<{ status: number; data: Record<string, unknown>; cookies: string[] }> {
  const baseUrl = getEnv().NEON_AUTH_URL;
  if (!baseUrl) {
    throw new AppError(503, 'AUTH_NOT_CONFIGURED', 'NEON_AUTH_URL is not configured');
  }
  const normalizedBase = baseUrl.replace(/\/$/, '');
  const origin = getAllowedOrigins()[0] ?? 'http://localhost:3000';

  const bodyStr = options.body !== undefined ? JSON.stringify(options.body) : undefined;
  const headers: Record<string, string> = {
    Origin: origin,
    Accept: 'application/json',
  };
  if (bodyStr !== undefined) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = String(Buffer.byteLength(bodyStr));
  }
  if (options.cookieHeader) {
    headers['Cookie'] = options.cookieHeader;
  }
  if (options.authorization) {
    headers['Authorization'] = options.authorization;
  }

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await sendJsonRequest(`${normalizedBase}${path}`, {
        method: options.method ?? 'POST',
        headers,
        body: bodyStr,
        timeoutMs: 12_000,
      });
    } catch (err) {
      lastErr = err;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
  }
  const detail = lastErr instanceof Error ? lastErr.message : 'Upstream auth request failed';
  throw new AppError(
    503,
    'AUTH_UPSTREAM_UNAVAILABLE',
    `Authentication service temporarily unreachable (${detail})`,
  );
}

function buildCookieString(setCookies: string[]): string {
  return setCookies
    .map((c) => c.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

async function exchangeSessionForJwt(
  authRes: { data: Record<string, unknown>; cookies: string[] },
): Promise<string | null> {
  if (typeof authRes.data.token === 'string' && authRes.data.token.includes('.')) {
    return authRes.data.token;
  }
  const cookieHeader = buildCookieString(authRes.cookies);
  if (!cookieHeader) return null;

  try {
    const tokenRes = await callBetterAuth('/token', {
      method: 'GET',
      cookieHeader,
    });
    if (tokenRes.status >= 200 && tokenRes.status < 300 && typeof tokenRes.data.token === 'string') {
      return tokenRes.data.token;
    }
  } catch {
    // Fallback below
  }
  return typeof authRes.data.token === 'string' ? authRes.data.token : null;
}

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const profile = req.auth!.userProfile;
    let store = profile.storeId ? getCachedStoreBundle(profile.storeId) : null;
    if (profile.storeId && !store) {
      store = await prisma.store.findUnique({
        where: { id: profile.storeId },
        include: {
          settings: true,
          terminals: { orderBy: { createdAt: 'asc' } },
        },
      });
      if (store) setCachedStoreBundle(store);
    }

    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
    res.status(200).json({
      user: toUserProfileDTO(profile),
      store,
      terminal: store?.terminals[0] ?? null,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/signup',
  sensitiveActionRateLimiter,
  validateRequest({ body: emailPasswordSignupSchema }),
  async (req, res, next) => {
    try {
      const { email, password, name } = req.body as {
        email: string;
        password: string;
        name: string;
      };
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = sanitizeText(name, 100);

      const authRes = await callBetterAuth('/sign-up/email', {
        method: 'POST',
        body: { email: cleanEmail, password, name: cleanName },
      });

      if (authRes.status < 200 || authRes.status >= 300) {
        throw new AppError(400, 'SIGNUP_FAILED', 'Unable to create account with provided details');
      }

      const authUser = authRes.data.user as { id?: string; email?: string; name?: string } | undefined;
      const authUserId = authUser?.id;
      if (!authUserId) {
        throw new AppError(502, 'AUTH_UPSTREAM_ERROR', 'Authentication service did not return user ID');
      }

      const accessToken = await exchangeSessionForJwt(authRes);
      const profile = await prisma.userProfile.upsert({
        where: { email: cleanEmail },
        update: { authUserId, name: cleanName },
        create: {
          authUserId,
          email: cleanEmail,
          name: cleanName,
          role: UserRole.OWNER,
        },
      });
      void recordSecurityAudit({
        storeId: profile.storeId,
        actorProfileId: profile.id,
        action: 'AUTH_SIGNUP',
        resourceType: 'UserProfile',
        resourceId: profile.id,
        req,
      });

      const recoveryCodes = await createRecoveryCodesForUser(profile.id);
      const cookieHeader = buildCookieString(authRes.cookies);
      if (cookieHeader) {
        res.cookie('billix_auth_session', cookieHeader, {
          httpOnly: true,
          sameSite: 'lax',
          secure: getEnv().NODE_ENV === 'production',
          maxAge: 7 * 24 * 60 * 60 * 1000,
        });
      }

      res.status(201).json({
        accessToken,
        user: toUserProfileDTO(profile),
        recoveryCodes,
      });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/login',
  sensitiveActionRateLimiter,
  validateRequest({ body: emailPasswordLoginSchema }),
  async (req, res, next) => {
    try {
      const { email, password } = req.body as { email: string; password: string };
      const cleanEmail = email.trim().toLowerCase();

      const authRes = await callBetterAuth('/sign-in/email', {
        method: 'POST',
        body: { email: cleanEmail, password },
      });

      if (authRes.status < 200 || authRes.status >= 300) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const authUser = authRes.data.user as { id?: string; name?: string } | undefined;
      if (!authUser?.id) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const accessToken = await exchangeSessionForJwt(authRes);
      const existingByEmail = await prisma.userProfile.findUnique({ where: { email: cleanEmail } });
      const profile = existingByEmail
        ? await prisma.userProfile.update({
            where: { id: existingByEmail.id },
            data: { authUserId: authUser.id },
          })
        : await prisma.userProfile.upsert({
            where: { authUserId: authUser.id },
            update: {},
            create: {
              authUserId: authUser.id,
              email: cleanEmail,
              name: sanitizeText(authUser.name || cleanEmail.split('@')[0] || 'User', 100),
              role: UserRole.OWNER,
            },
          });

      const store = profile.storeId
        ? await prisma.store.findUnique({
            where: { id: profile.storeId },
            include: { settings: true, terminals: { orderBy: { createdAt: 'asc' } } },
          })
        : null;

      const cookieHeader = buildCookieString(authRes.cookies);
      if (cookieHeader) {
        res.cookie('billix_auth_session', cookieHeader, {
          httpOnly: true,
          sameSite: 'lax',
          secure: getEnv().NODE_ENV === 'production',
          maxAge: 7 * 24 * 60 * 60 * 1000,
        });
      }

      res.status(200).json({
        accessToken,
        user: toUserProfileDTO(profile),
        store,
        terminal: store?.terminals[0] ?? null,
      });
      void recordSecurityAudit({
        storeId: profile.storeId,
        actorProfileId: profile.id,
        action: 'AUTH_LOGIN',
        resourceType: 'UserProfile',
        resourceId: profile.id,
        req,
      });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post('/logout', async (req, res, next) => {
  try {
    const cookieHeader =
      typeof req.cookies?.billix_auth_session === 'string' ? req.cookies.billix_auth_session : undefined;
    if (cookieHeader) {
      await callBetterAuth('/sign-out', { method: 'POST', cookieHeader }).catch(() => undefined);
    }
    res.clearCookie('billix_auth_session');
    res.clearCookie('billix_access_token');
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/refresh',
  validateRequest({ body: refreshTokenSchema }),
  async (req, res, next) => {
    try {
      const cookieHeader =
        typeof req.cookies?.billix_auth_session === 'string' ? req.cookies.billix_auth_session : undefined;
      if (!cookieHeader) {
        throw new AppError(401, 'SESSION_EXPIRED', 'Session refresh requires an active session');
      }
      const tokenRes = await callBetterAuth('/token', {
        method: 'GET',
        cookieHeader,
      });
      if (tokenRes.status < 200 || tokenRes.status >= 300 || typeof tokenRes.data.token !== 'string') {
        throw new AppError(401, 'SESSION_EXPIRED', 'Unable to refresh authentication token');
      }
      res.status(200).json({ accessToken: tokenRes.data.token });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/forgot-password',
  sensitiveActionRateLimiter,
  validateRequest({ body: forgotPasswordSchema }),
  async (req, res, next) => {
    try {
      const { email, redirectTo } = req.body as { email: string; redirectTo?: string };
      const origin = getAllowedOrigins()[0] ?? 'http://localhost:3000';
      const safeRedirect = redirectTo && getAllowedOrigins().some((o) => redirectTo.startsWith(o))
        ? redirectTo
        : `${origin}/reset-password`;

      await callBetterAuth('/request-password-reset', {
        method: 'POST',
        body: { email: email.trim().toLowerCase(), redirectTo: safeRedirect },
      }).catch(() => undefined);

      res.status(200).json({
        ok: true,
        message: 'If an account exists for that email, password reset instructions have been sent.',
      });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/reset-password',
  sensitiveActionRateLimiter,
  validateRequest({ body: resetPasswordSchema }),
  async (req, res, next) => {
    try {
      const { token, newPassword } = req.body as { token: string; newPassword: string };
      const authRes = await callBetterAuth('/reset-password', {
        method: 'POST',
        body: { token, newPassword },
      });
      if (authRes.status < 200 || authRes.status >= 300) {
        throw new AppError(400, 'RESET_FAILED', 'Password reset token is invalid or expired');
      }
      void recordSecurityAudit({
        action: 'AUTH_PASSWORD_RESET',
        resourceType: 'UserProfile',
        req,
      });
      res.status(200).json({ ok: true, message: 'Password updated successfully' });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.get('/oauth/google', (req, res) => {
  const baseUrl = getEnv().NEON_AUTH_URL;
  const origins = getAllowedOrigins();
  const origin = origins[0] ?? 'http://localhost:3000';
  const requestedRedirect = typeof req.query.redirectTo === 'string' ? req.query.redirectTo : '';
  let safeRedirect = `${origin}/login`;
  if (requestedRedirect) {
    try {
      const parsedRedirect = new URL(requestedRedirect);
      const isAllowedOrigin = origins.some((allowed) => {
        try {
          return new URL(allowed).origin === parsedRedirect.origin;
        } catch {
          return false;
        }
      });
      if (isAllowedOrigin) {
        safeRedirect = parsedRedirect.toString();
      }
    } catch {
      // ignore invalid redirectTo
    }
  }

  if (!baseUrl) {
    res.status(503).json({ enabled: false, url: null });
    return;
  }

  const normalized = baseUrl.replace(/\/$/, '');
  const url = `${normalized}/sign-in/social?provider=google&callbackURL=${encodeURIComponent(safeRedirect)}`;
  res.status(200).json({ enabled: true, url });
});

authRouter.post(
  '/verify-pin',
  requireAuth,
  requireStore,
  sensitiveActionRateLimiter,
  validateRequest({ body: verifyManagerPinSchema }),
  async (req, res, next) => {
    try {
      const { pin } = req.body as { pin: string };
      const approver = await verifyManagerPin(
        req.auth!.userProfile.storeId!,
        pin,
        req.auth!.userProfile,
      );
      void recordSecurityAudit({
        storeId: req.auth!.userProfile.storeId!,
        actorProfileId: req.auth!.userProfile.id,
        action: 'MANAGER_PIN_VERIFIED',
        resourceType: 'UserProfile',
        resourceId: approver.id,
        req,
      });
      res.status(200).json({
        verified: true,
        approvedBy: {
          id: approver.id,
          name: approver.name,
          role: approver.role,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/set-pin',
  requireAuth,
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  sensitiveActionRateLimiter,
  validateRequest({ body: setManagerPinSchema }),
  async (req, res, next) => {
    try {
      const { pin } = req.body as { pin: string };
      const managerPinHash = await argon2.hash(pin, { type: argon2.argon2id });
      const updated = await prisma.userProfile.update({
        where: { id: req.auth!.userProfile.id },
        data: { managerPinHash },
      });
      invalidateUserProfileCache(updated.authUserId, updated.id);
      void recordSecurityAudit({
        storeId: updated.storeId,
        actorProfileId: updated.id,
        action: 'MANAGER_PIN_SET',
        resourceType: 'UserProfile',
        resourceId: updated.id,
        req,
      });
      res.status(200).json({ ok: true, user: toUserProfileDTO(updated) });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/recovery-codes/regenerate',
  requireAuth,
  sensitiveActionRateLimiter,
  async (req, res, next) => {
    try {
      const recoveryCodes = await createRecoveryCodesForUser(req.auth!.userProfile.id);
      res.status(200).json({ recoveryCodes });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/recover-with-code',
  sensitiveActionRateLimiter,
  validateRequest({ body: verifyRecoveryCodeSchema }),
  async (req, res, next) => {
    try {
      const { email, code } = req.body as { email?: string; code: string };
      if (!email) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Email is required for account recovery');
      }

      const normalizedCode = code.replace(/-/g, '').trim().toUpperCase();
      const userProfile = await prisma.userProfile.findUnique({
        where: { email: email.trim().toLowerCase() },
        include: {
          recoveryCodes: {
            where: { usedAt: null },
          },
        },
      });

      if (!userProfile) {
        throw new AppError(401, 'INVALID_RECOVERY_CODE', 'Invalid email or recovery code');
      }

      let matchedCodeId: string | null = null;
      for (const entry of userProfile.recoveryCodes) {
        if (await argon2.verify(entry.codeHash, normalizedCode)) {
          matchedCodeId = entry.id;
          break;
        }
      }

      if (!matchedCodeId) {
        throw new AppError(401, 'INVALID_RECOVERY_CODE', 'Invalid email or recovery code');
      }

      await prisma.recoveryCode.updateMany({
        where: { id: matchedCodeId, usedAt: null },
        data: { usedAt: new Date() },
      });

      const origin = getAllowedOrigins()[0] ?? 'http://localhost:3000';
      await callBetterAuth('/request-password-reset', {
        method: 'POST',
        body: { email: userProfile.email, redirectTo: `${origin}/reset-password` },
      }).catch(() => undefined);

      void recordSecurityAudit({
        storeId: userProfile.storeId,
        actorProfileId: userProfile.id,
        action: 'AUTH_RECOVERY_CODE',
        resourceType: 'RecoveryCode',
        resourceId: matchedCodeId,
        req,
      });

      res.status(200).json({
        recovered: true,
        email: userProfile.email,
        message: 'Recovery code accepted. Check your email for a password reset link.',
      });
    } catch (err) {
      next(err);
    }
  },
);
