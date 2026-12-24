import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createRealtime, rawSql } from '@neon/realtime/server';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BACKEND_URL = process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;

const results = [];

function record(service, passed, detail) {
  results.push({ service, passed, detail });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${service}: ${detail}`);
}

async function checkPostgres() {
  const prisma = new PrismaClient();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const [storeCount, productCount] = await Promise.all([
      prisma.store.count(),
      prisma.product.count(),
    ]);
    const ok = storeCount > 0 && productCount > 0;
    record(
      'Neon Postgres',
      ok,
      `SELECT 1 ok; stores=${storeCount}, products=${productCount}`,
    );
  } catch (err) {
    record('Neon Postgres', false, err instanceof Error ? err.message : String(err));
  } finally {
    await prisma.$disconnect();
  }
}

async function checkBetterAuth() {
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
  if (!jwksUrl) {
    record('Neon Better Auth', false, 'NEON_AUTH_JWKS_URL missing');
    return;
  }
  try {
    const res = await fetch(jwksUrl);
    if (!res.ok) {
      record('Neon Better Auth', false, `JWKS returned HTTP ${res.status}`);
      return;
    }
    const body = await res.json();
    const keyCount = Array.isArray(body?.keys) ? body.keys.length : 0;
    record('Neon Better Auth', keyCount > 0, `JWKS HTTP 200 with ${keyCount} signing key(s)`);
  } catch (err) {
    record('Neon Better Auth', false, err instanceof Error ? err.message : String(err));
  }
}

async function checkObjectStorage() {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const region = process.env.AWS_REGION || 'ap-southeast-1';
  const bucket = process.env.S3_BUCKET_NAME || 'uploads';

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    record('Neon Object Storage', false, 'Missing AWS S3 credentials');
    return;
  }

  const s3 = new S3Client({
    region,
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  });

  const testKey = `stores/verify-neon/probe-${Date.now()}.json`;
  const payload = JSON.stringify({ probe: 'billix-verify-neon', ts: new Date().toISOString() });

  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: testKey,
        Body: payload,
        ContentType: 'application/json',
      }),
    );

    const downloadUrl = await getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: bucket, Key: testKey }),
      { expiresIn: 120 },
    );

    const getRes = await fetch(downloadUrl);
    const downloaded = await getRes.text();

    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: testKey }));

    const matched = getRes.ok && downloaded === payload;
    record(
      'Neon Object Storage',
      matched,
      matched
        ? `Put -> Presigned GET -> Verify -> Delete succeeded on bucket "${bucket}"`
        : `GET mismatch (HTTP ${getRes.status})`,
    );
  } catch (err) {
    record('Neon Object Storage', false, err instanceof Error ? err.message : String(err));
  }
}

async function checkRealtime() {
  const rtUrl = process.env.NEON_REALTIME_URL;
  const rtSecret = process.env.NEON_REALTIME_SECRET;
  if (!rtUrl || !rtSecret) {
    record('Neon Realtime', false, 'NEON_REALTIME_URL or NEON_REALTIME_SECRET missing');
    return;
  }
  try {
    const rt = createRealtime({ secret: rtSecret, db: 'neondb' });
    const sealed = await rt.seal({ query: rawSql('SELECT 1 AS ok') });
    const hasCapability = typeof sealed?.capability === 'string' && sealed.capability.length > 20;
    record(
      'Neon Realtime',
      hasCapability,
      `Sealed query generated (expiresAt=${sealed.expiresAt}); endpoint=${rtUrl}`,
    );
  } catch (err) {
    record('Neon Realtime', false, err instanceof Error ? err.message : String(err));
  }
}

async function checkBackendHealth() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/health`);
    const body = await res.json();
    const ok = res.ok && body?.status === 'ok' && body?.db === 'connected';
    record(
      'Backend /api/health',
      ok,
      `HTTP ${res.status} status=${body?.status} db=${body?.db} latencyMs=${body?.latencyMs}`,
    );
  } catch (err) {
    record('Backend /api/health', false, err instanceof Error ? err.message : String(err));
  }
}

async function main() {
  console.log('=== Billix Neon 4-Service Verification ===');
  await checkPostgres();
  await checkBetterAuth();
  await checkObjectStorage();
  await checkRealtime();
  await checkBackendHealth();

  const allPassed = results.every((r) => r.passed);
  console.log(`\nSummary: ${results.filter((r) => r.passed).length}/${results.length} passed`);
  process.exit(allPassed ? 0 : 1);
}

main();
