import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from 'src/prisma.service';
import type { SapB1ServiceLayerClient } from '../sap-b1-connector/sap-b1-service-layer.client';
import { PurchaseGoodsReceiptsService } from './purchase-goods-receipts.service';

describe(PurchaseGoodsReceiptsService.name, () => {
  const draft = {
    docEntry: 12677,
    supplierCode: 'NCC-01',
    documentStatus: 'bost_Open',
    lines: [
      { lineNumber: 0, itemCode: 'NL01', unit: 'kg', quantity: 50 },
      { lineNumber: 1, itemCode: 'NL01', unit: 'kg', quantity: 60 },
      { lineNumber: 2, itemCode: 'NL02', unit: 'kg', quantity: 30 },
    ],
  };
  const receipt = {
    id: 7,
    item_code: 'NL01',
    item: { item_name: 'Hàng đã kiểm', unit: 'kg' },
    actual_quantity: new Prisma.Decimal(100),
    unit: null,
    lot_number: 'NK-01',
    supplier_code: 'NCC-02',
    supplier: { card_name: 'Nhà cung cấp 2' },
  };
  const items = [{ receiptId: 7, lineNumber: 1 }];
  const sap = { getPurchaseGoodsReceiptDraft: jest.fn() };
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    purchaseGoodsReceiptDraftAllocations: {
      findMany: jest.fn(),
      groupBy: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    purchaseGoodsReceiptDraftSelections: {
      findUnique: jest.fn(),
      createMany: jest.fn(),
      updateMany: jest.fn(),
    },
    warehouseReceiptItems: { findMany: jest.fn(), count: jest.fn() },
  };
  const selections = prisma.purchaseGoodsReceiptDraftSelections;
  const allocations = prisma.purchaseGoodsReceiptDraftAllocations;
  const service = new PurchaseGoodsReceiptsService(
    sap as unknown as SapB1ServiceLayerClient,
    prisma as unknown as PrismaService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    sap.getPurchaseGoodsReceiptDraft.mockResolvedValue(draft);
    prisma.warehouseReceiptItems.findMany.mockResolvedValue([receipt]);
    selections.createMany.mockResolvedValue({ count: 1 });
    allocations.findMany.mockResolvedValue([]);
    allocations.groupBy.mockResolvedValue([]);
  });

  it('searches item codes on the draft and returns the recorded supplier for comparison', async () => {
    prisma.warehouseReceiptItems.count.mockResolvedValue(1);
    allocations.groupBy.mockResolvedValue([
      { receipt_id: 7, _sum: { quantity: new Prisma.Decimal(60) } },
    ]);
    await expect(
      service.listReceiptItems(draft.docEntry, {
        search: 'NK',
        page: 1,
        limit: 30,
      }),
    ).resolves.toMatchObject({
      data: [
        {
          id: 7,
          receiptId: 7,
          quantity: 100,
          remainingQuantity: 40,
          supplierCode: 'NCC-02',
        },
      ],
      total: 1,
      page: 1,
      limit: 30,
    });
    expect(
      prisma.warehouseReceiptItems.findMany.mock.calls[0][0],
    ).toMatchObject({
      where: {
        item_code: { in: ['NL01', 'NL02'] },
      },
      take: 30,
    });
  });

  it('stores the exact chosen SAP line and reopens it with the inspected lot and actual quantity', async () => {
    selections.createMany.mockResolvedValue({ count: 1 });
    await expect(
      service.saveReceiptItems(draft.docEntry, { revision: 0, items }),
    ).resolves.toMatchObject({
      revision: 1,
      items: [
        {
          lineNumber: 1,
          receiptId: 7,
          lotNumber: 'NK-01',
          quantity: 100,
          allocatedQuantity: 60,
          unit: 'kg',
        },
      ],
    });
    expect(selections.createMany).toHaveBeenCalledWith({
      data: { doc_entry: draft.docEntry, revision: 1, items: [] },
      skipDuplicates: true,
    });
    expect(allocations.createMany).toHaveBeenCalledWith({
      data: [
        {
          doc_entry: draft.docEntry,
          receipt_id: 7,
          line_number: 1,
          quantity: 60,
        },
      ],
    });
    selections.findUnique.mockResolvedValue({
      revision: 1,
      items: [],
      allocations: [
        { receipt_id: 7, line_number: 1, quantity: new Prisma.Decimal(60) },
      ],
    });
    await expect(service.detail(draft.docEntry)).resolves.toMatchObject({
      receiptSelection: {
        revision: 1,
        items: [
          {
            lineNumber: 1,
            receiptId: 7,
            lotNumber: 'NK-01',
            allocatedQuantity: 60,
          },
        ],
      },
    });
  });

  it('shares one inspected receipt across duplicate lines without spending the same stock twice', async () => {
    const result = await service.saveReceiptItems(draft.docEntry, {
      revision: 0,
      items: [...items, { receiptId: 7, lineNumber: 0 }],
    });
    expect(result.items).toMatchObject([
      { receiptId: 7, lineNumber: 1, allocatedQuantity: 60 },
      { receiptId: 7, lineNumber: 0, allocatedQuantity: 40 },
    ]);
  });

  it('only writes the selected line and accounts for other lines and drafts when reusing a receipt', async () => {
    selections.updateMany.mockResolvedValue({ count: 1 });
    const existing = {
      receipt_id: 7,
      line_number: 1,
      quantity: new Prisma.Decimal(60),
    };
    allocations.findMany.mockResolvedValue([existing]);
    allocations.groupBy.mockResolvedValue([
      { receipt_id: 7, _sum: { quantity: new Prisma.Decimal(15) } },
    ]);
    selections.findUnique.mockResolvedValue({
      revision: 2,
      allocations: [
        { receipt_id: 7, line_number: 0, quantity: new Prisma.Decimal(25) },
        existing,
      ],
    });
    const result = await service.saveReceiptItems(draft.docEntry, {
      revision: 1,
      targetLineNumber: 0,
      items: [{ receiptId: 7, lineNumber: 0 }],
    });
    expect(allocations.deleteMany).toHaveBeenCalledWith({
      where: { doc_entry: draft.docEntry, line_number: 0 },
    });
    expect(allocations.createMany).toHaveBeenCalledWith({
      data: [
        {
          doc_entry: draft.docEntry,
          receipt_id: 7,
          line_number: 0,
          quantity: 25,
        },
      ],
    });
    expect(result.items).toMatchObject([
      { lineNumber: 0, allocatedQuantity: 25 },
      { lineNumber: 1, allocatedQuantity: 60 },
    ]);
  });

  it('clears only the selected line and keeps the other share', async () => {
    selections.updateMany.mockResolvedValue({ count: 1 });
    const existing = {
      receipt_id: 7,
      line_number: 1,
      quantity: new Prisma.Decimal(60),
    };
    allocations.findMany.mockResolvedValue([
      existing,
      { ...existing, line_number: 0, quantity: new Prisma.Decimal(40) },
    ]);
    selections.findUnique.mockResolvedValue({
      revision: 3,
      allocations: [existing],
    });
    const result = await service.saveReceiptItems(draft.docEntry, {
      revision: 2,
      targetLineNumber: 0,
      items: [],
    });
    expect(allocations.deleteMany).toHaveBeenCalledWith({
      where: { doc_entry: draft.docEntry, line_number: 0 },
    });
    expect(result.items).toMatchObject([
      { lineNumber: 1, allocatedQuantity: 60 },
    ]);
  });

  it('rejects a selection targeting an unrelated SAP line before saving', async () => {
    await expect(
      service.saveReceiptItems(draft.docEntry, {
        revision: 0,
        items: [{ receiptId: 7, lineNumber: 2 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(allocations.createMany).not.toHaveBeenCalled();
  });

  it('allocates the remaining actual amount to another draft and rejects a fully allocated lot', async () => {
    const nextDraft = { ...draft, docEntry: 12678 };
    sap.getPurchaseGoodsReceiptDraft.mockResolvedValue(nextDraft);
    allocations.groupBy.mockResolvedValueOnce([
      { receipt_id: 7, _sum: { quantity: new Prisma.Decimal(60) } },
    ]);
    await expect(
      service.saveReceiptItems(nextDraft.docEntry, { revision: 0, items }),
    ).resolves.toMatchObject({
      items: [{ receiptId: 7, quantity: 100, allocatedQuantity: 40 }],
    });
    expect(allocations.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          receipt_id: { in: [7] },
          doc_entry: { not: nextDraft.docEntry },
        },
      }),
    );
    allocations.createMany.mockClear();
    allocations.groupBy.mockResolvedValueOnce([
      { receipt_id: 7, _sum: { quantity: new Prisma.Decimal(100) } },
    ]);
    await expect(
      service.saveReceiptItems(nextDraft.docEntry, { revision: 0, items }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(allocations.createMany).not.toHaveBeenCalled();
  });

  it('releases the current allocations if the selection is cleared', async () => {
    selections.updateMany.mockResolvedValue({ count: 1 });
    allocations.findMany.mockResolvedValue([{ receipt_id: 7 }]);
    await expect(
      service.saveReceiptItems(draft.docEntry, { revision: 1, items: [] }),
    ).resolves.toEqual({ revision: 2, items: [] });
    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(allocations.deleteMany).toHaveBeenCalledWith({
      where: { doc_entry: draft.docEntry },
    });
    expect(allocations.createMany).not.toHaveBeenCalled();
  });

  it('uses the saved revision when clearing selections and rejects a concurrent edit', async () => {
    selections.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.saveReceiptItems(draft.docEntry, { revision: 1, items: [] }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(selections.updateMany).toHaveBeenCalledWith({
      where: { doc_entry: draft.docEntry, revision: 1, sap_state: null },
      data: { revision: 2, items: [] },
    });
  });
});
