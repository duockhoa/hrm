import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Request,
  UseGuards,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { WarehouseReceiptListQueryDto } from './dto/warehouse-receipt-list-query.dto';
import { jwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { WarehouseReceiptReadGuard } from 'src/access/warehouse-receipt-scope';
import { CreateWarehouseReceiptItemDto } from './dto/create-warehouse-receipt-item.dto';
import { UpdateWarehouseReceiptItemDto } from './dto/update-warehouse-receipt-item.dto';
import { WarehouseReceiptItemsService } from './warehouse-receipt-items.service';

@ApiTags('warehouse-receipt-items')
@UseGuards(jwtAuthGuard, WarehouseReceiptReadGuard)
@Controller('warehouse-receipt-items')
export class WarehouseReceiptItemsController {
  constructor(private readonly service: WarehouseReceiptItemsService) {}

  @Get()
  findAll(
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: WarehouseReceiptListQueryDto = {},
  ) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findById(@Param('id', ParseIntPipe) id: number) {
    return this.service.findDetailById(id);
  }

  @Post()
  create(
    @Body() dto: CreateWarehouseReceiptItemDto,
    @Request() req: { user: { id: number } },
  ) {
    return this.service.create(dto, req.user);
  }

  @Post(':id/sap-confirmation')
  confirmSap(
    @Param('id', ParseIntPipe) id: number,
    @Request() req: { user: { id: number | string } },
  ) {
    return this.service.confirmSap(id, Number(req.user.id));
  }

  @Post(':id/quarantine-label')
  createQuarantineLabel(
    @Param('id', ParseIntPipe) id: number,
    @Request() req: { user: { id: number | string } },
  ) {
    return this.service.createQuarantineLabel(id, Number(req.user.id));
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateWarehouseReceiptItemDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  delete(@Param('id', ParseIntPipe) id: number) {
    return this.service.delete(id);
  }
}
