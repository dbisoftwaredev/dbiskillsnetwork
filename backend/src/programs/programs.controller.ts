import { BRAND_NAME } from '../brand';
import { Workbook } from 'exceljs';
import { BadRequestException, Body, Controller, Delete, Get, Header, Req, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminRequest, IsolatedAdminGuard, ReportingAdminGuard } from '../platform-admin/platform-admin.module';
import { CreateProgramDto, DecideEnrollmentDto, EnrollmentQueueQuery, EnrollCourseDto, InitialCohortDto, UpdateCohortDto, UpdateProgramDto } from './programs.dto';
import { ProgramsService } from './programs.service';

@Controller('programs')
@ApiTags('Programs & Courses')
export class ProgramsController {
  constructor(private readonly programs: ProgramsService) {}

  @Get()
  @ApiOperation({ summary: `Browse multi-category ${BRAND_NAME} courses and scheduled cohorts (public)` })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'sector', required: false, enum: ['TELECOMMS', 'TECH', 'ICT'] })
  @ApiQuery({ name: 'state', required: false })
  @ApiQuery({ name: 'lga', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ['UPCOMING', 'ACTIVE', 'COMPLETED'] })
  list(
    @Query('category') category?: string,
    @Query('sector') sector?: string,
    @Query('state') state?: string,
    @Query('lga') lga?: string,
    @Query('status') status?: string,
  ) {
    return this.programs.listPrograms({ category, sector, state, lga, status });
  }
}

@Controller('admin/programs')
@UseGuards(ReportingAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'DBI admin role with MFA enabled is required' })
export class AdminProgramsController {
  constructor(private readonly programs: ProgramsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list() { return (await this.programs.listPrograms({}, true)).programs; }

  @Get('enrollment-requests')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'List course enrollment requests and participants for DBI review' })
  requests(@Query() page: EnrollmentQueueQuery) {
    return this.programs.listEnrollmentRequests(page.cohortId, page.offset, page.limit);
  }

  @Patch('enrollment-requests/:id')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Review, approve, waitlist or reject a course enrollment request' })
  decide(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: DecideEnrollmentDto) {
    return this.programs.decideEnrollment({ adminId: request.admin.id }, id, body);
  }

  @Get('enrollment-requests/export/:cohortId')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Download a cohort applicant or participant list' })
  @ApiQuery({ name: 'format', required: false, enum: ['csv', 'xlsx'] })
  @ApiQuery({ name: 'approvedOnly', required: false, type: Boolean })
  async export(@Req() request: AdminRequest, @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @Query('format') format = 'csv', @Query('approvedOnly') approvedOnly?: string) {
    if (!['csv', 'xlsx'].includes(format)) throw new BadRequestException('Use csv or xlsx');
    const rows = await this.programs.exportEnrollmentRows(request.admin.id, cohortId, approvedOnly === 'true');
    if (format === 'xlsx') {
      const workbook = new Workbook();
      workbook.addWorksheet('Participants').addRows(rows);
      const bytes = await workbook.xlsx.writeBuffer();
      return new StreamableFile(Buffer.from(new Uint8Array(bytes)), {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        disposition: 'attachment; filename="participants.xlsx"',
      });
    }
    const encode = (value: string) => '"' + (/^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value).replaceAll('"', '""') + '"';
    return new StreamableFile(Buffer.from(rows.map(row => row.map(encode).join(',')).join('\r\n')), {
      type: 'text/csv; charset=utf-8', disposition: 'attachment; filename="participants.csv"',
    });
  }

  @Patch('cohorts/:cohortId')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  updateCohort(@Req() request: AdminRequest, @Param('cohortId', ParseUUIDPipe) id: string, @Body() body: UpdateCohortDto) {
    return this.programs.updateCohort(request.admin.id, id, body);
  }

  @Delete('cohorts/:cohortId')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Remove an unused cohort (DBI Admin)' })
  deleteCohort(@Req() request: AdminRequest, @Param('cohortId', ParseUUIDPipe) id: string) {
    return this.programs.deleteCohort(request.admin.id, id);
  }

  @Get('cohorts/:cohortId/seats')
  @Header('Cache-Control', 'private, no-store')
  cohortSeats(@Param('cohortId', ParseUUIDPipe) id: string) {
    return this.programs.getCohortSeats(id);
  }

  @Post(':id/cohorts')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  schedule(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: InitialCohortDto) {
    return this.programs.createCohort(request.admin.id, id, body);
  }

  @Patch(':id')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Update course details, cover photo, categories, or active status (DBI Admin)' })
  update(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateProgramDto) {
    return this.programs.updateProgram(request.admin.id, id, body);
  }

  @Delete(':id')
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Remove an unused course or archive it if referenced (DBI Admin)' })
  remove(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.programs.deleteProgram(request.admin.id, id);
  }

  @Post()
  @UseGuards(IsolatedAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Create a course/program across multiple categories with optional initial cohort (DBI Admin)' })
  create(@Req() request: AdminRequest, @Body() body: CreateProgramDto) {
    return this.programs.createProgram(request.admin.id, body);
  }
}

@Controller('talent/courses')
@UseGuards(JwtAuthGuard)
@ApiTags('Programs & Courses')
@ApiBearerAuth()
export class TalentCoursesController {
  constructor(private readonly programs: ProgramsService) {}

  @Get('me')
  @ApiOperation({ summary: 'List courses taken (with sponsor attribution when visible) and upcoming cohorts' })
  getMyCourses(@CurrentUser() user: AuthenticatedUser) {
    return this.programs.getMyCourses(user.sub);
  }

  @Patch('enrollment-requests/:id/withdraw')
  @ApiOperation({ summary: 'Withdraw the signed-in trainee’s course enrollment request' })
  withdraw(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.programs.decideEnrollment({ userId: user.sub }, id, { status: 'WITHDRAWN' });
  }

  @Post(':cohortId/enroll')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request enrollment in a cohort without reserving a seat' })
  @ApiNotFoundResponse({ description: 'Cohort not found' })
  enroll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @Body() body: EnrollCourseDto,
  ) {
    return this.programs.enrollInCohort(user.sub, cohortId, body);
  }
}
