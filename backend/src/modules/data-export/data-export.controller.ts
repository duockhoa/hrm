import {
  Controller,
  Get,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { DataExportApiKeyGuard } from './data-export-api-key.guard';
import { ExportFinishedProductSummariesQueryDto } from './dto/export-finished-product-summaries.query.dto';
import { ExportItemsQueryDto } from './dto/export-items.query.dto';
import { ExportProductionOrderDeviationsQueryDto } from './dto/export-production-order-deviations.query.dto';
import { ExportPostSecondaryPackagingSummariesQueryDto } from './dto/export-post-secondary-packaging-summaries.query.dto';
import { ExportSemiFinishedProductSummariesQueryDto } from './dto/export-semi-finished-product-summaries.query.dto';
import { ExportSemiFinishedWeightChecksQueryDto } from './dto/export-semi-finished-weight-checks.query.dto';
import { ExportVolumeChecksQueryDto } from './dto/export-volume-checks.query.dto';
import { ExportShellWeightChecksQueryDto } from './dto/export-shell-weight-checks.query.dto';
import { DataExportService } from './data-export.service';
import { ExportWarehouseReceiptItemsQueryDto } from './dto/export-warehouse-receipt-items.query.dto';
import { ExportWarehouseVerificationRecordsQueryDto } from './dto/export-warehouse-verification-records.query.dto';
import { ExportWarehouseTemperatureHumidityChecksQueryDto } from './dto/export-warehouse-temperature-humidity-checks.query.dto';
import { ExportDensityChecksQueryDto } from './dto/export-density-checks.query.dto';
import { ExportCylinderCalibrationsQueryDto } from './dto/export-cylinder-calibrations.query.dto';

@Controller('data-export')
@ApiTags('Data export')
@ApiHeader({
  name: 'x-data-export-api-key',
  required: true,
  description: 'API key dành riêng cho các tiến trình xuất dữ liệu',
})
@UseGuards(DataExportApiKeyGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class DataExportController {
  constructor(private readonly dataExportService: DataExportService) {}

  @Get('warehouse-receipt-items')
  @ApiOperation({
    summary: 'Xuất dữ liệu kiểm hàng nhập kho cho Google Sheets',
  })
  @ApiOkResponse({ description: 'Danh sách kiểm hàng nhập kho theo trang' })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportWarehouseReceiptItems(
    @Query() query: ExportWarehouseReceiptItemsQueryDto,
  ) {
    return this.dataExportService.exportWarehouseReceiptItems(query);
  }

  @Get('warehouse-verification-records')
  @ApiOperation({ summary: 'Xuất biên bản xác minh cho Google Sheets' })
  @ApiOkResponse({ description: 'Biên bản theo trang, kèm chi tiết lỗi' })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportWarehouseVerificationRecords(
    @Query() query: ExportWarehouseVerificationRecordsQueryDto,
  ) {
    return this.dataExportService.exportWarehouseVerificationRecords(query);
  }

  @Get('warehouse-temperature-humidity-checks')
  @ApiOperation({
    summary: 'Xuất kiểm tra nhiệt độ độ ẩm kho cho Google Sheets',
  })
  @ApiOkResponse({
    description: 'Danh sách kiểm tra nhiệt độ độ ẩm kho theo trang',
  })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportWarehouseTemperatureHumidityChecks(
    @Query() query: ExportWarehouseTemperatureHumidityChecksQueryDto,
  ) {
    return this.dataExportService.exportWarehouseTemperatureHumidityChecks(
      query,
    );
  }

  @Get('cylinder-calibrations')
  @ApiOperation({
    summary: 'Xuất dữ liệu hiệu chỉnh ống đong cho Google Sheets',
  })
  @ApiOkResponse({ description: 'Danh sách hiệu chỉnh ống đong theo trang' })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportCylinderCalibrations(
    @Query() query: ExportCylinderCalibrationsQueryDto,
  ) {
    return this.dataExportService.exportCylinderCalibrations(query);
  }

  @Get('density-checks')
  @ApiOperation({ summary: 'Xuất dữ liệu tỉ trọng cho Google Sheets' })
  @ApiOkResponse({ description: 'Danh sách kiểm tra tỉ trọng theo trang' })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportDensityChecks(@Query() query: ExportDensityChecksQueryDto) {
    return this.dataExportService.exportDensityChecks(query);
  }

  @Get('shell-weight-checks')
  @ApiOperation({
    summary: 'Xuất dữ liệu khối lượng vỏ cho Google Sheets',
  })
  @ApiOkResponse({ description: 'Danh sách khối lượng vỏ theo trang' })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportShellWeightChecks(@Query() query: ExportShellWeightChecksQueryDto) {
    return this.dataExportService.exportShellWeightChecks(query);
  }

  @Get('items')
  @ApiOperation({
    summary: 'Xuất dữ liệu thô của bảng items cho Google Sheets',
  })
  @ApiOkResponse({ description: 'Danh sách items theo trang' })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  @ApiServiceUnavailableResponse({
    description: 'DATA_EXPORT_API_KEY chưa được cấu hình',
  })
  exportItems(@Query() query: ExportItemsQueryDto) {
    return this.dataExportService.exportItems(query);
  }

  @Get('production-order-deviations')
  @ApiOperation({
    summary: 'Xuất danh sách sai lệch sản xuất cho Google Sheets',
  })
  @ApiOkResponse({ description: 'Danh sách sai lệch theo trang' })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportProductionOrderDeviations(
    @Query() query: ExportProductionOrderDeviationsQueryDto,
  ) {
    return this.dataExportService.exportProductionOrderDeviations(query);
  }

  @Get('finished-product-summaries')
  @ApiOperation({
    summary: 'Xuất dữ liệu tổng kết thành phẩm cho Google Sheets',
  })
  @ApiOkResponse({ description: 'Danh sách tổng kết thành phẩm theo trang' })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportFinishedProductSummaries(
    @Query() query: ExportFinishedProductSummariesQueryDto,
  ) {
    return this.dataExportService.exportFinishedProductSummaries(query);
  }

  @Get('post-secondary-packaging-summaries')
  @ApiOperation({
    summary: 'Xuất dữ liệu tổng kết sau đóng gói thứ cấp cho Google Sheets',
  })
  @ApiOkResponse({
    description: 'Danh sách tổng kết sau đóng gói thứ cấp theo trang',
  })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportPostSecondaryPackagingSummaries(
    @Query() query: ExportPostSecondaryPackagingSummariesQueryDto,
  ) {
    return this.dataExportService.exportPostSecondaryPackagingSummaries(query);
  }

  @Get('volume-checks')
  @ApiOperation({
    summary: 'Xuất dữ liệu kiểm tra thể tích cho Google Sheets',
  })
  @ApiOkResponse({ description: 'Danh sách kiểm tra thể tích theo trang' })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportVolumeChecks(@Query() query: ExportVolumeChecksQueryDto) {
    return this.dataExportService.exportVolumeChecks(query);
  }

  @Get('semi-finished-product-summaries')
  @ApiOperation({
    summary: 'Xuất dữ liệu tổng kết bán thành phẩm cho Google Sheets',
  })
  @ApiOkResponse({
    description: 'Danh sách tổng kết bán thành phẩm theo trang',
  })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportSemiFinishedProductSummaries(
    @Query() query: ExportSemiFinishedProductSummariesQueryDto,
  ) {
    return this.dataExportService.exportSemiFinishedProductSummaries(query);
  }

  @Get('semi-finished-weight-checks')
  @ApiOperation({
    summary: 'Xuất dữ liệu kiểm tra khối lượng tịnh và gross cho Google Sheets',
  })
  @ApiOkResponse({
    description: 'Danh sách kiểm tra khối lượng tịnh và gross theo trang',
  })
  @ApiUnauthorizedResponse({ description: 'API key không hợp lệ' })
  exportSemiFinishedWeightChecks(
    @Query() query: ExportSemiFinishedWeightChecksQueryDto,
  ) {
    return this.dataExportService.exportSemiFinishedWeightChecks(query);
  }
}
