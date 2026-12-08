import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DatabaseModule } from '../database.module';
import { PlatformAdminModule } from '../platform-admin/platform-admin.module';
import { AdminCategoriesController, CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';

@Module({
  imports: [PlatformAdminModule, DatabaseModule, JwtModule.register({})],
  controllers: [CategoriesController, AdminCategoriesController],
  providers: [CategoriesService, AuditService, JwtAuthGuard],
  exports: [CategoriesService],
})
export class CategoriesModule {}
