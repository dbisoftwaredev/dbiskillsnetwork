import { StorageModule } from '../storage/storage.module';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service';
import { AuthEmailService } from '../auth/email.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DatabaseModule } from '../database.module';
import { PlatformAdminModule } from '../platform-admin/platform-admin.module';
import {
  AdminCertificateTemplatesController,
  AdminCertificatesController,
  AdminRplController,
  PassportController,
  TalentProfileController,
} from './passport.controller';
import { OptionalJwtAuthGuard } from './optional-jwt-auth.guard';
import { PassportService } from './passport.service';

@Module({
  imports: [PlatformAdminModule, StorageModule, DatabaseModule, JwtModule.register({})],
  controllers: [
    TalentProfileController,
    PassportController,
    AdminRplController,
    AdminCertificatesController,
    AdminCertificateTemplatesController,
  ],
  providers: [PassportService, AuditService, AuthEmailService, JwtAuthGuard, OptionalJwtAuthGuard],
  exports: [PassportService],
})
export class PassportModule {}
