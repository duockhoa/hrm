import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  ValidationPipe,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { openUploadStream } from 'src/common/storage/upload-storage';
import { Permissions } from 'src/decorators/permissions.decorator';
import { jwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { PermissionsGuard } from 'src/guards/permissions.guard';
import { NetworkPolicyGuard } from 'src/guards/network-policy.guard';
import type { Response } from 'express';
import { hasDeviationPermission } from '../../access/deviation-visibility';
import type { AuditRequest } from '../../audit/audit-context';
import { CreateProductionOrderDeviationDto } from './dto/create-production-order-deviation.dto';
import { UpdateProductionOrderDeviationDto } from './dto/update-production-order-deviation.dto';
import {
  getDeviationImagePaths,
  MAX_DEVIATION_IMAGE_COUNT,
  productionOrderDeviationImageUploadOptions,
  removeUploadedDeviationImages,
} from './production-order-deviation-upload.config';
import { PRODUCTION_ORDER_DEVIATION_PERMISSIONS } from './production-order-deviations.permissions';
import { ProductionOrderDeviationsService } from './production-order-deviations.service';
import { GetProductionOrderDeviationsDto } from './dto/get-production-order-deviations.dto';

type DeviationImageUploadFields = {
  deviation_images?: Express.Multer.File[];
  deviation_image?: Express.Multer.File[];
};

type DeviationRequest = {
  user: NonNullable<AuditRequest['user']> & { id: number };
};

function ownOnly(request: DeviationRequest, permission: string) {
  return hasDeviationPermission(request.user, permission)
    ? undefined
    : request.user.id;
}

const getUploadedDeviationImages = (
  uploadedFiles?: DeviationImageUploadFields,
) => [
  ...(uploadedFiles?.deviation_images ?? []),
  ...(uploadedFiles?.deviation_image ?? []),
];

@UseGuards(jwtAuthGuard, PermissionsGuard, NetworkPolicyGuard)
@Controller('production-order-deviations')
export class ProductionOrderDeviationsController {
  constructor(
    private readonly productionOrderDeviationsService: ProductionOrderDeviationsService,
  ) {}

  @Get()
  @Permissions(
    PRODUCTION_ORDER_DEVIATION_PERMISSIONS.LIST,
    PRODUCTION_ORDER_DEVIATION_PERMISSIONS.CREATE,
  )
  async findAll(
    @Req() request: DeviationRequest,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: GetProductionOrderDeviationsDto = {},
  ) {
    const owner = ownOnly(request, PRODUCTION_ORDER_DEVIATION_PERMISSIONS.LIST);
    return this.productionOrderDeviationsService.findAll(
      owner === undefined ? query : { ...query, reporter_id: owner },
    );
  }

  @Get('images/:filename')
  @Permissions(
    PRODUCTION_ORDER_DEVIATION_PERMISSIONS.READ,
    PRODUCTION_ORDER_DEVIATION_PERMISSIONS.CREATE,
  )
  async getDeviationImage(
    @Req() request: DeviationRequest,
    @Param('filename') filename: string,
    @Query('original') original: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const imageFile = await this.productionOrderDeviationsService.findImageFile(
      filename,
      original === 'true',
      ownOnly(request, PRODUCTION_ORDER_DEVIATION_PERMISSIONS.READ),
    );

    if (!imageFile) {
      throw new NotFoundException('Deviation image not found');
    }

    response.set({
      'Cache-Control': 'private, no-store',
      'Content-Length': imageFile.size,
      'Content-Type': imageFile.contentType,
    });

    return new StreamableFile(openUploadStream(imageFile));
  }

  @Get(':id')
  @Permissions(
    PRODUCTION_ORDER_DEVIATION_PERMISSIONS.READ,
    PRODUCTION_ORDER_DEVIATION_PERMISSIONS.CREATE,
  )
  async findById(
    @Req() request: DeviationRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.productionOrderDeviationsService.findById(
      id,
      ownOnly(request, PRODUCTION_ORDER_DEVIATION_PERMISSIONS.READ),
    );
  }

  @Post()
  @Permissions(PRODUCTION_ORDER_DEVIATION_PERMISSIONS.CREATE)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'deviation_images', maxCount: MAX_DEVIATION_IMAGE_COUNT },
        { name: 'deviation_image', maxCount: MAX_DEVIATION_IMAGE_COUNT },
      ],
      productionOrderDeviationImageUploadOptions,
    ),
  )
  async create(
    @Req() request: DeviationRequest,
    @Body()
    createProductionOrderDeviationDto: CreateProductionOrderDeviationDto,
    @UploadedFiles() uploadedFiles?: DeviationImageUploadFields,
  ) {
    const deviationImages = getUploadedDeviationImages(uploadedFiles);

    if (deviationImages.length > MAX_DEVIATION_IMAGE_COUNT) {
      await removeUploadedDeviationImages(deviationImages);
      throw new BadRequestException(
        `deviation_images cannot exceed ${MAX_DEVIATION_IMAGE_COUNT} files`,
      );
    }

    const uploadedImagePaths = getDeviationImagePaths(deviationImages);
    try {
      if (
        createProductionOrderDeviationDto.deviation_image ||
        createProductionOrderDeviationDto.deviation_images?.length
      )
        throw new BadRequestException('Vui lòng tải tệp ảnh lên trực tiếp.');
      return await this.productionOrderDeviationsService.create({
        ...createProductionOrderDeviationDto,
        reporter_id: request.user.id,
        deviation_images: uploadedImagePaths,
      });
    } catch (error) {
      await removeUploadedDeviationImages(deviationImages);
      throw error;
    }
  }

  @Put(':id')
  @Permissions(PRODUCTION_ORDER_DEVIATION_PERMISSIONS.UPDATE)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'deviation_images', maxCount: MAX_DEVIATION_IMAGE_COUNT },
        { name: 'deviation_image', maxCount: MAX_DEVIATION_IMAGE_COUNT },
      ],
      productionOrderDeviationImageUploadOptions,
    ),
  )
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    updateProductionOrderDeviationDto: UpdateProductionOrderDeviationDto,
    @UploadedFiles() uploadedFiles?: DeviationImageUploadFields,
  ) {
    const deviationImages = getUploadedDeviationImages(uploadedFiles);

    if (deviationImages.length > MAX_DEVIATION_IMAGE_COUNT) {
      await removeUploadedDeviationImages(deviationImages);
      throw new BadRequestException(
        `deviation_images cannot exceed ${MAX_DEVIATION_IMAGE_COUNT} files`,
      );
    }

    const uploadedImagePaths = getDeviationImagePaths(deviationImages);
    const requestImageInput =
      updateProductionOrderDeviationDto.deviation_images !== undefined
        ? updateProductionOrderDeviationDto.deviation_images
        : updateProductionOrderDeviationDto.deviation_image;

    try {
      if (requestImageInput?.length)
        throw new BadRequestException('Vui lòng tải tệp ảnh lên trực tiếp.');
      return await this.productionOrderDeviationsService.update(id, {
        ...updateProductionOrderDeviationDto,
        deviation_images:
          uploadedImagePaths && uploadedImagePaths.length > 0
            ? uploadedImagePaths
            : requestImageInput,
      });
    } catch (error) {
      await removeUploadedDeviationImages(deviationImages);
      throw error;
    }
  }

  @Delete(':id')
  @Permissions(PRODUCTION_ORDER_DEVIATION_PERMISSIONS.DELETE)
  async delete(@Param('id', ParseIntPipe) id: number) {
    return this.productionOrderDeviationsService.delete(id);
  }
}
