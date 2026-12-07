import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PlatformAdminGuard } from '../verification/platform-admin.guard';
import {
  AddSponsoredCandidateDto,
  ConfirmSponsorshipPaymentDto,
  CreateSponsorshipDto,
  UpdateSponsorVisibilityDto,
  UpdateSponsoredCandidateDto,
} from './sponsorships.dto';
import { SponsorshipService } from './sponsorships.service';

@Controller('sponsorships')
@ApiTags('Sponsorships')
export class SponsorshipsController {
  constructor(private readonly sponsorships: SponsorshipService) {}

  @Get('showcase')
  @ApiOperation({ summary: 'Public Digital Stem League showcase sponsorships (e.g., Legacy of Traditions)' })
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

  @Get(':id/impact-report')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'View sponsorship impact report (sponsoring org, owner, DBI Admin, or showcase)' })
  @ApiNotFoundResponse({ description: 'Sponsorship not found' })
  getImpactReport(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.sponsorships.getImpactReport(user.sub, id);
  }

  @Get(':id/candidates')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List candidates sponsored under this sponsorship (Sponsor or DBI Admin)' })
  @ApiForbiddenResponse({ description: 'Only the sponsor, sponsoring organization, or DBI Admin can view candidates' })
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

@Controller('admin/sponsorships')
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'DBI admin role with MFA enabled is required' })
export class AdminSponsorshipsController {
  constructor(private readonly sponsorships: SponsorshipService) {}

  @Patch(':id/confirm-payment')
  @ApiOperation({ summary: 'Confirm DBI payment receipt and activate sponsorship (DBI Admin)' })
  confirmPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ConfirmSponsorshipPaymentDto,
  ) {
    return this.sponsorships.confirmPayment(user.sub, id, body);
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
