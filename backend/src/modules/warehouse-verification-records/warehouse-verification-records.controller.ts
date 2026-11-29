import {
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
  Request,
  Res,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import { jwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { NetworkPolicyGuard } from 'src/guards/network-policy.guard';
import { PrismaService } from 'src/prisma.service';
import {
  MAX_RECEIPT_ATTACHMENT_FILES,
  receiptAttachmentUploadOptions,
} from '../warehouse-receipt-items/receipt-attachment-files';
import {
  CreateVerificationDetailDto,
  UpdateVerificationDetailDto,
  VerificationDetailParamsDto,
  VerificationImageParamsDto,
} from './warehouse-verification-record-details.dto';
import {
  CreateVerificationRecordDto,
  VerificationListQueryDto,
  VerificationRecordIdDto,
  VerificationSubjectsQueryDto,
} from './warehouse-verification-records.dto';
import {
  VerificationUser,
  WarehouseVerificationRecordsService,
} from './warehouse-verification-records.service';

const VerificationImagesInterceptor = FilesInterceptor(
  'files',
  MAX_RECEIPT_ATTACHMENT_FILES,
  {
    ...receiptAttachmentUploadOptions,
    limits: {
      ...receiptAttachmentUploadOptions.limits,
      fields: 7,
      fieldSize: 64000,
    },
  },
);

@Injectable()
export class VerificationRecordsWmsGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user: VerificationUser }>();
    const assignment = await this.prisma.userApplications.findFirst({
      where: {
        user_id: user.id,
        application: { key: 'wms', is_active: true },
      },
      select: { id: true },
    });
    return Boolean(assignment);
  }
}

@ApiTags('warehouse-verification-records')
@ApiBearerAuth()
@UseGuards(jwtAuthGuard, VerificationRecordsWmsGuard, NetworkPolicyGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
@Controller('warehouse-verification-records')
export class WarehouseVerificationRecordsController {
  constructor(private readonly service: WarehouseVerificationRecordsService) {}

  @Get()
  list(
    @Query() query: VerificationListQueryDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.list(query, req.user);
  }

  @Get('subjects')
  subjects(
    @Query() query: VerificationSubjectsQueryDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.subjects(query, req.user);
  }

  @Get('participant-options')
  participantOptions(
    @Query() query: VerificationListQueryDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.participantOptions(query, req.user);
  }

  @Get(':id')
  detail(
    @Param() params: VerificationRecordIdDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.detail(params.id, req.user);
  }

  @Post()
  create(
    @Body() dto: CreateVerificationRecordDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.create(dto, req.user);
  }

  @Post(':id/details')
  @ApiConsumes('application/json', 'multipart/form-data')
  @UseInterceptors(VerificationImagesInterceptor)
  createDetail(
    @Param() params: VerificationRecordIdDto,
    @Body() dto: CreateVerificationDetailDto,
    @Request() req: { user: VerificationUser },
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    return this.service.createDetail(params.id, dto, req.user, files);
  }

  @Patch(':id/details/:detailId')
  @ApiConsumes('application/json', 'multipart/form-data')
  @UseInterceptors(VerificationImagesInterceptor)
  updateDetail(
    @Param() params: VerificationDetailParamsDto,
    @Body() dto: UpdateVerificationDetailDto,
    @Request() req: { user: VerificationUser },
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    return this.service.updateDetail(
      params.id,
      params.detailId,
      dto,
      req.user,
      files,
    );
  }

  @Get(':id/details/:detailId/images/:imageId')
  async getImage(
    @Param() params: VerificationImageParamsDto,
    @Query('thumbnail') thumbnail: string | undefined,
    @Request() req: { user: VerificationUser },
    @Res({ passthrough: true }) response: Response,
  ) {
    const file = await this.service.getImage(
      params,
      req.user,
      thumbnail === 'true',
    );
    response.set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(createReadStream(file.filePath), {
      type: file.contentType,
      length: file.size,
    });
  }

  @Delete(':id/details/:detailId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteDetail(
    @Param() params: VerificationDetailParamsDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.deleteDetail(params.id, params.detailId, req.user);
  }
}
