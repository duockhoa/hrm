import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Put,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { WAREHOUSE_RECEIPT_PERMISSIONS } from 'src/access/warehouse-receipt-scope';
import { Permissions } from 'src/decorators/permissions.decorator';
import { jwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { PermissionsGuard } from 'src/guards/permissions.guard';
import { RecordListQueryDto } from '../../common/dto/record-list-query.dto';
import { SavePurchaseGoodsReceiptDraftSelectionDto } from './dto/save-purchase-goods-receipt-draft-selection.dto';
import { PurchaseGoodsReceiptsService } from './purchase-goods-receipts.service';

const validation = new ValidationPipe({ transform: true, whitelist: true });

@ApiTags('purchase-goods-receipts')
@UseGuards(jwtAuthGuard, PermissionsGuard)
@Permissions(WAREHOUSE_RECEIPT_PERMISSIONS.READ_ALL)
@Controller('purchase-goods-receipts/drafts')
export class PurchaseGoodsReceiptsController {
  constructor(private readonly service: PurchaseGoodsReceiptsService) {}

  @Get()
  list(@Query('itemCode') itemCode?: string) {
    if (
      itemCode !== undefined &&
      (typeof itemCode !== 'string' || !itemCode.trim())
    )
      throw new BadRequestException('Mã hàng không hợp lệ.');
    return this.service.list(itemCode?.trim().toUpperCase());
  }

  @Get(':docEntry')
  detail(@Param('docEntry', ParseIntPipe) docEntry: number) {
    return this.service.detail(docEntry);
  }

  @Get(':docEntry/receipt-items')
  listReceiptItems(
    @Param('docEntry', ParseIntPipe) docEntry: number,
    @Query(validation) query: RecordListQueryDto,
  ) {
    return this.service.listReceiptItems(docEntry, query);
  }

  @Put(':docEntry/receipt-selection')
  saveReceiptItems(
    @Param('docEntry', ParseIntPipe) docEntry: number,
    @Body(validation) dto: SavePurchaseGoodsReceiptDraftSelectionDto,
  ) {
    return this.service.saveReceiptItems(docEntry, dto);
  }
}
