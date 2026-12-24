import type { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import axios from 'axios';
import request from 'supertest';
import type { Server } from 'node:http';
import type { PlanLines } from './purchase-sap-plan';
type Payload = {
  DocDate?: string;
  Reference2: string;
  DocumentLines: PlanLines[number]['patch'][];
};
type Preview = Awaited<ReturnType<PurchaseSapPostingService['preview']>>;
import { jwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { PrismaService } from 'src/prisma.service';
import { SapB1ServiceLayerClient } from '../sap-b1-connector/sap-b1-service-layer.client';
import { PurchaseGoodsReceiptsController } from './purchase-goods-receipts.controller';
import { PurchaseGoodsReceiptsService } from './purchase-goods-receipts.service';
import { PurchaseSapPostingController } from './purchase-sap-posting.controller';
import { PurchaseSapPostingService } from './purchase-sap-posting.service';

describe('Purchase goods receipt posting', () => {
  const url = '/purchase-goods-receipts/drafts';
  const base = url + '/10866';
  const original = { ...process.env };
  const get = jest.fn();
  const patch = jest.fn<unknown, [string, Payload]>();
  const post = jest.fn();
  const selections = { findUnique: jest.fn(), updateMany: jest.fn() };
  const db = {
    purchaseGoodsReceiptDraftAllocations: {
      groupBy: jest.fn(),
      update: jest.fn(),
    },
    purchaseGoodsReceiptDraftSelections: selections,
    warehouseReceiptItems: { findMany: jest.fn() },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
  };
  const line = {
    ItemCode: 'NL01082',
    LineNum: 0,
    Quantity: 5000,
    InventoryQuantity: 5000,
    WarehouseCode: 'K-KHKV',
    UoMCode: 'Gam',
    BaseType: 22,
    BaseEntry: 4632,
    BaseLine: 1,
    UnitPrice: 120,
    VatGroup: 'PO8',
    BatchNumbers: [],
  };
  const source = {
    DocEntry: 10866,
    DocNum: 4991,
    DocDate: '2026-12-20T00:00:00Z',
    DocObjectCode: 'oPurchaseDeliveryNotes',
    CardCode: 'SUPPLIER',
    DocumentStatus: 'bost_Open',
    AuthorizationStatus: 'dasWithout',
    Cancelled: 'tNO',
    '@odata.etag': 'W/"1"',
    DocumentLines: [line],
  };
  let app: INestApplication;
  let cookie: string;
  let permissions: string[];
  let official: boolean;
  let expiry: string;
  let draft: typeof source;
  let row: Record<string, unknown>;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-only';
    process.env.SAP_SERVICE_LAYER_URL = 'https://sap.test/b1s/v2/';
    process.env.SAP_COMPANY_DB = 'TEST';
    const create: typeof axios.create = axios.create.bind(axios);
    jest
      .spyOn(axios, 'create')
      .mockImplementation((config) =>
        Object.assign(create(config), { get, patch, post }),
      );
    const module = await Test.createTestingModule({
      controllers: [
        PurchaseSapPostingController,
        PurchaseGoodsReceiptsController,
      ],
      providers: [
        PurchaseSapPostingService,
        PurchaseGoodsReceiptsService,
        SapB1ServiceLayerClient,
        { provide: PrismaService, useValue: db },
      ],
    })
      .overrideGuard(jwtAuthGuard)
      .useValue({
        canActivate(ctx: ExecutionContext) {
          ctx.switchToHttp().getRequest<{ user: unknown }>().user = {
            id: 8,
            permissions,
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
    process.env = original;
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    db.purchaseGoodsReceiptDraftAllocations.groupBy.mockResolvedValue([]);
    permissions = [
      'warehouse-receipt-items.read-all',
      'purchase-goods-receipts.post-sap',
    ];
    expiry = '2026-12-26';
    official = false;
    draft = source;
    row = {
      doc_entry: 10866,
      revision: 1,
      updated_at: new Date(),
      sap_state: null,
      allocations: [
        { receipt_id: 1, line_number: 0, quantity: new Prisma.Decimal(3000) },
        { receipt_id: 2, line_number: 0, quantity: new Prisma.Decimal(2000) },
      ],
    };
    selections.findUnique.mockImplementation(() => ({ ...row }));
    selections.updateMany.mockImplementation(
      ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        if (!Object.entries(where).every(([key, value]) => row[key] === value))
          return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    );
    db.$transaction.mockImplementation(
      (fn: (dbMock: typeof db) => Promise<unknown>) => fn(db),
    );
    db.warehouseReceiptItems.findMany.mockResolvedValue(
      [1, 2].map((id) => ({
        id,
        item_code: 'NL01082',
        item: { unit: 'Gam' },
        actual_quantity: new Prisma.Decimal(5000),
        lot_number: 'L' + id,
        expiry_date: new Date('2026-12-26'),
      })),
    );
    get.mockImplementation((endpoint: string) => {
      if (endpoint === 'Drafts(10866)') return { data: draft };
      if (endpoint.startsWith('Items('))
        return {
          data: { ManageBatchNumbers: 'tYES', ManageSerialNumbers: 'tNO' },
        };
      if (endpoint.startsWith('BatchNumberDetails?'))
        return {
          data: {
            value: endpoint.includes("'L1'")
              ? [{ Batch: 'L1', ExpirationDate: expiry }]
              : [],
          },
        };
      if (endpoint === 'PurchaseDeliveryNotes(7567)')
        return { data: { ...draft, DocEntry: 7567, DocNum: 5700 } };
      if (endpoint.startsWith('PurchaseDeliveryNotes?'))
        return {
          data: {
            value: official ? [{ DocEntry: 7567 }] : [],
          },
        };
      throw new Error(endpoint);
    });
    patch.mockImplementation((_, body) => {
      draft = {
        ...draft,
        Reference2: body.Reference2,
        DocDate: body.DocDate ? body.DocDate + 'T00:00:00Z' : draft.DocDate,
        DocumentLines: [{ ...line, ...body.DocumentLines[0] }],
      } as unknown as typeof source;
    });
    post.mockImplementation((endpoint: string) => {
      if (endpoint === 'Login')
        return { data: { SessionId: 'personal' }, headers: {} };
      official = true;
      return { data: '' };
    });
    const result = await request(app.getHttpServer() as Server)
      .post(url + '/sap-session')
      .send({ username: 'warehouse', password: 'test' })
      .expect(201);
    expect(result.headers['set-cookie'][0]).toContain('Path=' + url);
    cookie = String(result.headers['set-cookie'][0]).split(';')[0];
    post.mockClear();
  });

  const preview = () =>
    request(app.getHttpServer() as Server)
      .post(base + '/sap-preview')
      .set('Cookie', cookie);
  const submit = (token: string) =>
    request(app.getHttpServer() as Server)
      .post(base + '/sap-post')
      .set('Cookie', cookie)
      .send({ token });

  it('validates the posting date and verifies it after SAP updates the draft', async () => {
    const { token, postingDate } = (await preview().expect(201))
      .body as Preview;
    expect(postingDate).toBe(source.DocDate);
    await submit(token).send({ postingDate: '2026-02-30' }).expect(400);
    expect(patch).not.toHaveBeenCalled();
    const result = await submit(token)
      .send({ postingDate: '2026-12-24' })
      .expect(201);
    expect(patch.mock.calls[0][1].DocDate).toBe('2026-12-24');
    expect(result.body).toMatchObject({ state: 'posted' });
  });

  it('stops before conversion when SAP keeps the old posting date', async () => {
    const { token } = (await preview().expect(201)).body as Preview;
    const applyPatch = patch.getMockImplementation()!;
    patch.mockImplementationOnce((url, body) =>
      applyPatch(url, { ...body, DocDate: undefined }),
    );
    await submit(token).send({ postingDate: '2026-12-24' }).expect(409);
    expect(post).not.toHaveBeenCalled();
    expect(row.sap_state).toBeNull();
  });

  it('checks personal session and both WMS permissions', async () => {
    await request(app.getHttpServer() as Server)
      .post(base + '/sap-preview')
      .expect(428);
    permissions = ['warehouse-receipt-items.read-all'];
    await preview().expect(403);
    permissions = ['purchase-goods-receipts.post-sap'];
    await preview().expect(403);
  });
  it('posts both lots once and recovers by reference even when SAP returns no body', async () => {
    const body = (await preview().expect(201)).body as Preview;
    expect(body.lines[0].batches.map((batch) => batch.existing)).toEqual([
      true,
      false,
    ]);
    await submit(body.token).expect(201, {
      state: 'posted',
      docNum: 5700,
      docEntry: 7567,
    });
    expect(patch).toHaveBeenCalledWith(
      'Drafts(10866)',
      {
        Reference2: row.sap_reference,
        DocumentLines: [
          {
            LineNum: 0,
            U_DGL: 'Lô L1 - SL 3000, Lô L2 - SL 2000',
            BatchNumbers: [
              {
                BatchNumber: 'L1',
                BaseLineNumber: 0,
                Quantity: 3000,
                ExpiryDate: expiry,
              },
              {
                BatchNumber: 'L2',
                BaseLineNumber: 0,
                Quantity: 2000,
                ExpiryDate: expiry,
              },
            ],
          },
        ],
      },
      expect.objectContaining({
        headers: expect.objectContaining({
          Cookie: 'B1SESSION=personal',
          'If-Match': 'W/"1"',
        }),
      }),
    );
    expect(post).toHaveBeenCalledWith(
      'DraftsService_SaveDraftToDocument',
      { Document: { DocEntry: 10866 } },
      expect.anything(),
    );
    await submit(body.token).expect(201);
    expect(post).toHaveBeenCalledTimes(1);
    expect(row).toMatchObject({
      posted_by: 8,
      sap_user: 'warehouse',
      sap_state: 'posted',
    });
  });
  it('keeps an uncertain conversion locked until its matching document is visible', async () => {
    const body = (await preview().expect(201)).body as Preview;
    post.mockRejectedValueOnce(new Error('timeout'));
    await submit(body.token)
      .expect(201)
      .expect((res) => expect(res.body).toMatchObject({ state: 'posting' }));
    await submit(body.token).expect(201);
    official = true;
    await request(app.getHttpServer() as Server)
      .post(base + '/sap-reconcile')
      .set('Cookie', cookie)
      .expect(201, { state: 'posted', docNum: 5700, docEntry: 7567 });
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('writes the line fields for one lot and converts to inventory units', async () => {
    row.allocations = [
      { receipt_id: 2, line_number: 0, quantity: new Prisma.Decimal(5000) },
    ];
    draft = {
      ...source,
      DocumentLines: [{ ...line, InventoryQuantity: 10000 }],
    };
    const body = (await preview().expect(201)).body as Preview;
    patch.mockImplementationOnce((_, payload) => {
      draft = {
        ...draft,
        Reference2: payload.Reference2,
        DocumentLines: [
          { ...draft.DocumentLines[0], ...payload.DocumentLines[0] },
        ],
      } as unknown as typeof source;
    });
    await submit(body.token).expect(201, {
      state: 'posted',
      docEntry: 7567,
      docNum: 5700,
    });
    expect(patch.mock.calls[0][1].DocumentLines[0]).toMatchObject({
      LineNum: 0,
      U_SL: 'L2',
      U_GC4: 'L2',
      U_HSD: expiry,
      U_DGL: 'Lô L2 - SL 5000',
      BatchNumbers: [
        { BatchNumber: 'L2', Quantity: 10000, ExpiryDate: expiry },
      ],
    });
  });
  it('rejects a second writer that lost the allocation lock', async () => {
    const body = (await preview().expect(201)).body as Preview;
    selections.updateMany.mockResolvedValueOnce({ count: 0 });
    await submit(body.token).expect(409);
    expect(patch).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });
  const edited = [
    {
      lineNumber: 0,
      lots: [
        {
          receiptId: 2,
          quantity: 4200.25,
          lotNumber: 'SAP-NEW',
          expiryDate: '2027-01-03',
        },
      ],
      lotDescription: 'Lô đã kiểm',
      note: 'Ghi chú nhập',
      lotNote: 'Lô NSX 02',
      productionDateNote: 'NSX 10/2026',
    },
  ];

  it.each([
    ['Lô L1 - SL 3000 / Lô L2 - SL 2000', 'posted'],
    ['Lô L1 - SL 3000 / Lô L2 - SL 2001', 'posting'],
    ['Lô khác', 'posting'],
  ])(
    'reconciles the converted lot description %s as %s',
    async (description, state) => {
      const lines = [
        {
          ...edited[0],
          lots: [1, 2].map((id) => ({
            receiptId: id,
            quantity: id === 1 ? 3000 : 2000,
            lotNumber: 'L' + id,
            expiryDate: expiry,
          })),
        },
      ];
      const body = (await preview().send({ lines }).expect(201))
        .body as Preview;
      post.mockImplementationOnce(() => {
        official = true;
        draft = {
          ...draft,
          DocumentLines: draft.DocumentLines.map((item) => ({
            ...item,
            U_DGL: description,
          })),
        };
        return { data: '' };
      });
      await submit(body.token).send({ lines }).expect(201);
      expect(row.sap_state).toBe(state);
      expect(post).toHaveBeenCalledTimes(1);
    },
  );

  it('checks the combined quantity across two lines sharing one receipt before SAP posting', async () => {
    draft = { ...source, DocumentLines: [line, { ...line, LineNum: 3 }] };
    row.allocations = [
      { receipt_id: 2, line_number: 0, quantity: new Prisma.Decimal(3000) },
      { receipt_id: 2, line_number: 3, quantity: new Prisma.Decimal(2000) },
    ];
    const edit = (lineNumber: number, quantity: number) => ({
      ...edited[0],
      lineNumber,
      lots: [{ ...edited[0].lots[0], quantity }],
    });
    await preview()
      .send({ lines: [edit(0, 3000), edit(3, 2000)] })
      .expect(201);
    await preview()
      .send({ lines: [edit(0, 3000), edit(3, 2001)] })
      .expect(409);
    expect(patch).not.toHaveBeenCalled();
  });

  it('previews and posts the selected warehouse for a line with multiple lots', async () => {
    const lines = [
      {
        ...edited[0],
        warehouse: 'K-GC HB',
        lots: [1, 2].map((id) => ({
          receiptId: id,
          quantity: id === 1 ? 3000 : 2000,
          lotNumber: 'L' + id,
          expiryDate: expiry,
        })),
      },
    ];
    await preview()
      .send({ lines: [{ ...lines[0], warehouse: 'UNKNOWN' }] })
      .expect(400);
    const body = (await preview().send({ lines }).expect(201)).body as Preview;
    expect(body.lines[0].warehouse).toBe('K-GC HB');
    await submit(body.token)
      .send({ lines: [{ ...lines[0], warehouse: 'K-TP' }] })
      .expect(409);
    expect(patch).not.toHaveBeenCalled();
    await submit(body.token).send({ lines }).expect(201, {
      state: 'posted',
      docNum: 5700,
      docEntry: 7567,
    });
    expect(patch.mock.calls[0][1].DocumentLines[0].WarehouseCode).toBe(
      'K-GC HB',
    );
  });

  it('checks and posts the edited quantity, lot, expiry and four texts, then releases the unused quantity', async () => {
    row.allocations = [
      { receipt_id: 2, line_number: 0, quantity: new Prisma.Decimal(5000) },
    ];
    const body = (await preview().send({ lines: edited }).expect(201))
      .body as Preview;
    expect(body.lines[0].patch).toMatchObject({
      Quantity: 4200.25,
      U_SL: 'SAP-NEW',
      U_HSD: '2027-01-03',
      U_DGL: 'Lô đã kiểm',
      U_GC: 'Ghi chú nhập',
      U_GC4: 'Lô NSX 02',
      U_GC5: 'NSX 10/2026',
      BatchNumbers: [
        { BatchNumber: 'SAP-NEW', Quantity: 4200.25, ExpiryDate: '2027-01-03' },
      ],
    });
    await submit(body.token)
      .send({ lines: [{ ...edited[0], note: 'Đã thay đổi' }] })
      .expect(409);
    expect(patch).not.toHaveBeenCalled();
    patch.mockImplementationOnce((_, payload) => {
      draft = {
        ...source,
        Reference2: payload.Reference2,
        DocTotal: 544352.4,
        DocumentLines: [
          { ...line, ...payload.DocumentLines[0], InventoryQuantity: 4200.25 },
        ],
      } as unknown as typeof source;
    });
    await submit(body.token)
      .send({ lines: edited })
      .expect(201, { state: 'posted', docNum: 5700, docEntry: 7567 });
    expect(db.purchaseGoodsReceiptDraftAllocations.update).toHaveBeenCalledWith(
      {
        where: {
          doc_entry_receipt_id_line_number: {
            doc_entry: 10866,
            receipt_id: 2,
            line_number: 0,
          },
        },
        data: { quantity: 4200.25 },
      },
    );
  });
  it('rejects invalid edits, foreign receipts and quantities held by other drafts', async () => {
    row.allocations = [
      { receipt_id: 2, line_number: 0, quantity: new Prisma.Decimal(3000) },
    ];
    const change = (fields: Record<string, unknown>) =>
      preview().send({
        lines: [{ ...edited[0], lots: [{ ...edited[0].lots[0], ...fields }] }],
      });
    await change({ quantity: 0 }).expect(400);
    await change({ expiryDate: '2027-02-30' }).expect(400);
    await change({ lotNumber: '  ' }).expect(400);
    await change({ receiptId: 123 }).expect(409);
    await preview().send({ lines: edited, etag: 'W/"outdated"' }).expect(409);
    db.purchaseGoodsReceiptDraftAllocations.groupBy.mockResolvedValue([
      { receipt_id: 2, _sum: { quantity: new Prisma.Decimal(1000) } },
    ]);
    await change({ quantity: 4200 }).expect(409);
    expect(patch).not.toHaveBeenCalled();
  });
  it('reserves an increase and restores it if SAP rejects the draft update', async () => {
    row.allocations = [
      { receipt_id: 2, line_number: 0, quantity: new Prisma.Decimal(3000) },
    ];
    const body = (await preview().send({ lines: edited }).expect(201))
      .body as Preview;
    patch.mockImplementationOnce(() => {
      throw Object.assign(new Error('Rejected'), {
        isAxiosError: true,
        response: { status: 400 },
      });
    });
    await submit(body.token).send({ lines: edited }).expect(422);
    const update = db.purchaseGoodsReceiptDraftAllocations.update;
    expect(update).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ data: { quantity: 4200.25 } }),
    );
    expect(update).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ data: { quantity: 3000 } }),
    );
    expect(row.sap_state).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });
  it('stops on an expiry mismatch, missing allocation or stale confirmation', async () => {
    const body = (await preview().expect(201)).body as Preview;
    expiry = '2027-12-08';
    await preview().expect(409);
    expiry = '2026-12-26';
    row.revision = 2;
    await submit(body.token).expect(409);
    row.allocations = [];
    await preview().expect(409);
    expect(patch).not.toHaveBeenCalled();
  });
  it('does not convert when SAP ignores the patch', async () => {
    const body = (await preview().expect(201)).body as Preview;
    patch.mockReturnValueOnce({});
    await submit(body.token).expect(409);
    expect(post).not.toHaveBeenCalled();
    expect(row.sap_state).toBeNull();
  });
  it('allows reauthentication after a rejected SAP session', async () => {
    const body = (await preview().expect(201)).body as Preview;
    post.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 401 },
    });
    await submit(body.token).expect(428);
    expect(row.sap_state).toBeNull();
    const retry = (await preview().expect(201)).body as Preview;
    expect(retry.lines[0].patch.BatchNumbers).toBeUndefined();
  });
});
