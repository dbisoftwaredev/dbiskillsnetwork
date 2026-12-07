import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DatabaseModule } from '../database.module';
import { PlatformAdminGuard } from '../verification/platform-admin.guard';
import { AdminCategoriesController, CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';

@Module({
  imports: [DatabaseModule, JwtModule.register({})],
  controllers: [CategoriesController, AdminCategoriesController],
  providers: [CategoriesService, AuditService, JwtAuthGuard, PlatformAdminGuard],
  exports: [CategoriesService],
})
export class CategoriesModule {}
