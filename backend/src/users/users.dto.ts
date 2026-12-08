import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import {
  NOTIFICATION_FREQUENCIES,
  NotificationFrequency,
  ONBOARDING_GOALS,
  ONBOARDING_STEPS,
  OnboardingGoal,
  OnboardingStep,
  TALENT_PERSONAS,
  TalentPersona,
} from './users.policy';

export class UpdateMeDto {
  @ApiPropertyOptional({ example: 'Babatunde A.', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  displayName?: string;

  @ApiPropertyOptional({ example: 'Babatunde', maxLength: 38 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(38)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Oluwaseun', maxLength: 38 })
  @IsOptional()
  @IsString()
  @MaxLength(38)
  otherNames?: string;

  @ApiPropertyOptional({ example: 'Adebayo', maxLength: 38 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(38)
  surname?: string;

  @ApiPropertyOptional({ example: '2001-05-14', description: 'Date of birth in YYYY-MM-DD format' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'dateOfBirth must be in YYYY-MM-DD format' })
  dateOfBirth?: string;

  @ApiPropertyOptional({ enum: ['FEMALE', 'MALE'] })
  @IsOptional()
  @IsIn(['FEMALE', 'MALE'])
  gender?: 'FEMALE' | 'MALE';

  @ApiPropertyOptional({ enum: ['SINGLE', 'MARRIED', 'DIVORCED', 'SEPARATED', 'WIDOWED'] })
  @IsOptional()
  @IsIn(['SINGLE', 'MARRIED', 'DIVORCED', 'SEPARATED', 'WIDOWED'])
  maritalStatus?: 'SINGLE' | 'MARRIED' | 'DIVORCED' | 'SEPARATED' | 'WIDOWED';

  @ApiPropertyOptional({ example: 'Delta', maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  stateOfOrigin?: string;

  @ApiPropertyOptional({ example: 'Warri North', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lgaOfOrigin?: string;

  @ApiPropertyOptional({ example: 'Lagos', maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  stateOfResidence?: string;

  @ApiPropertyOptional({ example: 'Ibadan, Oyo', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @ApiPropertyOptional({ example: 'Oyo', maxLength: 80, description: 'Nigerian state name or code (e.g. Oyo, LA, FC)' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  state?: string;

  @ApiPropertyOptional({ example: 'Ibadan North', maxLength: 120, description: 'Nigerian LGA belonging to the selected state' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lga?: string;

  @ApiPropertyOptional({ enum: ['18-24', '25-34', '35+'], description: 'Age band for anonymized impact reporting' })
  @IsOptional()
  @IsIn(['18-24', '25-34', '35+'])
  ageBand?: string;

  @ApiPropertyOptional({ enum: ONBOARDING_GOALS, description: '"What would you like to achieve?"' })
  @IsOptional()
  @IsIn(ONBOARDING_GOALS)
  primaryGoal?: OnboardingGoal;

  @ApiPropertyOptional({ enum: TALENT_PERSONAS })
  @IsOptional()
  @IsIn(TALENT_PERSONAS)
  persona?: TalentPersona;

  @ApiPropertyOptional({ example: 'Fibre Optic Technician', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  targetOccupation?: string;

  @ApiPropertyOptional({ enum: ONBOARDING_STEPS, description: 'Save-and-resume onboarding step' })
  @IsOptional()
  @IsIn(ONBOARDING_STEPS)
  onboardingStep?: OnboardingStep;
}

export class UpdateCommunicationPreferencesDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() emailEnabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() smsEnabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() inAppEnabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() whatsappEnabled?: boolean;

  @ApiPropertyOptional({ enum: NOTIFICATION_FREQUENCIES })
  @IsOptional()
  @IsIn(NOTIFICATION_FREQUENCIES)
  frequency?: NotificationFrequency;

  @ApiPropertyOptional({ description: 'Optional marketing opt-in/opt-out; recorded in the consent ledger' })
  @IsOptional()
  @IsBoolean()
  marketingOptIn?: boolean;
}

