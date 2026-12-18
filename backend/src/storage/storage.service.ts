import { randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ADMIN_MEDIA_FOLDERS, ADMIN_MEDIA_MAX_BYTES, ADMIN_MEDIA_MIME_TYPES, PresignAdminMediaDto, PresignUploadDto } from './storage.dto';
import { buildScopedObjectKey, canReadObjectKey } from './storage.policy';

const MIME_TO_EXT: Record<(typeof ADMIN_MEDIA_MIME_TYPES)[number], string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export function validatePublicMediaPath(folder: string, filename: string): string {
  if (!ADMIN_MEDIA_FOLDERS.includes(folder as (typeof ADMIN_MEDIA_FOLDERS)[number])) {
    throw new BadRequestException('Invalid media folder');
  }
  if (!/^[a-z0-9-]+\.(webp|jpg|jpeg|png)$/i.test(filename)) {
    throw new BadRequestException('Invalid media filename');
  }
  return `public/${folder}/${filename}`;
}

type FilesInstance = {
  exists: (key: string) => Promise<boolean>;
  signedUploadUrl: (key: string, options?: { expiresIn?: number; contentType?: string }) => Promise<{ url: string } | string>;
  url: (key: string, options?: { expiresIn?: number }) => Promise<string>;
};

const importEsm = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<Record<string, unknown>>;

@Injectable()
export class StorageService {
  private isConfigured(): boolean {
    return Boolean(
      process.env.AWS_ACCESS_KEY_ID?.trim() &&
      process.env.AWS_SECRET_ACCESS_KEY?.trim() &&
      process.env.AWS_ENDPOINT_URL_S3?.trim(),
    );
  }

  private async getClient(): Promise<{ files: FilesInstance; bucket: string }> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Object storage is not configured; set AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_ENDPOINT_URL_S3.',
      );
    }
    const bucket = process.env.NEON_STORAGE_BUCKET?.trim() || 'uploads';
    const [{ Files }, { neon }] = await Promise.all([
      importEsm('files-sdk') as Promise<{ Files: new (opts: { adapter: unknown }) => FilesInstance }>,
      importEsm('files-sdk/neon') as Promise<{ neon: (opts: { bucket: string }) => unknown }>,
    ]);
    return { files: new Files({ adapter: neon({ bucket }) }), bucket };
  }

  async presignUpload(userId: string, input: PresignUploadDto) {
    const { files, bucket } = await this.getClient();
    const objectKey = buildScopedObjectKey(input.purpose, userId, input.filename);
    const expiresInSeconds = 300;
    const signed = await files.signedUploadUrl(objectKey, {
      expiresIn: expiresInSeconds,
      contentType: input.contentType,
    });
    const uploadUrl = typeof signed === 'string' ? signed : signed.url;

    return {
      bucket,
      objectKey,
      uploadUrl,
      contentType: input.contentType,
      expiresInSeconds,
    };
  }

  async requireUploadedObject(ownerId: string, objectKey: string) {
    if (!canReadObjectKey(objectKey, ownerId, false)) throw new ForbiddenException();
    const { files } = await this.getClient();
    let exists: boolean;
    try {
      exists = await files.exists(objectKey);
    } catch {
      throw new ServiceUnavailableException('Could not verify the uploaded document');
    }
    if (!exists) throw new BadRequestException('Upload the supporting document before submitting it');
  }

  async signedDownload(actorUserId: string, objectKey: string) {
    if (!canReadObjectKey(objectKey, actorUserId, false)) {
      throw new ForbiddenException('You do not have permission to access this object');
    }
    return this.signObject(objectKey);
  }

  async presignAdminMedia(input: PresignAdminMediaDto) {
    if (!Number.isInteger(input.sizeBytes) || input.sizeBytes < 1 || input.sizeBytes > ADMIN_MEDIA_MAX_BYTES) {
      throw new BadRequestException(`Optimized image must be between 1 and ${ADMIN_MEDIA_MAX_BYTES} bytes`);
    }
    const ext = MIME_TO_EXT[input.contentType];
    if (!ext) {
      throw new BadRequestException('Unsupported image MIME type');
    }
    const { files, bucket } = await this.getClient();
    const filename = `${randomUUID()}.${ext}`;
    const objectKey = validatePublicMediaPath(input.folder, filename);
    const expiresInSeconds = 300;
    const signed = await files.signedUploadUrl(objectKey, {
      expiresIn: expiresInSeconds,
      contentType: input.contentType,
    });
    const uploadUrl = typeof signed === 'string' ? signed : signed.url;

    return {
      bucket,
      objectKey,
      uploadUrl,
      publicUrl: `/api/v1/storage/public/${input.folder}/${filename}`,
      contentType: input.contentType,
      expiresInSeconds,
    };
  }

  async getPublicMediaUrl(folder: string, filename: string) {
    const objectKey = validatePublicMediaPath(folder, filename);
    const { files } = await this.getClient();
    const downloadUrl = await files.url(objectKey, { expiresIn: 3600 });
    return { downloadUrl };
  }

  private async signObject(objectKey: string) {
    const { files, bucket } = await this.getClient();
    const expiresInSeconds = 300;
    const downloadUrl = await files.url(objectKey, { expiresIn: expiresInSeconds });
    return { bucket, objectKey, downloadUrl, expiresInSeconds };
  }
}
