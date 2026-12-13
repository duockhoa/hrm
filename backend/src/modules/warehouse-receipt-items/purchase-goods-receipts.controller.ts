import {
  BadGatewayException,
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { isAxiosError } from 'axios';
import { WAREHOUSE_RECEIPT_PERMISSIONS } from 'src/access/warehouse-receipt-scope';
import { Permissions } from 'src/decorators/permissions.decorator';
import { jwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { PermissionsGuard } from 'src/guards/permissions.guard';
import { SapB1ServiceLayerClient } from '../sap-b1-connector/sap-b1-service-layer.client';

@ApiTags('purchase-goods-receipts')
@UseGuards(jwtAuthGuard, PermissionsGuard)
@Permissions(WAREHOUSE_RECEIPT_PERMISSIONS.READ_ALL)
@Controller('purchase-goods-receipts/drafts')
export class PurchaseGoodsReceiptsController {
  constructor(private readonly sap: SapB1ServiceLayerClient) {}

  @Get()
  async list() {
    try {
      return await this.sap.getPurchaseGoodsReceiptDrafts();
    } catch {
      throw new BadGatewayException(
        'Không thể tải danh sách phiếu nháp từ SAP.',
      );
    }
  }

  @Get(':docEntry')
  async detail(@Param('docEntry', ParseIntPipe) docEntry: number) {
    if (
      !Number.isSafeInteger(docEntry) ||
      docEntry <= 0 ||
      docEntry > 2147483647
    ) {
      throw new BadRequestException('DocEntry không hợp lệ.');
    }

    try {
      const draft = await this.sap.getPurchaseGoodsReceiptDraft(docEntry);
      if (!draft)
        throw new NotFoundException('Không tìm thấy phiếu nhập kho nháp.');
      return draft;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        (isAxiosError(error) && error.response?.status === 404)
      ) {
        throw new NotFoundException('Không tìm thấy phiếu nhập kho nháp.');
      }
      throw new BadGatewayException(
        'Không thể tải chi tiết phiếu nháp từ SAP.',
      );
    }
  }
}
