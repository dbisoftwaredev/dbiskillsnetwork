import { AdminPageQuery } from '../platform-admin/admin-page.dto';
import { IsDateString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PassportVisibility, RplDecisionInput } from './passport.policy';

export class WorkPreferencesDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  remote?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  relocate?: boolean;

  @ApiPropertyOptional({ example: ['FULL_TIME', 'CONTRACT'], type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  contractTypes?: string[];
}

export class UpdateTalentProfileDto {
  @ApiPropertyOptional({ example: 'kelechi-rf-eng', maxLength: 64 })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9-]{2,63}$/)
  handle?: string;

  @ApiPropertyOptional({ example: 'RF & Microwave Transmission Engineer', maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  headline?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  bio?: string;

  @ApiPropertyOptional({ enum: ['OPEN_TO_OPPORTUNITIES', 'ACTIVELY_LOOKING', 'NOT_LOOKING'] })
  @IsOptional()
  @IsIn(['OPEN_TO_OPPORTUNITIES', 'ACTIVELY_LOOKING', 'NOT_LOOKING'])
  availabilityStatus?: string;

  @ApiPropertyOptional({ type: WorkPreferencesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => WorkPreferencesDto)
  workPreferences?: WorkPreferencesDto;

  @ApiPropertyOptional({ description: 'Single-use token from POST /api/v1/public/career-readiness-explorer' })
  @IsOptional()
  @IsString()
  @MinLength(16)
  @MaxLength(120)
  explorerHandoffToken?: string;

  @ApiPropertyOptional({ description: 'Must be true to redeem explorerHandoffToken into the user profile' })
  @IsOptional()
  @IsBoolean()
  confirmExplorerSnapshot?: boolean;
}

export class AddPassportSkillDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  skillId!: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 5, description: 'Optional self-rating (does not grant verified proficiency)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  selfRating?: number;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  evidenceNote?: string;
}

export class UpdatePassportVisibilityDto {
  @ApiProperty({ enum: ['PUBLIC', 'EMPLOYERS_ONLY', 'PRIVATE'] })
  @IsIn(['PUBLIC', 'EMPLOYERS_ONLY', 'PRIVATE'])
  visibility!: PassportVisibility;
}

export class SubmitCredentialDto {
  @ApiProperty({ example: 'Cisco Certified Network Associate (CCNA)', maxLength: 160 })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({ example: 'CCNA', maxLength: 40 })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  qualificationCode?: string;

  @ApiProperty({ example: 'Cisco Systems', maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  issuer!: string;

  @ApiProperty({ example: 'ccna-certificate.pdf', maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  documentName!: string;

  @ApiProperty({ description: 'SHA-256 hex digest of the uploaded document', pattern: '^[a-f0-9]{64}$' })
  @Matches(/^[a-f0-9]{64}$/)
  documentSha256!: string;

  @ApiProperty({ description: 'Uploaded private evidence key from the storage presign endpoint', maxLength: 300 })
  @IsString()
  @MaxLength(300)
  objectKey!: string;

  @ApiPropertyOptional({ example: '2025-04-15', maxLength: 20 })
  @IsOptional()
  @IsString()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  issueDate?: string;

  @ApiPropertyOptional({ example: '2028-04-15', maxLength: 20 })
  @IsOptional()
  @IsString()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  expiryDate?: string;

  @ApiProperty({ description: 'Taxonomy skill IDs covered by this qualification for RPL verification', type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  mappedSkillIds!: string[];

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class DecideRplDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT', 'REQUEST_EVIDENCE', 'REVOKE'] })
  @IsIn(['APPROVE', 'REJECT', 'REQUEST_EVIDENCE', 'REVOKE'])
  decision!: RplDecisionInput;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Required when rejecting' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
  @ApiPropertyOptional({ type: [String], description: 'Reviewer-selected taxonomy competencies verified by the credential' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  verifiedSkillIds?: string[];

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  internalNotes?: string;
  @ApiPropertyOptional({ description: 'Required for approval. Reviewer confirmed authenticity, ownership, validity, and competency coverage.' })
  @IsOptional()
  @IsBoolean()
  reviewConfirmed?: boolean;
}

export class UpdateCredentialEvidenceDto extends PickType(SubmitCredentialDto, ['documentName', 'documentSha256', 'objectKey'] as const) {}

export class UpdateCredentialVisibilityDto {
  @ApiProperty()
  @IsBoolean()
  publicVisible!: boolean;
}
export class PrivateProfileEntryDto {
  @ApiProperty({ enum: ['QUALIFICATION', 'CERTIFICATION', 'EXPERIENCE'] })
  @IsIn(['QUALIFICATION', 'CERTIFICATION', 'EXPERIENCE'])
  kind!: 'QUALIFICATION' | 'CERTIFICATION' | 'EXPERIENCE';

  @ApiProperty({ maxLength: 160 })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  organization?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;
}

export class RplQueueQuery extends AdminPageQuery {
  @ApiPropertyOptional({ enum: ['PENDING', 'APPROVED', 'EVIDENCE_REQUIRED'] })
  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'EVIDENCE_REQUIRED'])
  status?: 'PENDING' | 'APPROVED' | 'EVIDENCE_REQUIRED';
}

export class AdminCertificatesQuery extends AdminPageQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  programId?: string;

  @ApiPropertyOptional({ enum: ['DRAFT', 'PENDING', 'ISSUED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'PENDING', 'ISSUED', 'CANCELLED'])
  status?: 'DRAFT' | 'PENDING' | 'ISSUED' | 'CANCELLED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}

export class AdminCertificateCountsQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  programId?: string;
}

export class CertificateTemplateQuery {
  @ApiProperty()
  @IsUUID('4')
  programId!: string;
}

export class UpdateCertificateTemplateDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  courseTitle?: string;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  heading?: string;

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  bodyLine?: string;

  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  locationLabel?: string | null;

  @ApiPropertyOptional({ maxLength: 120, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  dateRangeLabel?: string | null;

  @ApiPropertyOptional({ maxLength: 20, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  issueDate?: string | null;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  signatoryTitle?: string;
}

export class CreateCertificateDraftsDto {
  @ApiProperty()
  @IsUUID('4')
  programId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  cohortId?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  userIds?: string[];
}

export class UpdateAdminCertificateDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  recipientName?: string;

  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  locationLabel?: string | null;

  @ApiPropertyOptional({ maxLength: 120, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  dateRangeLabel?: string | null;
}

export class UpdateCertificateStatusDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  ids!: string[];

  @ApiProperty({ enum: ['DRAFT', 'PENDING', 'ISSUED', 'CANCELLED'] })
  @IsIn(['DRAFT', 'PENDING', 'ISSUED', 'CANCELLED'])
  status!: 'DRAFT' | 'PENDING' | 'ISSUED' | 'CANCELLED';

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  emailTalents?: boolean;
}

export class IssueCertificateDto {
  @ApiProperty({ example: 'DIGITAL ENTREPRENEURSHIP & FINANCIAL TECHNOLOGY', maxLength: 160 })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({ example: 'Certificate of Attendance', maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  certificateTitle?: string;

  @ApiProperty({ example: 'Oboghoro, Delta State', maxLength: 200 })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  locationLabel!: string;

  @ApiProperty({ example: '4 – 8 January 2027', maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  dateRangeLabel!: string;

  @ApiProperty({ example: '2027-01-08', maxLength: 20 })
  @IsString()
  @MinLength(4)
  @MaxLength(20)
  issueDate!: string;

  @ApiPropertyOptional({ example: 'Digital Bridge Institute', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  issuer?: string;

  @ApiPropertyOptional({ maxLength: 40 })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  qualificationCode?: string;

  @ApiPropertyOptional({ description: 'Issue to all ENROLLED/IN_PROGRESS/COMPLETED trainees in this cohort' })
  @IsOptional()
  @IsUUID()
  cohortId?: string;

  @ApiPropertyOptional({ type: [String], description: 'Issue to specific talent user IDs' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  userIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Optional taxonomy skill UUIDs verified by this certificate' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  mappedSkillIds?: string[];
}