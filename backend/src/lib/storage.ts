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

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_BACKUP_BYTES = 25 * 1024 * 1024; // 25 MB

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

export function validateAndBuildObjectKey(
  storeId: string,
  folder: StorageFolder,
  contentType: string,
  sizeBytes: number,
): string {
  const normalizedType = contentType.trim().toLowerCase();

  if (folder === 'logos' || folder === 'products') {
    const ext = IMAGE_MIME_EXT[normalizedType];
    if (!ext) {
      throw new AppError(
        400,
        'INVALID_MIME_TYPE',
        'Only image/png, image/jpeg, and image/webp are allowed for logos and product images',
      );
    }
    if (sizeBytes <= 0 || sizeBytes > MAX_IMAGE_BYTES) {
      throw new AppError(400, 'FILE_TOO_LARGE', 'Image size must be between 1 byte and 5 MB');
    }
    return `stores/${storeId}/${folder}/${crypto.randomUUID()}.${ext}`;
  }

  if (normalizedType !== 'application/json') {
    throw new AppError(400, 'INVALID_MIME_TYPE', 'Backups must have contentType application/json');
  }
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
  expiresInSeconds?: number;
}) {
  const expiresInSeconds = params.expiresInSeconds ?? 300;
  const key = validateAndBuildObjectKey(
    params.storeId,
    params.folder,
    params.contentType,
    params.sizeBytes,
  );
  const s3 = getS3Client();
  const command = new PutObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    ContentType: params.contentType.trim().toLowerCase(),
  });
  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: expiresInSeconds });
  return { key, uploadUrl, expiresInSeconds };
}

export async function createPresignedDownloadUrl(params: {
  storeId: string;
  key: string;
  expiresInSeconds?: number;
}) {
  const expiresInSeconds = params.expiresInSeconds ?? 900;
  const cleanKey = assertStoreOwnedKey(params.storeId, params.key);
  const s3 = getS3Client();
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: cleanKey,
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
