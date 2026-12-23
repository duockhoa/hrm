import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isAxiosError } from 'axios';
import { PrismaService } from 'src/prisma.service';
import { getPurchaseReceiptAllocationTotals } from './purchase-receipt-allocation-totals';
import { PURCHASE_WAREHOUSES } from './purchase-warehouses';
import { RecordListQueryDto } from '../../common/dto/record-list-query.dto';
import {
  literalContains,
  recordPagination,
  recordSearchTerms,
} from '../../common/utils/record-list-query';
import { SapB1ServiceLayerClient } from '../sap-b1-connector/sap-b1-service-layer.client';
import type {
  PurchaseGoodsReceiptSelectionItemDto,
  SavePurchaseGoodsReceiptDraftSelectionDto,
} from './dto/save-purchase-goods-receipt-draft-selection.dto';

type Draft = NonNullable<
  Awaited<ReturnType<SapB1ServiceLayerClient['getPurchaseGoodsReceiptDraft']>>
>;

const receiptSelect = {
  id: true,
  item_code: true,
  item: { select: { item_name: true, unit: true } },
  actual_quantity: true,
  unit: true,
  lot_number: true,
  manufacturer_lot_number: true,
  supplier_code: true,
  supplier_name: true,
  supplier: { select: { card_name: true } },
  expiry_date: true,
  received_at: true,
  note: true,
} satisfies Prisma.WarehouseReceiptItemsSelect;

type Receipt = Prisma.WarehouseReceiptItemsGetPayload<{
  select: typeof receiptSelect;
}>;

function toReceiptItem(receipt: Receipt) {
  return {
    receiptId: receipt.id,
    itemCode: receipt.item_code,
    description: receipt.item.item_name,
    quantity: receipt.actual_quantity?.toNumber() ?? null,
    unit: receipt.unit || receipt.item.unit,
    lotNumber: receipt.lot_number,
    manufacturerLot: receipt.manufacturer_lot_number,
    supplierCode: receipt.supplier_code,
    supplierName: receipt.supplier?.card_name || receipt.supplier_name,
    expiryDate: receipt.expiry_date,
    receivedAt: receipt.received_at,
    note: receipt.note,
  };
}

export function unitKey(unit: string | null) {
  const key = unit
    ?.trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (key === 'gam' || key === 'gram') return 'g';
  if (key === 'kilogram') return 'kg';
  return key;
}

function matchesDraftLine(draft: Draft, receipt: Receipt, lineNumber: number) {
  return draft.lines.some(
    (line) =>
      line.lineNumber === lineNumber &&
      line.itemCode?.trim().toUpperCase() === receipt.item_code.toUpperCase(),
  );
}

@Injectable()
export class PurchaseGoodsReceiptsService {
  constructor(
    private readonly sap: SapB1ServiceLayerClient,
    private readonly prisma: PrismaService,
  ) {}

  async list(itemCode?: string) {
    try {
      const drafts = await this.sap.getPurchaseGoodsReceiptDrafts(itemCode);
      const active =
        await this.prisma.purchaseGoodsReceiptDraftSelections.findMany({
          where: {
            OR: [
              { sap_state: { in: ['patching', 'posting'] } },
              {
                sap_state: 'posted',
                doc_entry: { in: drafts.map((d) => d.docEntry) },
              },
            ],
          },
          select: { doc_entry: true, sap_state: true, sap_snapshot: true },
        });
      const locked = new Set(active.map((row) => row.doc_entry));
      return [
        ...active.flatMap((row) => {
          if (row.sap_state === 'posted') return [];
          const draft = row.sap_snapshot as unknown as Draft;
          if (
            itemCode &&
            !draft.lines.some(
              (line) => line.itemCode?.trim().toUpperCase() === itemCode,
            )
          )
            return [];
          return [
            {
              docEntry: draft.docEntry,
              docNum: draft.docNum,
              supplierCode: draft.supplierCode,
              supplierName: draft.supplierName,
              purchaseRequestCode: draft.purchaseRequestCode,
              lines: draft.lines.map(
                ({ lineNumber, itemCode, description, quantity }) => ({
                  lineNumber,
                  itemCode,
                  description,
                  quantity,
                }),
              ),
              sapState: row.sap_state,
            },
          ];
        }),
        ...drafts.filter((draft) => !locked.has(draft.docEntry)),
      ];
    } catch {
      throw new BadGatewayException(
        'Không thể tải danh sách phiếu nháp từ SAP.',
      );
    }
  }

  async detail(docEntry: number) {
    this.validateEntry(docEntry);
    const selection =
      await this.prisma.purchaseGoodsReceiptDraftSelections.findUnique({
        where: { doc_entry: docEntry },
      });
    if (selection?.sap_state && selection.sap_snapshot) {
      return {
        ...(selection.sap_snapshot as unknown as Draft),
        sapState: selection.sap_state,
        sapDocEntry: selection.sap_doc_entry,
        sapDocNum: selection.sap_doc_num,
      };
    }
    const draft = await this.readDraft(docEntry);
    return {
      ...(await this.withSelection(draft, this.prisma, false)),
      warehouseOptions: PURCHASE_WAREHOUSES,
    };
  }

  async withSelection(
    draft: Draft,
    db: Prisma.TransactionClient = this.prisma,
    requireComplete = true,
  ) {
    const docEntry = draft.docEntry;
    const selection = await db.purchaseGoodsReceiptDraftSelections.findUnique({
      where: { doc_entry: docEntry },
      include: {
        allocations: {
          orderBy: [{ line_number: 'asc' }, { receipt_id: 'asc' }],
        },
      },
    });
    const saved = selection?.items;
    const legacyItems = Array.isArray(saved)
      ? saved.flatMap((item) =>
          item &&
          typeof item === 'object' &&
          !Array.isArray(item) &&
          typeof item.receiptId === 'number' &&
          typeof item.lineNumber === 'number'
            ? [{ receiptId: item.receiptId, lineNumber: item.lineNumber }]
            : [],
        )
      : [];
    const allocations = selection?.allocations ?? [];
    const quantities = new Map(
      allocations.map((row) => [
        `${row.line_number}:${row.receipt_id}`,
        row.quantity.toNumber(),
      ]),
    );
    const items = allocations.length
      ? allocations.map((row) => ({
          receiptId: row.receipt_id,
          lineNumber: row.line_number,
        }))
      : legacyItems;
    const linked = this.linkReceipts(
      draft,
      items,
      await this.findSelectedReceipts(draft, items, db),
    );
    if (requireComplete && linked.length !== items.length)
      throw new ConflictException(
        'Có lô đã phân bổ không còn khớp với phiếu SAP. Hãy chọn hàng lại.',
      );
    return {
      ...draft,
      receiptSelection: {
        revision: selection?.revision ?? 0,
        items: linked.map((item) => ({
          ...item,
          allocatedQuantity:
            quantities.get(`${item.lineNumber}:${item.receiptId}`) ?? null,
        })),
      },
    };
  }

  async listReceiptItems(docEntry: number, query: RecordListQueryDto) {
    const draft = await this.readDraft(docEntry);
    this.ensureOpen(draft);
    const { page, limit, args } = recordPagination({ page: 1, ...query });
    const where: Prisma.WarehouseReceiptItemsWhereInput = {
      ...this.receiptScope(draft),
      AND: [
        ...(query.item_code ? [{ item_code: query.item_code }] : []),
        ...recordSearchTerms(query.search).map((term) => {
          const contains = literalContains(term);
          return {
            OR: [
              { item_code: contains },
              { lot_number: contains },
              { manufacturer_lot_number: contains },
              { item: { is: { item_name: contains } } },
              { supplier_code: contains },
              { supplier_name: contains },
              { supplier: { is: { card_name: contains } } },
            ],
          };
        }),
      ],
    };
    const [receipts, total] = await Promise.all([
      this.prisma.warehouseReceiptItems.findMany({
        where,
        ...args,
        select: receiptSelect,
        orderBy: [{ received_at: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.warehouseReceiptItems.count({ where }),
    ]);
    const used = await this.getUsedAmounts(
      this.prisma,
      receipts.map(({ id }) => id),
    );
    return {
      data: receipts.map((receipt) => ({
        id: receipt.id,
        ...toReceiptItem(receipt),
        remainingQuantity:
          receipt.actual_quantity === null
            ? null
            : Prisma.Decimal.max(
                0,
                receipt.actual_quantity.minus(used.get(receipt.id) ?? 0),
              ).toNumber(),
      })),
      total,
      page,
      limit,
    };
  }

  async saveReceiptItems(
    docEntry: number,
    dto: SavePurchaseGoodsReceiptDraftSelectionDto,
  ) {
    const draft = await this.readDraft(docEntry);
    this.ensureOpen(draft);
    const target = dto.targetLineNumber;
    if (
      target !== undefined &&
      (!draft.lines.some((line) => line.lineNumber === target) ||
        dto.items.some((item) => item.lineNumber !== target))
    )
      throw new BadRequestException('Dòng phân bổ không khớp với phiếu nháp.');
    const revision = dto.revision + 1;
    return this.prisma.$transaction(
      async (tx) => {
        const data = { revision, items: [] };
        const result =
          dto.revision === 0
            ? await tx.purchaseGoodsReceiptDraftSelections.createMany({
                data: { doc_entry: docEntry, ...data },
                skipDuplicates: true,
              })
            : await tx.purchaseGoodsReceiptDraftSelections.updateMany({
                where: {
                  doc_entry: docEntry,
                  revision: dto.revision,
                  sap_state: null,
                },
                data,
              });
        if (!result.count)
          throw new ConflictException(
            'Phiếu đã được cập nhật. Hãy tải lại lựa chọn trước khi lưu.',
          );

        const previous = await tx.purchaseGoodsReceiptDraftAllocations.findMany(
          {
            where: { doc_entry: docEntry },
            select: { receipt_id: true, line_number: true, quantity: true },
          },
        );
        const selectedIds = [
          ...new Set(dto.items.map(({ receiptId }) => receiptId)),
        ];
        const affected = [
          ...new Set([
            ...selectedIds,
            ...previous.map(({ receipt_id }) => receipt_id),
          ]),
        ].sort((a, b) => a - b);
        if (affected.length) {
          // Serialize allocations against the same inspected lot across drafts.
          await tx.$queryRaw`SELECT id FROM warehouse_receipt_items WHERE id IN (${Prisma.join(affected)}) ORDER BY id FOR UPDATE`;
        }
        const receipts = await this.findSelectedReceipts(draft, dto.items, tx);
        const links = this.linkReceipts(draft, dto.items, receipts);
        if (links.length !== dto.items.length)
          throw new BadRequestException(
            'Có hàng đã chọn không còn khớp với dòng hàng của phiếu.',
          );
        const used = await this.getUsedAmounts(tx, selectedIds, docEntry);
        // A single-line edit can reclaim only that line's existing reservations.
        if (target !== undefined) {
          for (const row of previous) {
            if (row.line_number !== target)
              used.set(
                row.receipt_id,
                row.quantity.plus(used.get(row.receipt_id) ?? 0),
              );
          }
        }
        const remainingByLine = new Map(
          draft.lines.map((line) => [
            line.lineNumber,
            new Prisma.Decimal(line.quantity ?? 0),
          ]),
        );
        const actualByReceipt = new Map<number, Prisma.Decimal | null>(
          receipts.map(
            (receipt) => [receipt.id, receipt.actual_quantity] as const,
          ),
        );
        const lineUnits = new Map(
          draft.lines.map((line) => [line.lineNumber, unitKey(line.unit)]),
        );
        const previousByLine = new Map(
          previous.map(
            (row) => [`${row.line_number}:${row.receipt_id}`, row] as const,
          ),
        );
        const availableByReceipt = new Map<number, Prisma.Decimal>();
        const candidates = links.map((link) => {
          const draftUnit = lineUnits.get(link.lineNumber);
          const receiptUnit = unitKey(link.unit);
          if (!receiptUnit || !draftUnit || receiptUnit !== draftUnit) {
            throw new BadRequestException(
              `Đơn vị tính của lô ${link.lotNumber} không khớp với dòng ${link.lineNumber + 1} trên phiếu.`,
            );
          }
          const actual = actualByReceipt.get(link.receiptId);
          const available = (actual ?? new Prisma.Decimal(0)).minus(
            used.get(link.receiptId) ?? 0,
          );
          if (available.lte(0))
            throw new ConflictException(
              `Lô ${link.lotNumber} không còn số lượng thực tế để phân bổ.`,
            );
          availableByReceipt.set(link.receiptId, available);
          return { link, quantity: new Prisma.Decimal(0) };
        });

        // Keep the existing shares before distributing any additional quantity.
        for (const candidate of candidates) {
          const { link } = candidate;
          const available = availableByReceipt.get(link.receiptId)!;
          const own = previousByLine.get(
            `${link.lineNumber}:${link.receiptId}`,
          );
          if (!own) continue;
          const demand =
            remainingByLine.get(link.lineNumber) ?? new Prisma.Decimal(0);
          const held = Prisma.Decimal.min(
            own.quantity,
            available,
            Prisma.Decimal.max(0, demand),
          ).toDecimalPlaces(3, Prisma.Decimal.ROUND_DOWN);
          candidate.quantity = held;
          availableByReceipt.set(link.receiptId, available.minus(held));
          remainingByLine.set(link.lineNumber, demand.minus(held));
        }

        const allocations = candidates.map(({ link, quantity }) => {
          const available = availableByReceipt.get(link.receiptId)!;
          const demand =
            remainingByLine.get(link.lineNumber) ?? new Prisma.Decimal(0);
          const additional = Prisma.Decimal.min(
            available,
            Prisma.Decimal.max(0, demand),
          ).toDecimalPlaces(3, Prisma.Decimal.ROUND_DOWN);
          const total = quantity.plus(additional);
          if (total.lte(0) && demand.gt(0))
            throw new ConflictException(
              `Lô ${link.lotNumber} đã hết số lượng có thể phân bổ.`,
            );
          if (total.lte(0))
            throw new BadRequestException(
              `Dòng ${link.lineNumber + 1} đã đủ số lượng. Hãy bỏ chọn lô ${link.lotNumber}.`,
            );
          remainingByLine.set(link.lineNumber, demand.minus(additional));
          availableByReceipt.set(link.receiptId, available.minus(additional));
          return { ...link, allocatedQuantity: total.toNumber() };
        });

        await tx.purchaseGoodsReceiptDraftAllocations.deleteMany({
          where: {
            doc_entry: docEntry,
            ...(target !== undefined && { line_number: target }),
          },
        });
        if (allocations.length) {
          await tx.purchaseGoodsReceiptDraftAllocations.createMany({
            data: allocations.map((item) => ({
              doc_entry: docEntry,
              receipt_id: item.receiptId,
              line_number: item.lineNumber,
              quantity: item.allocatedQuantity,
            })),
          });
        }
        if (target !== undefined)
          return (await this.withSelection(draft, tx, false)).receiptSelection;
        return { revision, items: allocations };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  private validateEntry(docEntry: number) {
    if (
      !Number.isSafeInteger(docEntry) ||
      docEntry <= 0 ||
      docEntry > 2147483647
    ) {
      throw new BadRequestException('DocEntry không hợp lệ.');
    }
  }

  private async readDraft(docEntry: number) {
    this.validateEntry(docEntry);
    const draft = await this.sap
      .getPurchaseGoodsReceiptDraft(docEntry)
      .catch((error: unknown) => {
        if (isAxiosError(error) && error.response?.status === 404) return null;
        throw new BadGatewayException(
          'Không thể tải chi tiết phiếu nháp từ SAP.',
        );
      });
    if (!draft)
      throw new NotFoundException('Không tìm thấy phiếu nhập kho nháp.');
    return draft;
  }

  private ensureOpen(draft: Draft) {
    if (draft.documentStatus !== 'bost_Open') {
      throw new ConflictException('Phiếu nháp đã đóng.');
    }
  }

  private receiptScope(draft: Draft): Prisma.WarehouseReceiptItemsWhereInput {
    return {
      item_code: {
        in: [
          ...new Set(
            draft.lines.flatMap(({ itemCode }) => itemCode?.trim() || []),
          ),
        ],
      },
    };
  }

  private findSelectedReceipts(
    draft: Draft,
    items: PurchaseGoodsReceiptSelectionItemDto[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Receipt[]> {
    if (!items.length) return Promise.resolve([]);
    return db.warehouseReceiptItems.findMany({
      where: {
        ...this.receiptScope(draft),
        id: { in: items.map(({ receiptId }) => receiptId) },
      },
      select: receiptSelect,
    });
  }

  async getUsedAmounts(
    db: Prisma.TransactionClient,
    receiptIds: number[],
    exceptDocEntry?: number,
  ) {
    return getPurchaseReceiptAllocationTotals(db, receiptIds, {
      exceptDocEntry,
    });
  }

  private linkReceipts(
    draft: Draft,
    items: PurchaseGoodsReceiptSelectionItemDto[],
    receipts: Receipt[],
  ) {
    const byId = new Map(receipts.map((receipt) => [receipt.id, receipt]));
    return items.flatMap(({ receiptId, lineNumber }) => {
      const receipt = byId.get(receiptId);
      return receipt && matchesDraftLine(draft, receipt, lineNumber)
        ? [{ lineNumber, ...toReceiptItem(receipt) }]
        : [];
    });
  }
}
