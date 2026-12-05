import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { type Readable } from 'node:stream';
import {
  AppException,
  ErrorCode,
  notFound,
} from '../../common/errors/app-exception.js';
import { describeError } from '../../common/utils/redact.js';
import { AppConfigService } from '../../config/configuration.js';
import { ProviderConfigService } from '../settings/provider-config.service.js';

const R2_ACCOUNT_ID_PATTERN = /^[a-f0-9]{32}$/i;
const MAX_CACHED_CLIENTS = 16;

export interface UploadedFileDto {
  fieldname?: string;
  originalname: string;
  encoding?: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/**
 * Validates that a storage object key belongs strictly to `uploads/${userId}/`
 * with no traversal segments or control characters.
 */
export function assertOwnedStorageKey(userId: string, rawKey: string): string {
  const key = rawKey.replace(/^\/+/, '');
  if (
    !key ||
    key.includes('..') ||
    key.includes('\\') ||
    key.includes('\0') ||
    !key.startsWith(`uploads/${userId}/`)
  ) {
    throw notFound('Storage file not found');
  }
  return key;
}

@Injectable()
export class StorageService implements OnModuleDestroy {
  private readonly logger = new Logger(StorageService.name);
  private readonly clients = new Map<string, S3Client>();

  constructor(
    private readonly config: AppConfigService,
    private readonly providerConfig: ProviderConfigService,
  ) {}

  onModuleDestroy(): void {
    for (const client of this.clients.values()) {
      client.destroy();
    }
    this.clients.clear();
  }

  /**
   * Reuses an S3Client keyed by credential fingerprint to avoid leaking HTTP
   * keep-alive agents per request.
   */
  private async getClientAndBucket(userId: string) {
    const r2 = await this.providerConfig.getR2(userId);
    if (!r2) {
      throw new AppException(
        ErrorCode.ChannelNotConfigured,
        'Cloudflare R2 is not configured. Configure it in Settings or via environment variables.',
        400,
      );
    }

    const accountId = r2.accountId.trim();
    if (!R2_ACCOUNT_ID_PATTERN.test(accountId)) {
      throw new AppException(
        ErrorCode.ChannelNotConfigured,
        'Invalid Cloudflare R2 Account ID configuration.',
        400,
      );
    }

    const fingerprint = createHash('sha256')
      .update(`${accountId}:${r2.accessKeyId}:${r2.secretAccessKey}`)
      .digest('hex');

    let client = this.clients.get(fingerprint);
    if (!client) {
      if (this.clients.size >= MAX_CACHED_CLIENTS) {
        const oldestKey = this.clients.keys().next().value;
        if (oldestKey) {
          this.clients.get(oldestKey)?.destroy();
          this.clients.delete(oldestKey);
        }
      }
      client = new S3Client({
        region: 'auto',
        endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: r2.accessKeyId,
          secretAccessKey: r2.secretAccessKey,
        },
      });
      this.clients.set(fingerprint, client);
    }

    return {
      client,
      bucket: r2.bucket,
      publicBaseUrl: r2.publicBaseUrl,
    };
  }

  async upload(
    userId: string,
    file: UploadedFileDto,
  ): Promise<{ url: string; key: string }> {
    const { client, bucket, publicBaseUrl } =
      await this.getClientAndBucket(userId);

    const extByMime: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
    };
    const baseName =
      file.originalname
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 64) || 'image';
    const ext = extByMime[file.mimetype] || '.bin';
    const suffix = randomBytes(4).toString('hex');
    const key = `uploads/${userId}/${Date.now()}-${suffix}-${baseName}${ext}`;

    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
      }),
    );

    const url =
      publicBaseUrl && publicBaseUrl.trim()
        ? `${publicBaseUrl.replace(/\/+$/, '')}/${key}`
        : `/api/v1/storage/file/${key}`;

    return { url, key };
  }

  async uploadRawObject(
    userId: string,
    key: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<void> {
    const { client, bucket } = await this.getClientAndBucket(userId);
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      }),
    );
  }

  async deleteRawObject(userId: string, key: string): Promise<boolean> {
    try {
      const { client, bucket } = await this.getClientAndBucket(userId);
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );
      return true;
    } catch (err) {
      this.logger.warn(
        `Failed to delete R2 object ${key}: ${describeError(err)}`,
      );
      return false;
    }
  }

  async getFileStream(
    userId: string,
    rawKey: string,
  ): Promise<{
    stream: Readable;
    contentType: string;
    contentLength?: number;
  }> {
    const key = assertOwnedStorageKey(userId, rawKey);
    const { client, bucket } = await this.getClientAndBucket(userId);

    try {
      const response = await client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );

      return {
        stream: response.Body as Readable,
        contentType: response.ContentType || 'application/octet-stream',
        contentLength: response.ContentLength,
      };
    } catch (err) {
      this.logger.warn(`Cannot read R2 object ${key}: ${describeError(err)}`);
      throw notFound('Storage file not found');
    }
  }

  extractKeyFromUrl(url: string): string | null {
    if (!url) return null;
    const prefix = 'uploads/';
    const idx = url.indexOf(prefix);
    if (idx !== -1) {
      return url.substring(idx).split('?')[0] ?? null;
    }
    return null;
  }

  async listObjects(
    userId: string,
    prefix: string,
  ): Promise<Array<{ key: string; lastModified?: Date; size?: number }>> {
    const { client, bucket } = await this.getClientAndBucket(userId);
    const items: Array<{ key: string; lastModified?: Date; size?: number }> =
      [];
    let continuationToken: string | undefined;

    for (let page = 0; page < 20; page += 1) {
      const res = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );
      for (const obj of res.Contents ?? []) {
        if (obj.Key) {
          items.push({
            key: obj.Key,
            lastModified: obj.LastModified,
            size: obj.Size,
          });
        }
      }
      if (!res.IsTruncated || !res.NextContinuationToken) {
        break;
      }
      continuationToken = res.NextContinuationToken;
    }

    return items;
  }

  async deleteFile(
    userId: string,
    rawKey: string,
    options?: { throwOnError?: boolean },
  ): Promise<boolean> {
    const key = assertOwnedStorageKey(userId, rawKey);
    try {
      const { client, bucket } = await this.getClientAndBucket(userId);
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );
      return true;
    } catch (err) {
      this.logger.warn(
        `Failed to delete R2 object ${key}: ${describeError(err)}`,
      );
      if (options?.throwOnError) {
        throw err;
      }
      return false;
    }
  }
}
