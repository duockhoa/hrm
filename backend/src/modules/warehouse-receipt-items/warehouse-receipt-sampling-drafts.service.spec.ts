import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import { WarehouseReceiptSamplingDraftsService } from './warehouse-receipt-sampling-drafts.service';

describe('WarehouseReceiptSamplingDraftsService', () => {
  const receipt = {
    id: 2,
    item_code: 'NL001',
    quantity: new Prisma.Decimal('125.125'),
    unit: 'kg',
    lot_number: 'LOT001',
    expiry_date: new Date('2027-12-31'),
    supplier_name: 'Old supplier',
    item: { item_name: 'Material' },
    supplier: { card_name: 'Current supplier' },
    samplingRequest: null,
  };
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    warehouseReceiptSamplingSendBatches: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    warehouseReceiptItems: { findUnique: jest.fn(), findMany: jest.fn() },
    productionOrders: { findUnique: jest.fn(), findMany: jest.fn() },
    warehouseReceiptItemSamplingRequestDrafts: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };
  const service = new WarehouseReceiptSamplingDraftsService(
    prisma as unknown as PrismaService,
  );
  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof prisma) => unknown) => callback(prisma),
    );
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.warehouseReceiptItems.findUnique.mockResolvedValue(receipt);
  });

  describe('sent PYCLM', () => {
    const user = { id: 5, permissions: ['warehouse-receipt-items.read-all'] };
    const batch = {
      id: 'first',
      google_doc_url: 'https://docs.google.com/document/d/example',
      sent_at: new Date(),
      payload: {
        requester: 'Ngọc',
        recipients: ['private@example.test'],
        type: 'NL',
        materials: [
          { materialCode: 'NL01', lotNumber: 'A1' },
          { materialCode: 'NL02', lotNumber: 'B1' },
        ],
      },
      draft_snapshot: [{ receiptId: 2 }, { receiptId: 3 }],
    };
    const batches = prisma.warehouseReceiptSamplingSendBatches.findMany;
    it('paginates successful sends as documents, retaining resends and excluding email addresses', async () => {
      batches.mockResolvedValue([batch, { ...batch, id: 'second' }]);
      const result = await service.findSent(
        { page: 2, limit: 1, search: 'ngoc B1' },
        user,
      );
      expect(batches).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: 'completed', sent_at: { not: null } },
          orderBy: [{ sent_at: 'desc' }, { id: 'desc' }],
        }),
      );
      expect(result.total).toBe(2);
      expect(result.data).toMatchObject([
        {
          id: 'second',
          materials: batch.payload.materials,
          documentUrl: batch.google_doc_url,
        },
      ]);
      expect(JSON.stringify(result)).not.toContain('private@example.test');
    });
    it('withholds the document link and prevents searching rows hidden by receipt scope', async () => {
      batches.mockResolvedValue([batch]);
      prisma.warehouseReceiptItems.findMany.mockResolvedValue([{ id: 2 }]);
      const own = { id: 5, permissions: ['warehouse-receipt-items.read-own'] };
      expect((await service.findSent({}, own)).data).toMatchObject([
        { materials: [batch.payload.materials[0]], documentUrl: null },
      ]);
      expect((await service.findSent({ search: 'NL02' }, own)).total).toBe(0);
    });
    it('limits finished requests to visible production orders', async () => {
      batches.mockResolvedValue([
        batch,
        {
          ...batch,
          id: 'finished',
          payload: { ...batch.payload, type: 'TP' },
          draft_snapshot: [{ productionOrderId: 1 }, { productionOrderId: 2 }],
        },
      ]);
      prisma.productionOrders.findMany.mockResolvedValue([{ id: 2 }]);
      const result = await service.findSent(
        {},
        { id: 5, permissions: ['production-orders.read'] },
      );
      expect(result.data).toMatchObject([
        {
          id: 'finished',
          materials: [batch.payload.materials[1]],
          documentUrl: null,
        },
      ]);
    });
    it('rejects users with no access to either source', async () => {
      await expect(
        service.findSent({}, { id: 5, permissions: [] }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(batches).not.toHaveBeenCalled();
    });
  });

  describe('removing a draft', () => {
    const where = { id: 7, created_by_id: 5 };
    const drafts = prisma.warehouseReceiptItemSamplingRequestDrafts;
    const batches = prisma.warehouseReceiptSamplingSendBatches;

    it.each([
      ['NL', 'warehouse-receipt-sampling:5'],
      ['TP', 'warehouse-receipt-sampling:5:TP'],
    ])(
      'deletes the owned %s draft when its send batch is inactive',
      async (requestType, activeKey) => {
        drafts.findUnique.mockResolvedValue({ request_type: requestType });
        await service.remove(7, 5);
        expect(drafts.findUnique).toHaveBeenCalledWith({
          where,
          select: { request_type: true },
        });
        expect(batches.findUnique).toHaveBeenCalledWith({
          where: { active_key: activeKey },
        });
        expect(drafts.delete).toHaveBeenCalledWith({ where });
      },
    );

    it('does not delete when the scoped owner lookup finds no draft', async () => {
      drafts.findUnique.mockResolvedValue(null);
      await expect(service.remove(7, 5)).rejects.toThrow(NotFoundException);
      expect(drafts.delete).not.toHaveBeenCalled();
    });

    it('does not delete a draft while its send batch is active', async () => {
      drafts.findUnique.mockResolvedValue({ request_type: 'TP' });
      batches.findUnique.mockResolvedValue({ id: 'batch' });
      await expect(service.remove(7, 5)).rejects.toThrow(ConflictException);
      expect(drafts.delete).not.toHaveBeenCalled();
    });
  });

  it('copies finished order data into a private draft with only a location supplied', async () => {
    prisma.productionOrders.findUnique.mockResolvedValue({
      id: 21,
      item_code: 'TP001',
      item: { item_name: 'Finished product' },
      description: 'Order',
      planned_quatity: 1200,
      unit: 'H?p',
      lot_no: 'LOT-TP',
      expire_date: '12/2028',
      finishedProductSummaries: [{ id: 1 }],
    });
    await service.saveProductionOrder(21, { location: '  A1  ' }, 5);
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.create,
    ).toHaveBeenCalledWith({
      data: expect.objectContaining({
        production_order_id: 21,
        created_by_id: 5,
        request_type: 'TP',
        item_code: 'TP001',
        item_name: 'Finished product',
        quantity: new Prisma.Decimal(1200),
        unit: 'H?p',
        lot_number: 'LOT-TP',
        expiry_date: null,
        expiry_date_text: '12/2028',
        location: 'A1',
      }),
    });
  });
  it('refuses to overwrite a finished draft owned by another user', async () => {
    prisma.warehouseReceiptItemSamplingRequestDrafts.findUnique.mockResolvedValue(
      { id: 7, created_by_id: 6 },
    );
    await expect(
      service.saveProductionOrder(21, { location: 'A' }, 5),
    ).rejects.toThrow(ForbiddenException);
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.update,
    ).not.toHaveBeenCalled();
  });
  it('limits finished draft reads to the owner and request type', async () => {
    prisma.productionOrders.findUnique.mockResolvedValue({ id: 21 });
    await service.findByProductionOrder(21, 5);
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.findFirst,
    ).toHaveBeenCalledWith({
      where: { production_order_id: 21, created_by_id: 5, request_type: 'TP' },
    });
  });
  it('requires a finished product summary before composing', async () => {
    prisma.productionOrders.findUnique.mockResolvedValue({
      id: 21,
      item_code: 'TP001',
      finishedProductSummaries: [],
    });
    await expect(
      service.saveProductionOrder(21, { location: 'A' }, 5),
    ).rejects.toThrow('Chỉ soạn PYCLM');
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.create,
    ).not.toHaveBeenCalled();
  });

  it('copies receipt fields and stamps the authenticated creator', async () => {
    prisma.warehouseReceiptItemSamplingRequestDrafts.create.mockResolvedValue({
      id: 7,
      created_by_id: 5,
    });
    await expect(service.save(2, { location: '  A  ' }, 5)).resolves.toEqual({
      id: 7,
      created_by_id: 5,
    });
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.create,
    ).toHaveBeenCalledWith({
      data: {
        warehouse_receipt_item_id: 2,
        created_by_id: 5,
        item_code: 'NL001',
        item_name: 'Material',
        quantity: receipt.quantity,
        unit: 'kg',
        supplier_name: 'Current supplier',
        lot_number: 'LOT001',
        expiry_date: receipt.expiry_date,
        location: 'A',
      },
    });
  });

  it('updates only a draft owned by the same user', async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: 7 }]);
    await service.save(2, { location: 'B' }, 5);
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.update,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7, created_by_id: 5 },
        data: expect.objectContaining({ location: 'B' }),
      }),
    );
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.create,
    ).not.toHaveBeenCalled();
  });

  it('locks and creates separate drafts when two users save the same receipt', async () => {
    const drafts = prisma.warehouseReceiptItemSamplingRequestDrafts;
    await Promise.all([
      service.save(2, { location: 'A' }, 5),
      service.save(2, { location: 'B' }, 6),
    ]);
    for (const [userId, location] of [
      [5, 'A'],
      [6, 'B'],
    ] as const) {
      expect(prisma.$queryRaw).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.stringContaining('AND created_by_id ='),
        ]),
        2,
        userId,
      );
      expect(drafts.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          warehouse_receipt_item_id: 2,
          created_by_id: userId,
          location,
        }),
      });
    }
    expect(drafts.update).not.toHaveBeenCalled();
  });

  it('retries and updates the draft after a concurrent insert by the same creator', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 7 }]);
    prisma.warehouseReceiptItemSamplingRequestDrafts.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await service.save(2, { location: 'B' }, 5);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.update,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7, created_by_id: 5 },
      }),
    );
  });

  it('rechecks the send state on retry before updating the concurrent draft', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 7 }]);
    prisma.warehouseReceiptSamplingSendBatches.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ status: 'sending' });
    const drafts = prisma.warehouseReceiptItemSamplingRequestDrafts;
    drafts.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(service.save(2, { location: 'B' }, 5)).rejects.toThrow(
      ConflictException,
    );
    expect(drafts.update).not.toHaveBeenCalled();
  });

  it('blocks edits during this users active send', async () => {
    prisma.warehouseReceiptSamplingSendBatches.findUnique.mockResolvedValue({
      status: 'sending',
    });
    await expect(service.save(2, { location: 'B' }, 5)).rejects.toThrow(
      ConflictException,
    );
    expect(
      prisma.warehouseReceiptSamplingSendBatches.findUnique,
    ).toHaveBeenCalledWith({
      where: { active_key: 'warehouse-receipt-sampling:5' },
    });
  });

  it('falls back to the stored supplier name', async () => {
    prisma.warehouseReceiptItems.findUnique.mockResolvedValue({
      ...receipt,
      supplier: null,
    });
    await service.save(2, { location: 'A' }, 5);
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.create,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ supplier_name: 'Old supplier' }),
      }),
    );
  });

  it('rejects missing receipts without creating drafts', async () => {
    prisma.warehouseReceiptItems.findUnique.mockResolvedValueOnce(null);
    await expect(service.save(99, { location: 'A' }, 5)).rejects.toThrow(
      NotFoundException,
    );
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.create,
    ).not.toHaveBeenCalled();
  });

  it('creates a new draft for a receipt that has already sent a sampling request', async () => {
    prisma.warehouseReceiptItems.findUnique.mockResolvedValue({
      ...receipt,
      samplingRequest: { id: 1 },
    });
    await service.save(2, { location: 'New location' }, 5);
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.create,
    ).toHaveBeenCalledWith({
      data: expect.objectContaining({
        warehouse_receipt_item_id: 2,
        created_by_id: 5,
        location: 'New location',
        item_code: receipt.item_code,
      }),
    });
  });

  it('reads a receipt draft only within the authenticated creators scope', async () => {
    prisma.warehouseReceiptItemSamplingRequestDrafts.findFirst.mockResolvedValue(
      null,
    );
    await expect(service.findByReceipt(2, 5)).resolves.toBeNull();
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.findFirst,
    ).toHaveBeenCalledWith({
      where: {
        warehouse_receipt_item_id: 2,
        created_by_id: 5,
        request_type: 'NL',
      },
    });
  });

  it('scopes both paginated rows and total to the same creator and search', async () => {
    prisma.warehouseReceiptItemSamplingRequestDrafts.findMany.mockResolvedValue(
      [{ id: 7, request_type: 'NL', supplier_name: null, receipt: null }],
    );
    prisma.warehouseReceiptItemSamplingRequestDrafts.count.mockResolvedValue(
      301,
    );
    await expect(
      service.findAll(
        { search: 'Kho_A%', item_code: 'NL001', page: 2, limit: 300 },
        5,
      ),
    ).resolves.toEqual({
      data: [
        {
          id: 7,
          request_type: 'NL',
          supplier_name: null,
          manufacturer_name: null,
        },
      ],
      total: 301,
      page: 2,
      limit: 300,
    });
    const query =
      prisma.warehouseReceiptItemSamplingRequestDrafts.findMany.mock
        .calls[0][0];
    expect(query).toMatchObject({
      where: { created_by_id: 5, item_code: 'NL001' },
      skip: 300,
      take: 300,
    });
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.count,
    ).toHaveBeenCalledWith({ where: query.where });
  });

  it('lists manufacturer names for both draft types in the same owner-scoped page', async () => {
    prisma.warehouseReceiptItemSamplingRequestDrafts.findMany.mockResolvedValue(
      [
        {
          id: 1,
          request_type: 'NL',
          supplier_name: 'Material supplier',
          receipt: {
            manufacturer_name: 'Legacy manufacturer',
            manufacturer: { manufacturer_name: 'Material manufacturer' },
          },
        },
        { id: 2, request_type: 'TP', supplier_name: 'Old supplier' },
      ],
    );
    prisma.warehouseReceiptItemSamplingRequestDrafts.count.mockResolvedValue(2);
    const result = await service.findAll({ page: 1, limit: 20 }, 5, 'ALL');
    expect(result).toMatchObject({
      data: [
        { id: 1, manufacturer_name: 'Material manufacturer' },
        { id: 2, manufacturer_name: 'Cty CP Dược Khoa' },
      ],
      total: 2,
    });
    const query =
      prisma.warehouseReceiptItemSamplingRequestDrafts.findMany.mock
        .calls[0][0];
    expect(query.where.created_by_id).toBe(5);
    expect(query.where).not.toHaveProperty('request_type');
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.count,
    ).toHaveBeenCalledWith({ where: query.where });
  });

  it('returns only the pending types of the current user', async () => {
    prisma.warehouseReceiptItemSamplingRequestDrafts.findMany.mockResolvedValue(
      [{ request_type: 'NL' }, { request_type: 'TP' }],
    );
    await expect(service.pendingTypes(5)).resolves.toEqual(['NL', 'TP']);
    expect(
      prisma.warehouseReceiptItemSamplingRequestDrafts.findMany,
    ).toHaveBeenCalledWith({
      where: { created_by_id: 5 },
      select: { request_type: true },
      distinct: ['request_type'],
    });
  });

  it.each([0, NaN, -1])(
    'rejects invalid authenticated user %p before querying private drafts',
    async (userId) => {
      await expect(service.findAll({}, userId)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(service.findByReceipt(2, userId)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(service.save(2, { location: 'A' }, userId)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(
        prisma.warehouseReceiptItemSamplingRequestDrafts.findMany,
      ).not.toHaveBeenCalled();
    },
  );
});
