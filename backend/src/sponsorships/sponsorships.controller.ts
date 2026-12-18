import { BRAND_NAME } from '../brand';
import { IsIn, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { AdminPageQuery } from '../platform-admin/admin-page.dto';
import { Body, Controller, Get, Header, Req, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminRequest, IsolatedAdminGuard, ReportingAdminGuard, SuperAdminGuard } from '../platform-admin/platform-admin.module';
import {
  AddSponsoredCandidateDto,
  ConfirmSponsorshipPaymentDto,
  CreateSponsorshipDto,
  UpdateSponsorVisibilityDto,
  UpdateSponsorshipDto,
  UpdateSponsorshipShowcaseDto,
  UpdateSponsoredCandidateDto,
} from './sponsorships.dto';
import { SponsorshipService } from './sponsorships.service';

const billingDocumentResponse = {
  type: 'object',
  required: ['id', 'sponsorName', 'amountNgn', 'currency', 'status', 'documentType', 'issuedAt', 'invoiceNumber', 'receiptNumber'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    sponsorName: { type: 'string' },
    amountNgn: { type: 'integer' },
    currency: { type: 'string', enum: ['NGN'] },
    status: { type: 'string', enum: ['PLEDGED', 'ACTIVE', 'COMPLETED'] },
    documentType: { type: 'string', enum: ['INVOICE', 'RECEIPT'] },
    issuedAt: { type: 'string', format: 'date-time' },
    invoiceNumber: { type: 'string', nullable: true },
    receiptNumber: { type: 'string', nullable: true },
    paymentInstructions: { type: 'string' },
    paymentReference: { type: 'string', nullable: true },
    confirmedAt: { type: 'string', format: 'date-time' },
  },
};

@Controller('sponsorships')
@ApiTags('Sponsorships')
export class SponsorshipsController {
  constructor(private readonly sponsorships: SponsorshipService) {}

  @Get('showcase')
  @ApiOperation({ summary: `Public ${BRAND_NAME} showcase sponsorships (e.g., Legacy of Traditions)` })
  getShowcase() {
    return this.sponsorships.getShowcase();
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Pledge a direct sponsorship for one or more courses/programs' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: CreateSponsorshipDto) {
    return this.sponsorships.create(user.sub, body);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'List personal and organization sponsorships (organization owner or admin)' })
  @ApiOkResponse({ schema: { type: 'array', items: { type: 'object', properties: {
    id: { type: 'string', format: 'uuid' },
    organizationId: { type: 'string', format: 'uuid', nullable: true },
    sponsorName: { type: 'string' },
    sponsorType: { type: 'string', enum: ['INDIVIDUAL', 'ORGANIZATION'] },
    status: { type: 'string', enum: ['PLEDGED', 'CONFIRMED_BY_DBI', 'ACTIVE', 'COMPLETED'] },
    amountNgn: { type: 'integer' },
    invoiceNumber: { type: 'string', nullable: true },
    receiptNumber: { type: 'string', nullable: true },
    paymentReference: { type: 'string', nullable: true },
    confirmedAt: { type: 'string', format: 'date-time', nullable: true },
    targetState: { type: 'string', nullable: true },
    targetLga: { type: 'string', nullable: true },
    targetBeneficiaries: { type: 'integer' },
    sponsorVisibilityEnabled: { type: 'boolean' },
    programs: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string', format: 'uuid' }, slug: { type: 'string' }, title: { type: 'string' },
    } } },
  } } } })
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.sponsorships.listMine(user.sub);
  }

  @Get(':id/invoice')
  @ApiOkResponse({ schema: billingDocumentResponse })
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Get a pledged invoice or confirmed receipt (personal sponsor or organization owner/admin)' })
  @ApiForbiddenResponse({ description: 'Sponsorship billing access is required' })
  @ApiNotFoundResponse({ description: 'Sponsorship or billing document not found' })
  invoice(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.sponsorships.getInvoice(user.sub, id);
  }

  @Get(':id/impact-report')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'View sponsorship impact report (sponsoring organization or owner)' })
  @ApiNotFoundResponse({ description: 'Sponsorship not found' })
  getImpactReport(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.sponsorships.getImpactReport(user.sub, id);
  }

  @Get(':id/candidates')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List candidates sponsored under this sponsorship (Sponsor or DBI Admin)' })
  @ApiForbiddenResponse({ description: 'A verified sponsoring organization owner/admin or DBI Admin is required' })
  listCandidates(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.sponsorships.listCandidates(user.sub, id);
  }

  @Post(':id/candidates')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Nominate or enroll a candidate under this sponsorship (Sponsor or DBI Admin)' })
  addCandidate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AddSponsoredCandidateDto,
  ) {
    return this.sponsorships.addCandidate(user.sub, id, body);
  }

  @Patch(':id/candidates/:enrollmentId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update sponsored candidate status (ENROLLED, IN_PROGRESS, COMPLETED)' })
  updateCandidate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('enrollmentId', ParseUUIDPipe) enrollmentId: string,
    @Body() body: UpdateSponsoredCandidateDto,
  ) {
    return this.sponsorships.updateCandidate(user.sub, id, enrollmentId, body);
  }

  @Patch(':id/visibility')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Toggle sponsorVisibilityEnabled for sponsored candidates (default true)' })
  updateVisibility(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateSponsorVisibilityDto,
  ) {
    return this.sponsorships.updateVisibility(user.sub, id, body);
  }
}

class SponsorshipListQuery extends AdminPageQuery {
  @ApiPropertyOptional({ enum: ['PLEDGED', 'CONFIRMED_BY_DBI', 'ACTIVE', 'COMPLETED'] })
  @IsOptional()
  @IsIn(['PLEDGED', 'CONFIRMED_BY_DBI', 'ACTIVE', 'COMPLETED'])
  status?: string;
}

@Controller('admin/sponsorships')
@UseGuards(ReportingAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'DBI admin role with MFA enabled is required' })
export class AdminSponsorshipsController {
  constructor(private readonly sponsorships: SponsorshipService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Query() page: SponsorshipListQuery) { return this.sponsorships.listForAdmin(page.status, page.offset, page.limit); }

  @Post()
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Record a sponsorship pledge on behalf of a sponsor' })
  create(@Req() request: AdminRequest, @Body() body: CreateSponsorshipDto) {
    return this.sponsorships.create({ adminId: request.admin.id }, body);
  }

  @Patch(':id/showcase')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Publish or unpublish a sponsorship in the public showcase' })
  updateShowcase(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateSponsorshipShowcaseDto) {
    return this.sponsorships.updateShowcase(request.admin.id, id, body.published);
  }

  @Get(':id/invoice')
  @UseGuards(IsolatedAdminGuard)
  @ApiOkResponse({ schema: billingDocumentResponse })
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Get a sponsorship invoice or confirmed receipt as a DBI admin' })
  invoice(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.sponsorships.getInvoice({ adminId: request.admin.id }, id);
  }

  @Get([':id', ':id/impact-report'])
  @Header('Cache-Control', 'private, no-store')
  impact(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.sponsorships.getImpactReport({ adminId: request.admin.id }, id);
  }

  @Patch(':id')
  @UseGuards(IsolatedAdminGuard, SuperAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Update sponsorship details (Super Admin only)' })
  update(
    @Req() request: AdminRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateSponsorshipDto,
  ) {
    return this.sponsorships.updateBySuperAdmin(request.admin.id, id, body);
  }

  @Get(':id/candidates')
  @Header('Cache-Control', 'private, no-store')
  candidates(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.sponsorships.listCandidates({ adminId: request.admin.id }, id);
  }

  @Post(':id/candidates')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  nominate(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: AddSponsoredCandidateDto) {
    return this.sponsorships.addCandidate({ adminId: request.admin.id }, id, body);
  }

  @Patch(':id/candidates/:enrollmentId')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  updateCandidate(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string,
    @Param('enrollmentId', ParseUUIDPipe) enrollmentId: string, @Body() body: UpdateSponsoredCandidateDto) {
    return this.sponsorships.updateCandidate({ adminId: request.admin.id }, id, enrollmentId, body);
  }

  @Patch(':id/visibility')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  visibility(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateSponsorVisibilityDto) {
    return this.sponsorships.updateVisibility({ adminId: request.admin.id }, id, body);
  }

  @Patch(':id/confirm-payment')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Confirm DBI payment receipt and activate sponsorship (DBI Admin)' })
  confirmPayment(
    @Req() request: AdminRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ConfirmSponsorshipPaymentDto,
  ) {
    return this.sponsorships.confirmPayment(request.admin.id, id, body);
  }
}

@Controller('talent/sponsors')
@UseGuards(JwtAuthGuard)
@ApiTags('Sponsorships')
@ApiBearerAuth()
export class TalentSponsorsController {
  constructor(private readonly sponsorships: SponsorshipService) {}

  @Get('me')
  @ApiOperation({ summary: 'View my sponsors (respects sponsorVisibilityEnabled; defaults to visible)' })
  getMySponsors(@CurrentUser() user: AuthenticatedUser) {
    return this.sponsorships.getMySponsors(user.sub);
  }
}
