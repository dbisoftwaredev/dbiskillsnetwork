import { PlatformAdminModule } from '../platform-admin/platform-admin.module';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CategoriesModule } from '../categories/categories.module';
import { DatabaseModule } from '../database.module';
import { AdminOpportunitiesController, EmployerOpportunitiesController, OpportunitiesController } from './opportunities.controller';
import { OpportunitiesService } from './opportunities.service';

@Module({
  imports: [PlatformAdminModule, DatabaseModule, CategoriesModule, JwtModule.register({})],
  controllers: [AdminOpportunitiesController, OpportunitiesController, EmployerOpportunitiesController],
  providers: [OpportunitiesService, AuditService, JwtAuthGuard],
  exports: [OpportunitiesService],
})
export class OpportunitiesModule {}
