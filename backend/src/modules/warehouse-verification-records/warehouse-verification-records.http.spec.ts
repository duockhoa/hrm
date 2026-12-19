import { ExecutionContext, INestApplication } from '@nestjs/common';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import sharp from 'sharp';
import request from 'supertest';
import { EventNames } from 'src/event.interface';
import { jwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { NetworkPolicyGuard } from 'src/guards/network-policy.guard';
import { PrismaService } from 'src/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EmailService } from '../email/email.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProductionOrderPdfRendererService } from '../production-orders/exports/production-order-pdf-renderer.service';
import {
  findVerificationImage,
  removeVerificationImages,
  saveVerificationImages,
} from './verification-image-files';
import { WarehouseVerificationRecordsModule } from './warehouse-verification-records.module';
import { WarehouseVerificationRecordsService } from './warehouse-verification-records.service';

const route = '/warehouse-verification-records';
const notificationType = 'wms-verification-participant';
const activeWms = { some: { application: { key: 'wms', is_active: true } } };
const payload = { location: 'Kho A' };
const detailPayload = {
  verified_quantity: '12.75',
  defect_quantity: '2.499',
  unit: 'Cái',
  defect_description: 'Seal bị rách',
  defect_type: 'QUALITY',
  proposed_action: 'Cách ly',
};
const savedDetail = { ...detailPayload, defect_rate: '19.6' };
const receipt = {
  id: 8,
  item_code: 'NL-01',
  lot_number: 'LOT-01',
  received_at: '2026-11-28T01:00:00.000Z',
  quantity: '17.6',
  item: { item_name: 'Nguyên liệu A', unit: 'Cái' },
};

describe('Warehouse verification records HTTP API', () => {
  const renderPdf = jest.fn();
  const sendEmail = jest.fn();
  const emit = jest.fn();
  const audit = { findHistoricalEntityIds: jest.fn(), findForEntities: jest.fn() };
  let app: INestApplication;
  const prisma = {
    notifications: {
      createMany: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    users: { findMany: jest.fn(), findUnique: jest.fn(), count: jest.fn() },
    emailTypes: { findUnique: jest.fn() },
    userApplications: { findFirst: jest.fn() },
    warehouseReceiptItems: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
    },
    productionOrders: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    warehouseVerificationCodeSequence: { update: jest.fn(), createMany: jest.fn() },
    $queryRaw: jest.fn(),
    warehouseVerificationRecords: {
      create: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
    },
    warehouseVerificationRecordParticipants: {
      updateMany: jest.fn(),
      findFirst: jest.fn(),
    },
    warehouseVerificationRecordDetails: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    warehouseVerificationDetailImages: { deleteMany: jest.fn() },
    $transaction: (
      queries: Promise<unknown>[] | ((tx: unknown) => Promise<unknown>),
    ): Promise<unknown> =>
      Array.isArray(queries) ? Promise.all(queries) : queries(prisma),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot(),
        WarehouseVerificationRecordsModule,
        NotificationsModule,
      ],
    })
      .overrideProvider(EventEmitter2)
      .useValue({ emit, on: jest.fn(), removeAllListeners: jest.fn() })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(ProductionOrderPdfRendererService)
      .useValue({ render: renderPdf })
      .overrideProvider(EmailService)
      .useValue({ sendEmail })
      .overrideProvider(AuditLogsService)
      .useValue(audit)
      .overrideGuard(jwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest();
          req.user = {
            id: 5,
            permissions: [
              'warehouse-receipt-items.read-own',
              ...(req.headers['x-test-warehouse-approver']
                ? ['warehouse-verification-records.approve-warehouse']
                : []),
              ...(req.headers['x-test-orders']
                ? ['production-orders.list']
                : []),
            ],
          };
          return true;
        },
      })
      .overrideGuard(NetworkPolicyGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({
      warehouse_approved_at: null,
    });
    prisma.userApplications.findFirst.mockResolvedValue({ id: 1 });
    prisma.warehouseVerificationCodeSequence.update.mockResolvedValue({
      last_number: 1n,
    });
    prisma.warehouseReceiptItems.findUnique.mockResolvedValue({
      id: receipt.id,
    });
  });

  afterAll(() => app.close());

  it.each([
    [
      'personal',
      'personal@example.com,personal2@example.com',
      'default@example.com',
      'self@example.com',
      ['personal@example.com', 'personal2@example.com'],
    ],
    [
      'defaults',
      '',
      'default@example.com default2@example.com',
      'self@example.com',
      ['default@example.com', 'default2@example.com'],
    ],
    ['account', '', '', 'self@example.com', ['self@example.com']],
  ] as const)(
    'emails the receipt PDF to the %s recipients',
    async (_source, personal, defaults, account, recipients) => {
      const stamp = new Date('2026-11-29T08:00:00Z');
      prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({
        record_code: 'BMXM00009',
        location: 'Kho A',
        created_at: stamp,
        createdBy: { id: 5, name: 'Người lập' },
        warehouse_approved_at: stamp,
        warehouseReceiptItem: {
          ...receipt,
          received_at: stamp,
          unit: 'Cái',
          actual_quantity: '16',
        },
        participants: [],
        details: [
          { ...savedDetail, images: [] },
          {
            ...detailPayload,
            defect_type: 'QUANTITY',
            defect_description: 'Thiếu hàng',
            defect_rate: '0.001',
            proposed_action: 'Bổ sung hàng',
            images: [],
          },
          {
            ...detailPayload,
            defect_description: 'Bao bì bẩn',
            defect_rate: '2',
            proposed_action: null,
            images: [],
          },
        ],
      });
      const pdf = Buffer.from('%PDF-test');
      renderPdf.mockResolvedValue(pdf);
      sendEmail.mockResolvedValue({ provider: { status: 'success' } });
      prisma.warehouseVerificationRecords.update.mockImplementation(
        ({ data }) => ({ email_sent_at: data.email_sent_at }),
      );
      prisma.emailTypes.findUnique.mockResolvedValue({
        userRecipients: personal ? [{ email: personal }] : [],
        defaultRecipients: defaults ? { email: defaults } : null,
      });
      prisma.users.findUnique.mockResolvedValue({ email: account });

      const response = await request(app.getHttpServer())
        .post(`${route}/9/email`)
        .expect(200);
      expect(response.body).toEqual({
        recipients,
        email_sent_at: expect.any(String),
      });
      expect(prisma.warehouseVerificationRecords.update).toHaveBeenCalledWith({
        where: { id: 9 },
        data: {
          email_sent_at: new Date(response.body.email_sent_at as string),
          email_sent_by_id: 5,
        },
        select: { email_sent_at: true },
      });

      expect(prisma.emailTypes.findUnique).toHaveBeenCalledWith({
        where: { code: 'warehouse_verification_record' },
        include: {
          defaultRecipients: true,
          userRecipients: { where: { user_id: 5 } },
        },
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail).toHaveBeenCalledWith({
        recipients,
        subject:
          'BBXM - BMXM00009 - Nguyên liệu A - LOT-01 - Sai lỗi chất lượng, Sai lỗi số lượng',
        message: [
          'Gửi anh chị,',
          'Phòng KHKV gửi biên bản Nguyên liệu A - LOT-01 - Sai lỗi chất lượng, Sai lỗi số lượng như sau:',
          '1. Seal bị rách: 19,6%',
          'Yêu cầu: Cách ly',
          '2. Thiếu hàng: <0,01%',
          'Yêu cầu: Bổ sung hàng',
          '3. Bao bì bẩn: 2%',
          'Yêu cầu: Chưa có đề nghị xử lý.',
          'Trân trọng!',
        ].join('\n'),
        attachments: [
          {
            filename: 'bien-ban-xac-minh-BMXM00009.pdf',
            contentType: 'application/pdf',
            contentBase64: pdf.toString('base64'),
          },
        ],
      });

      sendEmail.mockResolvedValue({ provider: '<html>Sign in</html>' });
      await request(app.getHttpServer()).post(`${route}/9/email`).expect(502);
      expect(prisma.warehouseVerificationRecords.update).toHaveBeenCalledTimes(
        1,
      );
    },
  );

  it('rejects email until the warehouse approver has signed even when the participants have signed', async () => {
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({
      warehouseReceiptItem: receipt,
      participants: [{ approved_at: new Date() }],
      warehouse_approved_at: null,
    });
    await request(app.getHttpServer())
      .post(`${route}/9/email`)
      .expect(409)
      .expect(({ body }) => {
        expect(body.message).toBe(
          'Chỉ gửi email sau khi biên bản đã được phê duyệt.',
        );
      });
    expect(prisma.emailTypes.findUnique).not.toHaveBeenCalled();
    expect(renderPdf).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(prisma.warehouseVerificationRecords.update).not.toHaveBeenCalled();
  });

  it('rejects records that are invisible, linked to production, or lack a configured recipient', async () => {
    prisma.warehouseVerificationRecords.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ warehouseReceiptItem: null })
      .mockResolvedValueOnce({
        warehouseReceiptItem: receipt,
        warehouse_approved_at: new Date(),
      });
    prisma.emailTypes.findUnique.mockResolvedValue({ userRecipients: [] });
    prisma.users.findUnique.mockResolvedValue({ email: null });
    await request(app.getHttpServer()).post(`${route}/9/email`).expect(404);
    await request(app.getHttpServer())
      .post(`${route}/9/email`)
      .set('x-test-orders', 'true')
      .expect(400);
    await request(app.getHttpServer())
      .post(`${route}/9/email`)
      .expect(400)
      .expect(({ body }) => {
        expect(body.message).toBe(
          'Chưa cấu hình người nhận và tài khoản của bạn chưa có email.',
        );
      });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(renderPdf).not.toHaveBeenCalled();
    expect(prisma.warehouseVerificationRecords.update).not.toHaveBeenCalled();
  });

  it('downloads the receipt verification PDF with source data and escaped text', async () => {
    const approvedAt = new Date('2026-11-29T08:00:00Z');
    const creator = {
      id: 5,
      name: 'Người lập',
      username: 'creator',
      department: 'Kho',
    };
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({
      record_code: 'BMXM00009',
      location: 'Kho <A>',
      created_at: new Date('2026-11-28T18:04:05Z'),
      createdBy: creator,
      warehouseReceiptItem: {
        ...receipt,
        received_at: new Date(receipt.received_at),
        actual_quantity: '0',
        unit: null,
      },
      participants: [{ user: creator, approved_at: approvedAt }],
      warehouse_approved_at: approvedAt,
      warehouseApprovedBy: { name: 'Người duyệt', username: 'qa' },
      details: [{ ...savedDetail, note: 'Ghi chú A & B', images: [] }],
    });
    renderPdf.mockResolvedValue(Buffer.from('%PDF-test'));

    await request(app.getHttpServer())
      .get(`${route}/9/pdf`)
      .expect(200)
      .expect('Content-Type', /application\/pdf/)
      .expect(
        'Content-Disposition',
        'attachment; filename="bien-ban-xac-minh-BMXM00009.pdf"',
      );

    expect(prisma.warehouseVerificationRecords.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            { id: 9 },
            { OR: [{ warehouseReceiptItem: { is: { entered_by_id: 5 } } }] },
          ],
        },
      }),
    );
    const html = renderPdf.mock.calls[0][0] as string;
    for (const value of [
      'BMXM00009',
      'Kho &lt;A&gt;',
      'Nguyên liệu A (NL-01)',
      '28/11/2026',
      'Hôm nay ngày:</strong> 29/11/2026</p>',
      '0 Cái',
      '17,6 Cái',
      '(2,499/12,75 Cái)',
      '✓',
      'Ghi chú A &amp; B',
      '<strong>Phê duyệt của thủ kho hoặc TP KHKV</strong>',
      'Người duyệt',
      'class="watermark watermark-top" src="data:image/png;base64,',
      'class="watermark watermark-bottom" src="data:image/png;base64,',
    ]) {
      expect(html).toContain(value);
    }
    expect(html.match(/<td>Người lập<\/td>/g)).toHaveLength(1);
    expect(html).not.toContain('<section class="evidence-page">');
  });

  it('includes the same grouped evidence in the downloaded and emailed PDFs', async () => {
    const buffer = await sharp({
      create: { width: 32, height: 24, channels: 3, background: '#ed7400' },
    })
      .png()
      .toBuffer();
    const images = await saveVerificationImages(
      [
        {
          buffer,
          mimetype: 'image/png',
          originalname: 'Nắp <A>.png',
        } as Express.Multer.File,
      ],
      5,
      async (stored) => stored,
    );
    try {
      const stamp = new Date('2026-11-29T08:00:00Z');
      prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({
        record_code: 'BMXM00009',
        location: 'Kho A',
        created_at: stamp,
        createdBy: { id: 5, name: 'Người lập' },
        warehouse_approved_at: stamp,
        warehouseReceiptItem: {
          ...receipt,
          received_at: stamp,
          actual_quantity: null,
        },
        participants: [],
        details: [
          { ...savedDetail, images: [] },
          {
            ...detailPayload,
            defect_description: 'Móp nắp',
            images: [
              ...images,
              {
                storage_key: '00000000-0000-0000-0000-000000000000.png',
                original_filename: 'Anh-thieu.png',
              },
            ],
          },
        ],
      });
      prisma.emailTypes.findUnique.mockResolvedValue({
        userRecipients: [{ email: 'qa@example.com' }],
      });
      const pdf = Buffer.from('%PDF-appendix');
      renderPdf.mockResolvedValue(pdf);
      sendEmail.mockResolvedValue({ provider: { status: 'success' } });
      prisma.warehouseVerificationRecords.update.mockResolvedValue({
        email_sent_at: stamp,
      });

      await request(app.getHttpServer()).get(`${route}/9/pdf`).expect(200);
      await request(app.getHttpServer()).post(`${route}/9/email`).expect(200);
      const [downloadHtml, emailHtml] = renderPdf.mock.calls.map(
        ([html]) => html as string,
      );
      const exportTimestamp = /(@bottom-left \{ content: ")\d{2}\/\d{2}\/\d{4} \d{2}\/\d{2}\/\d{2}(";)/;
      expect(downloadHtml).toMatch(exportTimestamp);
      expect(emailHtml).toMatch(exportTimestamp);
      expect(emailHtml.replace(exportTimestamp, '$1$2')).toBe(
        downloadHtml.replace(exportTimestamp, '$1$2'),
      );
      expect(sendEmail.mock.calls[0][0].attachments[0].contentBase64).toBe(
        pdf.toString('base64'),
      );
      expect(downloadHtml).toContain('PHỤ LỤC HÌNH ẢNH');
      expect(downloadHtml).toContain('Lỗi số 2: Móp nắp');
      expect(downloadHtml).not.toContain('Lỗi số 1:');
      expect(downloadHtml).toContain('data:image/jpeg;base64,');
      expect(downloadHtml).toContain('Nắp &lt;A&gt;.png');
      expect(downloadHtml).toContain('Không thể hiển thị ảnh đính kèm.');
    } finally {
      await removeVerificationImages(images);
    }
  });

  it('rejects PDF export for production records and respects record visibility', async () => {
    prisma.warehouseVerificationRecords.findFirst
      .mockResolvedValueOnce({
        warehouseReceiptItem: null,
      })
      .mockResolvedValueOnce(null);
    await request(app.getHttpServer())
      .get(`${route}/9/pdf`)
      .set('x-test-orders', 'true')
      .expect(400);
    await request(app.getHttpServer()).get(`${route}/9/pdf`).expect(404);
    expect(renderPdf).not.toHaveBeenCalled();
  });

  it.each([
    [1n, 'BBXM0001'],
    [37n, 'BBXM0037'],
    [10000n, 'BBXM10000'],
  ])(
    'creates with the authenticated creator and formats sequence %s as %s',
    async (last_number, record_code) => {
      prisma.warehouseVerificationCodeSequence.update.mockResolvedValue({
        last_number,
      });
      const record = { id: 1, ...payload, record_code };
      prisma.warehouseVerificationRecords.create.mockResolvedValue(record);
      await request(app.getHttpServer())
        .post(route)
        .send({
          location: '  Kho A  ',
          warehouse_receipt_item_id: receipt.id,
        })
        .expect(201, record);
      expect(prisma.warehouseReceiptItems.findUnique).toHaveBeenCalledWith({
        where: { id: receipt.id },
        select: { id: true },
      });
      expect(
        prisma.warehouseVerificationCodeSequence.update,
      ).toHaveBeenCalledWith({
        where: { id: 2 },
        data: { last_number: { increment: 1n } },
      });
      expect(prisma.warehouseVerificationRecords.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            ...payload,
            record_code,
            created_by_id: 5,
            warehouse_receipt_item_id: receipt.id,
            production_order_id: null,
          },
        }),
      );
    },
  );

  it('signs warehouse approval at creation for an authorized creator and leaves participant signatures pending', async () => {
    prisma.users.count.mockResolvedValue(1);
    prisma.warehouseVerificationRecords.create.mockImplementation(({ data }) => ({
      id: 1,
      record_code: data.record_code,
      created_at: data.created_at,
      warehouse_approved_at: data.warehouse_approved_at,
    }));

    const response = await request(app.getHttpServer())
      .post(route)
      .set('x-test-warehouse-approver', 'true')
      .send({
        ...payload,
        warehouse_receipt_item_id: receipt.id,
        participant_user_ids: [7],
      })
      .expect(201);

    const { data } = prisma.warehouseVerificationRecords.create.mock.calls[0][0];
    expect(data).toMatchObject({
      created_by_id: 5,
      warehouse_approved_by_id: 5,
      warehouse_approved_at: expect.any(Date),
    });
    expect(data.participants).toEqual({ createMany: { data: [{ user_id: 7 }] } });
    expect(response.body.created_at).toBe(
      data.warehouse_approved_at.toISOString(),
    );
    expect(response.body.warehouse_approved_at).toBe(response.body.created_at);
    expect(prisma.notifications.createMany).toHaveBeenCalledTimes(1);
  });

  it.each([
    payload,
    { ...payload, warehouse_receipt_item_id: 8, production_order_id: 7 },
    { ...payload, warehouse_receipt_item_id: 8, created_by_id: 99 },
    { ...payload, warehouse_receipt_item_id: 8, warehouse_approved_by_id: 99 },
    { ...payload, warehouse_receipt_item_id: 8, record_code: 'BMXM00300' },
  ])('rejects invalid create payload %#', async (body) => {
    await request(app.getHttpServer()).post(route).send(body).expect(400);
    expect(prisma.warehouseVerificationRecords.create).not.toHaveBeenCalled();
  });

  it.each([
    [0n, 'BBXM0001'],
    [37n, 'BBXM0038'],
  ])('recovers a missing BBXM counter seeded from %s', async (seed, record_code) => {
    const sequence = prisma.warehouseVerificationCodeSequence;
    sequence.update
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('No record for update', {
          code: 'P2025',
          clientVersion: 'test',
        }),
      )
      .mockResolvedValueOnce({ last_number: seed + 1n });
    prisma.$queryRaw.mockResolvedValue([{ last_number: seed }]);
    prisma.warehouseVerificationRecords.create.mockResolvedValue({
      id: 9,
      record_code,
    });

    await request(app.getHttpServer())
      .post(route)
      .send({ ...payload, warehouse_receipt_item_id: receipt.id })
      .expect(201, { id: 9, record_code });
    expect(sequence.createMany).toHaveBeenCalledWith({
      data: [{ id: 2, last_number: seed }],
      skipDuplicates: true,
    });
    expect(sequence.update).toHaveBeenCalledTimes(2);
    expect(prisma.warehouseVerificationRecords.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ record_code }) }),
    );
  });

  it('returns a conflict if the selected receipt was removed before save', async () => {
    prisma.warehouseVerificationRecords.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Foreign key constraint', {
        code: 'P2003',
        clientVersion: 'test',
      }),
    );
    await request(app.getHttpServer())
      .post(route)
      .send({ ...payload, warehouse_receipt_item_id: receipt.id })
      .expect(409);
  });

  it('applies receipt visibility to both list and direct detail', async () => {
    const where = {
      OR: [{ warehouseReceiptItem: { is: { entered_by_id: 5 } } }],
    };
    prisma.warehouseVerificationRecords.findMany.mockResolvedValue([]);
    prisma.warehouseVerificationRecords.count.mockResolvedValue(0);
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue(null);
    await request(app.getHttpServer())
      .get(route)
      .query({ page: 2, limit: 10 })
      .expect(200, { data: [], page: 2, limit: 10, total: 0 });
    expect(prisma.warehouseVerificationRecords.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 10, take: 10 }),
    );
    expect(prisma.warehouseVerificationRecords.count).toHaveBeenCalledWith({
      where,
    });
    await request(app.getHttpServer()).get(`${route}/9`).expect(404);
    expect(prisma.warehouseVerificationRecords.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { AND: [{ id: 9 }, where] } }),
    );
  });

  it('opens an assigned record outside the normal scope without management access', async () => {
    prisma.warehouseVerificationRecords.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 9, participants: [{ user: { id: 5 } }] });
    await request(app.getHttpServer())
      .get(`${route}/9`)
      .expect(200, {
        id: 9,
        participants: [{ user: { id: 5 } }],
        can_manage: false,
        can_approve_warehouse: false,
      });
    expect(prisma.warehouseVerificationRecords.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 9, participants: { some: { user_id: 5 } } },
      }),
    );
  });

  it('lists each defect classification once without including detail rows', async () => {
    prisma.warehouseVerificationRecords.findMany.mockResolvedValue([
      {
        id: 9,
        details: [
          { defect_type: 'QUALITY' },
          { defect_type: 'QUANTITY' },
          { defect_type: 'QUALITY' },
        ],
      },
      { id: 10, details: [] },
    ]);
    prisma.warehouseVerificationRecords.count.mockResolvedValue(2);

    await request(app.getHttpServer())
      .get(route)
      .expect(200, {
        data: [
          { id: 9, defect_types: ['QUALITY', 'QUANTITY'] },
          { id: 10, defect_types: [] },
        ],
        total: 2,
        page: 1,
        limit: 20,
      });
  });

  it('scopes history to the visible record and its current and deleted details', async () => {
    prisma.warehouseVerificationRecords.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 9, details: [{ id: 15 }] });
    audit.findHistoricalEntityIds.mockResolvedValue([15, 16]);
    const result = {
      data: [],
      meta: { page: 2, limit: 10, total: 0, total_pages: 0 },
    };
    audit.findForEntities.mockResolvedValue(result);

    await request(app.getHttpServer())
      .get(`${route}/9/history`)
      .query({ page: 2, limit: 10 })
      .expect(200, result);

    expect(prisma.warehouseVerificationRecords.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 9, participants: { some: { user_id: 5 } } },
      }),
    );
    expect(audit.findHistoricalEntityIds).toHaveBeenCalledWith(
      'warehouse_verification_record_details',
      'verification_record_id',
      [9],
    );
    expect(audit.findForEntities).toHaveBeenCalledWith(
      [
        { entityType: 'warehouse_verification_records', ids: [9] },
        { entityType: 'warehouse_verification_record_details', ids: [15, 16] },
      ],
      { page: 2, limit: 10 },
    );
  });

  it('does not query audit logs for a record outside the detail scope or with forged filters', async () => {
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue(null);
    const http = request(app.getHttpServer());
    await http.get(`${route}/9/history`).expect(404);
    await http.get(`${route}/9/history`).query({ entity_id: '10' }).expect(400);
    expect(audit.findHistoricalEntityIds).not.toHaveBeenCalled();
    expect(audit.findForEntities).not.toHaveBeenCalled();
  });

  it('combines list filters with search and access scope before paging and counting', async () => {
    prisma.warehouseVerificationRecords.findMany.mockResolvedValue([]);
    prisma.warehouseVerificationRecords.count.mockResolvedValue(0);

    await request(app.getHttpServer())
      .get(route)
      .set('x-test-orders', 'true')
      .query({
        search: 'Kho',
        record_code: 'BBXM',
        item_code: ' BB00636 ',
        item_name: 'Dophazolin',
        lot_number: '101126',
        from_date: '2026-12-14',
        to_date: '2026-12-14',
        created_by: 'Phương',
        defect_type: 'QUALITY',
        warehouse_approval_status: 'signed',
        email_status: 'not_sent',
        page: 2,
        limit: 10,
      })
      .expect(200, { data: [], total: 0, page: 2, limit: 10 });

    const item = {
      item_code: 'BB00636',
      item: { is: { item_name: { contains: 'Dophazolin' } } },
    };
    const where = {
      AND: [
        {
          OR: [
            { warehouseReceiptItem: { is: { entered_by_id: 5 } } },
            { production_order_id: { not: null } },
          ],
        },
        {
          OR: [
            { record_code: { contains: 'Kho' } },
            { location: { contains: 'Kho' } },
          ],
        },
        { record_code: { contains: 'BBXM' } },
        {
          OR: [
            {
              warehouseReceiptItem: {
                is: { ...item, lot_number: { contains: '101126' } },
              },
            },
            {
              productionOrder: {
                is: { ...item, lot_no: { contains: '101126' } },
              },
            },
          ],
        },
        {
          created_at: {
            gte: new Date('2026-12-13T17:00:00.000Z'),
            lt: new Date('2026-12-14T17:00:00.000Z'),
          },
        },
        {
          createdBy: {
            is: {
              OR: [
                { name: { contains: 'Phương' } },
                { username: { contains: 'Phương' } },
                { email: { contains: 'Phương' } },
              ],
            },
          },
        },
        { details: { some: { defect_type: 'QUALITY' } } },
        { warehouse_approved_at: { not: null } },
        { email_sent_at: null },
      ],
    };
    expect(prisma.warehouseVerificationRecords.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 10, take: 10 }),
    );
    expect(prisma.warehouseVerificationRecords.count).toHaveBeenCalledWith({
      where,
    });
  });

  it.each([
    { from_date: '2026-12-15', to_date: '2026-12-14' },
    { from_date: '2026-02-30' },
    { defect_type: 'UNKNOWN' },
    { warehouse_approval_status: 'pending' },
    { email_status: 'unknown' },
  ])('rejects invalid list filters %j', async (query) => {
    await request(app.getHttpServer()).get(route).query(query).expect(400);
    expect(prisma.warehouseVerificationRecords.findMany).not.toHaveBeenCalled();
  });

  it('returns searchable receipts and restricts production lookup and create', async () => {
    prisma.warehouseReceiptItems.findMany.mockResolvedValue([receipt]);
    prisma.warehouseReceiptItems.count.mockResolvedValue(1);
    const result = await request(app.getHttpServer())
      .get(`${route}/subjects`)
      .query({ type: 'receipt', search: '  LOT-01  ' })
      .expect(200);
    expect(result.body.data[0]).toMatchObject({
      id: receipt.id,
      lot_number: receipt.lot_number,
      item_name: receipt.item.item_name,
      unit: 'Cái',
      suggested_quantity: '17.6',
    });
    expect(prisma.warehouseReceiptItems.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: expect.arrayContaining([{ lot_number: { contains: 'LOT-01' } }]),
        },
      }),
    );
    await request(app.getHttpServer())
      .get(`${route}/subjects?type=production_order`)
      .expect(403);
    await request(app.getHttpServer())
      .post(route)
      .send({ ...payload, production_order_id: 7 })
      .expect(403);
    expect(prisma.productionOrders.findMany).not.toHaveBeenCalled();
    expect(prisma.productionOrders.findUnique).not.toHaveBeenCalled();
  });

  it('blocks signed-in users without an active WMS assignment', async () => {
    prisma.userApplications.findFirst.mockResolvedValue(null);
    await request(app.getHttpServer()).get(route).expect(403);
    expect(prisma.warehouseVerificationRecords.findMany).not.toHaveBeenCalled();
  });

  it('searches participant options by name or username using a limited projection', async () => {
    const user = {
      id: 7,
      name: 'Nguyễn Văn A',
      username: 'van-a',
      avatar: 'https://example.com/avatar.png',
    };
    prisma.users.findMany.mockResolvedValue([user]);
    prisma.users.count.mockResolvedValue(1);
    await request(app.getHttpServer())
      .get(`${route}/participant-options`)
      .query({ search: '  Văn  ', page: 1, limit: 3 })
      .expect(200, { data: [user], total: 1, page: 1, limit: 3 });
    expect(prisma.users.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          deleted_at: null,
          userApplications: activeWms,
          OR: [
            { name: { contains: 'Văn' } },
            { username: { contains: 'Văn' } },
          ],
        },
        select: { id: true, name: true, username: true, avatar: true },
        take: 3,
      }),
    );
  });

  it('creates the record, participant links and a notification for each assignee', async () => {
    prisma.users.count.mockResolvedValue(2);
    prisma.warehouseVerificationRecords.create.mockResolvedValue({
      id: 1,
      record_code: 'BBXM0001',
    });
    await request(app.getHttpServer())
      .post(route)
      .send({
        ...payload,
        warehouse_receipt_item_id: receipt.id,
        participant_user_ids: [7, 10],
      })
      .expect(201);
    expect(prisma.users.count).toHaveBeenCalledWith({
      where: { id: { in: [7, 10] }, deleted_at: null, userApplications: activeWms },
    });
    expect(prisma.warehouseVerificationRecords.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          participants: {
            createMany: { data: [{ user_id: 7 }, { user_id: 10 }] },
          },
        }),
      }),
    );
    expect(prisma.notifications.createMany).toHaveBeenCalledWith({
      data: [7, 10].map((user_id) => ({
        user_id,
        actor_user_id: 5,
        type: notificationType,
        title: 'Yêu cầu xác nhận biên bản xác minh',
        message: 'Bạn được mời ký xác nhận biên bản BBXM0001.',
        action_url: '/verification-records/1',
      })),
    });
    expect(emit).toHaveBeenCalledWith(EventNames.WMS_NOTIFICATIONS_CHANGED, [7, 10]);
  });

  it('lists and counts WMS notifications and marks only the owner’s notification read', async () => {
    const notifications = prisma.notifications;
    const row = { id: 8, is_read: false, action_url: '/verification-records/9', type: notificationType };
    notifications.findMany.mockResolvedValue([row]);
    notifications.count.mockResolvedValue(1);
    notifications.findFirst.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
    notifications.update.mockResolvedValue({ ...row, is_read: true });
    const http = request(app.getHttpServer());
    await http.get('/notifications').query({ type: notificationType }).expect(200, {
      data: [row],
      meta: { page: 1, limit: 20, total: 1, total_pages: 1 },
    });
    expect(notifications.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { user_id: 5, type: notificationType } }),
    );
    await http
      .get('/notifications/unread-count')
      .query({ type: notificationType })
      .expect(200, { count: 1 });
    expect(notifications.count).toHaveBeenLastCalledWith({
      where: { user_id: 5, is_read: false, type: notificationType },
    });
    await http.patch('/notifications/8/read').expect(200, { ...row, is_read: true });
    await http.patch('/notifications/99/read').expect(404);
    expect(notifications.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 99, user_id: 5 } }),
    );
    expect(notifications.update).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(EventNames.WMS_NOTIFICATIONS_CHANGED, [5]);
  });

  it('only creates assignment notifications through the verification workflow', async () => {
    await request(app.getHttpServer())
      .post('/notifications')
      .send({
        user_id: 7,
        title: 'Yêu cầu xác nhận',
        message: 'Ký xác nhận biên bản',
        type: notificationType.toUpperCase(),
        action_url: '/verification-records/9',
      })
      .expect(403);
  });

  it('approves only the signed-in participant and keeps the original timestamp on retries', async () => {
    const participants = prisma.warehouseVerificationRecordParticipants;
    const participant = { approved_at: new Date('2026-11-29T08:00:00Z') };
    participants.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    participants.findFirst.mockResolvedValue(participant);
    const where = {
      verification_record_id: 9,
      user_id: 5,
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      await request(app.getHttpServer())
        .post(`${route}/9/participants/me/approve`)
        .send({ user_id: 99 })
        .expect(200, { approved_at: participant.approved_at.toISOString() });
    }
    expect(participants.updateMany).toHaveBeenCalledTimes(2);
    expect(participants.updateMany).toHaveBeenLastCalledWith({
      where: { ...where, approved_at: null },
      data: { approved_at: expect.any(Date) },
    });
    expect(participants.findFirst).toHaveBeenLastCalledWith({
      where,
      select: { approved_at: true },
    });
  });

  it('does not approve an unavailable participant or inaccessible record', async () => {
    const participants = prisma.warehouseVerificationRecordParticipants;
    participants.updateMany.mockResolvedValue({ count: 0 });
    participants.findFirst.mockResolvedValue(null);
    await request(app.getHttpServer())
      .post(`${route}/9/participants/me/approve`)
      .expect(404);
  });

  it('updates location and changes only added or removed participant links', async () => {
    const signed = { user: { id: 7 }, approved_at: '2026-11-29T08:00:00Z' };
    const updated = {
      id: 9,
      record_code: 'BMXM00009',
      location: 'Kho mới',
      warehouse_approved_at: null,
      participants: [signed, { user: { id: 22 }, approved_at: null }],
    };
    prisma.warehouseVerificationRecords.findUnique.mockResolvedValue({
      participants: [{ user_id: 7 }, { user_id: 10 }],
    });
    prisma.users.count.mockResolvedValue(1);
    prisma.warehouseVerificationRecords.update.mockResolvedValue(updated);
    await request(app.getHttpServer())
      .patch(`${route}/9`)
      .send({ location: '  Kho mới  ', participant_user_ids: [7, 22] })
      .expect(200, { ...updated, can_approve_warehouse: false, can_manage: true });
    expect(prisma.users.count).toHaveBeenCalledWith({
      where: { id: { in: [22] }, deleted_at: null, userApplications: activeWms },
    });
    expect(prisma.warehouseVerificationRecords.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 9,
          AND: [
            { OR: [{ warehouseReceiptItem: { is: { entered_by_id: 5 } } }] },
          ],
        },
        data: {
          location: 'Kho mới',
          participants: {
            deleteMany: { user_id: { in: [10] }, approved_at: null },
            createMany: { data: [{ user_id: 22 }] },
          },
        },
      }),
    );
    expect(prisma.notifications.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          user_id: 22,
          action_url: '/verification-records/9',
        }),
      ],
    });
    expect(emit).toHaveBeenCalledWith(EventNames.WMS_NOTIFICATIONS_CHANGED, [22]);
  });

  it('rejects trying to remove a participant who already signed', async () => {
    prisma.warehouseVerificationRecords.findUnique.mockResolvedValue({
      participants: [{ user_id: 7 }],
    });
    prisma.warehouseVerificationRecords.update.mockResolvedValue({
      participants: [{ user: { id: 7 }, approved_at: new Date() }],
    });
    await request(app.getHttpServer())
      .patch(`${route}/9`)
      .send({ location: 'Kho A', participant_user_ids: [] })
      .expect(409);
  });

  it('rejects an inaccessible record and edits to fields outside the edit form', async () => {
    prisma.warehouseVerificationRecords.findUnique.mockResolvedValue(null);
    await request(app.getHttpServer())
      .patch(`${route}/9`)
      .send({ location: 'Kho A', participant_user_ids: [] })
      .expect(404);
    await request(app.getHttpServer())
      .patch(`${route}/9`)
      .send({ location: 'Kho A', warehouse_approved_by_id: 5 })
      .expect(400);
    expect(prisma.warehouseVerificationRecords.update).not.toHaveBeenCalled();
  });

  it('still requires WMS access for warehouse approval', async () => {
    prisma.userApplications.findFirst.mockResolvedValue(null);
    await request(app.getHttpServer())
      .post(`${route}/9/warehouse-approval`)
      .set('x-test-warehouse-approver', 'true')
      .expect(403);
    expect(
      prisma.warehouseVerificationRecords.updateMany,
    ).not.toHaveBeenCalled();
  });

  it('requires the warehouse approval permission even when every participant has signed', async () => {
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({
      id: 9,
      warehouse_approved_at: null,
      participants: [{ approved_at: new Date() }],
    });
    const http = request(app.getHttpServer());
    const response = await http.get(`${route}/9`).expect(200);
    expect(response.body.can_approve_warehouse).toBe(false);
    await http.post(`${route}/9/warehouse-approval`).expect(403);
    expect(prisma.warehouseVerificationRecords.updateMany).not.toHaveBeenCalled();
  });

  it('only offers warehouse approval once every participant has signed', async () => {
    const signedAt = new Date('2026-11-29T08:00:00Z');
    const http = request(app.getHttpServer());
    for (const [participants, canApprove] of [
      [[], false],
      [[{ approved_at: signedAt }, { approved_at: null }], false],
      [[{ approved_at: signedAt }, { approved_at: signedAt }], true],
    ] as const) {
      prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({
        id: 9,
        warehouse_approved_at: null,
        participants,
      });
      const response = await http
        .get(`${route}/9`)
        .set('x-test-warehouse-approver', 'true')
        .expect(200);
      expect(response.body.can_approve_warehouse).toBe(canApprove);
    }
  });

  it('rejects a warehouse approval request when the required signatures are missing', async () => {
    prisma.warehouseVerificationRecords.updateMany.mockResolvedValue({
      count: 0,
    });
    const response = await request(app.getHttpServer())
      .post(`${route}/9/warehouse-approval`)
      .set('x-test-warehouse-approver', 'true')
      .expect(409);
    expect(response.body.message).toBe(
      'Biên bản cần có người tham gia và tất cả phải ký trước khi phê duyệt.',
    );
  });

  it('allows a user with the warehouse approval permission to sign and preserves a prior signature on retries', async () => {
    const approvedAt = new Date('2026-11-29T08:00:00Z');
    const warehouseApprovedBy = { id: 5, name: 'Warehouse approver', username: 'qa' };
    prisma.warehouseVerificationRecords.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({
      warehouse_approved_at: approvedAt,
      warehouseApprovedBy,
    });
    const where = {
      AND: [
        { id: 9 },
        { OR: [{ warehouseReceiptItem: { is: { entered_by_id: 5 } } }] },
      ],
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      await request(app.getHttpServer())
        .post(`${route}/9/warehouse-approval`)
        .set('x-test-warehouse-approver', 'true')
        .send({ warehouse_approved_by_id: 99 })
        .expect(200, {
          warehouse_approved_at: approvedAt.toISOString(),
          warehouseApprovedBy,
        });
    }
    expect(
      prisma.warehouseVerificationRecords.updateMany,
    ).toHaveBeenCalledTimes(2);
    expect(
      prisma.warehouseVerificationRecords.updateMany,
    ).toHaveBeenLastCalledWith({
      where: {
        ...where,
        warehouse_approved_at: null,
        participants: { some: {}, none: { approved_at: null } },
      },
      data: { warehouse_approved_by_id: 5, warehouse_approved_at: expect.any(Date) },
    });
    expect(
      prisma.warehouseVerificationRecords.findFirst,
    ).toHaveBeenLastCalledWith({
      where,
      select: {
        warehouse_approved_at: true,
        warehouseApprovedBy: { select: { id: true, name: true, username: true } },
      },
    });
  });

  it('keeps warehouse approval scoped to records the approver can see', async () => {
    prisma.warehouseVerificationRecords.updateMany.mockResolvedValue({
      count: 0,
    });
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue(null);
    await request(app.getHttpServer())
      .post(`${route}/9/warehouse-approval`)
      .set('x-test-warehouse-approver', 'true')
      .expect(404);
  });

  it('blocks record and defect mutations after warehouse approval', async () => {
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({
      warehouse_approved_at: new Date('2026-11-29T08:00:00Z'),
    });
    const http = request(app.getHttpServer());
    await http.patch(`${route}/9`).send({ location: 'Kho B' }).expect(409);
    await http.post(`${route}/9/details`).send(detailPayload).expect(409);
    await http
      .patch(`${route}/9/details/7`)
      .send({ note: 'Changed' })
      .expect(409);
    await http.delete(`${route}/9/details/7`).expect(409);
    expect(prisma.warehouseVerificationRecords.update).not.toHaveBeenCalled();
    expect(
      prisma.warehouseVerificationRecordDetails.create,
    ).not.toHaveBeenCalled();
    expect(
      prisma.warehouseVerificationRecordDetails.update,
    ).not.toHaveBeenCalled();
    expect(
      prisma.warehouseVerificationRecordDetails.delete,
    ).not.toHaveBeenCalled();
    expect(
      prisma.warehouseVerificationDetailImages.deleteMany,
    ).not.toHaveBeenCalled();
  });

  it.each([
    ['unsigned', null, []],
    ['warehouse-approved', new Date('2026-11-29T08:00:00Z'), [{ id: 1 }]],
  ] as const)('deletes a %s record with its details, evidence and notifications', async (_state, warehouse_approved_at, participants) => {
    const buffer = await sharp({
      create: { width: 16, height: 16, channels: 3, background: '#ed7400' },
    }).png().toBuffer();
    const images = await saveVerificationImages(
      [{ buffer, mimetype: 'image/png', originalname: 'Anh.png' } as Express.Multer.File],
      5,
      async (saved) => saved,
    );
    const [{ storage_key }] = images;
    try {
      prisma.notifications.findMany.mockResolvedValue([{ user_id: 7 }]);
      prisma.warehouseVerificationRecords.findUnique.mockResolvedValue({
        warehouse_approved_at,
        participants,
        details: [{ images }],
      });
      await request(app.getHttpServer()).delete(`${route}/9`).expect(204);
      expect(prisma.warehouseVerificationDetailImages.deleteMany).toHaveBeenCalledWith({
        where: { verificationDetail: { is: { verification_record_id: 9 } } },
      });
      expect(prisma.warehouseVerificationRecordDetails.deleteMany).toHaveBeenCalledWith({
        where: { verification_record_id: 9 },
      });
      expect(prisma.warehouseVerificationRecords.delete).toHaveBeenCalledWith({
        where: {
          id: 9,
          AND: [{ OR: [{ warehouseReceiptItem: { is: { entered_by_id: 5 } } }] }],
        },
      });
      expect(prisma.notifications.deleteMany).toHaveBeenCalledWith({
        where: { type: notificationType, action_url: '/verification-records/9' },
      });
      expect(emit).toHaveBeenCalledWith(EventNames.WMS_NOTIFICATIONS_CHANGED, [7]);
      expect(await findVerificationImage(storage_key, false)).toBeNull();
    } finally {
      await removeVerificationImages(images);
    }
  });

  it('blocks deletion outside the management scope or while awaiting warehouse approval after a participant signs', async () => {
    prisma.warehouseVerificationRecords.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        warehouse_approved_at: null,
        participants: [{ id: 1 }],
        details: [],
      });
    const http = request(app.getHttpServer());
    await http.delete(`${route}/9`).expect(404);
    await http.delete(`${route}/9`).expect(409);
    expect(prisma.warehouseVerificationRecordDetails.deleteMany).not.toHaveBeenCalled();
    expect(prisma.warehouseVerificationRecords.delete).not.toHaveBeenCalled();
    expect(prisma.notifications.deleteMany).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it('blocks deletion while the same verification record is being emailed', async () => {
    await app
      .get(WarehouseVerificationRecordsService)
      .withEmailOrDeleteLock(9, async () => {
        await request(app.getHttpServer()).delete(`${route}/9`).expect(409);
      });
    expect(prisma.warehouseVerificationRecords.delete).not.toHaveBeenCalled();
  });

  it('creates multiple inline defects and assigns each uploaded image to the right row', async () => {
    const image = await sharp({
      create: { width: 12, height: 12, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer();
    const stored: { storage_key: string }[] = [];
    const details = [
      detailPayload,
      { ...detailPayload, defect_description: 'Sai nhãn' },
      { ...detailPayload, defect_description: 'Móp bao bì' },
    ];
    prisma.warehouseVerificationRecords.create.mockImplementation(
      ({ data }) => {
        for (const row of data.details.create) {
          stored.push(...(row.images?.create ?? []));
        }
        return { id: 1 };
      },
    );
    try {
      await request(app.getHttpServer())
        .post(route)
        .field(
          'payload',
          JSON.stringify({
            ...payload,
            warehouse_receipt_item_id: receipt.id,
            defects: details.map((detail, index) => ({
              ...detail,
              image_count: index === 1 ? 0 : 1,
            })),
          }),
        )
        .attach('files', image, 'first.png')
        .attach('files', image, 'third.png')
        .expect(201, { id: 1 });
      expect(prisma.warehouseVerificationRecords.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            details: {
              create: details.map((detail, index) => ({
                ...detail,
                defect_rate: '19.6',
                created_by_id: 5,
                ...(index !== 1 && {
                  images: {
                    create: [
                      expect.objectContaining({
                        original_filename:
                          index === 0 ? 'first.png' : 'third.png',
                        uploaded_by_id: 5,
                      }),
                    ],
                  },
                }),
              })),
            },
          }),
        }),
      );
      expect(stored).toHaveLength(2);
      for (const { storage_key } of stored) {
        expect(await findVerificationImage(storage_key, false)).not.toBeNull();
      }
    } finally {
      await removeVerificationImages(stored);
    }
  });

  it('accepts 50 evidence images when creating a record or adding a detail', async () => {
    const image = await sharp({
      create: { width: 12, height: 12, channels: 3, background: 'red' },
    }).png().toBuffer();
    const stored: { storage_key: string }[] = [];
    prisma.warehouseVerificationRecords.create.mockImplementation(({ data }) => {
      stored.push(...data.details.create[0].images.create);
      return { id: 9 };
    });
    prisma.warehouseVerificationRecordDetails.create.mockImplementation(({ data }) => {
      stored.push(...data.images.create);
      return { id: 2 };
    });
    const http = request(app.getHttpServer());
    const create = http.post(route).field('payload', JSON.stringify({
      ...payload,
      warehouse_receipt_item_id: receipt.id,
      defects: [{ ...detailPayload, image_count: 50 }],
    }));
    for (let index = 0; index < 50; index++) {
      create.attach('files', image, `create-${index}.png`);
    }
    try {
      await create.expect(201, { id: 9 });
      expect(stored).toHaveLength(50);
      const addDetail = http.post(`${route}/9/details`).field(detailPayload);
      for (let index = 0; index < 50; index++) {
        addDetail.attach('files', image, `detail-${index}.png`);
      }
      await addDetail.expect(201, { id: 2 });
      expect(stored).toHaveLength(100);
    } finally {
      await removeVerificationImages(stored);
    }
  });

  it('rejects 51 evidence images in a single upload', async () => {
    const http = request(app.getHttpServer());
    const create = http.post(route).field('payload', JSON.stringify({
      ...payload,
      warehouse_receipt_item_id: receipt.id,
      defects: [
        { ...detailPayload, image_count: 50 },
        { ...detailPayload, image_count: 1 },
      ],
    }));
    const image = Buffer.from('image placeholder');
    for (const makeUpload of [
      () => create,
      () => http.post(`${route}/9/details`).field(detailPayload),
    ]) {
      const upload = makeUpload();
      for (let index = 0; index < 51; index++) {
        upload.attach('files', image, `${index}.png`);
      }
      await upload.expect(400).expect(({ body }) => {
        expect(body.message).toBe('Too many files');
      });
    }
    expect(prisma.warehouseVerificationRecords.create).not.toHaveBeenCalled();
    expect(prisma.warehouseVerificationRecordDetails.create).not.toHaveBeenCalled();
  });

  it.each([
    { defect: { ...detailPayload, defect_rate: '101' } },
    { defects: [detailPayload, { ...detailPayload, created_by_id: 99 }] },
    { defects: [{ ...detailPayload, image_count: 1 }] },
  ])(
    'rejects an invalid inline defect before creating the record',
    async (invalidDetails) => {
      await request(app.getHttpServer())
        .post(route)
        .send({
          ...payload,
          warehouse_receipt_item_id: receipt.id,
          ...invalidDetails,
        })
        .expect(400);
      expect(
        prisma.warehouseVerificationCodeSequence.update,
      ).not.toHaveBeenCalled();
      expect(prisma.warehouseVerificationRecords.create).not.toHaveBeenCalled();
    },
  );

  it('rejects duplicate or unavailable participants without consuming a record code', async () => {
    prisma.users.count.mockResolvedValue(1);
    for (const participant_user_ids of [
      [7, 7],
      [7, 10],
    ]) {
      await request(app.getHttpServer())
        .post(route)
        .send({
          ...payload,
          warehouse_receipt_item_id: receipt.id,
          participant_user_ids,
        })
        .expect(400);
    }
    expect(prisma.users.count).toHaveBeenCalledTimes(1);
    expect(
      prisma.warehouseVerificationCodeSequence.update,
    ).not.toHaveBeenCalled();
  });

  it('searches production codes and creates an order-linked record', async () => {
    const order = {
      id: 17,
      item_code: 'TP-17',
      production_order_code: 'LSX-17',
      lot_no: 'LOT-17',
      creation_date: '2026-11-28T02:00:00.000Z',
      planned_quatity: 500,
      item: { item_name: 'Thành phẩm B', unit: 'Hộp' },
    };
    prisma.productionOrders.findMany.mockResolvedValue([order]);
    prisma.productionOrders.count.mockResolvedValue(1);
    const record = {
      id: 3,
      ...payload,
      record_code: 'BBXM0001',
      productionOrder: order,
      warehouse_approved_at: null,
      participants: [],
    };
    prisma.warehouseVerificationRecords.create.mockResolvedValue(record);
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue(record);

    const response = await request(app.getHttpServer())
      .get(`${route}/subjects`)
      .query({ type: 'production_order', search: 'LSX-17' })
      .set('x-test-orders', 'true')
      .expect(200);
    expect(response.body.data[0]).toMatchObject({
      id: order.id,
      reference: order.production_order_code,
      lot_number: order.lot_no,
      unit: 'Hộp',
      suggested_quantity: 500,
    });
    prisma.productionOrders.findUnique.mockResolvedValue({ id: order.id });
    await request(app.getHttpServer())
      .post(route)
      .set('x-test-orders', 'true')
      .send({ ...payload, production_order_id: order.id })
      .expect(201, record);
    expect(prisma.warehouseVerificationRecords.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          ...payload,
          record_code: 'BBXM0001',
          created_by_id: 5,
          warehouse_receipt_item_id: null,
          production_order_id: order.id,
        },
      }),
    );
    await request(app.getHttpServer())
      .get(`${route}/3`)
      .set('x-test-orders', 'true')
      .expect(200, { ...record, can_approve_warehouse: false, can_manage: true });
  });

  it('adds details using the parent and signed-in user and includes details in the parent response', async () => {
    const detail = {
      ...savedDetail,
      id: 2,
      verification_record_id: 9,
      created_by_id: 5,
    };
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({ id: 9 });
    prisma.warehouseVerificationRecordDetails.create.mockResolvedValue(detail);

    await request(app.getHttpServer())
      .post(`${route}/9/details`)
      .send({ ...detailPayload, verified_quantity: 12.75 })
      .expect(201, detail);
    expect(
      prisma.warehouseVerificationRecordDetails.create,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ...savedDetail,
          verification_record_id: 9,
          created_by_id: 5,
        }),
      }),
    );
    const record = {
      id: 9,
      record_code: 'BMXM00009',
      details: [detail],
      warehouse_approved_at: null,
      participants: [],
    };
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue(record);
    await request(app.getHttpServer())
      .get(`${route}/9`)
      .expect(200, { ...record, can_approve_warehouse: false, can_manage: true });
    expect(
      prisma.warehouseVerificationRecords.findFirst,
    ).toHaveBeenLastCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          details: expect.objectContaining({ orderBy: { id: 'asc' } }),
          participants: expect.objectContaining({
            select: {
              user: {
                select: { id: true, name: true, username: true, avatar: true },
              },
              approved_at: true,
            },
          }),
        }),
      }),
    );
  });

  it.each([
    { verified_quantity: '0' },
    { defect_rate: '19.6' },
    { defect_quantity: '-1' },
    { defect_quantity: '12.751' },
    { defect_quantity: '0.0001' },
    { defect_quantity: null },
    { unit: '   ' },
    { defect_type: 'UNKNOWN' },
    { created_by_id: 99 },
  ])('rejects invalid detail inputs %j', async (invalidFields) => {
    await request(app.getHttpServer())
      .post(`${route}/9/details`)
      .send({ ...detailPayload, ...invalidFields })
      .expect(400);
    expect(
      prisma.warehouseVerificationRecordDetails.create,
    ).not.toHaveBeenCalled();
  });

  it('does not create a detail for an inaccessible parent', async () => {
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue(null);
    await request(app.getHttpServer())
      .post(`${route}/9/details`)
      .send(detailPayload)
      .expect(404);
    expect(
      prisma.warehouseVerificationRecordDetails.create,
    ).not.toHaveBeenCalled();
  });

  it('saves an uploaded image with the detail and serves it only through the scoped parent', async () => {
    const detailRoute = `${route}/9/details/2`;
    const image = await sharp({
      create: { width: 12, height: 12, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer();
    const files: { storage_key: string }[] = [];
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({ id: 9 });
    prisma.warehouseVerificationRecordDetails.create.mockImplementation(
      ({ data }) => {
        files.push(...data.images.create);
        return { id: 2, images: [{ id: 3, original_filename: 'photo.png' }] };
      },
    );

    try {
      await request(app.getHttpServer())
        .post(`${route}/9/details`)
        .field(detailPayload)
        .attach('files', image, 'photo.png')
        .expect(201, {
          id: 2,
          images: [{ id: 3, original_filename: 'photo.png' }],
        });
      expect(files).toEqual([
        expect.objectContaining({
          original_filename: 'photo.png',
          uploaded_by_id: 5,
        }),
      ]);

      prisma.warehouseVerificationRecordDetails.findUnique.mockResolvedValueOnce(
        { images: files },
      );
      await request(app.getHttpServer())
        .get(`${detailRoute}/images/3?thumbnail=true`)
        .expect('Content-Type', 'image/webp')
        .expect(200);
      expect(
        prisma.warehouseVerificationRecordDetails.findUnique,
      ).toHaveBeenCalledWith({
        where: {
          id: 2,
          verification_record_id: 9,
          verificationRecord: {
            is: {
              OR: [{ warehouseReceiptItem: { is: { entered_by_id: 5 } } }],
            },
          },
        },
        select: { images: { where: { id: 3 }, select: { storage_key: true } } },
      });

      prisma.warehouseVerificationRecordDetails.findUnique.mockResolvedValueOnce(
        null,
      );
      await request(app.getHttpServer())
        .get(`${route}/10/details/2/images/3`)
        .expect(404);

      prisma.warehouseVerificationRecordDetails.findUnique.mockResolvedValue({
        images: [{ id: 3, ...files[0] }],
      });
      await request(app.getHttpServer()).delete(detailRoute).expect(204);
      expect(
        prisma.warehouseVerificationDetailImages.deleteMany,
      ).toHaveBeenCalledWith({
        where: { verification_record_detail_id: 2, id: { in: [3] } },
      });
      await request(app.getHttpServer())
        .get(`${detailRoute}/images/3`)
        .expect(404);
    } finally {
      await removeVerificationImages(files);
    }
  });

  it('rejects an invalid image before creating a detail', async () => {
    prisma.warehouseVerificationRecords.findFirst.mockResolvedValue({ id: 9 });
    await request(app.getHttpServer())
      .post(`${route}/9/details`)
      .field(detailPayload)
      .attach('files', Buffer.from('invalid image'), 'photo.png')
      .expect(400);
    expect(
      prisma.warehouseVerificationRecordDetails.create,
    ).not.toHaveBeenCalled();
  });

  it('recalculates the percentage from the saved count when the checked quantity changes', async () => {
    const detailsRoute = `${route}/9/details/2`;
    prisma.warehouseVerificationRecordDetails.findUnique.mockResolvedValue({
      verified_quantity: new Prisma.Decimal(2),
      defect_quantity: new Prisma.Decimal(1),
      unit: 'Cái',
    });
    await request(app.getHttpServer())
      .patch(detailsRoute)
      .send({ verified_quantity: 0 })
      .expect(400);
    await request(app.getHttpServer())
      .patch(detailsRoute)
      .send({ defect_rate: 50 })
      .expect(400);
    expect(
      prisma.warehouseVerificationRecordDetails.update,
    ).not.toHaveBeenCalled();

    const patch = {
      verified_quantity: '3',
      note: null,
    };
    prisma.warehouseVerificationRecordDetails.update.mockResolvedValue({
      id: 2,
      ...patch,
      defect_rate: '33.3333333333333',
    });
    await request(app.getHttpServer())
      .patch(detailsRoute)
      .send(patch)
      .expect(200);
    expect(
      prisma.warehouseVerificationRecordDetails.update,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 2,
          verification_record_id: 9,
          verificationRecord: {
            is: {
              OR: [{ warehouseReceiptItem: { is: { entered_by_id: 5 } } }],
            },
          },
        }),
        data: { ...patch, defect_rate: '33.3333333333333' },
      }),
    );
  });

  it('preserves the historical rate when editing a note on a legacy detail', async () => {
    prisma.warehouseVerificationRecordDetails.update.mockResolvedValue({ id: 2 });
    await request(app.getHttpServer())
      .patch(`${route}/9/details/2`)
      .send({ note: 'Ghi chú cũ' })
      .expect(200);

    expect(prisma.warehouseVerificationRecordDetails.findUnique).not.toHaveBeenCalled();
    expect(prisma.warehouseVerificationRecordDetails.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { note: 'Ghi chú cũ' } }),
    );
  });

  it('deletes only through the specified accessible parent', async () => {
    prisma.warehouseVerificationRecordDetails.findUnique.mockResolvedValue({
      images: [],
    });
    prisma.warehouseVerificationRecordDetails.delete.mockResolvedValue({
      id: 2,
    });
    await request(app.getHttpServer())
      .delete(`${route}/9/details/2`)
      .expect(204);
    expect(
      prisma.warehouseVerificationRecordDetails.delete,
    ).toHaveBeenCalledWith({
      where: {
        id: 2,
        verification_record_id: 9,
        verificationRecord: {
          is: { OR: [{ warehouseReceiptItem: { is: { entered_by_id: 5 } } }] },
        },
      },
    });
    prisma.warehouseVerificationRecordDetails.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Not found', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );
    await request(app.getHttpServer())
      .delete(`${route}/10/details/2`)
      .expect(404);

    prisma.warehouseVerificationRecordDetails.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Foreign key constraint', {
        code: 'P2003',
        clientVersion: 'test',
      }),
    );
    await request(app.getHttpServer())
      .delete(`${route}/9/details/2`)
      .expect(409);
  });
});
