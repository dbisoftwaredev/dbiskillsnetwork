import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateSponsorshipDto {
  @ApiProperty({ example: 'Legacy of Traditions' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  sponsorName!: string;

  @ApiProperty({ enum: ['ORGANIZATION', 'INDIVIDUAL'], default: 'ORGANIZATION' })
  @IsEnum(['ORGANIZATION', 'INDIVIDUAL'])
  sponsorType!: 'ORGANIZATION' | 'INDIVIDUAL';

  @ApiPropertyOptional({ description: 'Optional organization ID if sponsoring on behalf of an organization' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiProperty({ example: 15000000, description: 'Pledged sponsorship amount in Nigerian Naira (NGN)' })
  @IsInt()
  @Min(1000)
  @Max(2147483647)
  amountNgn!: number;

  @ApiProperty({ type: [String], description: 'One or more program UUIDs to sponsor' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  programIds!: string[];

  @ApiPropertyOptional({ example: 'Delta' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  targetState?: string;

  @ApiPropertyOptional({ example: 'Warri North' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  targetLga?: string;

  @ApiPropertyOptional({ example: 'Benin River' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  targetLocationLabel?: string;

  @ApiProperty({ example: 200, minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  targetBeneficiaries!: number;

  @ApiPropertyOptional({ example: '18-34' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  ageRangeLabel?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'When true (default), sponsored candidates can see this sponsor name on their profile',
  })
  @IsOptional()
  @IsBoolean()
  sponsorVisibilityEnabled?: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class ConfirmSponsorshipPaymentDto {
  @ApiPropertyOptional({ example: 'DBI-PAY-2026-0001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentReference?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateSponsorshipDto {
  @ApiPropertyOptional({ example: 'Legacy of Traditions' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  sponsorName?: string;

  @ApiPropertyOptional({ enum: ['ORGANIZATION', 'INDIVIDUAL'] })
  @IsOptional()
  @IsEnum(['ORGANIZATION', 'INDIVIDUAL'])
  sponsorType?: 'ORGANIZATION' | 'INDIVIDUAL';

  @ApiPropertyOptional({ example: 15000000 })
  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(2147483647)
  amountNgn?: number;

  @ApiPropertyOptional({ example: 200, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  targetBeneficiaries?: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  programIds?: string[];

  @ApiPropertyOptional({ example: 'Delta' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  targetState?: string;

  @ApiPropertyOptional({ example: 'Warri North' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  targetLga?: string;

  @ApiPropertyOptional({ example: 'Benin River' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  targetLocationLabel?: string;

  @ApiPropertyOptional({ example: '18-34' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  ageRangeLabel?: string;

  @ApiPropertyOptional({ enum: ['PLEDGED', 'CONFIRMED_BY_DBI', 'ACTIVE', 'COMPLETED'] })
  @IsOptional()
  @IsEnum(['PLEDGED', 'CONFIRMED_BY_DBI', 'ACTIVE', 'COMPLETED'])
  status?: 'PLEDGED' | 'CONFIRMED_BY_DBI' | 'ACTIVE' | 'COMPLETED';

  @ApiPropertyOptional({ example: 'DBI-PAY-2026-0001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentReference?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  sponsorVisibilityEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isShowcase?: boolean;
}

export class AddSponsoredCandidateDto {
  @ApiProperty({ description: 'Cohort UUID belonging to one of the sponsored programs' })
  @IsUUID()
  cohortId!: string;

  @ApiPropertyOptional({ description: 'Talent user UUID to nominate/enroll (provide userId or email)' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: 'Talent email to nominate/enroll (alternative to userId)' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '18-24' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  ageBand?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class BulkAddSponsoredCandidatesDto {
  @ApiProperty({ description: 'Cohort UUID belonging to one of the sponsored programs' })
  @IsUUID()
  cohortId!: string;

  @ApiProperty({ type: [String], description: 'One or more Talent user UUIDs to link to this sponsorship' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  userIds!: string[];

  @ApiPropertyOptional({ example: '18-24' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  ageBand?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateSponsoredCandidateDto {
  @ApiPropertyOptional({ enum: ['ENROLLED', 'IN_PROGRESS', 'COMPLETED'] })
  @IsOptional()
  @IsEnum(['ENROLLED', 'IN_PROGRESS', 'COMPLETED'])
  status?: 'ENROLLED' | 'IN_PROGRESS' | 'COMPLETED';

  @ApiPropertyOptional({ example: '18-24' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  ageBand?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({ description: 'Reassign cohort UUID within the sponsorship programs' })
  @IsOptional()
  @IsUUID()
  cohortId?: string;
}

export class UpdateSponsorVisibilityDto {
  @ApiProperty({ description: 'Toggle whether sponsored candidates can see the sponsor name' })
  @IsBoolean()
  sponsorVisibilityEnabled!: boolean;
}

export class UpdateSponsorshipShowcaseDto {
  @ApiProperty({ description: 'Publish or unpublish an active sponsorship in the public showcase' })
  @IsBoolean()
  published!: boolean;
}
