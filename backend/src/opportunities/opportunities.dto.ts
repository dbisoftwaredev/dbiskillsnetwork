import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateOpportunityDto {
  @ApiProperty({ example: 'Junior Fiber Optics Field Technician' })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @ApiProperty({ example: 'Entry-level field deployment and OTDR splicing support across Delta State.' })
  @IsString()
  @MinLength(10)
  @MaxLength(1500)
  description!: string;

  @ApiProperty({ enum: ['JOB', 'INTERNSHIP', 'APPRENTICESHIP', 'SPONSORED_SEAT'] })
  @IsEnum(['JOB', 'INTERNSHIP', 'APPRENTICESHIP', 'SPONSORED_SEAT'])
  type!: 'JOB' | 'INTERNSHIP' | 'APPRENTICESHIP' | 'SPONSORED_SEAT';

  @ApiPropertyOptional({ description: 'Verified organization ID (required for employer users; optional for DBI Admins)' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiProperty({ type: [String], description: 'One or more category UUIDs across Telecomms, Tech, and ICT' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  categoryIds!: string[];

  @ApiPropertyOptional({ example: 'Delta' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  state?: string;

  @ApiPropertyOptional({ example: 'Warri North' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lga?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  remote?: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  eligibility?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowReapplication?: boolean;
}

export class ApplyOpportunityDto {
  @ApiProperty({ description: 'Explicit consent to disclose profile and verified Passport skills to the posting organization' })
  @IsBoolean()
  disclosureConsent!: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export const REVIEW_APPLICATION_STATUSES = [
  'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'SHORTLISTED', 'ACCEPTED', 'REJECTED',
] as const;
type ReviewApplicationStatus = typeof REVIEW_APPLICATION_STATUSES[number];

export function canReviewApplication(current: string, next: ReviewApplicationStatus) {
  return !['ACCEPTED', 'REJECTED', 'WITHDRAWN'].includes(current)
    && (next !== 'UNDER_REVIEW' || current !== 'SHORTLISTED');
}

export class UpdateApplicationDto {
  @ApiPropertyOptional({ enum: REVIEW_APPLICATION_STATUSES })
  @IsOptional()
  @IsIn(REVIEW_APPLICATION_STATUSES)
  status?: ReviewApplicationStatus;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  response?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  internalNotes?: string;
}

export class ApplicationReplyDto {
  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reply!: string;
}

export class UpdateReapplicationDto {
  @ApiProperty()
  @IsBoolean()
  allowReapplication!: boolean;
}