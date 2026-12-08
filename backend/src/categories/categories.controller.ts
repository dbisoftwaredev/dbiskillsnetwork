import { Body, Controller, Get, Header, Req, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminRequest, IsolatedAdminGuard } from '../platform-admin/platform-admin.module';
import { CreateCategoryDto, UpdateCategoryDto } from './categories.dto';
import { CategorySector } from './categories.seed';
import { CategoriesService } from './categories.service';

@Controller('categories')
@ApiTags('Categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'List active Telecomms, Tech, and ICT categories (public)' })
  @ApiQuery({ name: 'sector', required: false, enum: ['TELECOMMS', 'TECH', 'ICT'] })
  list(@Query('sector') sector?: CategorySector) {
    return this.categories.list(sector);
  }
}

@Controller('admin/categories')
@UseGuards(IsolatedAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'DBI admin role with MFA enabled is required' })
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list() { return (await this.categories.list(undefined, true)).categories; }

  @Post()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Add a new category in Telecomms, Tech, or ICT (DBI Admin)' })
  @ApiConflictResponse({ description: 'Category already exists' })
  create(@Req() request: AdminRequest, @Body() body: CreateCategoryDto) {
    return this.categories.create(request.admin.id, body);
  }

  @Patch(':id')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Update or activate/deactivate a category (DBI Admin)' })
  @ApiNotFoundResponse({ description: 'Category not found' })
  update(
    @Req() request: AdminRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCategoryDto,
  ) {
    return this.categories.update(request.admin.id, id, body);
  }
}
