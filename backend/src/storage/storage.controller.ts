import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { IsolatedAdminGuard } from '../platform-admin/platform-admin.module';
import { PresignAdminMediaDto, PresignUploadDto, SignedDownloadQueryDto } from './storage.dto';
import { StorageService } from './storage.service';

@Controller('storage')
@ApiTags('Object Storage')
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Post('presign-upload')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Generate a short-lived presigned upload URL for the Neon Object Storage uploads bucket' })
  @ApiOkResponse({ description: 'Presigned PUT URL and scoped objectKey' })
  @ApiServiceUnavailableResponse({ description: 'Object storage environment variables not configured' })
  presignUpload(@CurrentUser() user: AuthenticatedUser, @Body() body: PresignUploadDto) {
    return this.storage.presignUpload(user.sub, body);
  }

  @Get('signed-download')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate a short-lived signed download URL for an owned or admin-reviewable objectKey' })
  @ApiOkResponse({ description: 'Short-lived signed GET URL' })
  @ApiForbiddenResponse({ description: 'Only the file owner or an MFA-enabled DBI admin may download' })
  @ApiServiceUnavailableResponse({ description: 'Object storage environment variables not configured' })
  signedDownload(@CurrentUser() user: AuthenticatedUser, @Query() query: SignedDownloadQueryDto) {
    return this.storage.signedDownload(user.sub, query.key);
  }

  @Get('public/:folder/:filename')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({ summary: 'Redirect to signed public media URL for course/platform visuals' })
  async publicMedia(
    @Param('folder') folder: string,
    @Param('filename') filename: string,
    @Res() res: { redirect: (status: number, url: string) => void },
  ) {
    const { downloadUrl } = await this.storage.getPublicMediaUrl(folder, filename);
    res.redirect(HttpStatus.FOUND, downloadUrl);
  }
}

@Controller('admin/storage')
@UseGuards(IsolatedAdminGuard)
@ApiTags('DBI Admin')
@ApiBearerAuth()
export class AdminStorageController {
  constructor(private readonly storage: StorageService) {}

  @Post('presign-media')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Presign a public-media upload URL for optimized Platform Admin images (<= 300 KB)' })
  @ApiOkResponse({ description: 'Presigned PUT URL, objectKey, and publicUrl' })
  presignMedia(@Body() body: PresignAdminMediaDto) {
    return this.storage.presignAdminMedia(body);
  }
}
