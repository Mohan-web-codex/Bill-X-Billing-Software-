import crypto from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getEnv } from '../config/env';
import { AppError } from '../middleware/errorHandler';

export type StorageFolder = 'logos' | 'products' | 'backups';

const IMAGE_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const ALLOWED_EXT_BY_MIME: Record<string, Set<string>> = {
  'image/png': new Set(['png']),
  'image/jpeg': new Set(['jpg', 'jpeg']),
  'image/webp': new Set(['webp']),
  'application/json': new Set(['json']),
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_BACKUP_BYTES = 25 * 1024 * 1024; // 25 MB
const DEFAULT_UPLOAD_TTL_SECONDS = 60;
const DEFAULT_DOWNLOAD_TTL_SECONDS = 300;

let cachedS3Client: S3Client | null = null;

export function getS3Client(): S3Client {
  if (cachedS3Client) return cachedS3Client;
  const env = getEnv();
  if (!env.AWS_ENDPOINT_URL_S3 || !env.AWS_ACCESS_KEY_ID || !env.AWS_SECRET_ACCESS_KEY) {
    throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'Object storage credentials are not configured');
  }

  cachedS3Client = new S3Client({
    region: env.AWS_REGION,
    endpoint: env.AWS_ENDPOINT_URL_S3,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    },
  });
  return cachedS3Client;
}

export function getBucketName(): string {
  return getEnv().S3_BUCKET_NAME;
}

function assertFilenameExtensionMatchesMime(filename: string | undefined, mimeType: string): void {
  if (!filename) return;
  const trimmed = filename.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    throw new AppError(400, 'INVALID_FILE_EXTENSION', 'Filename must include a valid file extension');
  }
  const ext = trimmed.slice(dotIdx + 1).toLowerCase();
  const allowed = ALLOWED_EXT_BY_MIME[mimeType];
  if (!allowed || !allowed.has(ext)) {
    throw new AppError(
      400,
      'INVALID_FILE_EXTENSION',
      `File extension .${ext} does not match contentType ${mimeType}`,
    );
  }
}

export function validateAndBuildObjectKey(
  storeId: string,
  folder: StorageFolder,
  contentType: string,
  sizeBytes: number,
  filename?: string,
): string {
  const normalizedType = contentType.trim().toLowerCase().split(';')[0]!.trim();

  if (normalizedType === 'image/svg+xml' || normalizedType.includes('svg')) {
    throw new AppError(
      400,
      'SVG_UPLOAD_BLOCKED',
      'SVG uploads are blocked for XSS security; upload PNG, JPEG, or WebP instead',
    );
  }

  if (folder === 'logos' || folder === 'products') {
    const ext = IMAGE_MIME_EXT[normalizedType];
    if (!ext) {
      throw new AppError(
        400,
        'INVALID_MIME_TYPE',
        'Only image/png, image/jpeg, and image/webp are allowed for logos and product images',
      );
    }
    assertFilenameExtensionMatchesMime(filename, normalizedType);
    if (sizeBytes <= 0 || sizeBytes > MAX_IMAGE_BYTES) {
      throw new AppError(400, 'FILE_TOO_LARGE', 'Image size must be between 1 byte and 5 MB');
    }
    return `stores/${storeId}/${folder}/${crypto.randomUUID()}.${ext}`;
  }

  if (normalizedType !== 'application/json') {
    throw new AppError(400, 'INVALID_MIME_TYPE', 'Backups must have contentType application/json');
  }
  assertFilenameExtensionMatchesMime(filename, normalizedType);
  if (sizeBytes <= 0 || sizeBytes > MAX_BACKUP_BYTES) {
    throw new AppError(400, 'FILE_TOO_LARGE', 'Backup size must be between 1 byte and 25 MB');
  }
  return `stores/${storeId}/backups/${crypto.randomUUID()}.json`;
}

export function assertStoreOwnedKey(storeId: string, key: string): string {
  const cleanKey = key.trim();
  const prefix = `stores/${storeId}/`;
  if (
    !cleanKey.startsWith(prefix) ||
    cleanKey.includes('..') ||
    cleanKey.includes('\\') ||
    !/^stores\/[0-9a-f-]+\/(logos|products|backups)\/[0-9a-f-]+\.(png|jpg|webp|json)$/i.test(cleanKey)
  ) {
    throw new AppError(403, 'FORBIDDEN_OBJECT_KEY', 'Object key does not belong to this store');
  }
  return cleanKey;
}

export async function createPresignedUploadUrl(params: {
  storeId: string;
  folder: StorageFolder;
  contentType: string;
  sizeBytes: number;
  filename?: string;
  expiresInSeconds?: number;
}) {
  const expiresInSeconds = Math.min(
    params.expiresInSeconds ?? DEFAULT_UPLOAD_TTL_SECONDS,
    DEFAULT_UPLOAD_TTL_SECONDS,
  );
  const key = validateAndBuildObjectKey(
    params.storeId,
    params.folder,
    params.contentType,
    params.sizeBytes,
    params.filename,
  );
  const s3 = getS3Client();
  const normalizedMime = params.contentType.trim().toLowerCase().split(';')[0]!.trim();
  const command = new PutObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    ContentType: normalizedMime,
  });
  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: expiresInSeconds });
  return { key, uploadUrl, expiresInSeconds };
}

export async function createPresignedDownloadUrl(params: {
  storeId: string;
  key: string;
  expiresInSeconds?: number;
}) {
  const expiresInSeconds = Math.min(
    params.expiresInSeconds ?? DEFAULT_DOWNLOAD_TTL_SECONDS,
    DEFAULT_DOWNLOAD_TTL_SECONDS,
  );
  const cleanKey = assertStoreOwnedKey(params.storeId, params.key);
  const s3 = getS3Client();
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: cleanKey,
    ResponseContentDisposition: cleanKey.endsWith('.json') ? 'attachment' : 'inline',
  });
  const downloadUrl = await getSignedUrl(s3, command, { expiresIn: expiresInSeconds });
  return { key: cleanKey, downloadUrl, expiresInSeconds };
}

export async function deleteStoreObject(storeId: string, key: string): Promise<void> {
  const cleanKey = assertStoreOwnedKey(storeId, key);
  const s3 = getS3Client();
  await s3.send(
    new DeleteObjectCommand({
      Bucket: getBucketName(),
      Key: cleanKey,
    }),
  );
}
