import {
  BadRequestException,
  Logger,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  ParseIntPipe,
  Post,
  Query,
  Request,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Permissions } from 'src/decorators/permissions.decorator';
import { jwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { PermissionsGuard } from 'src/guards/permissions.guard';
import { NetworkPolicyGuard } from 'src/guards/network-policy.guard';
import {
  datePrintTemplateImageUploadOptions,
  getDatePrintTemplateImagePath,
  publishDatePrintTemplateImage,
  removeUploadedDatePrintTemplateImage,
} from './date-print-template-image-upload.config';
import { DATE_PRINT_TEMPLATE_PERMISSIONS } from './date-print-templates.permissions';
import { DatePrintTemplatesService } from './date-print-templates.service';
import { CreateDatePrintTemplateDto } from './dto/create-date-print-template.dto';
import { CreateItemEquipmentDto } from './dto/create-item-equipment.dto';
import { CopyItemEquipmentDto } from './dto/copy-item-equipment.dto';
import { CreateMixingActivityTemplateDto } from './dto/create-mixing-activity-template.dto';
import { MoveMixingActivityTemplateNodeDto } from './dto/move-mixing-activity-template-node.dto';
import { CopyMixingActivityTemplateDto } from './dto/copy-mixing-activity-template.dto';
import { CreateMixingActivityTemplateStageDto } from './dto/create-mixing-activity-template-stage.dto';
import { CreateMixingActivityTemplateStageStepDto } from './dto/create-mixing-activity-template-stage-step.dto';
import { CreateMixingActivityTemplateStageStepParameterDto } from './dto/create-mixing-activity-template-stage-step-parameter.dto';
import { UpdateItemDto } from './dto/update-item.dto';
import { UpdateDatePrintTemplateDto } from './dto/update-date-print-template.dto';
import { UpdateMixingActivityTemplateDto } from './dto/update-mixing-activity-template.dto';
import { UpdateMixingActivityTemplateStageDto } from './dto/update-mixing-activity-template-stage.dto';
import { UpdateMixingActivityTemplateStageStepDto } from './dto/update-mixing-activity-template-stage-step.dto';
import { UpdateMixingActivityTemplateStageStepParameterDto } from './dto/update-mixing-activity-template-stage-step-parameter.dto';
import { ItemEquipmentService } from './item-equipment.service';
import { MIXING_ACTIVITY_TEMPLATE_PERMISSIONS } from './mixing-activity-templates.permissions';
import { MixingActivityTemplatesService } from './mixing-activity-templates.service';
import { MixingActivityTemplateStagesService } from './mixing-activity-template-stages.service';
import { MixingActivityTemplateStageStepsService } from './mixing-activity-template-stage-steps.service';
import { MixingActivityTemplateStageStepParametersService } from './mixing-activity-template-stage-step-parameters.service';
import { ItemsService } from './items.service';
import { ITEM_PERMISSIONS } from './items.permissions';
import type { ListItemsQuery } from './dto/list-items-query';
import { ApiItemsQuery } from './items-query.swagger';

@UseGuards(jwtAuthGuard, PermissionsGuard, NetworkPolicyGuard)
@Controller('items')
export class ItemsController {
  constructor(
    private readonly itemsService: ItemsService,
    private readonly itemEquipmentService: ItemEquipmentService,
    private readonly datePrintTemplatesService: DatePrintTemplatesService,
    private readonly mixingActivityTemplatesService: MixingActivityTemplatesService,
    private readonly mixingActivityTemplateStagesService: MixingActivityTemplateStagesService,
    private readonly mixingActivityTemplateStageStepsService: MixingActivityTemplateStageStepsService,
    private readonly mixingActivityTemplateStageStepParametersService: MixingActivityTemplateStageStepParametersService,
  ) {}

  @Get()
  @Permissions(ITEM_PERMISSIONS.LIST)
  @ApiItemsQuery()
  async findAll(
    @Query() query: ListItemsQuery = {},
    @Res({ passthrough: true }) response?: Response,
  ) {
    return this.itemsService.findAll(query, (total) =>
      response?.setHeader('X-Total-Count', total),
    );
  }

  @Get('series')
  @Permissions(ITEM_PERMISSIONS.LIST)
  async findAllSeries() {
    return this.itemsService.findAllSeries();
  }

  @Get('series/:series')
  @Permissions(ITEM_PERMISSIONS.READ)
  async findSeriesById(@Param('series', ParseIntPipe) series: number) {
    return this.itemsService.findSeriesById(series);
  }

  @Get('finished-products')
  @Permissions(ITEM_PERMISSIONS.LIST)
  @ApiItemsQuery()
  async findFinishedProducts(
    @Query() query: ListItemsQuery = {},
    @Res({ passthrough: true }) response?: Response,
  ) {
    return this.itemsService.findFinishedProducts(query, (total) =>
      response?.setHeader('X-Total-Count', total),
    );
  }

  @Get('semi-finished-products')
  @Permissions(ITEM_PERMISSIONS.LIST)
  @ApiItemsQuery()
  async findSemiFinishedProducts(
    @Query() query: ListItemsQuery = {},
    @Res({ passthrough: true }) response?: Response,
  ) {
    return this.itemsService.findSemiFinishedProducts(query, (total) =>
      response?.setHeader('X-Total-Count', total),
    );
  }

  @Get('raw-materials')
  @Permissions(ITEM_PERMISSIONS.LIST)
  @ApiItemsQuery()
  async findRawMaterials(
    @Query() query: ListItemsQuery = {},
    @Res({ passthrough: true }) response?: Response,
  ) {
    return this.itemsService.findRawMaterials(query, (total) =>
      response?.setHeader('X-Total-Count', total),
    );
  }

  @Get('equipment/:itemEquipmentId')
  @Permissions(ITEM_PERMISSIONS.READ)
  async findItemEquipmentById(
    @Param('itemEquipmentId', ParseIntPipe) itemEquipmentId: number,
  ) {
    return this.itemEquipmentService.findById(itemEquipmentId);
  }

  @Delete('equipment/:itemEquipmentId')
  @Permissions(ITEM_PERMISSIONS.DELETE)
  async deleteItemEquipment(
    @Param('itemEquipmentId', ParseIntPipe) itemEquipmentId: number,
  ) {
    return this.itemEquipmentService.delete(itemEquipmentId);
  }

  @Get('date-print-templates')
  @Permissions(DATE_PRINT_TEMPLATE_PERMISSIONS.READ)
  async findAllDatePrintTemplates() {
    return this.datePrintTemplatesService.findAll();
  }

  @Get('date-print-templates/images/:filename')
  @Permissions(DATE_PRINT_TEMPLATE_PERMISSIONS.READ)
  async getDatePrintTemplateImage(
    @Param('filename') filename: string,
    @Query('original') original: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const imageFile = await this.datePrintTemplatesService.findImageFile(
      filename,
      original === 'true',
    );
    if (!imageFile) {
      throw new NotFoundException('Date print template image not found');
    }

    response.set({
      'Cache-Control': 'private, max-age=300',
      'Content-Length': imageFile.bytes.length,
      'Content-Type': imageFile.contentType,
    });
    return new StreamableFile(imageFile.bytes);
  }

  @Get('date-print-templates/:templateId')
  @Permissions(DATE_PRINT_TEMPLATE_PERMISSIONS.READ)
  async findDatePrintTemplateById(
    @Param('templateId', ParseIntPipe) templateId: number,
  ) {
    return this.datePrintTemplatesService.findById(templateId);
  }

  @Patch('date-print-templates/:templateId')
  @Permissions(DATE_PRINT_TEMPLATE_PERMISSIONS.UPDATE)
  async updateDatePrintTemplate(
    @Param('templateId', ParseIntPipe) templateId: number,
    @Body() updateDto: UpdateDatePrintTemplateDto,
  ) {
    return this.datePrintTemplatesService.update(templateId, updateDto);
  }

  @Post('date-print-templates/:templateId/image')
  @Permissions(DATE_PRINT_TEMPLATE_PERMISSIONS.UPDATE)
  @UseInterceptors(
    FileInterceptor('image', datePrintTemplateImageUploadOptions),
  )
  async uploadDatePrintTemplateImage(
    @Param('templateId', ParseIntPipe) templateId: number,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    if (!image) {
      throw new BadRequestException('image is required');
    }

    try {
      await publishDatePrintTemplateImage(image);
      return await this.datePrintTemplatesService.uploadImage(
        templateId,
        getDatePrintTemplateImagePath(image)!,
      );
    } catch (error) {
      await removeUploadedDatePrintTemplateImage(image).catch((cleanupError) => {
        Logger.error(cleanupError, ItemsController.name);
      });
      throw error;
    }
  }

  @Delete('date-print-templates/:templateId/image')
  @Permissions(DATE_PRINT_TEMPLATE_PERMISSIONS.UPDATE)
  async deleteDatePrintTemplateImage(
    @Param('templateId', ParseIntPipe) templateId: number,
  ) {
    return this.datePrintTemplatesService.deleteImage(templateId);
  }

  @Delete('date-print-templates/:templateId')
  @Permissions(DATE_PRINT_TEMPLATE_PERMISSIONS.DELETE)
  async deleteDatePrintTemplate(
    @Param('templateId', ParseIntPipe) templateId: number,
  ) {
    return this.datePrintTemplatesService.delete(templateId);
  }

  @Get('mixing-activity-templates')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.READ)
  async findAllMixingActivityTemplates() {
    return this.mixingActivityTemplatesService.findAll();
  }

  @Get('mixing-activity-templates/:templateId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.READ)
  async findMixingActivityTemplateById(
    @Param('templateId', ParseIntPipe) templateId: number,
  ) {
    return this.mixingActivityTemplatesService.findById(templateId);
  }

  @Patch('mixing-activity-templates/:templateId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.UPDATE)
  async updateMixingActivityTemplate(
    @Param('templateId', ParseIntPipe) templateId: number,
    @Body() updateDto: UpdateMixingActivityTemplateDto,
  ) {
    return this.mixingActivityTemplatesService.update(templateId, updateDto);
  }

  @Delete('mixing-activity-templates/:templateId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.DELETE)
  async deleteMixingActivityTemplate(
    @Param('templateId', ParseIntPipe) templateId: number,
  ) {
    return this.mixingActivityTemplatesService.delete(templateId);
  }

  @Post('mixing-activity-template-stages/:stageId/duplicate')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.CREATE)
  async duplicateMixingActivityTemplateStage(
    @Param('stageId', ParseIntPipe) stageId: number,
    @Request() req: any,
  ) {
    return this.mixingActivityTemplateStagesService.duplicate(
      stageId,
      req.user,
    );
  }

  @Patch('mixing-activity-template-stages/:stageId/move')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.UPDATE)
  async moveMixingActivityTemplateStage(
    @Param('stageId', ParseIntPipe) stageId: number,
    @Body() dto: MoveMixingActivityTemplateNodeDto,
  ) {
    return this.mixingActivityTemplateStagesService.move(
      stageId,
      dto?.direction,
    );
  }

  @Get('mixing-activity-template-stages/:stageId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.READ)
  async findMixingActivityTemplateStageById(
    @Param('stageId', ParseIntPipe) stageId: number,
  ) {
    return this.mixingActivityTemplateStagesService.findById(stageId);
  }

  @Patch('mixing-activity-template-stages/:stageId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.UPDATE)
  async updateMixingActivityTemplateStage(
    @Param('stageId', ParseIntPipe) stageId: number,
    @Body() updateDto: UpdateMixingActivityTemplateStageDto,
  ) {
    return this.mixingActivityTemplateStagesService.update(stageId, updateDto);
  }

  @Delete('mixing-activity-template-stages/:stageId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.DELETE)
  async deleteMixingActivityTemplateStage(
    @Param('stageId', ParseIntPipe) stageId: number,
  ) {
    return this.mixingActivityTemplateStagesService.delete(stageId);
  }

  @Post('mixing-activity-template-stage-steps/:stepId/duplicate')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.CREATE)
  async duplicateMixingActivityTemplateStageStep(
    @Param('stepId', ParseIntPipe) stepId: number,
    @Request() req: any,
  ) {
    return this.mixingActivityTemplateStageStepsService.duplicate(
      stepId,
      req.user,
    );
  }

  @Patch('mixing-activity-template-stage-steps/:stepId/move')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.UPDATE)
  async moveMixingActivityTemplateStageStep(
    @Param('stepId', ParseIntPipe) stepId: number,
    @Body() dto: MoveMixingActivityTemplateNodeDto,
  ) {
    return this.mixingActivityTemplateStageStepsService.move(
      stepId,
      dto?.direction,
    );
  }

  @Get('mixing-activity-template-stage-steps/:stepId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.READ)
  async findMixingActivityTemplateStageStepById(
    @Param('stepId', ParseIntPipe) stepId: number,
  ) {
    return this.mixingActivityTemplateStageStepsService.findById(stepId);
  }

  @Patch('mixing-activity-template-stage-steps/:stepId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.UPDATE)
  async updateMixingActivityTemplateStageStep(
    @Param('stepId', ParseIntPipe) stepId: number,
    @Body() updateDto: UpdateMixingActivityTemplateStageStepDto,
  ) {
    return this.mixingActivityTemplateStageStepsService.update(
      stepId,
      updateDto,
    );
  }

  @Delete('mixing-activity-template-stage-steps/:stepId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.DELETE)
  async deleteMixingActivityTemplateStageStep(
    @Param('stepId', ParseIntPipe) stepId: number,
  ) {
    return this.mixingActivityTemplateStageStepsService.delete(stepId);
  }

  @Post('mixing-activity-template-stage-step-parameters/:parameterId/duplicate')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.CREATE)
  async duplicateMixingActivityTemplateStageStepParameter(
    @Param('parameterId', ParseIntPipe) parameterId: number,
    @Request() req: any,
  ) {
    return this.mixingActivityTemplateStageStepParametersService.duplicate(
      parameterId,
      req.user,
    );
  }

  @Patch('mixing-activity-template-stage-step-parameters/:parameterId/move')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.UPDATE)
  async moveMixingActivityTemplateStageStepParameter(
    @Param('parameterId', ParseIntPipe) parameterId: number,
    @Body() dto: MoveMixingActivityTemplateNodeDto,
  ) {
    return this.mixingActivityTemplateStageStepParametersService.move(
      parameterId,
      dto?.direction,
    );
  }

  @Get('mixing-activity-template-stage-step-parameters/:parameterId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.READ)
  async findMixingActivityTemplateStageStepParameterById(
    @Param('parameterId', ParseIntPipe) parameterId: number,
  ) {
    return this.mixingActivityTemplateStageStepParametersService.findById(
      parameterId,
    );
  }

  @Patch('mixing-activity-template-stage-step-parameters/:parameterId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.UPDATE)
  async updateMixingActivityTemplateStageStepParameter(
    @Param('parameterId', ParseIntPipe) parameterId: number,
    @Body() updateDto: UpdateMixingActivityTemplateStageStepParameterDto,
  ) {
    return this.mixingActivityTemplateStageStepParametersService.update(
      parameterId,
      updateDto,
    );
  }

  @Delete('mixing-activity-template-stage-step-parameters/:parameterId')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.DELETE)
  async deleteMixingActivityTemplateStageStepParameter(
    @Param('parameterId', ParseIntPipe) parameterId: number,
  ) {
    return this.mixingActivityTemplateStageStepParametersService.delete(
      parameterId,
    );
  }

  @Get('mixing-activity-templates/:templateId/stages')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.READ)
  async findMixingActivityTemplateStages(
    @Param('templateId', ParseIntPipe) templateId: number,
  ) {
    return this.mixingActivityTemplateStagesService.findAllByTemplate(
      templateId,
    );
  }

  @Post('mixing-activity-templates/:templateId/stages')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.CREATE)
  async createMixingActivityTemplateStage(
    @Param('templateId', ParseIntPipe) templateId: number,
    @Body() createDto: CreateMixingActivityTemplateStageDto,
    @Request() req: any,
  ) {
    return this.mixingActivityTemplateStagesService.create(
      templateId,
      createDto,
      req.user,
    );
  }

  @Get('mixing-activity-template-stages/:stageId/steps')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.READ)
  async findMixingActivityTemplateStageSteps(
    @Param('stageId', ParseIntPipe) stageId: number,
  ) {
    return this.mixingActivityTemplateStageStepsService.findAllByStage(stageId);
  }

  @Post('mixing-activity-template-stages/:stageId/steps')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.CREATE)
  async createMixingActivityTemplateStageStep(
    @Param('stageId', ParseIntPipe) stageId: number,
    @Body() createDto: CreateMixingActivityTemplateStageStepDto,
    @Request() req: any,
  ) {
    return this.mixingActivityTemplateStageStepsService.create(
      stageId,
      createDto,
      req.user,
    );
  }

  @Get('mixing-activity-template-stage-steps/:stepId/parameters')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.READ)
  async findMixingActivityTemplateStageStepParameters(
    @Param('stepId', ParseIntPipe) stepId: number,
  ) {
    return this.mixingActivityTemplateStageStepParametersService.findAllByStep(
      stepId,
    );
  }

  @Post('mixing-activity-template-stage-steps/:stepId/parameters')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.CREATE)
  async createMixingActivityTemplateStageStepParameter(
    @Param('stepId', ParseIntPipe) stepId: number,
    @Body() createDto: CreateMixingActivityTemplateStageStepParameterDto,
    @Request() req: any,
  ) {
    return this.mixingActivityTemplateStageStepParametersService.create(
      stepId,
      createDto,
      req.user,
    );
  }

  @Get(':item_code/equipment')
  @Permissions(ITEM_PERMISSIONS.READ)
  async findItemEquipment(@Param('item_code') itemCode: string) {
    return this.itemEquipmentService.findAllByItem(itemCode);
  }

  @Get(':item_code/mixing-activity-templates')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.READ)
  async findMixingActivityTemplates(@Param('item_code') itemCode: string) {
    return this.mixingActivityTemplatesService.findAllByItem(itemCode);
  }

  @Get(':item_code/date-print-templates')
  @Permissions(DATE_PRINT_TEMPLATE_PERMISSIONS.READ)
  async findDatePrintTemplates(@Param('item_code') itemCode: string) {
    return this.datePrintTemplatesService.findAllByItem(itemCode);
  }

  @Post(':item_code/equipment')
  @Permissions(ITEM_PERMISSIONS.CREATE)
  async createItemEquipment(
    @Param('item_code') itemCode: string,
    @Body() createDto: CreateItemEquipmentDto,
    @Request() req: any,
  ) {
    return this.itemEquipmentService.create(itemCode, createDto, req.user);
  }

  @Post(':item_code/equipment/copy')
  @Permissions(ITEM_PERMISSIONS.UPDATE)
  async copyItemEquipment(
    @Param('item_code') itemCode: string,
    @Body() copyDto: CopyItemEquipmentDto,
    @Request() req: any,
  ) {
    return this.itemEquipmentService.copyFromItem(itemCode, copyDto, req.user);
  }

  @Post(':item_code/mixing-activity-templates/copy')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.CREATE)
  async copyMixingActivityTemplate(
    @Param('item_code') itemCode: string,
    @Body() copyDto: CopyMixingActivityTemplateDto,
    @Request() req: any,
  ) {
    return this.mixingActivityTemplatesService.copyFromTemplate(
      itemCode,
      copyDto,
      req.user,
    );
  }

  @Post(':item_code/mixing-activity-templates')
  @Permissions(MIXING_ACTIVITY_TEMPLATE_PERMISSIONS.CREATE)
  async createMixingActivityTemplate(
    @Param('item_code') itemCode: string,
    @Body() createDto: CreateMixingActivityTemplateDto,
    @Request() req: any,
  ) {
    return this.mixingActivityTemplatesService.create(
      itemCode,
      createDto,
      req.user,
    );
  }

  @Post(':item_code/date-print-templates')
  @Permissions(DATE_PRINT_TEMPLATE_PERMISSIONS.CREATE)
  async createDatePrintTemplate(
    @Param('item_code') itemCode: string,
    @Body() createDto: CreateDatePrintTemplateDto,
    @Request() req: any,
  ) {
    return this.datePrintTemplatesService.create(itemCode, createDto, req.user);
  }

  @Get(':item_code')
  @Permissions(ITEM_PERMISSIONS.READ)
  async findItemByCode(@Param('item_code') item_code: string) {
    return this.itemsService.findItemByCode(item_code);
  }

  @Patch(':item_code')
  @Permissions(ITEM_PERMISSIONS.UPDATE)
  async updateItem(
    @Param('item_code') item_code: string,
    @Body() updateItemDto: UpdateItemDto,
  ) {
    return this.itemsService.update(item_code, updateItemDto);
  }
}
