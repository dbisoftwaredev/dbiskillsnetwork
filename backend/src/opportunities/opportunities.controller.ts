import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ApplyOpportunityDto, CreateOpportunityDto } from './opportunities.dto';
import { OpportunitiesService } from './opportunities.service';

@Controller('opportunities')
@ApiTags('Opportunities')
export class OpportunitiesController {
  constructor(private readonly opportunities: OpportunitiesService) {}

  @Get()
  @ApiOperation({ summary: 'Browse multi-category Digital Stem League opportunities (public)' })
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
  @ApiOperation({ summary: 'Post a multi-category opportunity (Verified organization or DBI Admin)' })
  @ApiForbiddenResponse({ description: 'Verified organization membership or DBI admin with MFA required' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: CreateOpportunityDto) {
    return this.opportunities.createOpportunity(user.sub, body);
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

  @Get(':id/applicants')
  @ApiOperation({ summary: 'List consenting applicants with Passport skills for an opportunity' })
  @ApiForbiddenResponse({ description: 'Verified organization membership or DBI admin with MFA required' })
  @ApiNotFoundResponse({ description: 'Opportunity not found' })
  listApplicants(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.opportunities.listApplicants(user.sub, id);
  }
}
