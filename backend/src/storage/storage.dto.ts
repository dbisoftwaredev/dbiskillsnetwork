import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  ALLOWED_UPLOAD_PURPOSES,
  AllowedUploadMimeType,
  MAX_UPLOAD_BYTES,
  UploadPurpose,
} from './storage.policy';

export class PresignUploadDto {
  @ApiProperty({ enum: ALLOWED_UPLOAD_PURPOSES, example: 'rpl-credential' })
  @IsIn(ALLOWED_UPLOAD_PURPOSES)
  purpose!: UploadPurpose;

  @ApiProperty({ example: 'cisco-ccna-certificate.pdf', maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  filename!: string;

  @ApiProperty({ enum: ALLOWED_UPLOAD_MIME_TYPES, example: 'application/pdf' })
  @IsIn(ALLOWED_UPLOAD_MIME_TYPES)
  contentType!: AllowedUploadMimeType;

  @ApiProperty({ example: 245760, minimum: 1, maximum: MAX_UPLOAD_BYTES })
  @IsInt()
  @Min(1)
  @Max(MAX_UPLOAD_BYTES)
  sizeBytes!: number;
}

export class SignedDownloadQueryDto {
  @ApiProperty({ example: 'rpl-credential/<userId>/<uuid>-cisco-ccna-certificate.pdf' })
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  key!: string;
}

export const ADMIN_MEDIA_FOLDERS = ['courses', 'sponsorships', 'opportunities'] as const;
export type AdminMediaFolder = (typeof ADMIN_MEDIA_FOLDERS)[number];

export const ADMIN_MEDIA_MIME_TYPES = ['image/webp', 'image/jpeg', 'image/png'] as const;
export type AdminMediaMimeType = (typeof ADMIN_MEDIA_MIME_TYPES)[number];

export const ADMIN_MEDIA_MAX_BYTES = 300_000;

export class PresignAdminMediaDto {
  @ApiProperty({ enum: ADMIN_MEDIA_FOLDERS, example: 'courses' })
  @IsIn(ADMIN_MEDIA_FOLDERS)
  folder!: AdminMediaFolder;

  @ApiProperty({ enum: ADMIN_MEDIA_MIME_TYPES, example: 'image/webp' })
  @IsIn(ADMIN_MEDIA_MIME_TYPES)
  contentType!: AdminMediaMimeType;

  @ApiProperty({ example: 185000, minimum: 1, maximum: ADMIN_MEDIA_MAX_BYTES })
  @IsInt()
  @Min(1)
  @Max(ADMIN_MEDIA_MAX_BYTES)
  sizeBytes!: number;
}
