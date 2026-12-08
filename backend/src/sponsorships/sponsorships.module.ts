import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DatabaseModule } from '../database.module';
import { ProgramsModule } from '../programs/programs.module';
import { PlatformAdminModule } from '../platform-admin/platform-admin.module';
import {
  AdminSponsorshipsController,
  SponsorshipsController,
  TalentSponsorsController,
} from './sponsorships.controller';
import { SponsorshipService } from './sponsorships.service';

@Module({
  imports: [PlatformAdminModule, DatabaseModule, ProgramsModule, JwtModule.register({})],
  controllers: [SponsorshipsController, AdminSponsorshipsController, TalentSponsorsController],
  providers: [SponsorshipService, AuditService, JwtAuthGuard],
  exports: [SponsorshipService],
})
export class SponsorshipModule {}
