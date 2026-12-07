import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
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
  @MaxLength(180)
  title!: string;

  @ApiProperty({ example: 'Entry-level field deployment and OTDR splicing support across Delta State.' })
  @IsString()
  @MinLength(10)
  @MaxLength(4000)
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
}

export class ApplyOpportunityDto {
  @ApiProperty({ description: 'Explicit consent to disclose profile and verified Passport skills to the posting organization' })
  @IsBoolean()
  disclosureConsent!: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
