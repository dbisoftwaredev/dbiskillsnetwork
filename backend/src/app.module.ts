import { BRAND_NAME } from './brand';
import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOkResponse, ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthModule } from './auth/auth.module';
import { CategoriesModule } from './categories/categories.module';
import { readConfig } from './config';
import { DatabaseService } from './database';
import { DatabaseModule } from './database.module';
import { ExplorerModule } from './explorer/explorer.module';
import { LocationsModule } from './locations/locations.module';
import { OpportunitiesModule } from './opportunities/opportunities.module';
import { OrganizationModule } from './organizations/organization.module';
import { PassportModule } from './passport/passport.module';
import { PlatformAdminModule } from './platform-admin/platform-admin.module';
import { ProgramsModule } from './programs/programs.module';
import { SponsorshipModule } from './sponsorships/sponsorships.module';
import { StorageModule } from './storage/storage.module';
import { TaxonomyModule } from './taxonomy/taxonomy.module';
import { UsersModule } from './users/users.module';
import { VerificationModule } from './verification/verification.module';

@Controller()
export class RootController {
  @Get()
  @ApiExcludeEndpoint()
  welcome() {
    const swaggerEnabled = readConfig().swaggerEnabled;
    return {
      service: `${BRAND_NAME} API`,
      status: 'ok',
      version: '1.0.0',
      endpoints: {
        health: '/api/v1/health',
        readiness: '/api/v1/health/ready',
      },
      docs: swaggerEnabled
        ? { swaggerUi: '/api/docs', openApiJson: '/api/docs-json' }
        : null,
    };
  }
}

class HealthResponseDto {
  @ApiProperty({ example: 'ok' })
  status!: string;

  @ApiProperty({ example: 'dbi-api' })
  service!: string;
}

class ReadinessResponseDto {
  @ApiProperty({ example: 'ready' })
  status!: string;

  @ApiProperty({ example: 'connected' })
  database!: string;
}

@Controller('health')
@ApiTags('Health')
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  @ApiOperation({ summary: 'Check API process liveness' })
  @ApiOkResponse({ type: HealthResponseDto, schema: { example: { status: 'ok', service: 'dbi-api' } } })
  live() { return { status: 'ok', service: 'dbi-api' }; }

  @Get('ready')
  @ApiOperation({ summary: 'Check PostgreSQL readiness' })
  @ApiOkResponse({ type: ReadinessResponseDto, schema: { example: { status: 'ready', database: 'connected' } } })
  @ApiResponse({
    status: 503,
    description: 'PostgreSQL is not configured or is unavailable',
    schema: { example: { statusCode: 503, message: { status: 'not_ready', database: 'unavailable' } } },
  })
  async ready() {
    const database = await this.database.check();
    if (database !== 'connected') throw new ServiceUnavailableException({ status: 'not_ready', database });
    return { status: 'ready', database };
  }
}

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    PlatformAdminModule,
    OrganizationModule,
    UsersModule,
    VerificationModule,
    TaxonomyModule,
    ExplorerModule,
    StorageModule,
    PassportModule,
    LocationsModule,
    CategoriesModule,
    ProgramsModule,
    OpportunitiesModule,
    SponsorshipModule,
  ],
  controllers: [RootController, HealthController],
})
export class AppModule {}
