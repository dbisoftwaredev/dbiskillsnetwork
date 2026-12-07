import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CategoriesModule } from '../categories/categories.module';
import { DatabaseModule } from '../database.module';
import { PlatformAdminGuard } from '../verification/platform-admin.guard';
import { AdminProgramsController, ProgramsController, TalentCoursesController } from './programs.controller';
import { ProgramsService } from './programs.service';

@Module({
  imports: [DatabaseModule, CategoriesModule, JwtModule.register({})],
  controllers: [ProgramsController, AdminProgramsController, TalentCoursesController],
  providers: [ProgramsService, AuditService, JwtAuthGuard, PlatformAdminGuard],
  exports: [ProgramsService],
})
export class ProgramsModule {}
