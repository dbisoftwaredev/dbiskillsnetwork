import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CategorySector } from './categories.seed';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Embedded IoT & Smart Metering', maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ enum: ['TELECOMMS', 'TECH', 'ICT'], example: 'TECH' })
  @IsIn(['TELECOMMS', 'TECH', 'ICT'])
  sector!: CategorySector;

  @ApiProperty({ example: 'IoT sensors, LoRaWAN gateways, and smart utility telemetry.', maxLength: 500 })
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  description!: string;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ enum: ['TELECOMMS', 'TECH', 'ICT'] })
  @IsOptional()
  @IsIn(['TELECOMMS', 'TECH', 'ICT'])
  sector?: CategorySector;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
