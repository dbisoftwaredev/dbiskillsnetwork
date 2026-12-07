import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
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
import { PlatformAdminGuard } from '../verification/platform-admin.guard';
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
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'DBI admin role with MFA enabled is required' })
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Post()
  @ApiOperation({ summary: 'Add a new category in Telecomms, Tech, or ICT (DBI Admin)' })
  @ApiConflictResponse({ description: 'Category already exists' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: CreateCategoryDto) {
    return this.categories.create(user.sub, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update or activate/deactivate a category (DBI Admin)' })
  @ApiNotFoundResponse({ description: 'Category not found' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCategoryDto,
  ) {
    return this.categories.update(user.sub, id, body);
  }
}
