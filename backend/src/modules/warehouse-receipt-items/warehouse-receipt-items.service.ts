import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import axios from 'axios';
import { isISO8601 } from 'class-validator';
import { PrismaService } from 'src/prisma.service';
import { WarehouseReceiptListQueryDto } from './dto/warehouse-receipt-list-query.dto';
import { warehouseReceiptFilters } from './warehouse-receipt-filters';
import { getPurchaseReceiptAllocationTotals } from './purchase-receipt-allocation-totals';
import {
  literalContains,
  recordPagination,
  recordSearchTerms,
  searchDocumentId,
  searchUserFields,
} from '../../common/utils/record-list-query';
import {
  CreateWarehouseReceiptItemDto,
  RECEIPT_COUNTING_METHODS,
} from './dto/create-warehouse-receipt-item.dto';
import { UpdateWarehouseReceiptItemDto } from './dto/update-warehouse-receipt-item.dto';
import { receiptAttachmentInclude } from './warehouse-receipt-attachments.service';
import { removeReceiptAttachments } from './receipt-attachment-files';

const receiptInclude = {
  samplingRequest: {
    select: { id: true, sent_at: true, google_doc_url: true },
  },
  sapConfirmation: {
    include: {
      confirmedBy: { select: { id: true, username: true, name: true } },
    },
  },
  item: { select: { item_code: true, item_name: true, unit: true } },
  supplier: { select: { card_code: true, card_name: true, tax_code: true } },
  manufacturer: {
    select: { manufacturer_code: true, manufacturer_name: true },
  },
  enteredBy: { select: { id: true, username: true, name: true } },
  attachments: { include: receiptAttachmentInclude, orderBy: { id: 'asc' } },
} satisfies Prisma.WarehouseReceiptItemsInclude;

const optionalTextLimits = {
  unit: 191,
  manufacturer_lot_number: 100,
  packaging_specification: 255,
  note: 65535,
} as const;
const allowedFields = new Set([
  'item_code',
  'quantity',
  'actual_quantity',
  'counting_method',
  'sensory_passed',
  'supplier_code',
  'manufacturer_code',
  'lot_number',
  'expiry_date',
  'received_at',
  ...Object.keys(optionalTextLimits),
]);

@Injectable()
export class WarehouseReceiptItemsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(options: WarehouseReceiptListQueryDto = {}) {
    const pagination = recordPagination(options);
    const where: Prisma.WarehouseReceiptItemsWhereInput = {
      ...(options.item_code?.trim()
        ? { item_code: options.item_code.trim() }
        : {}),
      AND: [
        ...warehouseReceiptFilters(options),
        ...recordSearchTerms(options.search).map((term) => {
          const contains = literalContains(term);
          const id = searchDocumentId(term);
          return {
            OR: [
              ...[
                'item_code',
                'unit',
                'lot_number',
                'manufacturer_lot_number',
                'packaging_specification',
                'supplier_code',
                'supplier_name',
                'manufacturer_code',
                'manufacturer_name',
                'note',
              ].map((field) => ({ [field]: contains })),
              { item: { is: { item_name: contains } } },
              { supplier: { is: { card_name: contains } } },
              { manufacturer: { is: { manufacturer_name: contains } } },
              { enteredBy: { is: searchUserFields(term) } },
              ...(id !== undefined ? [{ id }] : []),
              ...(/^\d+(?:[.,]\d+)?$/.test(term)
                ? [{ quantity: { equals: term.replace(',', '.') } }]
                : []),
            ],
          };
        }),
      ],
    };
    const data = await this.prisma.warehouseReceiptItems.findMany({
      where,
      ...pagination.args,
      include: receiptInclude,
      orderBy: [{ received_at: 'desc' }, { id: 'desc' }],
    });
    if (!pagination.enabled) return data;
    const [total, postedQuantities] = await Promise.all([
      this.prisma.warehouseReceiptItems.count({ where }),
      getPurchaseReceiptAllocationTotals(
        this.prisma,
        data.map(({ id }) => id),
        { postedOnly: true },
      ),
    ]);
    return {
      data: data.map((receipt) => ({
        ...receipt,
        sap_received_quantity:
          postedQuantities.get(receipt.id)?.toString() ?? '0',
      })),
      total,
      page: pagination.page,
      limit: pagination.limit,
    };
  }

  async findById(id: number) {
    this.validateId(id);
    const receipt = await this.prisma.warehouseReceiptItems.findUnique({
      where: { id },
      include: receiptInclude,
    });
    if (!receipt)
      throw new NotFoundException('Warehouse receipt item not found');
    return receipt;
  }

  async findDetailById(id: number) {
    this.validateId(id);
    const receipt = await this.prisma.warehouseReceiptItems.findUnique({
      where: { id },
      include: {
        ...receiptInclude,
        purchaseReceiptAllocations: {
          select: {
            quantity: true,
            selection: { select: { sap_state: true } },
          },
        },
      },
    });
    if (!receipt)
      throw new NotFoundException('Warehouse receipt item not found');
    const { purchaseReceiptAllocations, ...detail } = receipt;
    let allocatedQuantity = new Prisma.Decimal(0);
    let sapReceivedQuantity = new Prisma.Decimal(0);
    for (const allocation of purchaseReceiptAllocations) {
      allocatedQuantity = allocatedQuantity.plus(allocation.quantity);
      if (allocation.selection.sap_state === 'posted') {
        sapReceivedQuantity = sapReceivedQuantity.plus(allocation.quantity);
      }
    }
    return {
      ...detail,
      allocated_quantity: allocatedQuantity.toString(),
      sap_received_quantity: sapReceivedQuantity.toString(),
    };
  }

  async confirmSap(id: number, userId: number) {
    this.validateId(id);
    if (!Number.isSafeInteger(userId) || userId <= 0)
      throw new UnauthorizedException();
    const receipt = await this.prisma.warehouseReceiptItems.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!receipt)
      throw new NotFoundException('Warehouse receipt item not found');
    const user = await this.prisma.users.findFirst({
      where: { id: userId, deleted_at: null },
      select: { id: true },
    });
    if (!user) throw new UnauthorizedException();
    const where = { warehouse_receipt_item_id: id };
    const include = {
      confirmedBy: { select: { id: true, username: true, name: true } },
    };
    try {
      return await this.prisma.warehouseReceiptItemSapConfirmations.upsert({
        where,
        create: { warehouse_receipt_item_id: id, confirmed_by_id: userId },
        // A repeated click must preserve the original confirmer and timestamps.
        update: {},
        include,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return this.prisma.warehouseReceiptItemSapConfirmations.findUniqueOrThrow(
          { where, include },
        );
      }
      throw error;
    }
  }

  async createQuarantineLabel(id: number, userId: number) {
    if (!Number.isSafeInteger(userId) || userId <= 0)
      throw new UnauthorizedException();
    const apiUrl = process.env.WAREHOUSE_QUARANTINE_LABEL_API_URL?.trim();
    if (!apiUrl)
      throw new InternalServerErrorException(
        'WAREHOUSE_QUARANTINE_LABEL_API_URL is not configured',
      );
    const receipt = await this.findById(id);
    const user = await this.prisma.users.findFirst({
      where: { id: userId, deleted_at: null },
      select: { name: true },
    });
    if (!user) throw new UnauthorizedException();
    const userName = user.name?.trim();
    if (!userName)
      throw new BadRequestException(
        'Tài khoản chưa có họ tên để chọn sheet nhãn.',
      );

    const payload = {
      material_name: receipt.item?.item_name ?? '',
      batch_number: receipt.lot_number,
      material_code: receipt.item_code,
      expiry_date: receipt.expiry_date
        ? receipt.expiry_date
            .toISOString()
            .slice(0, 10)
            .split('-')
            .reverse()
            .join('/')
        : '',
      user_name: userName,
    };
    let result: { status?: string; message?: string };
    try {
      const response = await axios.post<{ status?: string; message?: string }>(
        apiUrl,
        payload,
        { timeout: 30000, headers: { 'Content-Type': 'application/json' } },
      );
      result = response.data;
    } catch {
      throw new BadGatewayException(
        'Không nhận được kết quả tạo nhãn. Vui lòng kiểm tra sheet trước khi thử lại.',
      );
    }
    if (result?.status !== 'success')
      throw new BadGatewayException(
        typeof result?.message === 'string'
          ? result.message
          : 'Apps Script trả về kết quả không hợp lệ.',
      );
    return { status: 'success', user_name: userName };
  }

  async create(
    dto: CreateWarehouseReceiptItemDto,
    user?: { id?: number | string | null },
  ) {
    this.validateBody(dto);
    const enteredById = Number(user?.id);
    if (!Number.isSafeInteger(enteredById) || enteredById <= 0) {
      throw new UnauthorizedException('Authenticated user not found');
    }
    const data = this.buildData(dto, true);
    const item = await this.ensureItemExists(data.item_code as string);
    if (dto.unit === undefined) data.unit = item.unit?.trim() || null;
    if (typeof data.supplier_code === 'string')
      await this.ensureSupplierExists(data.supplier_code);
    if (typeof data.manufacturer_code === 'string')
      await this.ensureManufacturerExists(data.manufacturer_code);
    const enteredBy = await this.prisma.users.findFirst({
      where: { id: enteredById, deleted_at: null },
      select: { id: true },
    });
    if (!enteredBy)
      throw new UnauthorizedException('Authenticated user not found');
    try {
      return await this.prisma.warehouseReceiptItems.create({
        data: {
          ...data,
          entered_by_id: enteredById,
        } as Prisma.WarehouseReceiptItemsUncheckedCreateInput,
        include: receiptInclude,
      });
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async update(id: number, dto: UpdateWarehouseReceiptItemDto) {
    this.validateBody(dto);
    const receipt = await this.findById(id);
    const data = this.buildData(dto, false);
    if (Object.keys(data).length === 0)
      throw new BadRequestException('No update data provided');
    if (data.item_code !== undefined) {
      const item = await this.ensureItemExists(data.item_code as string);
      if (dto.unit === undefined && data.item_code !== receipt.item_code) {
        data.unit = item.unit?.trim() || null;
      }
    }
    if (typeof data.supplier_code === 'string')
      await this.ensureSupplierExists(data.supplier_code);
    if (typeof data.manufacturer_code === 'string')
      await this.ensureManufacturerExists(data.manufacturer_code);
    try {
      if (
        data.lot_number !== undefined ||
        data.expiry_date !== undefined ||
        data.manufacturer_lot_number !== undefined ||
        data.actual_quantity !== undefined ||
        data.unit !== undefined ||
        data.item_code !== undefined
      ) {
        return await this.prisma.$transaction(
          async (tx) => {
            const [current] = await tx.$queryRaw<
              Array<{
                item_code: string;
                unit: string | null;
                lot_number: string;
                manufacturer_lot_number: string | null;
                expiry_date: Date | null;
              }>
            >`
            SELECT item_code, unit, lot_number, manufacturer_lot_number, expiry_date
            FROM warehouse_receipt_items WHERE id = ${id} FOR UPDATE
          `;
            if (!current)
              throw new NotFoundException('Warehouse receipt item not found');
            if (
              data.lot_number !== undefined ||
              data.expiry_date !== undefined ||
              data.manufacturer_lot_number !== undefined
            ) {
              const locked =
                await tx.purchaseGoodsReceiptDraftAllocations.findFirst({
                  where: {
                    receipt_id: id,
                    selection: { sap_state: { not: null } },
                  },
                  select: { doc_entry: true },
                });
              if (
                locked &&
                ((data.lot_number !== undefined &&
                  data.lot_number !== current.lot_number) ||
                  (data.manufacturer_lot_number !== undefined &&
                    data.manufacturer_lot_number !==
                      current.manufacturer_lot_number) ||
                  (data.expiry_date !== undefined &&
                    (data.expiry_date instanceof Date
                      ? data.expiry_date.getTime()
                      : undefined) !== current.expiry_date?.getTime()))
              )
                throw new ConflictException(
                  'Lô đang được ghi nhận hoặc đã nhập kho trên SAP.',
                );
            }
            const { _sum } =
              await tx.purchaseGoodsReceiptDraftAllocations.aggregate({
                where: { receipt_id: id },
                _sum: { quantity: true },
              });
            if (_sum.quantity?.gt(0)) {
              if (
                (data.item_code !== undefined &&
                  data.item_code !== current.item_code) ||
                (data.unit !== undefined && data.unit !== current.unit)
              ) {
                throw new ConflictException(
                  'Không thể đổi mã hàng hoặc đơn vị tính khi lô đã được phân bổ cho phiếu nhập kho hàng mua.',
                );
              }
              if (
                data.actual_quantity === null ||
                (data.actual_quantity instanceof Prisma.Decimal &&
                  data.actual_quantity.lt(_sum.quantity))
              ) {
                throw new ConflictException(
                  'Số lượng thực tế không thể thấp hơn số lượng đã phân bổ cho phiếu nhập kho hàng mua.',
                );
              }
            }
            return tx.warehouseReceiptItems.update({
              where: { id },
              data,
              include: receiptInclude,
            });
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
        );
      }
      return await this.prisma.warehouseReceiptItems.update({
        where: { id },
        data,
        include: receiptInclude,
      });
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async delete(id: number) {
    await this.findById(id);
    try {
      const deleted = await this.prisma.$transaction(async (tx) => {
        const receipts = await tx.$queryRaw<
          Array<{ id: number }>
        >`SELECT id FROM warehouse_receipt_items WHERE id = ${id} FOR UPDATE`;
        if (!receipts.length)
          throw new NotFoundException('Warehouse receipt item not found');
        return tx.warehouseReceiptItems.delete({
          where: { id },
          include: receiptInclude,
        });
      });
      await removeReceiptAttachments(
        deleted?.attachments?.map((attachment) => attachment.file_path) ?? [],
      );
      return deleted;
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  private buildData(dto: UpdateWarehouseReceiptItemDto, creating: boolean) {
    const data: Prisma.WarehouseReceiptItemsUncheckedUpdateInput = {};
    if (creating || dto.quantity !== undefined) {
      data.quantity = this.normalizeQuantity(dto.quantity);
    }
    if (dto.actual_quantity !== undefined) {
      data.actual_quantity =
        dto.actual_quantity === null || dto.actual_quantity === ''
          ? null
          : this.normalizeQuantity(
              dto.actual_quantity,
              'actual_quantity',
              true,
            );
    }
    if (dto.counting_method !== undefined) {
      if (dto.counting_method === null) {
        data.counting_method = null;
      } else {
        if (!RECEIPT_COUNTING_METHODS.includes(dto.counting_method))
          throw new BadRequestException('counting_method is invalid');
        data.counting_method = dto.counting_method;
      }
    }
    if (dto.sensory_passed !== undefined) {
      if (
        dto.sensory_passed !== null &&
        typeof dto.sensory_passed !== 'boolean'
      )
        throw new BadRequestException(
          'sensory_passed must be a boolean or null',
        );
      data.sensory_passed = dto.sensory_passed;
    }
    if (creating || dto.item_code !== undefined) {
      data.item_code = this.requiredText(dto.item_code, 'item_code', 191);
    }
    if (creating || dto.lot_number !== undefined) {
      data.lot_number = this.requiredText(dto.lot_number, 'lot_number', 100);
    }
    if (creating || dto.supplier_code !== undefined) {
      data.supplier_code = this.requiredText(
        dto.supplier_code,
        'supplier_code',
        191,
      );
      // Explicit supplier selection replaces the legacy free-text name.
      data.supplier_name = null;
    }
    if (dto.manufacturer_code !== undefined) {
      data.manufacturer_code =
        dto.manufacturer_code === null || dto.manufacturer_code === ''
          ? null
          : this.requiredText(dto.manufacturer_code, 'manufacturer_code', 100);
      data.manufacturer_name = null;
    }
    for (const [field, limit] of Object.entries(optionalTextLimits)) {
      const key = field as keyof typeof optionalTextLimits;
      const value = dto[key];
      if (value === undefined) continue;
      if (value === null) {
        data[key] = null;
      } else {
        if (typeof value !== 'string')
          throw new BadRequestException(`${field} must be a string`);
        const normalized = value.trim();
        const length =
          field === 'note'
            ? Buffer.byteLength(normalized, 'utf8')
            : [...normalized].length;
        if (length > limit)
          throw new BadRequestException(
            `${field} exceeds maximum length ${limit}`,
          );
        data[key] = normalized || null;
      }
    }
    if (dto.expiry_date !== undefined) {
      const value = dto.expiry_date;
      if (value === null) {
        data.expiry_date = null;
      } else {
        if (
          typeof value !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
          !isISO8601(value, { strict: true }) ||
          Number(value.slice(0, 4)) < 1000
        ) {
          throw new BadRequestException(
            'expiry_date must be a valid date in YYYY-MM-DD format',
          );
        }
        data.expiry_date = new Date(`${value}T00:00:00.000Z`);
      }
    }
    if (dto.received_at !== undefined) {
      const value = dto.received_at;
      if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
          value,
        ) ||
        !isISO8601(value, { strict: true }) ||
        Number(value.slice(0, 4)) < 1000 ||
        !Number.isFinite(Date.parse(value))
      ) {
        throw new BadRequestException(
          'received_at must be a valid ISO datetime with timezone',
        );
      }
      data.received_at = new Date(value);
    }
    return data;
  }

  private normalizeQuantity(
    value: unknown,
    field = 'quantity',
    allowZero = false,
  ) {
    if (
      value === undefined ||
      value === null ||
      (typeof value === 'string' && !value.trim())
    ) {
      throw new BadRequestException(`${field} is required`);
    }
    if (typeof value !== 'number' && typeof value !== 'string') {
      throw new BadRequestException(
        `${field} must be a ${allowZero ? 'non-negative' : 'positive'} decimal with at most 3 decimal places`,
      );
    }
    const text = String(value).trim();
    if (!/^\d+(?:\.\d{1,3})?$/.test(text)) {
      throw new BadRequestException(
        `${field} must be a ${allowZero ? 'non-negative' : 'positive'} decimal with at most 3 decimal places`,
      );
    }
    const quantity = new Prisma.Decimal(text);
    if (
      (allowZero ? quantity.lt(0) : quantity.lte(0)) ||
      quantity.gt('999999999.999')
    ) {
      throw new BadRequestException(
        `${field} must be ${allowZero ? 'at least' : 'greater than'} 0 and at most 999999999.999`,
      );
    }
    return quantity;
  }

  private validateBody(dto: unknown) {
    if (!dto || typeof dto !== 'object' || Array.isArray(dto))
      throw new BadRequestException('Request body must be an object');
    for (const field of Object.keys(dto)) {
      if (!allowedFields.has(field))
        throw new BadRequestException(`Unknown field: ${field}`);
    }
  }

  private validateId(id: number) {
    if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647)
      throw new BadRequestException('id must be a positive integer');
  }

  private requiredText(value: unknown, field: string, limit: number) {
    if (typeof value !== 'string' || !value.trim())
      throw new BadRequestException(`${field} is required`);
    const normalized = value.trim();
    if ([...normalized].length > limit)
      throw new BadRequestException(`${field} exceeds maximum length ${limit}`);
    return normalized;
  }

  private async ensureItemExists(item_code: string) {
    const item = await this.prisma.items.findFirst({
      where: { item_code, deleted_at: null },
      select: { item_code: true, unit: true },
    });
    if (!item)
      throw new BadRequestException('Item does not exist or has been deleted');
    return item;
  }

  private handleWriteError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025')
        throw new NotFoundException('Warehouse receipt item not found');
      if (error.code === 'P2003')
        throw new ConflictException(
          'Related item, supplier, manufacturer or user no longer exists, or this receipt is in use',
        );
    }
    throw error;
  }

  private async ensureSupplierExists(card_code: string) {
    const supplier = await this.prisma.businessPartners.findUnique({
      where: { card_code },
      select: { card_type: true },
    });
    if (!supplier || supplier.card_type !== 'cSupplier')
      throw new BadRequestException(
        'Supplier does not exist or is not a supplier',
      );
  }

  private async ensureManufacturerExists(manufacturer_code: string) {
    const manufacturer = await this.prisma.manufacturers.findUnique({
      where: { manufacturer_code },
      select: { manufacturer_code: true },
    });
    if (!manufacturer)
      throw new BadRequestException('Manufacturer does not exist');
  }
}
