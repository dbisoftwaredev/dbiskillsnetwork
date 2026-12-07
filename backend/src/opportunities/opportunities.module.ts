import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CategoriesModule } from '../categories/categories.module';
import { DatabaseModule } from '../database.module';
import { EmployerOpportunitiesController, OpportunitiesController } from './opportunities.controller';
import { OpportunitiesService } from './opportunities.service';

@Module({
  imports: [DatabaseModule, CategoriesModule, JwtModule.register({})],
  controllers: [OpportunitiesController, EmployerOpportunitiesController],
  providers: [OpportunitiesService, AuditService, JwtAuthGuard],
  exports: [OpportunitiesService],
})
export class OpportunitiesModule {}
