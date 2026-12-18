import { BRAND_NAME } from '../brand';
import { AdminPageQuery } from '../platform-admin/admin-page.dto';
import { AdminRequest, IsolatedAdminGuard, ReportingAdminGuard } from '../platform-admin/platform-admin.module';
import { Body, Controller, Get, Header, Req, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ApplicationReplyDto, ApplyOpportunityDto, CreateOpportunityDto, UpdateApplicationDto, UpdateReapplicationDto } from './opportunities.dto';
import { OpportunitiesService } from './opportunities.service';

@Controller('opportunities')
@ApiTags('Opportunities')
export class OpportunitiesController {
  constructor(private readonly opportunities: OpportunitiesService) {}

  @Get()
  @ApiOperation({ summary: `Browse multi-category ${BRAND_NAME} opportunities (public)` })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'sector', required: false, enum: ['TELECOMMS', 'TECH', 'ICT'] })
  @ApiQuery({ name: 'state', required: false })
  @ApiQuery({ name: 'lga', required: false })
  @ApiQuery({ name: 'type', required: false, enum: ['JOB', 'INTERNSHIP', 'APPRENTICESHIP', 'SPONSORED_SEAT'] })
  list(
    @Query('category') category?: string,
    @Query('sector') sector?: string,
    @Query('state') state?: string,
    @Query('lga') lga?: string,
    @Query('type') type?: string,
  ) {
    return this.opportunities.listOpportunities({ category, sector, state, lga, type });
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Post a multi-category opportunity (verified organization)' })
  @ApiForbiddenResponse({ description: 'Verified organization membership required' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: CreateOpportunityDto) {
    return this.opportunities.createOpportunity(user.sub, body);
  }

  @Get('applications/me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'List the signed-in user’s opportunity applications' })
  listMine(@CurrentUser() user: AuthenticatedUser, @Query() page: AdminPageQuery) {
    return this.opportunities.listMyApplications(user.sub, page.offset, page.limit);
  }

  @Patch('applications/me/:id/withdraw')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  withdraw(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.opportunities.respondToApplication(user.sub, id);
  }

  @Patch('applications/me/:id/reply')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  reply(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: ApplicationReplyDto) {
    return this.opportunities.respondToApplication(user.sub, id, body.reply);
  }

  @Post(':id/apply')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: '1-click free apply with explicit disclosure consent' })
  @ApiNotFoundResponse({ description: 'Opportunity not found' })
  apply(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ApplyOpportunityDto,
  ) {
    return this.opportunities.apply(user.sub, id, body);
  }
}

@Controller('employer/opportunities')
@UseGuards(JwtAuthGuard)
@ApiTags('Opportunities')
@ApiBearerAuth()
export class EmployerOpportunitiesController {
  constructor(private readonly opportunities: OpportunitiesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'List opportunities belonging to the signed-in creator’s verified organizations' })
  listMine(@CurrentUser() user: AuthenticatedUser, @Query() page: AdminPageQuery) {
    return this.opportunities.listCreatorOpportunities(user.sub, page.offset, page.limit);
  }

  @Patch(':id/applicants/:applicationId')
  @Header('Cache-Control', 'private, no-store')
  review(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string,
    @Param('applicationId', ParseUUIDPipe) applicationId: string, @Body() body: UpdateApplicationDto) {
    return this.opportunities.updateApplication(user.sub, id, applicationId, body);
  }

  @Patch(':id/reapplication')
  @Header('Cache-Control', 'private, no-store')
  configureReapplication(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateReapplicationDto) {
    return this.opportunities.configureReapplication(user.sub, id, body.allowReapplication);
  }

  @Get(':id/applicants')
  @ApiOperation({ summary: 'List consenting applicants with Passport skills for an opportunity' })
  @ApiForbiddenResponse({ description: 'Verified organization membership required' })
  @ApiNotFoundResponse({ description: 'Opportunity not found' })
  listApplicants(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.opportunities.listApplicants(user.sub, id);
  }
}

@Controller('admin/opportunities')
@UseGuards(ReportingAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
export class AdminOpportunitiesController {
  constructor(private readonly opportunities: OpportunitiesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Query() page: AdminPageQuery) { return this.opportunities.listPlatformOpportunities(page.offset, page.limit); }

  @Post()
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  create(@Req() request: AdminRequest, @Body() input: CreateOpportunityDto) {
    return this.opportunities.createOpportunity({ adminId: request.admin.id }, input);
  }

  @Patch(':id/applicants/:applicationId')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  review(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string,
    @Param('applicationId', ParseUUIDPipe) applicationId: string, @Body() body: UpdateApplicationDto) {
    return this.opportunities.updateApplication({ adminId: request.admin.id }, id, applicationId, body);
  }

  @Patch(':id/reapplication')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  configureReapplication(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateReapplicationDto) {
    return this.opportunities.configureReapplication({ adminId: request.admin.id }, id, body.allowReapplication);
  }

  @Get(':id/applicants')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  applicants(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.opportunities.listApplicants({ adminId: request.admin.id }, id);
  }
}
