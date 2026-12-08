import { Body, Controller, Get, Header, Req, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminRequest, IsolatedAdminGuard } from '../platform-admin/platform-admin.module';
import { CreateProgramDto, EnrollCourseDto, InitialCohortDto } from './programs.dto';
import { ProgramsService } from './programs.service';

@Controller('programs')
@ApiTags('Programs & Courses')
export class ProgramsController {
  constructor(private readonly programs: ProgramsService) {}

  @Get()
  @ApiOperation({ summary: 'Browse multi-category Digital Stem League courses and scheduled cohorts (public)' })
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
@UseGuards(IsolatedAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'DBI admin role with MFA enabled is required' })
export class AdminProgramsController {
  constructor(private readonly programs: ProgramsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list() { return (await this.programs.listPrograms({}, true)).programs; }

  @Post(':id/cohorts')
  @Header('Cache-Control', 'private, no-store')
  schedule(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: InitialCohortDto) {
    return this.programs.createCohort(request.admin.id, id, body);
  }

  @Post()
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

  @Post(':cohortId/enroll')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Enroll in an upcoming or active scheduled cohort' })
  @ApiNotFoundResponse({ description: 'Cohort not found' })
  enroll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @Body() body: EnrollCourseDto,
  ) {
    return this.programs.enrollInCohort(user.sub, cohortId, body);
  }
}
