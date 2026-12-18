import { AdminPageQuery } from '../platform-admin/admin-page.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Req,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminRequest, IsolatedAdminGuard, ReportingAdminGuard } from '../platform-admin/platform-admin.module';
import { StorageService } from '../storage/storage.service';
import { OptionalJwtAuthGuard } from './optional-jwt-auth.guard';
import {
  AddPassportSkillDto,
  AdminCertificateCountsQuery,
  AdminCertificatesQuery,
  CertificateTemplateQuery,
  CreateCertificateDraftsDto,
  DecideRplDto,
  IssueCertificateDto,
  SubmitCredentialDto,
  PrivateProfileEntryDto,
  RplQueueQuery,
  UpdateAdminCertificateDto,
  UpdateCertificateStatusDto,
  UpdateCertificateTemplateDto,
  UpdateCredentialEvidenceDto,
  UpdateCredentialVisibilityDto,
  UpdatePassportVisibilityDto,
  UpdateTalentProfileDto,
} from './passport.dto';
import { PassportService } from './passport.service';

@Controller('talent/profile')
@UseGuards(JwtAuthGuard)
@ApiTags('Talent Profile')
@ApiBearerAuth()
export class TalentProfileController {
  constructor(private readonly passport: PassportService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get logged-in talent profile, handle, availability, and completion breakdown' })
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.passport.getMyProfile(user.sub);
  }

  @Get('me/entries')
  @Header('Cache-Control', 'private, no-store')
  entries(@CurrentUser() user: AuthenticatedUser, @Query() page: AdminPageQuery) {
    return this.passport.listPrivateEntries(user.sub, page.offset, page.limit);
  }

  @Post('me/entries')
  addEntry(@CurrentUser() user: AuthenticatedUser, @Body() body: PrivateProfileEntryDto) {
    return this.passport.savePrivateEntry(user.sub, body);
  }

  @Patch('me/entries/:id')
  editEntry(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string,
    @Body() body: PrivateProfileEntryDto) {
    return this.passport.savePrivateEntry(user.sub, body, id);
  }

  @Delete('me/entries/:id')
  deleteEntry(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.passport.deletePrivateEntry(user.sub, id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update talent profile, availability, and optionally redeem a confirmed Career Readiness Explorer snapshot' })
  @ApiConflictResponse({ description: 'Passport handle is already taken' })
  updateMe(@CurrentUser() user: AuthenticatedUser, @Body() body: UpdateTalentProfileDto) {
    return this.passport.updateMyProfile(user.sub, body);
  }
}

@Controller('passport')
@ApiTags('Digital Skills Passport')
export class PassportController {
  constructor(private readonly passport: PassportService) {}

  @Post('skills')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Attach a self-declared skill to the Digital Skills Passport' })
  @ApiNotFoundResponse({ description: 'Taxonomy skill not found' })
  addSkill(@CurrentUser() user: AuthenticatedUser, @Body() body: AddPassportSkillDto) {
    return this.passport.addPassportSkill(user.sub, body);
  }

  @Delete('skills/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove a skill from the Digital Skills Passport' })
  @ApiNotFoundResponse({ description: 'Passport skill not found' })
  removeSkill(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.passport.removePassportSkill(user.sub, id);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get full compiled Digital Skills Passport (including RPL verified tags and credentials)' })
  getMyPassport(@CurrentUser() user: AuthenticatedUser) {
    return this.passport.getMyPassport(user.sub);
  }

  @Patch('visibility')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update Passport privacy visibility (PUBLIC, EMPLOYERS_ONLY, PRIVATE)' })
  updateVisibility(@CurrentUser() user: AuthenticatedUser, @Body() body: UpdatePassportVisibilityDto) {
    return this.passport.updateVisibility(user.sub, body);
  }

  @Post('credentials')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Submit standard certification / document metadata (e.g., CCNA, CCNP) for Recognition of Prior Learning (RPL)' })
  @ApiBadRequestResponse({ description: 'Invalid mappedSkillIds or metadata' })
  submitCredential(@CurrentUser() user: AuthenticatedUser, @Body() body: SubmitCredentialDto) {
    return this.passport.submitCredential(user.sub, body);
  }

  @Get('credentials')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List submitted credential wallet items and their RPL verification status' })
  listCredentials(@CurrentUser() user: AuthenticatedUser) {
    return this.passport.listMyCredentials(user.sub);
  }

  @Patch('credentials/:id/visibility')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  setCredentialVisibility(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCredentialVisibilityDto) {
    return this.passport.updateCredentialVisibility(user.sub, id, body.publicVisible);
  }

  @Patch('credentials/:id/evidence')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  resubmitEvidence(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCredentialEvidenceDto) {
    return this.passport.resubmitEvidence(user.sub, id, body);
  }

  @Delete('credentials/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete one of my submitted credential wallet items' })
  @ApiNotFoundResponse({ description: 'Credential wallet item not found' })
  deleteCredential(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.passport.deleteMyCredential(user.sub, id);
  }

  @Get('public/:handle')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'View a public or verified-employer-scoped Digital Skills Passport by handle (includes RPL verified labels, redacts private contact/document details)' })
  @ApiOkResponse({ description: 'Redacted Digital Skills Passport with QR verification path' })
  @ApiForbiddenResponse({ description: 'Passport is PRIVATE or EMPLOYERS_ONLY without verified employer access' })
  @ApiNotFoundResponse({ description: 'Passport handle not found' })
  async getPublicPassport(
    @Param('handle') handle: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Res({ passthrough: true }) res: { setHeader: (name: string, value: string) => void },
  ) {
    const result = await this.passport.getPublicPassport(handle, user?.sub);
    if (result.visibility !== 'PUBLIC') {
      res.setHeader('Cache-Control', 'no-store');
    }
    return result;
  }
}

@Controller('admin/passport')
@UseGuards(IsolatedAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'DBI admin role with MFA enabled is required' })
export class AdminRplController {
  constructor(private readonly passport: PassportService, private readonly storage: StorageService) {}

  @Get('rpl-verifications')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'List pending Recognition of Prior Learning (RPL) certification verification requests' })
  listPending(@Query() page: RplQueueQuery) {
    return this.passport.listPendingRplVerifications(page.offset, page.limit, page.status);
  }

  @Get('rpl-verifications/:credentialId/evidence')
  @Header('Cache-Control', 'private, no-store')
  async evidence(@Req() request: AdminRequest, @Param('credentialId', ParseUUIDPipe) id: string) {
    const item = await this.passport.getReviewEvidence(id, request.admin.id);
    return this.storage.signedDownload(item.userId, item.objectKey);
  }

  @Patch('rpl-verifications/:credentialId/decide')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve or reject an RPL certification request (approval marks mapped skills VERIFIED via RPL)' })
  @ApiBadRequestResponse({ description: 'Reason missing for rejection' })
  decide(
    @Req() request: AdminRequest,
    @Param('credentialId', ParseUUIDPipe) credentialId: string,
    @Body() body: DecideRplDto,
  ) {
    return this.passport.decideRplVerification(credentialId, request.admin.id, body);
  }
}

@Controller('admin/certificate-templates')
@UseGuards(ReportingAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'DBI admin role is required' })
export class AdminCertificateTemplatesController {
  constructor(private readonly passport: PassportService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Get or auto-create the course certificate template' })
  getTemplate(@Query() query: CertificateTemplateQuery) {
    return this.passport.getOrCreateCourseCertificateTemplate(query.programId);
  }

  @Patch(':id')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Update a course certificate template (applies to all certificates for the course)' })
  updateTemplate(
    @Req() request: AdminRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCertificateTemplateDto,
  ) {
    return this.passport.updateCourseCertificateTemplate(request.admin.id, id, body);
  }

  @Get(':id/sample')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Get sample render data for a course certificate template' })
  sample(@Param('id', ParseUUIDPipe) id: string) {
    return this.passport.getCertificateTemplateSample(id);
  }
}

@Controller('admin/certificates')
@UseGuards(ReportingAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'DBI admin role with MFA enabled is required' })
export class AdminCertificatesController {
  constructor(private readonly passport: PassportService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'List certificates filtered by course, status, or search query' })
  list(@Query() query: AdminCertificatesQuery) {
    return this.passport.listAdminCertificates(query);
  }

  @Get('counts')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Get per-tab certificate counts (ALL, ISSUED, DRAFT, PENDING, CANCELLED)' })
  counts(@Query() query: AdminCertificateCountsQuery) {
    return this.passport.getAdminCertificateCounts(query.programId);
  }

  @Post('drafts')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Create draft certificates from the course template (DBI Admin / Super Admin)' })
  createDrafts(@Req() request: AdminRequest, @Body() body: CreateCertificateDraftsDto) {
    return this.passport.createCertificateDrafts(request.admin.id, body);
  }

  @Post('status')
  @UseGuards(IsolatedAdminGuard)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Transition certificate status (ISSUED is Super Admin only; optional emailTalents)' })
  updateStatus(@Req() request: AdminRequest, @Body() body: UpdateCertificateStatusDto) {
    return this.passport.updateCertificateStatus(request.admin.id, request.admin.role, body);
  }

  @Patch(':id')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Edit certificate details (Super Admin may edit ISSUED certificates)' })
  update(
    @Req() request: AdminRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateAdminCertificateDto,
  ) {
    return this.passport.updateAdminCertificate(request.admin.id, request.admin.role, id, body);
  }

  @Delete(':id')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Delete a draft certificate (DBI Admin / Super Admin)' })
  deleteDraft(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.passport.deleteDraftCertificate(request.admin.id, id);
  }

  @Post('issue')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Legacy direct issue endpoint' })
  issue(@Req() request: AdminRequest, @Body() body: IssueCertificateDto) {
    return this.passport.issueCertificates(request.admin.id, body);
  }
}
