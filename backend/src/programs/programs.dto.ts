import { AdminPageQuery } from '../platform-admin/admin-page.dto';
import { ENROLLMENT_DECISIONS, EnrollmentDecision } from './enrollment.policy';
import { ApiProperty, ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsDateString,
  Matches,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class InitialCohortDto {
  @ApiProperty({ example: 'Benin River Cohort 1 — Fibre & Infrastructure' })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({ enum: ['UPCOMING', 'ACTIVE', 'COMPLETED'], default: 'UPCOMING' })
  @IsOptional()
  @IsIn(['UPCOMING', 'ACTIVE', 'COMPLETED'])
  status?: 'UPCOMING' | 'ACTIVE' | 'COMPLETED';

  @ApiProperty({ example: '2027-01-15' })
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate!: string;

  @ApiPropertyOptional({ example: '2027-02-28' })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string;

  @ApiProperty({ example: 'Delta' })
  @IsString()
  @MaxLength(80)
  state!: string;

  @ApiProperty({ example: 'Warri North' })
  @IsString()
  @MaxLength(120)
  lga!: string;

  @ApiPropertyOptional({ example: 'Benin River Community Hub' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  venue?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 5000 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5000)
  capacity?: number;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString({ strict: true })
  enrollmentOpensAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString({ strict: true })
  enrollmentClosesAt?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  eligibility?: string;
}

export class CreateProgramDto {
  @ApiProperty({ example: 'Fibre Optic & Digital Infrastructure Bootcamp', maxLength: 160 })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  description!: string;

  @ApiPropertyOptional({ enum: ['FOUNDATION', 'INTERMEDIATE', 'ADVANCED'], default: 'FOUNDATION' })
  @IsOptional()
  @IsIn(['FOUNDATION', 'INTERMEDIATE', 'ADVANCED'])
  level?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @ApiProperty({ description: 'One or more category UUIDs across Telecomms, Tech, or ICT', type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  categoryIds!: string[];

  @ApiPropertyOptional({ type: InitialCohortDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => InitialCohortDto)
  initialCohort?: InitialCohortDto;
}

export class EnrollCourseDto {
  @ApiPropertyOptional({ enum: ['18-24', '25-34', '35+'] })
  @IsOptional()
  @IsIn(['18-24', '25-34', '35+'])
  ageBand?: string;
}

export class DecideEnrollmentDto {
  @ApiProperty({ enum: ENROLLMENT_DECISIONS, description: 'ENROLLED indicates an approved request with a reserved seat' })
  @IsIn(ENROLLMENT_DECISIONS)
  status!: EnrollmentDecision;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  internalNotes?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  attendanceInstructions?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  externalLink?: string;
}

export class EnrollmentQueueQuery extends AdminPageQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  cohortId?: string;
}
export class UpdateCohortDto extends PartialType(PickType(InitialCohortDto,
  ['capacity', 'eligibility', 'enrollmentOpensAt', 'enrollmentClosesAt', 'status', 'venue'] as const)) {}

export class UpdateProgramDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ enum: ['FOUNDATION', 'INTERMEDIATE', 'ADVANCED'] })
  @IsOptional()
  @IsIn(['FOUNDATION', 'INTERMEDIATE', 'ADVANCED'])
  level?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  categoryIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}