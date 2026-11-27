import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { type Readable } from 'node:stream';
import { AppConfigService } from '../../config/configuration.js';
import { ProviderConfigService } from '../settings/provider-config.service.js';

export interface UploadedFileDto {
  fieldname?: string;
  originalname: string;
  encoding?: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly providerConfig: ProviderConfigService,
  ) {}

  /**
   * Tạo S3Client kết nối tới Cloudflare R2
   * Ưu tiên lấy cấu hình từ Settings người dùng, nếu chưa có thì fallback về .env toàn hệ thống.
   */
  private async getClientAndBucket(userId: string) {
    const r2 = await this.providerConfig.getR2(userId);
    if (!r2) {
      throw new Error(
        'Cloudflare R2 chưa được cấu hình. Vui lòng kiểm tra biến môi trường R2 hoặc cài đặt trong Settings.',
      );
    }

    const client = new S3Client({
      region: 'auto',
      endpoint: `https://${r2.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
      },
    });

    return {
      client,
      bucket: r2.bucket,
      publicBaseUrl: r2.publicBaseUrl,
    };
  }

  /**
   * Upload file lên Cloudflare R2
   */
  async upload(
    userId: string,
    file: UploadedFileDto,
  ): Promise<{ url: string; key: string }> {
    const { client, bucket, publicBaseUrl } = await this.getClientAndBucket(userId);

    // Chuẩn hóa tên file và tạo unique key
    const extByMime: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
    };
    const baseName = file.originalname
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'image';
    const ext = extByMime[file.mimetype] || '.bin';
    const key = `uploads/${userId}/${Date.now()}-${baseName}${ext}`;

    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
      }),
    );

    // Nếu có publicBaseUrl (ví dụ https://pub-xxxx.r2.dev hoặc custom domain) thì dùng luôn
    // Nếu chưa có, trả về đường dẫn API proxy /api/v1/storage/file/${key}
    let url: string;
    if (publicBaseUrl && publicBaseUrl.trim()) {
      url = `${publicBaseUrl.replace(/\/+$/, '')}/${key}`;
    } else {
      url = `/api/v1/storage/file/${key}`;
    }

    return { url, key };
  }

  /**
   * Lấy file từ Cloudflare R2 để stream về client
   */
  async getFileStream(
    userId: string,
    key: string,
  ): Promise<{ stream: Readable; contentType: string; contentLength?: number }> {
    if (!key.startsWith(`uploads/${userId}/`)) {
      throw new NotFoundException('Không tìm thấy tệp tin trên lưu trữ.');
    }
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
      this.logger.error(`Không thể đọc file ${key} từ R2:`, err);
      throw new NotFoundException('Không tìm thấy tệp tin trên lưu trữ.');
    }
  }

  /**
   * Trích xuất key R2 từ URL hoặc URI
   */
  extractKeyFromUrl(url: string): string | null {
    if (!url) return null;
    const prefix = 'uploads/';
    const idx = url.indexOf(prefix);
    if (idx !== -1) {
      return url.substring(idx).split('?')[0] ?? null;
    }
    return null;
  }

  /**
   * Xóa file khỏi Cloudflare R2
   */
  async deleteFile(
    userId: string,
    key: string,
    options?: { throwOnError?: boolean },
  ): Promise<boolean> {
    if (!key.startsWith(`uploads/${userId}/`)) {
      throw new NotFoundException('Không tìm thấy tệp tin trên lưu trữ.');
    }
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
      this.logger.warn(`Lỗi khi xóa file ${key} từ R2:`, err);
      if (options?.throwOnError) {
        throw err;
      }
      return false;
    }
  }
}
