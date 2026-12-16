import {
  BadRequestException,
  Body,
  CallHandler,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  NestInterceptor,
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
import type { Request as ExpressRequest, Response } from 'express';
import { openUploadStream } from 'src/common/storage/upload-storage';
import { jwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { NetworkPolicyGuard } from 'src/guards/network-policy.guard';
import { PrismaService } from 'src/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { GetAuditLogPageDto } from '../audit-logs/dto/get-audit-log-page.dto';
import {
  MAX_VERIFICATION_IMAGES_PER_UPLOAD,
  verificationImageUploadOptions,
} from './verification-image-files';
import { VerificationReceiptPdfService } from './verification-receipt-pdf.service';
import { VerificationReceiptEmailService } from './verification-receipt-email.service';
import {
  CreateVerificationDetailDto,
  UpdateVerificationDetailDto,
} from './warehouse-verification-record-details.dto';
import {
  CreateVerificationRecordDto,
  UpdateVerificationRecordDto,
  VerificationDetailParamsDto,
  VerificationImageParamsDto,
  VerificationListQueryDto,
  VerificationRecordFiltersDto,
  VerificationRecordIdDto,
  VerificationSubjectsQueryDto,
} from './warehouse-verification-records.dto';
import {
  VerificationUser,
  verificationWmsApplication,
  WarehouseVerificationRecordsService,
} from './warehouse-verification-records.service';

const VerificationImagesInterceptor = FilesInterceptor(
  'files',
  MAX_VERIFICATION_IMAGES_PER_UPLOAD,
  {
    ...verificationImageUploadOptions,
    limits: {
      ...verificationImageUploadOptions.limits,
      fields: 7,
      fieldSize: 64000,
    },
  },
);

const VerificationCreateImagesInterceptor = FilesInterceptor(
  'files',
  MAX_VERIFICATION_IMAGES_PER_UPLOAD,
  {
    ...verificationImageUploadOptions,
    limits: {
      ...verificationImageUploadOptions.limits,
      fields: 1,
      fieldSize: 256 * 1024,
    },
  },
);

@Injectable()
class VerificationCreatePayloadInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<ExpressRequest>();
    if (request.is('multipart/form-data')) {
      const { payload } = request.body as { payload?: unknown };
      if (
        typeof payload !== 'string' ||
        Object.keys(request.body).length !== 1
      ) {
        throw new BadRequestException('Dữ liệu biên bản không hợp lệ.');
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(payload);
      } catch {
        throw new BadRequestException('Dữ liệu biên bản không hợp lệ.');
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new BadRequestException('Dữ liệu biên bản không hợp lệ.');
      }
      request.body = parsed;
    }
    return next.handle();
  }
}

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
        application: verificationWmsApplication,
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
  constructor(
    private readonly service: WarehouseVerificationRecordsService,
    private readonly receiptPdf: VerificationReceiptPdfService,
    private readonly receiptEmail: VerificationReceiptEmailService,
    private readonly audit: AuditLogsService,
  ) {}

  @Get()
  list(
    @Query() query: VerificationRecordFiltersDto,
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

  @Get(':id/pdf')
  async exportReceiptPdf(
    @Param() params: VerificationRecordIdDto,
    @Request() req: { user: VerificationUser },
  ) {
    const { buffer, filename } = await this.receiptPdf.export(
      params.id,
      req.user,
    );
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${filename}"`,
    });
  }

  @Get(':id')
  detail(
    @Param() params: VerificationRecordIdDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.detail(params.id, req.user);
  }

  @Get(':id/history')
  async history(
    @Param() { id }: VerificationRecordIdDto,
    @Query() page: GetAuditLogPageDto,
    @Request() req: { user: VerificationUser },
  ) {
    const record = await this.service.detail(id, req.user);
    const defectType = 'warehouse_verification_record_details';
    const historicalDetails = await this.audit.findHistoricalEntityIds(
      defectType,
      'verification_record_id',
      [id],
    );
    return this.audit.findForEntities(
      [
        { entityType: 'warehouse_verification_records', ids: [id] },
        {
          entityType: defectType,
          ids: [
            ...new Set([...record.details.map(({ id }) => id), ...historicalDetails]),
          ],
        },
      ],
      page,
    );
  }

  @Post(':id/email')
  @HttpCode(HttpStatus.OK)
  sendReceiptEmail(
    @Param() params: VerificationRecordIdDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.receiptEmail.send(params.id, req.user);
  }

  @Post()
  @ApiConsumes('application/json', 'multipart/form-data')
  @UseInterceptors(
    VerificationCreateImagesInterceptor,
    VerificationCreatePayloadInterceptor,
  )
  create(
    @Body() dto: CreateVerificationRecordDto,
    @Request() req: { user: VerificationUser },
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    return this.service.create(dto, req.user, files);
  }

  @Post(':id/participants/me/approve')
  @HttpCode(HttpStatus.OK)
  approveParticipant(
    @Param() params: VerificationRecordIdDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.approveParticipant(params.id, req.user);
  }

  @Patch(':id')
  update(
    @Param() params: VerificationRecordIdDto,
    @Body() dto: UpdateVerificationRecordDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.update(params.id, dto, req.user);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteRecord(
    @Param() params: VerificationRecordIdDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.deleteRecord(params.id, req.user);
  }

  @Post(':id/warehouse-approval')
  @HttpCode(HttpStatus.OK)
  approveWarehouse(
    @Param() params: VerificationRecordIdDto,
    @Request() req: { user: VerificationUser },
  ) {
    return this.service.approveWarehouse(params.id, req.user);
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
    return new StreamableFile(openUploadStream(file), {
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
