import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { AdminPageQuery } from './admin-page.dto';

export class PortalUserDirectoryDto extends AdminPageQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(254)
  q?: string;

  @ApiPropertyOptional({ enum: ['TALENT', 'ORGANIZATION_REPRESENTATIVE'] })
  @IsOptional()
  @IsIn(['TALENT', 'ORGANIZATION_REPRESENTATIVE'])
  accountType?: 'TALENT' | 'ORGANIZATION_REPRESENTATIVE';

  @ApiPropertyOptional({ enum: ['verified', 'pending'] })
  @IsOptional()
  @IsIn(['verified', 'pending'])
  verification?: 'verified' | 'pending';

  @ApiPropertyOptional({ enum: ['active', 'suspended'] })
  @IsOptional()
  @IsIn(['active', 'suspended'])
  status?: 'active' | 'suspended';
}

export class PortalUserStatsDto {
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @ApiPropertyOptional({ format: 'date', description: 'Inclusive last day in Africa/Lagos' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  through?: string;
}

export class PortalUserStatusDto {
  @ApiProperty()
  @IsBoolean()
  suspended!: boolean;

  @ApiProperty({ maxLength: 500 })
  @Matches(/\S/)
  @MaxLength(500)
  reason!: string;
}

export class PortalUserResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiProperty({ type: String, nullable: true })
  displayName!: string | null;

  @ApiProperty({ enum: ['TALENT', 'ORGANIZATION_REPRESENTATIVE'] })
  accountType!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  emailVerifiedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  suspendedAt!: string | null;
}

export class PortalUserDirectoryResponse {
  @ApiProperty({ type: [PortalUserResponse] })
  items!: PortalUserResponse[];

  @ApiProperty()
  hasMore!: boolean;
}

class DailyRegistrations {
  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty()
  count!: number;
}

export class PortalUserStatsResponse {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  talent!: number;

  @ApiProperty()
  organizationRepresentatives!: number;

  @ApiProperty()
  verified!: number;

  @ApiProperty()
  pendingVerification!: number;

  @ApiProperty()
  suspended!: number;

  @ApiProperty({ format: 'date' })
  from!: string;

  @ApiProperty({ format: 'date' })
  through!: string;

  @ApiProperty()
  registrations!: number;

  @ApiProperty({ type: [DailyRegistrations] })
  daily!: DailyRegistrations[];
}

export class PortalUserStatusResponse {
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  suspendedAt!: string | null;
}

export class UpdatePortalUserEmailDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class PortalUserEmailResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  emailVerifiedAt!: string | null;
}
