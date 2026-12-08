import { AdminPageQuery } from '../platform-admin/admin-page.dto';
import { Body, Controller, Get, Header, Req, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OrganizationRoleGuard, OrganizationRoles } from '../organizations/organization-role.guard';
import { AdminRequest, IsolatedAdminGuard } from '../platform-admin/platform-admin.module';
import { DecideVerificationDto, SubmitVerificationDto } from './verification.dto';
import { VerificationService } from './verification.service';

@Controller('organizations/:organizationId/verification')
@UseGuards(JwtAuthGuard)
@ApiTags('Organization Verification')
@ApiBearerAuth()
export class OrganizationVerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Post('submit')
  @HttpCode(HttpStatus.OK)
  @UseGuards(OrganizationRoleGuard)
  @OrganizationRoles('OWNER', 'ADMIN')
  @ApiOperation({ summary: 'Submit CAC document metadata for DBI verification review' })
  @ApiOkResponse({ schema: { example: { submissionId: '…', organizationId: '…', verificationStatus: 'PENDING_REVIEW' } } })
  @ApiBadRequestResponse({ description: 'CAC registration number missing or invalid input' })
  @ApiConflictResponse({ description: 'Organization is already pending review or verified' })
  @ApiForbiddenResponse({ description: 'Owner or admin role is required' })
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() body: SubmitVerificationDto,
  ) {
    return this.verification.submit(organizationId, user.sub, body);
  }
}

@Controller('admin/organizations')
@UseGuards(IsolatedAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'DBI admin role with MFA enabled is required' })
export class AdminVerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Get('verifications')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'List pending organization verification requests (oldest first)' })
  list(@Query() page: AdminPageQuery) {
    return this.verification.listPending(page.offset, page.limit);
  }

  @Patch(':organizationId/verification/decide')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Approve or reject a pending organization verification (audited)' })
  @ApiBadRequestResponse({ description: 'Reason missing for rejection' })
  decide(
    @Req() request: AdminRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() body: DecideVerificationDto,
  ) {
    return this.verification.decide(organizationId, request.admin.id, body);
  }
}

