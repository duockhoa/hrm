import { Prisma } from '@prisma/client';
import { specificationFixture } from './production-specification.fixture';
import { createProductionSpecificationSnapshot } from './production-order-specification-snapshot';
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ProductionOrdersService } from './production-orders.service';
import { PrismaService } from 'src/prisma.service';
import ExcelJS from 'exceljs';
import { WarehouseReleaseExportService } from './exports/warehouse-release-export.service';
import { WeighingTicketExportService } from './exports/weighing-ticket-export.service';
import { PostWeighingMaterialCheckExportService } from './exports/post-weighing-material-check-export.service';
import { ProductionOrderExportService } from './exports/production-order-export.service';
import PizZip from 'pizzip';
import { ProductionOrderPdfRendererService } from './exports/production-order-pdf-renderer.service';
import { FeaturesService } from '../features/features.service';
import {
  buildItemFeatureConfig,
  createFeatureConfigSnapshot,
} from '../features/item-feature-config';
import { productionOrderDocumentControlInclude } from './production-order-document-controls.service';
import { SapB1ServiceLayerClient } from '../sap-b1-connector/sap-b1-service-layer.client';
import { auditContext } from '../../audit/audit-context';

const expectedProductionOrderUserSelect = {
  id: true,
  username: true,
  name: true,
  email: true,
  department: true,
  position: true,
};

const expectedProductionOrderFindInclude = {
  item: {
    include: {
      registration: true,
      productionSpecification: {
        include: {
          productLine: true,
          dosageForm: true,
        },
      },
    },
  },
  samplingRequests: {
    orderBy: {
      sent_at: 'desc',
    },
    take: 1,
    include: {
      sender: {
        select: expectedProductionOrderUserSelect,
      },
    },
  },
  samplingRecords: {
    include: {
      createdBy: {
        select: expectedProductionOrderUserSelect,
      },
    },
    orderBy: [
      {
        created_at: 'desc',
      },
      {
        id: 'desc',
      },
    ],
  },
  documentControl: {
    include: productionOrderDocumentControlInclude,
  },
};

describe('ProductionOrdersService', () => {
  let service: ProductionOrdersService;
  let warehouseReleaseExportService: WarehouseReleaseExportService;
  let weighingTicketExportService: WeighingTicketExportService;
  let postWeighingMaterialCheckExportService: PostWeighingMaterialCheckExportService;
  let productionOrderExportService: ProductionOrderExportService;
  let featuresService: {
    findConfigByItemCode: jest.Mock;
  };
  let sapB1Client: {
    resolveProductionOrderEntry: jest.Mock;
    getProductionOrderById: jest.Mock;
    getUnitOfMeasurements: jest.Mock;
  };
  let prismaService: {
    productionOrders: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    featuresService = {
      findConfigByItemCode: jest.fn(),
    };
    sapB1Client = {
      resolveProductionOrderEntry: jest.fn(),
      getProductionOrderById: jest.fn(),
      getUnitOfMeasurements: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductionOrdersService,
        WarehouseReleaseExportService,
        WeighingTicketExportService,
        PostWeighingMaterialCheckExportService,
        ProductionOrderExportService,
        {
          provide: ProductionOrderPdfRendererService,
          useValue: {
            render: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.7')),
          },
        },
        {
          provide: FeaturesService,
          useValue: featuresService,
        },
        {
          provide: SapB1ServiceLayerClient,
          useValue: sapB1Client,
        },
        {
          provide: PrismaService,
          useValue: {
            productionOrders: {
              findMany: jest.fn(),
              count: jest.fn(),
              findUnique: jest.fn(),
              update: jest.fn(),
            },
            $transaction: jest.fn((queries) => Promise.all(queries)),
          },
        },
      ],
    }).compile();

    service = module.get<ProductionOrdersService>(ProductionOrdersService);
    warehouseReleaseExportService = module.get<WarehouseReleaseExportService>(
      WarehouseReleaseExportService,
    );
    weighingTicketExportService = module.get<WeighingTicketExportService>(
      WeighingTicketExportService,
    );
    postWeighingMaterialCheckExportService =
      module.get<PostWeighingMaterialCheckExportService>(
        PostWeighingMaterialCheckExportService,
      );
    prismaService = module.get(PrismaService);
    productionOrderExportService = module.get(ProductionOrderExportService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('blocks SAP line reads outside the current production order scope', async () => {
    await auditContext.run(
      {
        request: { user: { id: 1 } },
        requestId: 'sap-scope',
        productionOrderScope: Promise.resolve({
          limit: 300,
          orderIds: [301, 300],
        }),
      },
      async () => {
        await expect(
          service.findProductionOrderLines(1),
        ).rejects.toBeInstanceOf(NotFoundException);
      },
    );
    expect(sapB1Client.getProductionOrderById).not.toHaveBeenCalled();
    expect(sapB1Client.getUnitOfMeasurements).not.toHaveBeenCalled();
  });

  it('returns production orders with PYCLM sending info', async () => {
    const sentAt = new Date('2026-05-28T08:00:00.000Z');
    const sender = {
      id: 7,
      username: 'binh',
      name: 'Binh',
      email: 'binh@example.com',
      department: 'QA',
      position: 'Manager',
    };
    const latestSamplingRequest = {
      id: 1,
      production_order_id: 2031,
      sender_id: 7,
      sender,
      location: 'Kiem nghiem',
      google_doc_url: 'https://docs.google.com/document/d/test',
      status: 'sent',
      sent_at: sentAt,
    };
    const productionOrders = [
      {
        id: 2031,
        item_code: 'TP00001',
        internal_notes: 'Ghi chu noi bo TP',
        samplingRequests: [latestSamplingRequest],
      },
      {
        id: 2030,
        item_code: 'TP00002',
        internal_notes: null,
        samplingRequests: [],
      },
    ];
    prismaService.productionOrders.findMany.mockResolvedValue(productionOrders);

    await expect(service.findAll()).resolves.toEqual([
      {
        ...productionOrders[0],
        productionSpecification: null,
        productionSpecificationSource: 'item',
        productionSpecificationCapturedAt: null,
        pyclm: {
          isSent: true,
          status: 'sent',
          googleDocUrl: 'https://docs.google.com/document/d/test',
          sentAt,
          location: 'Kiem nghiem',
          sender,
          latestSamplingRequest,
        },
      },
      {
        ...productionOrders[1],
        productionSpecification: null,
        productionSpecificationSource: 'item',
        productionSpecificationCapturedAt: null,
        pyclm: {
          isSent: false,
          status: null,
          googleDocUrl: null,
          sentAt: null,
          location: null,
          sender: null,
          latestSamplingRequest: null,
        },
      },
    ]);
    expect(prismaService.productionOrders.findMany).toHaveBeenCalledWith({
      include: expectedProductionOrderFindInclude,
      orderBy: {
        id: 'desc',
      },
    });
  });

  it.each([
    ['finished', 'TP00001', { startsWith: 'TP' }],
    ['semi-finished', 'BTP00001', { not: { startsWith: 'TP' } }],
  ])('returns a compact %s list without losing list/report fields', async (kind, itemCode, itemFilter) => {
    const lot = {
      id: 2031,
      item_code: itemCode,
      description: 'Product description',
      production_order_code: 'ORDER-2031',
      lot_no: 'LOT-2031',
      status: 'boposReleased',
      planned_quatity: 20000,
      unit: 'Box',
      creation_date: new Date('2026-10-01'),
      start_date: new Date('2026-10-02'),
      date_manufacture: '2026-10-03',
      expire_date: '2029-10-03',
      item: { item_code: itemCode, item_name: 'Product name', unit: 'Box' },
      documentControl: {
        batch_record_issued_at: new Date('2026-10-01'),
        batch_record_received_at: null,
        warehouse_release_received_at: null,
        test_certificate_received_at: null,
      },
    };
    prismaService.productionOrders.findMany.mockResolvedValue([
      { ...lot, samplingRequests: [{ status: 'sent' }] },
      { ...lot, id: 2030, documentControl: null, samplingRequests: [] },
      { ...lot, id: 2029, samplingRequests: [{ status: 'pending' }] },
    ]);

    const result = await (kind === 'finished'
      ? service.findFinishedProducts()
      : service.findSemiFinishedProducts());

    expect(result).toEqual([
      { ...lot, pyclm: { isSent: true } },
      { ...lot, id: 2030, documentControl: null, pyclm: { isSent: false } },
      { ...lot, id: 2029, pyclm: { isSent: false } },
    ]);
    const query = prismaService.productionOrders.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ item_code: itemFilter });
    expect(query.orderBy).toEqual({ id: 'desc' });
    expect(query).not.toHaveProperty('include');
    expect(query).not.toHaveProperty('take');
    expect(query).not.toHaveProperty('skip');
    expect(Object.keys(query.select).sort()).toEqual([
      ...Object.keys(lot), 'samplingRequests',
    ].sort());
    expect(query.select.item).toEqual({
      select: { item_code: true, item_name: true, unit: true },
    });
    expect(query.select.documentControl).toEqual({
      select: Object.fromEntries(Object.keys(lot.documentControl).map((key) => [key, true])),
    });
    expect(query.select.samplingRequests).toEqual({
      orderBy: { sent_at: 'desc' }, take: 1, select: { status: true },
    });
  });

  it('paginates both dispatch lot types together by date and id', async () => {
    prismaService.productionOrders.findMany.mockResolvedValue([]);
    prismaService.productionOrders.count.mockResolvedValue(45);
    const result = await service.findDispatchLots({ lot_number: '001', page: 2, limit: 20 });
    expect(result).toEqual({ data: [], total: 45, page: 2, limit: 20 });
    const args = prismaService.productionOrders.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ AND: [{ lot_no: { contains: '001' } }] });
    expect(args.orderBy).toEqual([{ creation_date: 'desc' }, { id: 'desc' }]);
    expect(args.skip).toBe(20);
    expect(prismaService.productionOrders.count).toHaveBeenCalledWith({ where: args.where });
  });

  it.each([true, false])('filters before pagination and counts using the same scoped where (finished=%s)', async (finished) => {
    prismaService.productionOrders.findMany.mockResolvedValue([]);
    prismaService.productionOrders.count.mockResolvedValue(45);
    const query = { search: 'aspirin 001', page: 2, limit: 20 };
    const result = await (finished ? service.findFinishedProducts(query) : service.findSemiFinishedProducts(query));
    expect(result).toEqual({ data: [], total: 45, page: 2, limit: 20 });
    const args = prismaService.productionOrders.findMany.mock.calls[0][0];
    expect(args).toMatchObject({ take: 20, skip: 20, orderBy: { id: 'desc' } });
    expect(args.where.AND).toHaveLength(2);
    expect(prismaService.productionOrders.count).toHaveBeenCalledWith({ where: args.where });
    expect(prismaService.$transaction).toHaveBeenCalledWith(expect.any(Array), { isolationLevel: 'RepeatableRead' });
  });

  it.each([
    [{ page: 2 }, 2, 50, 50],
    [{ limit: 10 }, 1, 10, 0],
  ])('defaults missing pagination values for %j', async (query, page, limit, skip) => {
    prismaService.productionOrders.findMany.mockResolvedValue([]);
    prismaService.productionOrders.count.mockResolvedValue(0);
    expect(await service.findFinishedProducts(query)).toEqual({ data: [], total: 0, page, limit });
    expect(prismaService.productionOrders.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip, take: limit }));
  });

  it('keeps array responses for search without pagination and avoids count queries', async () => {
    prismaService.productionOrders.findMany.mockResolvedValue([]);
    expect(await service.findFinishedProducts({ search: 'aspirin' })).toEqual([]);
    expect(prismaService.productionOrders.count).not.toHaveBeenCalled();
    expect(prismaService.productionOrders.findMany.mock.calls[0][0]).not.toHaveProperty('take');
  });

  it('returns a production order by id with PYCLM sending info and saved registration number', async () => {
    const sentAt = new Date('2026-05-28T08:00:00.000Z');
    const sender = {
      id: 7,
      username: 'binh',
      name: 'Binh',
      email: 'binh@example.com',
      department: 'QA',
      position: 'Manager',
    };
    const latestSamplingRequest = {
      id: 1,
      production_order_id: 2031,
      sender_id: 7,
      sender,
      location: 'Kiem nghiem',
      google_doc_url: 'https://docs.google.com/document/d/test',
      status: 'sent',
      sent_at: sentAt,
    };
    const productionOrder = {
      id: 2031,
      item_code: 'TP00001',
      internal_notes: 'Ghi chu noi bo TP',
      registrationNumber: {
        id: 1,
        production_order_id: 2031,
        registration_id: 583,
        registration_number: 'VD-12345-26',
        registration: {
          id: 583,
          registration_number: 'VD-12345-26',
        },
      },
      samplingRequests: [latestSamplingRequest],
    };
    const featureConfig = {
      item_code: 'TP00001',
      actions: [
        {
          feature_id: 1,
          key: 'create_environment_check',
          kind: 'action',
          label: 'Nhập nhiệt độ/độ ẩm',
          order: 10,
          enabled: true,
        },
      ],
      sections: [],
      features: [
        {
          feature_id: 1,
          key: 'create_environment_check',
          kind: 'action',
          label: 'Nhập nhiệt độ/độ ẩm',
          order: 10,
          enabled: true,
        },
      ],
    };
    prismaService.productionOrders.findUnique.mockResolvedValue(
      productionOrder,
    );
    featuresService.findConfigByItemCode.mockResolvedValue(featureConfig);

    await expect(service.findProductionOrderById(2031)).resolves.toEqual({
      ...productionOrder,
      productionSpecification: null,
      productionSpecificationSource: 'item',
      productionSpecificationCapturedAt: null,
      pyclm: {
        isSent: true,
        status: 'sent',
        googleDocUrl: 'https://docs.google.com/document/d/test',
        sentAt,
        location: 'Kiem nghiem',
        sender,
        latestSamplingRequest,
      },
      featureConfig,
    });
    expect(prismaService.productionOrders.findUnique).toHaveBeenCalledWith({
      where: {
        id: 2031,
      },
      include: {
        ...expectedProductionOrderFindInclude,
        registrationNumber: {
          include: {
            registration: true,
          },
        },
      },
    });
    expect(featuresService.findConfigByItemCode).toHaveBeenCalledWith(
      'TP00001',
    );
  });

  it('updates change content without modifying SAP-synced fields', async () => {
    const updatedProductionOrder = {
      id: 2031,
      change_content: 'Điều chỉnh quy cách đóng gói theo QA.',
    };
    prismaService.productionOrders.findUnique.mockResolvedValue({ id: 2031 });
    prismaService.productionOrders.update.mockResolvedValue(
      updatedProductionOrder,
    );

    await expect(
      service.updateChangeContent(2031, {
        change_content: '  Điều chỉnh quy cách đóng gói theo QA.  ',
      }),
    ).resolves.toBe(updatedProductionOrder);
    expect(prismaService.productionOrders.update).toHaveBeenCalledWith({
      where: { id: 2031 },
      data: {
        change_content: 'Điều chỉnh quy cách đóng gói theo QA.',
      },
    });
  });

  it('returns frozen quality limits in both the detail API and the specification endpoint', async () => {
    const master = specificationFixture();
    const snapshot = createProductionSpecificationSnapshot(
      'TP00063',
      master,
      new Date(),
      7,
    );
    master.disintegration_time_allowed_limit = new Prisma.Decimal('99');
    prismaService.productionOrders.findUnique.mockResolvedValue({
      id: 2031,
      item_code: 'TP00063',
      item: { item_name: 'Test', productionSpecification: master },
      samplingRequests: [],
      documentControl: { production_specification_snapshot: snapshot },
    });
    featuresService.findConfigByItemCode.mockResolvedValue(
      buildItemFeatureConfig('TP00063', []),
    );
    const detail = await service.findProductionOrderById(2031);
    expect(detail).toMatchObject({
      productionSpecificationSource: 'snapshot',
      productionSpecification: { disintegration_time_allowed_limit: '45' },
      item: {
        item_name: 'Test',
        productionSpecification: { disintegration_time_allowed_limit: '45' },
      },
    });
    expect(await service.findProductionOrderSpecification(2031)).toMatchObject({
      productionSpecificationSource: 'snapshot',
      productionSpecification: { disintegration_time_allowed_limit: '45' },
    });
  });

  it('uses current quality limits for legacy lots and returns 404 for missing orders', async () => {
    const specification = specificationFixture();
    prismaService.productionOrders.findUnique.mockResolvedValue({
      item_code: 'TP00063',
      item: { productionSpecification: specification },
    });
    expect(await service.findProductionOrderSpecification(2031)).toEqual({
      productionSpecification: specification,
      productionSpecificationSource: 'item',
      productionSpecificationCapturedAt: null,
    });
    prismaService.productionOrders.findUnique.mockResolvedValue(null);
    await expect(
      service.findProductionOrderSpecification(9999),
    ).rejects.toThrow(NotFoundException);
  });

  it('returns the stored dossier configuration instead of changed item settings', async () => {
    const config = buildItemFeatureConfig('TP00001', [
      {
        feature_id: 1,
        key: 'environment_checks',
        kind: 'section',
        label: 'Nhiệt độ/độ ẩm',
        group_name: null,
        order: 10,
        enabled: true,
        required: false,
      },
    ]);
    prismaService.productionOrders.findUnique.mockResolvedValue({
      id: 2031,
      item_code: 'TP00001',
      samplingRequests: [],
      documentControl: {
        feature_config_snapshot: createFeatureConfigSnapshot(
          config,
          new Date(),
        ),
      },
    });
    const result = await service.findProductionOrderById(2031);
    expect(result?.featureConfig).toMatchObject(config);
    expect(featuresService.findConfigByItemCode).not.toHaveBeenCalled();
  });

  it('passes the same stored configuration to the batch report exporter', async () => {
    const config = buildItemFeatureConfig('TP00001', []);
    prismaService.productionOrders.findUnique.mockResolvedValue({
      id: 2031,
      item_code: 'TP00001',
      item: {},
      samplingRequests: [],
      documentControl: {
        production_specification_snapshot:
          createProductionSpecificationSnapshot('TP00001', null, new Date(), 7),
        feature_config_snapshot: createFeatureConfigSnapshot(
          config,
          new Date(),
        ),
      },
    });
    sapB1Client.getProductionOrderById.mockRejectedValue(new Error('offline'));
    const exporter = jest
      .spyOn(productionOrderExportService, 'exportBatchReport')
      .mockResolvedValue({
        buffer: Buffer.from('pdf'),
        contentType: 'application/pdf',
        filename: 'report.pdf',
      });
    await service.exportBatchReport(2031);
    expect(exporter).toHaveBeenCalledWith(
      expect.objectContaining({
        featureConfig: expect.objectContaining(config),
        productionSpecification: null,
        productionSpecificationSource: 'snapshot',
        item: { productionSpecification: null },
      }),
      undefined,
      undefined,
    );
    expect(featuresService.findConfigByItemCode).not.toHaveBeenCalled();
  });

  it('allows change content to be cleared', async () => {
    prismaService.productionOrders.findUnique.mockResolvedValue({ id: 2031 });
    prismaService.productionOrders.update.mockResolvedValue({
      id: 2031,
      change_content: null,
    });

    await expect(
      service.updateChangeContent(2031, { change_content: '' }),
    ).resolves.toEqual({ id: 2031, change_content: null });
  });

  it('rejects an invalid or missing change content value', async () => {
    await expect(service.updateChangeContent(2031, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.updateChangeContent(2031, { change_content: 123 as never }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects change content for a missing production order', async () => {
    prismaService.productionOrders.findUnique.mockResolvedValue(null);

    await expect(
      service.updateChangeContent(2031, { change_content: 'Điều chỉnh' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('loads dispatch lines by SAP entry and checks their parent lot', async () => {
    prismaService.productionOrders.findUnique.mockResolvedValue({
      id: 3689, item_code: 'BTP01', lot_no: '0291226',
    });
    sapB1Client.resolveProductionOrderEntry.mockResolvedValue(8040);
    sapB1Client.getUnitOfMeasurements.mockResolvedValue([]);
    const order = {
      DocumentNumber: 3689,
      ItemNo: 'BTP01',
      U_SL: '0291226',
      ProductionOrderLines: [{ ItemNo: 'NL01', IssuedQuantity: 0 }],
    };
    sapB1Client.getProductionOrderById.mockResolvedValue(order);
    await expect(service.findDispatchLotLines(3689)).resolves.toMatchObject(
      order.ProductionOrderLines,
    );
    expect(sapB1Client.getProductionOrderById).toHaveBeenCalledWith(8040);
    sapB1Client.getProductionOrderById.mockResolvedValue({ ...order, U_SL: 'OTHER' });
    await expect(service.findDispatchLotLines(3689)).rejects.toThrow('không khớp');
  });

  it('returns production order lines joined with production order stages', async () => {
    sapB1Client.getProductionOrderById.mockResolvedValue({
      ProductionOrderLines: [
        {
          LineNumber: 0,
          ItemNo: 'MMCC5',
          StageID: 1,
          UoMEntry: 160,
        },
        {
          LineNumber: 7,
          ItemNo: 'BB00075',
          StageID: 2,
          UoMEntry: 172,
        },
        {
          LineNumber: 99,
          ItemNo: 'UNKNOWN',
          StageID: 999,
          UoMEntry: 999,
        },
      ],
      ProductionOrdersStages: [
        {
          StageID: 1,
          Name: 'Nguồn lực',
        },
        {
          StageID: 2,
          Name: 'Đóng gói',
        },
      ],
    });
    sapB1Client.getUnitOfMeasurements.mockResolvedValue([
      {
        AbsEntry: 160,
        Code: 'kg',
        Name: 'kg',
      },
      {
        AbsEntry: 172,
        Code: 'Cái',
        Name: 'Cái',
      },
    ]);

    await expect(service.findProductionOrderLines(2031)).resolves.toEqual([
      {
        LineNumber: 0,
        ItemNo: 'MMCC5',
        StageID: 1,
        UoMEntry: 160,
        ProductionOrdersStage: {
          StageID: 1,
          Name: 'Nguồn lực',
        },
        UnitOfMeasurement: {
          AbsEntry: 160,
          Code: 'kg',
          Name: 'kg',
        },
      },
      {
        LineNumber: 7,
        ItemNo: 'BB00075',
        StageID: 2,
        UoMEntry: 172,
        ProductionOrdersStage: {
          StageID: 2,
          Name: 'Đóng gói',
        },
        UnitOfMeasurement: {
          AbsEntry: 172,
          Code: 'Cái',
          Name: 'Cái',
        },
      },
      {
        LineNumber: 99,
        ItemNo: 'UNKNOWN',
        StageID: 999,
        UoMEntry: 999,
        ProductionOrdersStage: null,
        UnitOfMeasurement: null,
      },
    ]);
    expect(sapB1Client.getProductionOrderById).toHaveBeenCalledWith(2031);
    expect(sapB1Client.getUnitOfMeasurements).toHaveBeenCalled();
  });

  it('exports a finished product production order to a docx buffer', async () => {
    const productionOrder = {
      id: 2031,
      item_code: 'TPEGU01',
      status: 'R',
      type: 'S',
      planned_quatity: 10000,
      creation_date: new Date('2026-01-20T00:00:00.000Z'),
      origin: null,
      warehouse: 'K-TP',
      unit: 'Lọ',
      start_date: new Date('2026-01-26T00:00:00.000Z'),
      description: 'EUCIGA 5 ml',
      date_manufacture: '2026-01-26',
      expire_date: '2029-01-26',
      lot_no: '0030126',
      packing_specification: '5ml/goi x 30 goi/hop x 30 hop/kien',
      production_order_code: 'LPC3/TPEUG01-003/2026',
      remarks: 'The tich pha che: 1060 L',
      item: {
        item_code: 'TPEGU01',
        item_name: 'EUCIGA 5 ml',
        unit: 'Hop',
        dk_code: null,
        registration_id: null,
        registration: {
          id: 583,
          registration_number: 'VD-12345-26',
          product_name: 'EUCIGA 5 ml',
          created_at: new Date('2026-01-01T00:00:00.000Z'),
          updated_at: new Date('2026-01-01T00:00:00.000Z'),
          deleted_at: null,
        },
        created_at: new Date('2026-01-01T00:00:00.000Z'),
        update_at: new Date('2026-01-01T00:00:00.000Z'),
        deleted_at: null,
      },
    };
    prismaService.productionOrders.findUnique.mockResolvedValue(
      productionOrder,
    );

    const exportedFile = await service.exportProductionOrder(2031);

    expect(prismaService.productionOrders.findUnique).toHaveBeenCalledWith({
      where: {
        id: 2031,
      },
      include: {
        item: {
          include: {
            registration: true,
          },
        },
      },
    });
    expect(exportedFile.filename).toBe(
      'Lenh san xuat EUCIGA 5 ml 0030126.docx',
    );
    expect(exportedFile.contentType).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(Buffer.isBuffer(exportedFile.buffer)).toBe(true);

    const documentXml = new PizZip(exportedFile.buffer)
      .file('word/document.xml')
      ?.asText();

    expect(documentXml).toContain('TPEGU01');
    expect(documentXml).toContain('EUCIGA 5 ml');
    expect(documentXml).toContain('LPC3/TPEUG01-003/2026');
    expect(documentXml).toContain('10.000 lọ');
    expect(documentXml).toContain('260126');
    expect(documentXml).toContain('260129');
    expect(documentXml).toContain('VD-12345-26');
    expect(documentXml).not.toContain('TGĐ Sản xuất');
    expect(documentXml).not.toContain('{{item_code}}');
  });

  it('returns 404 for a missing batch report order', async () => {
    prismaService.productionOrders.findUnique.mockResolvedValue(null);
    await expect(service.exportBatchReport(999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it.each(['TP001', 'BTP001'])(
    'exports a PDF batch report for %s',
    async (itemCode) => {
      prismaService.productionOrders.findUnique.mockResolvedValue({
        id: 1,
        item_code: itemCode,
        item: { item_name: 'Dược Khoa' },
        lot_no: '001',
        planned_quatity: 100,
        unit: 'Lọ',
      });
      const file = await service.exportBatchReport(1);
      expect(file.contentType).toBe('application/pdf');
      expect(file.filename).toBe('Bao cao lo san xuat Dược Khoa 001.pdf');
      expect(file.buffer.toString()).toBe('%PDF-1.7');
      expect(prismaService.productionOrders.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 1 },
          include: expect.objectContaining({
            volumeChecks: {
              include: {
                createdBy: { select: { name: true, username: true } },
              },
              orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            },
            semiFinishedProductNetWeightChecks: {
              include: {
                createdBy: { select: { name: true, username: true } },
              },
              orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            },
            semiFinishedProductGrossWeightChecks: {
              include: {
                createdBy: { select: { name: true, username: true } },
              },
              orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            },
            leakTightnessChecks: {
              include: {
                createdBy: { select: { name: true, username: true } },
              },
              orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            },
            semiFinishedProductSummaries: {
              include: {
                createdBy: { select: { name: true, username: true } },
              },
              orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            },
            hygieneChecks: {
              include: {
                createdBy: { select: { name: true, username: true } },
              },
              orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            },
            environmentChecks: {
              include: {
                createdBy: { select: { name: true, username: true } },
              },
              orderBy: [{ checked_at: 'asc' }, { id: 'asc' }],
            },
          }),
        }),
      );
    },
  );

  it('exports a semi-finished product production order with the BTP template', async () => {
    const productionOrder = {
      id: 2032,
      item_code: 'BTP00001',
      status: 'R',
      type: 'S',
      planned_quatity: 500,
      creation_date: new Date('2026-06-01T00:00:00.000Z'),
      origin: null,
      warehouse: 'K-BTP',
      unit: 'Kg',
      start_date: new Date('2026-06-02T00:00:00.000Z'),
      description: 'Bán thành phẩm test',
      date_manufacture: '2026-06-02',
      expire_date: '2027-06-02',
      lot_no: '0010626',
      packing_specification: null,
      production_order_code: 'LSX/BTP00001-001/2026',
      remarks: null,
      item: {
        item_code: 'BTP00001',
        item_name: 'Bán thành phẩm test',
        unit: 'Kg',
        dk_code: null,
        registration_id: null,
        registration: {
          id: 584,
          registration_number: 'BTP-67890-26',
          product_name: 'Bán thành phẩm test',
          created_at: new Date('2026-06-01T00:00:00.000Z'),
          updated_at: new Date('2026-06-01T00:00:00.000Z'),
          deleted_at: null,
        },
        created_at: new Date('2026-06-01T00:00:00.000Z'),
        update_at: new Date('2026-06-01T00:00:00.000Z'),
        deleted_at: null,
      },
    };
    prismaService.productionOrders.findUnique.mockResolvedValue(
      productionOrder,
    );

    const exportedFile = await service.exportProductionOrder(2032);

    expect(prismaService.productionOrders.findUnique).toHaveBeenCalledWith({
      where: {
        id: 2032,
      },
      include: {
        item: {
          include: {
            registration: true,
          },
        },
      },
    });
    expect(exportedFile.filename).toBe(
      'Lenh san xuat Bán thành phẩm test 0010626.docx',
    );
    expect(Buffer.isBuffer(exportedFile.buffer)).toBe(true);

    const documentXml = new PizZip(exportedFile.buffer)
      .file('word/document.xml')
      ?.asText();

    expect(documentXml).toContain('BTP00001');
    expect(documentXml).toContain('Bán thành phẩm test');
    expect(documentXml).toContain('LSX/BTP00001-001/2026');
    expect(documentXml).toContain('500 kg');
    expect(documentXml).toContain('020626');
    expect(documentXml).toContain('020627');
    expect(documentXml).toContain('BTP-67890-26');
    expect(documentXml).toContain('PGĐ');
    expect(documentXml).not.toContain('{{item_code}}');
  });

  it('exports production order lines to an xlsx buffer', async () => {
    sapB1Client.getProductionOrderById.mockResolvedValue({
      ItemNo: 'TP00063',
      InventoryUOM: 'Kg',
      PlannedQuantity: 1000,
      ProductDescription: 'Thanh pham test',
      U_SL: '010126',
      U_MLSX: 'TP00063-1090526-2031',
      ProductionOrderLines: [
        {
          DocumentAbsoluteEntry: 2031,
          LineNumber: 7,
          VisualOrder: 7,
          ItemNo: 'BB00075',
          ItemName:
            'Bang dinh in logo Duoc Khoa loai dai dung cho dong goi thanh pham',
          ItemType: 'pit_Item',
          StageID: 2,
          UoMEntry: 172,
          PlannedQuantity: 1.5,
          Warehouse: 'K-KHKV',
          StartDate: '2026-05-08',
          U_SL: '010126',
          U_HSD: '2028-05-03',
        },
        {
          DocumentAbsoluteEntry: 2031,
          LineNumber: 8,
          VisualOrder: 8,
          ItemNo: 'BB00076',
          ItemName: 'Mang nhom',
          ItemType: 'pit_Item',
          StageID: 3,
          UoMEntry: 172,
          PlannedQuantity: 2,
          Warehouse: 'K-KHKV',
          StartDate: '2026-05-08',
          U_SL: '010126-A001',
          U_HSD: '2028-05-03',
        },
      ],
      ProductionOrdersStages: [
        {
          StageID: 2,
          Name: 'Dong goi',
        },
        {
          StageID: 3,
          Name: 'Xu ly bao bi',
        },
      ],
    });
    sapB1Client.getUnitOfMeasurements.mockResolvedValue([
      {
        AbsEntry: 172,
        Code: 'Cai',
        Name: 'Cai',
      },
    ]);

    const exportedFile = await service.exportProductionOrderLines(2031);

    expect(exportedFile.filename).toBe('PXK Thanh pham test 010126.xlsx');
    expect(exportedFile.contentType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(Buffer.isBuffer(exportedFile.buffer)).toBe(true);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exportedFile.buffer);
    const worksheet = workbook.getWorksheet('Page1');

    expect(worksheet).toBeDefined();
    if (!worksheet) {
      throw new Error('Worksheet not found');
    }

    expect(worksheet.getCell('D5').value).toBe('PHIẾU XUẤT KHO');
    expect(worksheet.getCell('K6').value).toBe('Ngày 08 tháng 05 năm 2026');
    expect(worksheet.getCell('K7').value).toBe('Số: TP00063-1090526-2031');
    expect(worksheet.getCell('A11').value).toBe(
      '- Lý do xuất: Xuất nguyên vật liệu cho Dong goi + Xu ly bao bi Thanh pham test (1000) TP00063 - 010126',
    );
    expect(worksheet.getCell('A12').value).toBe(
      '- Xuất tại kho (ngăn lô): K-KHKV',
    );
    expect(worksheet.getCell('Z115').value).toBeNull();
    expect(worksheet.getCell('A16').value).toBe(1);
    expect(worksheet.getCell('B16').value).toBe('BB00075');
    expect(worksheet.getCell('D16').value).toBe(
      'Bang dinh in logo Duoc Khoa loai dai dung cho dong goi thanh pham',
    );
    expect(worksheet.getCell('H16').value).toBe('010126');
    expect(worksheet.getCell('J16').value).toBe('03/05/2028');
    expect(worksheet.getCell('L16').value).toBe('K-KHKV');
    expect(worksheet.getCell('N16').value).toBe('Cai');
    expect(worksheet.getCell('O16').value).toBe(1.5);
    expect(worksheet.getCell('AB16').value).toBeNull();
    expect(worksheet.getCell('O114').value).toBeNull();
    expect(worksheet.getRow(16).height).toBeGreaterThan(20.25);
    expect(worksheet.getCell('H17').value).toBe('010126-A001');
    expect(worksheet.getRow(17).height).toBe(27.5);
    expect(worksheet.getRow(18).hidden).toBe(true);
  });

  it('filters exported production order lines by stage ids', async () => {
    const productionOrder = {
      ItemNo: 'TP00063',
      PlannedQuantity: 1000,
      ProductDescription: 'Thanh pham test',
      U_SL: '010126',
      U_MLSX: 'TP00063-1090526-2031',
      ProductionOrderLines: [
        {
          LineNumber: 7,
          VisualOrder: 7,
          ItemNo: 'BB00075',
          ItemType: 'pit_Item',
          StageID: 2,
          UoMEntry: 172,
        },
        {
          LineNumber: 8,
          VisualOrder: 8,
          ItemNo: 'BB00076',
          ItemType: 'pit_Item',
          StageID: 3,
          UoMEntry: 173,
        },
      ],
      ProductionOrdersStages: [
        {
          StageID: 2,
          Name: 'Dong goi',
        },
        {
          StageID: 3,
          Name: 'Kiem nghiem',
        },
      ],
    };
    sapB1Client.getProductionOrderById.mockResolvedValue(productionOrder);
    sapB1Client.getUnitOfMeasurements.mockResolvedValue([
      {
        AbsEntry: 172,
        Code: 'Cai',
        Name: 'Cai',
      },
      {
        AbsEntry: 173,
        Code: 'Hop',
        Name: 'Hop',
      },
    ]);
    const exportSpy = jest
      .spyOn(warehouseReleaseExportService, 'export')
      .mockResolvedValue({
        buffer: Buffer.from('xlsx-content'),
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: 'warehouse-release-order-2031.xlsx',
      });

    await service.exportProductionOrderLines(2031, { StageID: [2] });

    expect(exportSpy).toHaveBeenCalledTimes(1);
    const [, exportedLines] = exportSpy.mock.calls[0];
    expect(exportedLines).toHaveLength(1);
    expect(exportedLines[0]).toEqual(
      expect.objectContaining({
        ItemNo: 'BB00075',
        StageID: 2,
      }),
    );
  });

  it('exports production order lines to a weighing ticket xlsx buffer', async () => {
    sapB1Client.getProductionOrderById.mockResolvedValue({
      ItemNo: 'TP00063',
      InventoryUOM: 'Kg',
      PlannedQuantity: 1000,
      ProductDescription: 'Thanh pham test',
      U_SL: '010126',
      ProductionOrderLines: [
        {
          DocumentAbsoluteEntry: 2031,
          LineNumber: 7,
          VisualOrder: 7,
          ItemNo: 'BB00075',
          ItemName:
            'Bang dinh in logo Duoc Khoa loai dai dung cho dong goi thanh pham',
          ItemType: 'pit_Item',
          StageID: 2,
          UoMEntry: 172,
          PlannedQuantity: 1.5,
          StartDate: '2026-05-08',
          U_SL: '010126',
        },
        {
          DocumentAbsoluteEntry: 2031,
          LineNumber: 8,
          VisualOrder: 8,
          ItemNo: 'BB00075',
          ItemName:
            'Bang dinh in logo Duoc Khoa loai dai dung cho dong goi thanh pham',
          ItemType: 'pit_Item',
          StageID: 2,
          UoMEntry: 172,
          PlannedQuantity: 0.5,
          StartDate: '2026-05-08',
          U_SL: '010126-A000',
        },
        {
          DocumentAbsoluteEntry: 2031,
          LineNumber: 9,
          VisualOrder: 9,
          ItemNo: 'BB00076',
          ItemName: 'Mang nhom',
          ItemType: 'pit_Item',
          StageID: 3,
          UoMEntry: 172,
          PlannedQuantity: 2,
          StartDate: '2026-05-08',
          U_SL: '010126-A001',
        },
      ],
      ProductionOrdersStages: [
        {
          StageID: 2,
          Name: 'Dong goi',
        },
        {
          StageID: 3,
          Name: 'Xu ly bao bi',
        },
      ],
    });
    sapB1Client.getUnitOfMeasurements.mockResolvedValue([
      {
        AbsEntry: 172,
        Code: 'Cai',
        Name: 'Cai',
      },
    ]);

    const exportedFile = await service.exportWeighingTicket(2031);

    expect(exportedFile.filename).toBe('Phieu can Thanh pham test 010126.xlsx');
    expect(exportedFile.contentType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(Buffer.isBuffer(exportedFile.buffer)).toBe(true);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exportedFile.buffer);
    const worksheet = workbook.getWorksheet('Sheet1');

    expect(worksheet).toBeDefined();
    if (!worksheet) {
      throw new Error('Worksheet not found');
    }

    expect(worksheet.pageSetup.orientation).toBe('landscape');
    expect(worksheet.pageSetup.fitToPage).toBe(true);
    expect(worksheet.pageSetup.fitToWidth).toBe(1);
    expect(worksheet.pageSetup.fitToHeight).toBe(0);
    expect(worksheet.getCell('E1').value).toBe('PHIẾU CÂN');
    expect(worksheet.getCell('D5').value).toBe('Thanh pham test');
    expect(worksheet.getCell('P5').value).toBe('010126');
    expect(worksheet.getCell('D6').value).toBe('1000 Kg');
    expect(worksheet.getCell('P6').value).toBeNull();
    expect(worksheet.getCell('B12').value).toBe('BB00075');
    expect(worksheet.getCell('C12').value).toBe(
      'Bang dinh in logo Duoc Khoa loai dai dung cho dong goi thanh pham',
    );
    expect(worksheet.getCell('G12').value).toBe('010126');
    expect(worksheet.getCell('K12').value).toBe(1.5);
    expect(worksheet.getCell('M12').value).toBe('Cai');
    expect(worksheet.getCell('N12').value).toBeNull();
    expect(worksheet.getCell('P12').value).toBe(2);
    expect(worksheet.getCell('R12').value).toBe('Cai');
    expect(worksheet.getRow(12).height).toBeGreaterThanOrEqual(46);
    expect(worksheet.getRow(12).height).toBeLessThan(51);
    expect(worksheet.getCell('B12').alignment).toEqual(
      expect.objectContaining({
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      }),
    );
    expect(worksheet.getCell('C12').alignment).toEqual(
      expect.objectContaining({
        horizontal: 'left',
        vertical: 'middle',
        wrapText: true,
      }),
    );
    expect(worksheet.getCell('G12').alignment).toEqual(
      expect.objectContaining({
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      }),
    );
    expect(worksheet.getCell('M12').alignment).toEqual(
      expect.objectContaining({
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      }),
    );
    expect(worksheet.getCell('P12').alignment).toEqual(
      expect.objectContaining({
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      }),
    );
    expect(worksheet.getCell('R12').alignment).toEqual(
      expect.objectContaining({
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      }),
    );
    expect(worksheet.model.merges).toContain('P12:Q13');
    expect(worksheet.model.merges).not.toContain('P12:Q12');
    expect(worksheet.model.merges).not.toContain('P13:Q13');
    expect(worksheet.model.merges).toContain('R12:S13');
    expect(worksheet.model.merges).not.toContain('R12:S12');
    expect(worksheet.model.merges).not.toContain('R13:S13');
    expect(worksheet.getCell('P13').value).toBe(2);
    expect(worksheet.getCell('R13').value).toBe('Cai');
    expect(worksheet.getCell('B13').value).toBe('BB00075');
    expect(worksheet.getCell('G13').value).toBe('010126-A000');
    expect(worksheet.getCell('G14').value).toBe('010126-A001');
    expect(worksheet.getCell('P14').value).toBe(2);
    expect(worksheet.getCell('R14').value).toBe('Cai');
    expect(worksheet.getRow(14).height).toBe(30);
    expect(worksheet.getRow(15).hidden).toBe(true);
  });

  it('filters exported weighing ticket lines by stage ids', async () => {
    const productionOrder = {
      ItemNo: 'TP00063',
      PlannedQuantity: 1000,
      ProductDescription: 'Thanh pham test',
      U_SL: '010126',
      ProductionOrderLines: [
        {
          LineNumber: 7,
          VisualOrder: 7,
          ItemNo: 'BB00075',
          ItemType: 'pit_Item',
          StageID: 2,
          UoMEntry: 172,
        },
        {
          LineNumber: 8,
          VisualOrder: 8,
          ItemNo: 'BB00076',
          ItemType: 'pit_Item',
          StageID: 3,
          UoMEntry: 173,
        },
      ],
      ProductionOrdersStages: [
        {
          StageID: 2,
          Name: 'Dong goi',
        },
        {
          StageID: 3,
          Name: 'Kiem nghiem',
        },
      ],
    };
    sapB1Client.getProductionOrderById.mockResolvedValue(productionOrder);
    sapB1Client.getUnitOfMeasurements.mockResolvedValue([
      {
        AbsEntry: 172,
        Code: 'Cai',
        Name: 'Cai',
      },
      {
        AbsEntry: 173,
        Code: 'Hop',
        Name: 'Hop',
      },
    ]);
    const exportSpy = jest
      .spyOn(weighingTicketExportService, 'export')
      .mockResolvedValue({
        buffer: Buffer.from('xlsx-content'),
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: 'weighing-ticket-order-2031.xlsx',
      });

    await service.exportWeighingTicket(2031, { StageID: [2] });

    expect(exportSpy).toHaveBeenCalledTimes(1);
    const [, exportedLines] = exportSpy.mock.calls[0];
    expect(exportedLines).toHaveLength(1);
    expect(exportedLines[0]).toEqual(
      expect.objectContaining({
        ItemNo: 'BB00075',
        StageID: 2,
      }),
    );
  });

  it('exports a post-weighing material check and groups duplicated material codes', async () => {
    sapB1Client.getProductionOrderById.mockResolvedValue({
      ItemNo: 'TP00063',
      InventoryUOM: 'viên',
      PlannedQuantity: 10000,
      ProductDescription: 'Thanh pham test',
      U_SL: '010126',
      ProductionOrderLines: [
        {
          DocumentAbsoluteEntry: 2031,
          LineNumber: 7,
          VisualOrder: 7,
          ItemNo: 'BB00075',
          ItemName:
            'Bang dinh in logo Duoc Khoa loai dai dung cho dong goi thanh pham',
          ItemType: 'pit_Item',
          StageID: 2,
          UoMEntry: 172,
          PlannedQuantity: 1.5,
        },
        {
          DocumentAbsoluteEntry: 2031,
          LineNumber: 8,
          VisualOrder: 8,
          ItemNo: 'BB00076',
          ItemName: 'Mang nhom',
          ItemType: 'pit_Item',
          StageID: 2,
          UoMEntry: 173,
          PlannedQuantity: 2,
        },
        {
          DocumentAbsoluteEntry: 2031,
          LineNumber: 9,
          VisualOrder: 9,
          ItemNo: 'BB00075',
          ItemName:
            'Bang dinh in logo Duoc Khoa loai dai dung cho dong goi thanh pham',
          ItemType: 'pit_Item',
          StageID: 3,
          UoMEntry: 172,
          PlannedQuantity: '2,25',
        },
        {
          DocumentAbsoluteEntry: 2031,
          LineNumber: 10,
          VisualOrder: 10,
          ItemNo: 'NOTE',
          ItemName: 'Line text note',
          ItemType: 'pit_Text',
          StageID: 2,
          UoMEntry: null,
          PlannedQuantity: 100,
        },
      ],
      ProductionOrdersStages: [
        {
          StageID: 2,
          Name: 'Dong goi',
        },
        {
          StageID: 3,
          Name: 'Xu ly bao bi',
        },
      ],
    });
    sapB1Client.getUnitOfMeasurements.mockResolvedValue([
      {
        AbsEntry: 172,
        Code: 'Cai',
        Name: 'Cai',
      },
      {
        AbsEntry: 173,
        Code: 'Hop',
        Name: 'Hop',
      },
    ]);

    const exportedFile = await service.exportPostWeighingMaterialCheck(2031);

    expect(exportedFile.filename).toBe(
      'Phieu kiem tra sau can Thanh pham test 010126.xlsx',
    );
    expect(exportedFile.contentType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(Buffer.isBuffer(exportedFile.buffer)).toBe(true);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exportedFile.buffer);
    const worksheet = workbook.getWorksheet('Sheet1');

    expect(worksheet).toBeDefined();
    if (!worksheet) {
      throw new Error('Worksheet not found');
    }

    expect(worksheet.getCell('E1').value).toBe(
      'PHIẾU KIỂM TRA CÂN NGUYÊN LIỆU',
    );
    expect(worksheet.getCell('D5').value).toBe('Thanh pham test');
    expect(worksheet.getCell('L5').value).toBe('Số lô:');
    expect(worksheet.getCell('M5').value).toBe('010126');
    expect(worksheet.getCell('D6').value).toBe('10,000 viên');
    expect(worksheet.getCell('L6').value).toBe('......./....../20…....');
    expect(worksheet.getCell('B10').value).toBe('BB00075');
    expect(worksheet.getCell('D10').value).toBe(
      'Bang dinh in logo Duoc Khoa loai dai dung cho dong goi thanh pham',
    );
    expect(worksheet.getCell('I10').value).toBe(3.75);
    expect(worksheet.getCell('L10').value).toBe('Cai');
    expect(worksheet.getCell('M10').value).toBeNull();
    expect(worksheet.getCell('B11').value).toBe('BB00076');
    expect(worksheet.getCell('I11').value).toBe(2);
    expect(worksheet.getCell('L11').value).toBe('Hop');
    expect(worksheet.getRow(10).height).toBeGreaterThanOrEqual(30);
    expect(worksheet.getRow(11).height).toBeGreaterThanOrEqual(30);
    expect(worksheet.getRow(12).hidden).toBe(true);
    expect(worksheet.getCell('B10').alignment).toEqual(
      expect.objectContaining({
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      }),
    );
    expect(worksheet.getCell('D10').alignment).toEqual(
      expect.objectContaining({
        horizontal: 'left',
        vertical: 'middle',
        wrapText: true,
      }),
    );
    expect(worksheet.getCell('I10').alignment).toEqual(
      expect.objectContaining({
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      }),
    );
  });

  it('filters exported post-weighing material check lines by stage ids', async () => {
    const productionOrder = {
      ItemNo: 'TP00063',
      PlannedQuantity: 1000,
      ProductDescription: 'Thanh pham test',
      U_SL: '010126',
      ProductionOrderLines: [
        {
          LineNumber: 7,
          VisualOrder: 7,
          ItemNo: 'BB00075',
          ItemType: 'pit_Item',
          StageID: 2,
          UoMEntry: 172,
        },
        {
          LineNumber: 8,
          VisualOrder: 8,
          ItemNo: 'BB00076',
          ItemType: 'pit_Item',
          StageID: 3,
          UoMEntry: 173,
        },
      ],
      ProductionOrdersStages: [
        {
          StageID: 2,
          Name: 'Dong goi',
        },
        {
          StageID: 3,
          Name: 'Kiem nghiem',
        },
      ],
    };
    sapB1Client.getProductionOrderById.mockResolvedValue(productionOrder);
    sapB1Client.getUnitOfMeasurements.mockResolvedValue([
      {
        AbsEntry: 172,
        Code: 'Cai',
        Name: 'Cai',
      },
      {
        AbsEntry: 173,
        Code: 'Hop',
        Name: 'Hop',
      },
    ]);
    const exportSpy = jest
      .spyOn(postWeighingMaterialCheckExportService, 'export')
      .mockResolvedValue({
        buffer: Buffer.from('xlsx-content'),
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: 'post-weighing-material-check-order-2031.xlsx',
      });

    await service.exportPostWeighingMaterialCheck(2031, { StageID: [2] });

    expect(exportSpy).toHaveBeenCalledTimes(1);
    const [, exportedLines] = exportSpy.mock.calls[0];
    expect(exportedLines).toHaveLength(1);
    expect(exportedLines[0]).toEqual(
      expect.objectContaining({
        ItemNo: 'BB00075',
        StageID: 2,
      }),
    );
  });
});
