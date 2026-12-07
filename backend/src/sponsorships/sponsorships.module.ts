import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DatabaseModule } from '../database.module';
import { ProgramsModule } from '../programs/programs.module';
import { PlatformAdminGuard } from '../verification/platform-admin.guard';
import {
  AdminSponsorshipsController,
  SponsorshipsController,
  TalentSponsorsController,
} from './sponsorships.controller';
import { SponsorshipService } from './sponsorships.service';

@Module({
  imports: [DatabaseModule, ProgramsModule, JwtModule.register({})],
  controllers: [SponsorshipsController, AdminSponsorshipsController, TalentSponsorsController],
  providers: [SponsorshipService, AuditService, JwtAuthGuard, PlatformAdminGuard],
  exports: [SponsorshipService],
})
export class SponsorshipModule {}
