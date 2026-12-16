import { DataExportService } from './data-export.service';
import { Prisma } from '@prisma/client';

describe('DataExportService', () => {
  const prisma = {
    warehouseReceiptItems: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    warehouseVerificationRecords: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    warehouseTemperatureHumidityChecks: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    productionOrderCylinderCalibrations: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    productionOrderDensityChecks: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    productionOrderShellWeightChecks: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    items: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    productionOrderFinishedProductSummaries: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    productionOrderPostSecondaryPackagingSummaries: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    productionOrderVolumeChecks: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    productionOrderSemiFinishedProductSummaries: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    productionOrderSemiFinishedProductNetWeightChecks: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    productionOrderSemiFinishedProductGrossWeightChecks: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const service = new DataExportService(prisma as any);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('exports each verification with its ordered details and preserves zero and missing quantities', async () => {
    const sentAt = new Date('2026-12-16T06:00:00Z');
    const detail = {
      defect_description: 'Bao bì rách',
      defect_type: 'QUALITY',
      defect_quantity: new Prisma.Decimal(0),
      verified_quantity: new Prisma.Decimal('12.75'),
      unit: 'Gói',
      defect_rate: new Prisma.Decimal(0),
      proposed_action: null,
      note: 'Theo dõi',
    };
    const legacyDetail = {
      ...detail,
      defect_quantity: null,
      unit: null,
      defect_rate: new Prisma.Decimal('19.6'),
    };
    prisma.$transaction.mockResolvedValue([
      5,
      [
        {
          id: 3,
          record_code: 'BBXM0003',
          location: 'Kho A',
          email_sent_at: sentAt,
          emailSentBy: { name: '', username: 'sender' },
          warehouseReceiptItem: {
            item_code: '0012',
            lot_number: '0007',
            unit: null,
            supplier_name: 'Nhà cung cấp cũ',
            supplier: { card_name: 'Nhà cung cấp A' },
            item: { item_name: 'Nguyên liệu A', unit: 'Kg' },
          },
          productionOrder: null,
          details: [detail, legacyDetail],
        },
        {
          id: 4,
          record_code: 'BBXM0004',
          location: 'Kho B',
          email_sent_at: null,
          emailSentBy: null,
          warehouseReceiptItem: null,
          productionOrder: {
            item_code: '0025',
            lot_no: '0008',
            unit: 'Hộp',
            item: { item_name: 'Thành phẩm B', unit: 'Viên' },
          },
          details: [],
        },
      ],
    ]);

    const result = await service.exportWarehouseVerificationRecords({
      page: 2,
      limit: 2,
    });

    expect(prisma.warehouseVerificationRecords.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { id: 'asc' },
        skip: 2,
        take: 2,
        select: expect.objectContaining({
          details: expect.objectContaining({ orderBy: { id: 'asc' } }),
        }),
      }),
    );
    expect(result.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 5,
      total_pages: 3,
      has_next_page: true,
    });
    expect(result.data).toEqual([
      {
        id: 3,
        record_code: 'BBXM0003',
        location: 'Kho A',
        email_sent_at: sentAt,
        sender_name: 'sender',
        item_code: '0012',
        item_name: 'Nguyên liệu A',
        item_unit: 'Kg',
        lot_number: '0007',
        supplier_name: 'Nhà cung cấp A',
        details: [
          {
            ...detail,
            defect_type_label: 'Sai lỗi chất lượng',
            verified_quantity: 12.75,
            defect_quantity: 0,
            defect_rate: 0,
          },
          {
            ...legacyDetail,
            defect_type_label: 'Sai lỗi chất lượng',
            verified_quantity: 12.75,
            defect_rate: 19.6,
          },
        ],
      },
      {
        id: 4,
        record_code: 'BBXM0004',
        location: 'Kho B',
        email_sent_at: null,
        sender_name: null,
        item_code: '0025',
        item_name: 'Thành phẩm B',
        item_unit: 'Hộp',
        lot_number: '0008',
        supplier_name: null,
        details: [],
      },
    ]);
  });

  it('exports receipts with decimal quantities and optional sampling/SAP data', async () => {
    const receipt = {
      id: 1,
      quantity: new Prisma.Decimal('123.456'),
      actual_quantity: new Prisma.Decimal('0'),
      lot_number: '00123',
      manufacturer_lot_number: '00045',
      counting_method: 'sample_count',
      sensory_passed: false,
      item: { item_name: 'Nguyên liệu' },
      manufacturer: {
        manufacturer_name: 'Nhà sản xuất',
        manufacturer_code: 'NC.NĐ.0254',
      },
      enteredBy: { name: 'Người thực hiện', username: 'receiver' },
      samplingRequest: {
        sent_at: new Date('2026-11-01T00:00:00Z'),
        location: 'Kho A',
        sender: { name: 'Người gửi PYCLM', username: 'sender' },
      },
      sapConfirmation: {
        confirmed_at: new Date('2026-11-02T00:00:00Z'),
        confirmedBy: { name: null, username: 'checker' },
      },
    };
    prisma.$transaction.mockResolvedValue([
      5,
      [
        receipt,
        {
          ...receipt,
          id: 2,
          quantity: null,
          actual_quantity: null,
          manufacturer_lot_number: null,
          counting_method: null,
          sensory_passed: null,
          manufacturer: null,
          samplingRequest: null,
          sapConfirmation: null,
        },
      ],
    ]);

    const result = await service.exportWarehouseReceiptItems({
      page: 2,
      limit: 2,
    });
    expect(result.data).toEqual([
      { ...receipt, quantity: 123.456, actual_quantity: 0 },
      {
        ...receipt,
        id: 2,
        quantity: null,
        actual_quantity: null,
        manufacturer_lot_number: null,
        counting_method: null,
        sensory_passed: null,
        manufacturer: null,
        samplingRequest: null,
        sapConfirmation: null,
      },
    ]);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 5,
      total_pages: 3,
      has_next_page: true,
    });
    expect(prisma.warehouseReceiptItems.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
        skip: 2,
        take: 2,
        orderBy: [{ received_at: 'asc' }, { id: 'asc' }],
        select: expect.objectContaining({
          actual_quantity: true,
          manufacturer_lot_number: true,
          counting_method: true,
          sensory_passed: true,
          manufacturer: {
            select: { manufacturer_name: true, manufacturer_code: true },
          },
          enteredBy: { select: { name: true, username: true } },
          samplingRequest: {
            select: {
              sent_at: true,
              location: true,
              sender: { select: { name: true, username: true } },
            },
          },
          sapConfirmation: {
            select: {
              confirmed_at: true,
              confirmedBy: { select: { name: true, username: true } },
            },
          },
        }),
      }),
    );
  });

  it('includes sampling and SAP updates in the receipt incremental filter', async () => {
    prisma.$transaction.mockResolvedValue([0, []]);
    const updated_from = '2026-11-01T00:00:00.000Z';
    const result = await service.exportWarehouseReceiptItems({
      page: 1,
      limit: 500,
      updated_from,
    });
    const updated_at = { gte: new Date(updated_from) };
    const where = {
      OR: [
        { updated_at },
        { samplingRequest: { is: { updated_at } } },
        { sapConfirmation: { is: { updated_at } } },
      ],
    };
    expect(prisma.warehouseReceiptItems.count).toHaveBeenCalledWith({ where });
    expect(prisma.warehouseReceiptItems.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(result.data).toEqual([]);
    expect(result.pagination.has_next_page).toBe(false);
  });

  it('exports warehouse checks with numeric measurements, stored results and pagination', async () => {
    const check = {
      id: 3,
      location: 'Kho TP',
      temperature: new Prisma.Decimal('-1.25'),
      humidity: new Prisma.Decimal('0'),
      is_passed: false,
      checkedBy: { id: 1, name: 'Người kiểm tra', username: 'checker' },
    };
    prisma.$transaction.mockResolvedValue([5, [check]]);
    const query = {
      page: 2,
      limit: 2,
      updated_from: '2026-11-01T00:00:00.000Z',
    };

    const result =
      await service.exportWarehouseTemperatureHumidityChecks(query);

    expect(result.data).toEqual([
      { ...check, temperature: -1.25, humidity: 0 },
    ]);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 5,
      total_pages: 3,
      has_next_page: true,
    });
    expect(
      prisma.warehouseTemperatureHumidityChecks.count,
    ).toHaveBeenCalledWith({
      where: { updated_at: { gte: new Date(query.updated_from) } },
    });
    expect(
      prisma.warehouseTemperatureHumidityChecks.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { updated_at: { gte: new Date(query.updated_from) } },
        skip: 2,
        take: 2,
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        select: expect.objectContaining({
          checkedBy: { select: { id: true, username: true, name: true } },
        }),
      }),
    );
  });

  it('exports an empty warehouse report without a next page', async () => {
    prisma.$transaction.mockResolvedValue([0, []]);
    const result = await service.exportWarehouseTemperatureHumidityChecks({
      page: 1,
      limit: 500,
    });
    expect(result.data).toEqual([]);
    expect(result.pagination.has_next_page).toBe(false);
    expect(
      prisma.warehouseTemperatureHumidityChecks.count,
    ).toHaveBeenCalledWith({ where: {} });
  });

  it('exports cylinder calibrations as numbers including negative and zero values', async () => {
    const calibration = {
      id: 1,
      cylinder_code: '00012',
      calibration_number: new Prisma.Decimal('-0.1234'),
      created_at: new Date('2026-01-01T08:00:00.000Z'),
      productionOrder: {
        lot_no: '00123',
        item: { item_code: 'BTP001', item_name: 'Bán thành phẩm A' },
      },
      createdBy: { name: 'Người nhập' },
    };
    prisma.$transaction.mockResolvedValue([
      3,
      [
        calibration,
        {
          ...calibration,
          id: 2,
          cylinder_code: null,
          calibration_number: new Prisma.Decimal(0),
        },
      ],
    ]);

    const result = await service.exportCylinderCalibrations({
      page: 1,
      limit: 2,
    });

    expect(result.data).toEqual([
      { ...calibration, calibration_number: -0.1234 },
      { ...calibration, id: 2, cylinder_code: null, calibration_number: 0 },
    ]);
    expect(result.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      total_pages: 2,
      has_next_page: true,
    });
    expect(
      prisma.productionOrderCylinderCalibrations.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
        include: expect.objectContaining({
          productionOrder: expect.anything(),
          createdBy: expect.anything(),
        }),
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 2,
      }),
    );
  });

  it('filters cylinder calibration exports by update time and handles empty pages', async () => {
    const updatedFrom = '2026-01-01T00:00:00.000Z';
    prisma.$transaction.mockResolvedValue([1, []]);

    await expect(
      service.exportCylinderCalibrations({
        page: 2,
        limit: 500,
        updated_from: updatedFrom,
      }),
    ).resolves.toEqual({
      data: [],
      pagination: {
        page: 2,
        limit: 500,
        total: 1,
        total_pages: 1,
        has_next_page: false,
      },
    });
    expect(
      prisma.productionOrderCylinderCalibrations.count,
    ).toHaveBeenCalledWith({
      where: { updated_at: { gte: new Date(updatedFrom) } },
    });
    expect(
      prisma.productionOrderCylinderCalibrations.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { updated_at: { gte: new Date(updatedFrom) } },
        skip: 500,
        take: 500,
      }),
    );
  });

  it('exports density masses and densities as numbers while preserving optional null values', async () => {
    const check = {
      id: 1,
      empty_pycnometer_mass_g: new Prisma.Decimal('12.3456'),
      solution_pycnometer_mass_g: new Prisma.Decimal('23.4567'),
      water_pycnometer_mass_g: new Prisma.Decimal('22.4567'),
      density: new Prisma.Decimal('1.098765'),
      apparent_density: null,
      productionOrder: {
        lot_no: '00123',
        item: { item_code: 'BTP001', item_name: 'Bán thành phẩm A' },
      },
      createdBy: { name: 'Người nhập' },
    };
    prisma.$transaction.mockResolvedValue([
      3,
      [
        check,
        { ...check, id: 2, apparent_density: new Prisma.Decimal('0.987654') },
      ],
    ]);

    const result = await service.exportDensityChecks({ page: 1, limit: 2 });

    expect(result.data).toEqual([
      {
        ...check,
        empty_pycnometer_mass_g: 12.3456,
        solution_pycnometer_mass_g: 23.4567,
        water_pycnometer_mass_g: 22.4567,
        density: 1.098765,
        apparent_density: null,
      },
      expect.objectContaining({ id: 2, apparent_density: 0.987654 }),
    ]);
    expect(result.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      total_pages: 2,
      has_next_page: true,
    });
    expect(prisma.productionOrderDensityChecks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
        include: expect.objectContaining({
          productionOrder: expect.anything(),
          createdBy: expect.anything(),
        }),
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 2,
      }),
    );
  });

  it('filters density exports by update time and handles pages beyond the last record', async () => {
    const updatedFrom = '2026-01-01T00:00:00.000Z';
    prisma.$transaction.mockResolvedValue([1, []]);

    await expect(
      service.exportDensityChecks({
        page: 2,
        limit: 500,
        updated_from: updatedFrom,
      }),
    ).resolves.toEqual({
      data: [],
      pagination: {
        page: 2,
        limit: 500,
        total: 1,
        total_pages: 1,
        has_next_page: false,
      },
    });
    expect(prisma.productionOrderDensityChecks.count).toHaveBeenCalledWith({
      where: { updated_at: { gte: new Date(updatedFrom) } },
    });
    expect(prisma.productionOrderDensityChecks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { updated_at: { gte: new Date(updatedFrom) } },
        skip: 500,
        take: 500,
      }),
    );
  });

  it('exports all ten shell weights as numbers with product, lot and creator data', async () => {
    const weights = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [
        `shell_${i + 1}_weight`,
        new Prisma.Decimal(`${i + 1}.25`),
      ]),
    );
    const check = {
      id: 1,
      ...weights,
      unit: 'mg',
      created_at: new Date('2026-01-01T08:00:00.000Z'),
      productionOrder: {
        lot_no: '00123',
        item: { item_code: 'BTP001', item_name: 'Bán thành phẩm A' },
      },
      createdBy: { name: 'Người nhập' },
    };
    prisma.$transaction.mockResolvedValue([3, [check]]);

    const result = await service.exportShellWeightChecks({ page: 2, limit: 1 });

    expect(result.data).toEqual([
      {
        ...check,
        ...Object.fromEntries(
          Array.from({ length: 10 }, (_, i) => [
            `shell_${i + 1}_weight`,
            i + 1.25,
          ]),
        ),
      },
    ]);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 1,
      total: 3,
      total_pages: 3,
      has_next_page: true,
    });
    expect(
      prisma.productionOrderShellWeightChecks.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
        include: expect.objectContaining({
          productionOrder: expect.anything(),
          createdBy: expect.anything(),
        }),
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip: 1,
        take: 1,
      }),
    );
  });

  it('filters shell weight exports by update time and handles empty pages', async () => {
    const updatedFrom = '2026-01-01T00:00:00.000Z';
    prisma.$transaction.mockResolvedValue([0, []]);

    await expect(
      service.exportShellWeightChecks({
        page: 1,
        limit: 500,
        updated_from: updatedFrom,
      }),
    ).resolves.toEqual({
      data: [],
      pagination: {
        page: 1,
        limit: 500,
        total: 0,
        total_pages: 0,
        has_next_page: false,
      },
    });
    expect(prisma.productionOrderShellWeightChecks.count).toHaveBeenCalledWith({
      where: { updated_at: { gte: new Date(updatedFrom) } },
    });
    expect(
      prisma.productionOrderShellWeightChecks.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { updated_at: { gte: new Date(updatedFrom) } },
      }),
    );
  });

  it('exports active items as a paginated, flat dataset', async () => {
    prisma.items.count.mockReturnValue('count-query');
    prisma.items.findMany.mockReturnValue('items-query');
    prisma.$transaction.mockResolvedValue([
      2,
      [
        {
          item_code: 'TP001',
          item_name: 'Sản phẩm A',
          unit: 'Hộp',
          dk_code: null,
          registration_id: null,
          registration: {
            registration_number: 'VD-12345-26',
            product_name: 'Sản phẩm đăng ký A',
            created_at: new Date('2026-01-01T00:00:00.000Z'),
            updated_at: new Date('2026-01-02T00:00:00.000Z'),
            deleted_at: null,
          },
          created_at: new Date('2026-01-01T00:00:00.000Z'),
          update_at: new Date('2026-01-02T00:00:00.000Z'),
          deleted_at: null,
        },
      ],
    ]);

    await expect(
      service.exportItems({ page: 1, limit: 500 }),
    ).resolves.toMatchObject({
      data: [
        expect.objectContaining({
          item_code: 'TP001',
          registration: expect.objectContaining({
            registration_number: 'VD-12345-26',
            product_name: 'Sản phẩm đăng ký A',
          }),
        }),
      ],
      pagination: {
        page: 1,
        limit: 500,
        total: 2,
        total_pages: 1,
        has_next_page: true,
      },
    });

    expect(prisma.items.count).toHaveBeenCalledWith({
      where: { deleted_at: null },
    });
    expect(prisma.items.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deleted_at: null },
        orderBy: [{ created_at: 'asc' }, { item_code: 'asc' }],
        skip: 0,
        take: 500,
      }),
    );
  });

  it('filters updated records and includes soft-deleted items on request', async () => {
    prisma.items.count.mockReturnValue('count-query');
    prisma.items.findMany.mockReturnValue('items-query');
    prisma.$transaction.mockResolvedValue([0, []]);

    await service.exportItems({
      page: 2,
      limit: 100,
      include_deleted: 'true',
      updated_from: '2026-01-01T00:00:00.000Z',
    });

    expect(prisma.items.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { update_at: { gte: new Date('2026-01-01T00:00:00.000Z') } },
        skip: 100,
        take: 100,
      }),
    );
  });

  it('exports finished product summaries with their original relations', async () => {
    prisma.productionOrderFinishedProductSummaries.count.mockReturnValue(
      'count-query',
    );
    prisma.productionOrderFinishedProductSummaries.findMany.mockReturnValue(
      'summaries-query',
    );
    prisma.$transaction.mockResolvedValue([
      1,
      [
        {
          id: 10,
          production_order_id: 100,
          package_count: 20,
          boxes_per_package: 10,
          loose_box_count: 3,
          created_at: new Date('2026-01-01T00:00:00.000Z'),
          updated_at: new Date('2026-01-02T00:00:00.000Z'),
          createdBy: { id: 1, username: 'operator' },
          productionOrder: {
            id: 100,
            production_order_code: 'LSX-001',
            change_content: 'Điều chỉnh quy cách đóng gói.',
            productionGuide: {
              id: 44,
              production_order_id: 100,
              original_filename: 'Huong-dan-san-xuat-TP001.pdf',
              mime_type: 'application/pdf',
              file_size: 2048,
              created_at: new Date('2026-01-01T00:00:00.000Z'),
              updated_at: new Date('2026-01-02T00:00:00.000Z'),
            },
            item: {
              item_code: 'TP001',
              item_name: 'Sản phẩm A',
              productionSpecification: {
                product_line_id: 2,
                productLine: { id: 2, code: 'PX-01', name: 'Dây chuyền 01' },
              },
            },
            samplingRequests: [
              {
                id: 12,
                status: 'sent',
                google_doc_url: 'https://docs.google.com/document/d/example',
              },
            ],
            samplingRecords: [
              {
                id: 27,
                sampling_type: 'Kiểm nghiệm thành phẩm',
                quantity: 3,
                unit: 'Hộp',
                created_at: new Date('2026-01-03T00:00:00.000Z'),
                createdBy: { id: 1, username: 'operator' },
              },
            ],
            lineClearanceChecks: [
              {
                id: 31,
                created_at: new Date('2026-01-02T08:30:00.000Z'),
              },
            ],
            factoryReleaseReviews: [
              {
                id: 41,
                created_at: new Date('2026-01-04T08:30:00.000Z'),
              },
            ],
            documentControl: {
              batch_record_issued_at: new Date('2026-01-03T00:00:00.000Z'),
              batch_record_received_at: null,
              test_certificate_received_at: null,
            },
            deviations: [
              { id: 5, deviation_content: 'Sai lệch minh họa', images: [] },
            ],
          },
        },
      ],
    ]);

    await expect(
      service.exportFinishedProductSummaries({ page: 1, limit: 10000 }),
    ).resolves.toMatchObject({
      data: [
        expect.objectContaining({
          id: 10,
          createdBy: expect.objectContaining({ username: 'operator' }),
          productionOrder: expect.objectContaining({
            production_order_code: 'LSX-001',
            change_content: 'Điều chỉnh quy cách đóng gói.',
            productionGuide: expect.objectContaining({
              original_filename: 'Huong-dan-san-xuat-TP001.pdf',
              mime_type: 'application/pdf',
            }),
            item: expect.objectContaining({
              productionSpecification: expect.objectContaining({
                productLine: expect.objectContaining({
                  code: 'PX-01',
                  name: 'Dây chuyền 01',
                }),
              }),
            }),
            samplingRequests: [expect.objectContaining({ status: 'sent' })],
            samplingRecords: [
              expect.objectContaining({
                sampling_type: 'Kiểm nghiệm thành phẩm',
                quantity: 3,
                unit: 'Hộp',
              }),
            ],
            lineClearanceChecks: [
              expect.objectContaining({
                created_at: expect.any(Date),
              }),
            ],
            factoryReleaseReviews: [
              expect.objectContaining({
                created_at: expect.any(Date),
              }),
            ],
            documentControl: expect.objectContaining({
              batch_record_issued_at: expect.any(Date),
            }),
            deviations: [
              expect.objectContaining({
                deviation_content: 'Sai lệch minh họa',
              }),
            ],
          }),
        }),
      ],
      pagination: expect.objectContaining({ total: 1 }),
    });

    expect(
      prisma.productionOrderFinishedProductSummaries.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 10000,
        include: expect.objectContaining({
          productionOrder: expect.objectContaining({
            select: expect.objectContaining({
              item: expect.objectContaining({
                select: expect.objectContaining({
                  productionSpecification: expect.objectContaining({
                    select: expect.objectContaining({
                      productLine: expect.anything(),
                    }),
                  }),
                }),
              }),
              lineClearanceChecks: expect.objectContaining({
                take: 1,
                orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
              }),
              registrationNumber: {
                select: { registration_number: true },
              },
              samplingRequests: expect.objectContaining({
                where: { status: 'sent' },
                take: 1,
                orderBy: [{ sent_at: 'desc' }, { id: 'desc' }],
              }),
              factoryReleaseReviews: expect.objectContaining({
                take: 1,
                orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
              }),
            }),
          }),
        }),
      }),
    );
  });

  it.each([
    {
      scenario:
        'uses the saved number after PYCLM was sent and the item changed',
      samplingRequests: [{ status: 'sent' }],
      registrationNumber: { registration_number: 'VD-SAVED' },
      item: { registration: { registration_number: 'VD-CURRENT' } },
      expected: 'VD-SAVED',
    },
    {
      scenario: 'uses the current item number before PYCLM is sent',
      samplingRequests: [],
      registrationNumber: { registration_number: 'VD-SAVED' },
      item: { registration: { registration_number: 'VD-CURRENT' } },
      expected: 'VD-CURRENT',
    },
    {
      scenario: 'does not treat an unsent request as a sent PYCLM',
      samplingRequests: [{ status: 'draft' }],
      registrationNumber: { registration_number: 'VD-SAVED' },
      item: { registration: { registration_number: 'VD-CURRENT' } },
      expected: 'VD-CURRENT',
    },
    {
      scenario: 'keeps a missing saved number blank after PYCLM was sent',
      samplingRequests: [{ status: 'sent' }],
      registrationNumber: null,
      item: { registration: { registration_number: 'VD-CURRENT' } },
      expected: '',
    },
    {
      scenario: 'keeps an empty saved number blank after PYCLM was sent',
      samplingRequests: [{ status: 'sent' }],
      registrationNumber: { registration_number: '' },
      item: { registration: { registration_number: 'VD-CURRENT' } },
      expected: '',
    },
    {
      scenario:
        'returns blank when the item has no registration before sending',
      samplingRequests: [],
      registrationNumber: null,
      item: { registration: null },
      expected: '',
    },
    {
      scenario: 'returns blank when the item is missing before sending',
      samplingRequests: [],
      registrationNumber: null,
      item: null,
      expected: '',
    },
  ])(
    '$scenario',
    async ({ samplingRequests, registrationNumber, item, expected }) => {
      prisma.$transaction.mockResolvedValue([
        1,
        [
          {
            id: 10,
            productionOrder: { samplingRequests, registrationNumber, item },
          },
        ],
      ]);

      const result = await service.exportFinishedProductSummaries({
        page: 1,
        limit: 500,
      });

      expect(result.data[0].productionOrder.registration_number).toBe(expected);
      expect(result.data[0].productionOrder.registrationNumber).toEqual(
        registrationNumber,
      );
      expect(result.data[0].productionOrder.item).toEqual(item);
    },
  );

  it('exports post-secondary packaging summaries with production orders', async () => {
    prisma.productionOrderPostSecondaryPackagingSummaries.count.mockReturnValue(
      'count-query',
    );
    prisma.productionOrderPostSecondaryPackagingSummaries.findMany.mockReturnValue(
      'summaries-query',
    );
    prisma.$transaction.mockResolvedValue([
      1,
      [
        {
          id: 15,
          production_order_id: 101,
          semi_finished_product_order_id: 99,
          received_bag_count: 8,
          remaining_quantity: 2.5,
          unit: 'kg',
          productionOrder: {
            id: 101,
            production_order_code: 'TP001-001',
            item: { item_code: 'TP001', item_name: 'Thành phẩm A' },
          },
          semiFinishedProductOrder: {
            id: 99,
            production_order_code: 'BTP001-001',
          },
          pendingProcessItems: [],
          pendingCancellationItems: [],
        },
      ],
    ]);

    await expect(
      service.exportPostSecondaryPackagingSummaries({ page: 1, limit: 500 }),
    ).resolves.toMatchObject({
      data: [
        expect.objectContaining({
          productionOrder: expect.objectContaining({
            production_order_code: 'TP001-001',
          }),
          semiFinishedProductOrder: expect.objectContaining({
            production_order_code: 'BTP001-001',
          }),
        }),
      ],
      pagination: expect.objectContaining({ total: 1 }),
    });

    expect(
      prisma.productionOrderPostSecondaryPackagingSummaries.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 500,
        include: expect.objectContaining({
          productionOrder: expect.anything(),
          semiFinishedProductOrder: expect.anything(),
          pendingProcessItems: expect.objectContaining({
            select: expect.objectContaining({
              pending_quantity: true,
              unit: true,
            }),
          }),
          pendingCancellationItems: expect.objectContaining({
            select: expect.objectContaining({
              cancellation_quantity: true,
              unit: true,
            }),
          }),
        }),
      }),
    );
  });

  it('exports volume checks with production order and item', async () => {
    prisma.productionOrderVolumeChecks.count.mockReturnValue('count-query');
    prisma.productionOrderVolumeChecks.findMany.mockReturnValue(
      'volume-checks-query',
    );
    prisma.$transaction.mockResolvedValue([
      1,
      [
        {
          id: 9,
          production_order_id: 100,
          unit_1_volume: 100,
          unit: 'ml',
          productionOrder: {
            id: 100,
            production_order_code: 'TP001-001',
            item: { item_code: 'TP001', item_name: 'Thành phẩm A' },
          },
          images: [],
        },
      ],
    ]);

    await expect(
      service.exportVolumeChecks({ page: 1, limit: 500 }),
    ).resolves.toMatchObject({
      data: [
        expect.objectContaining({
          unit_1_volume: 100,
          productionOrder: expect.objectContaining({
            production_order_code: 'TP001-001',
            item: expect.objectContaining({ item_code: 'TP001' }),
          }),
        }),
      ],
      pagination: expect.objectContaining({ total: 1 }),
    });

    expect(prisma.productionOrderVolumeChecks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 500,
        include: expect.objectContaining({
          productionOrder: expect.anything(),
          createdBy: expect.anything(),
          images: expect.anything(),
        }),
      }),
    );
  });

  it('exports semi-finished product summaries with their production orders', async () => {
    prisma.productionOrderSemiFinishedProductSummaries.count.mockReturnValue(
      'count-query',
    );
    prisma.productionOrderSemiFinishedProductSummaries.findMany.mockReturnValue(
      'summaries-query',
    );
    prisma.$transaction.mockResolvedValue([
      1,
      [
        {
          id: 16,
          production_order_id: 100,
          stage: 'Dập viên',
          input_quantity: 25,
          input_unit: 'kg',
          createdBy: { id: 1, username: 'operator' },
          productionOrder: {
            id: 100,
            production_order_code: 'BTP001-001',
            item: { item_code: 'BTP001', item_name: 'Bán thành phẩm A' },
            registrationNumber: {
              id: 22,
              production_order_id: 100,
              registration_id: 583,
              registration_number: 'VD-12345-26',
            },
            hygieneChecks: [
              { created_at: new Date('2026-01-02T08:30:00.000Z') },
            ],
            deviations: [
              { deviation_content: 'Sai lệch thứ nhất' },
              { deviation_content: 'Sai lệch thứ hai' },
            ],
            samplingRecords: [{ quantity: 2.5 }, { quantity: 1.5 }],
            vialInspectionChecks: [
              { fiber_vial_count: 2, particulate_count: 3, damaged_count: 4 },
              { fiber_vial_count: 5, particulate_count: 7, damaged_count: 9 },
            ],
            samplingRequests: [
              {
                id: 12,
                production_order_id: 100,
                sender_id: 1,
                location: 'Kho QC',
                google_doc_url: 'https://docs.google.com/document/d/example',
                status: 'sent',
                sent_at: new Date('2026-01-02T09:00:00.000Z'),
                created_at: new Date('2026-01-02T09:00:00.000Z'),
                updated_at: new Date('2026-01-02T09:00:00.000Z'),
                sender: { id: 1, username: 'operator' },
              },
            ],
            documentControl: {
              id: 30,
              production_order_id: 100,
              batch_record_issued_by_id: 1,
              batch_record_issued_at: new Date('2026-01-03T08:00:00.000Z'),
              batch_record_received_by_id: 2,
              batch_record_received_at: new Date('2026-01-04T08:00:00.000Z'),
              test_certificate_received_by_id: 3,
              test_certificate_received_at: new Date(
                '2026-01-05T08:00:00.000Z',
              ),
              warehouse_release_received_by_id: 4,
              warehouse_release_received_at: new Date(
                '2026-01-06T08:00:00.000Z',
              ),
              batchRecordIssuedBy: { id: 1, username: 'issuer' },
              batchRecordReceivedBy: { id: 2, username: 'receiver' },
              testCertificateReceivedBy: { id: 3, username: 'qc' },
              warehouseReleaseReceivedBy: { id: 4, username: 'warehouse' },
            },
          },
        },
      ],
    ]);

    await expect(
      service.exportSemiFinishedProductSummaries({ page: 1, limit: 500 }),
    ).resolves.toMatchObject({
      data: [
        expect.objectContaining({
          stage: 'Dập viên',
          createdBy: expect.objectContaining({ username: 'operator' }),
          productionOrder: expect.objectContaining({
            production_order_code: 'BTP001-001',
            item: expect.objectContaining({ item_code: 'BTP001' }),
            registrationNumber: expect.objectContaining({
              registration_number: 'VD-12345-26',
            }),
            first_hygiene_check_at: new Date('2026-01-02T08:30:00.000Z'),
            deviation_contents: 'Sai lệch thứ nhất, Sai lệch thứ hai',
            total_sampling_quantity: 4,
            total_fiber_vial_count: 7,
            total_particulate_count: 10,
            total_damaged_count: 13,
            samplingRequests: [
              expect.objectContaining({
                status: 'sent',
                location: 'Kho QC',
                sender: expect.objectContaining({ username: 'operator' }),
              }),
            ],
            documentControl: expect.objectContaining({
              batch_record_issued_at: new Date('2026-01-03T08:00:00.000Z'),
              batch_record_received_at: new Date('2026-01-04T08:00:00.000Z'),
              test_certificate_received_at: new Date(
                '2026-01-05T08:00:00.000Z',
              ),
              warehouse_release_received_at: new Date(
                '2026-01-06T08:00:00.000Z',
              ),
              batchRecordIssuedBy: expect.objectContaining({
                username: 'issuer',
              }),
            }),
          }),
        }),
      ],
      pagination: expect.objectContaining({ total: 1 }),
    });

    expect(
      prisma.productionOrderSemiFinishedProductSummaries.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 500,
        include: expect.objectContaining({
          productionOrder: expect.anything(),
          createdBy: expect.anything(),
        }),
      }),
    );
  });

  it('exports zero vial inspection totals when no inspections exist', async () => {
    prisma.$transaction.mockResolvedValue([
      1,
      [
        {
          id: 16,
          productionOrder: {
            hygieneChecks: [],
            deviations: [],
            samplingRecords: [],
            vialInspectionChecks: [],
          },
        },
      ],
    ]);

    const result = await service.exportSemiFinishedProductSummaries({
      page: 1,
      limit: 500,
    });

    expect(result.data[0].productionOrder).toMatchObject({
      total_fiber_vial_count: 0,
      total_particulate_count: 0,
      total_damaged_count: 0,
    });
  });

  it('merges net and gross weight checks into one paginated dataset', async () => {
    prisma.productionOrderSemiFinishedProductNetWeightChecks.count.mockReturnValue(
      'net-count-query',
    );
    prisma.productionOrderSemiFinishedProductGrossWeightChecks.count.mockReturnValue(
      'gross-count-query',
    );
    prisma.productionOrderSemiFinishedProductNetWeightChecks.findMany.mockReturnValue(
      'net-checks-query',
    );
    prisma.productionOrderSemiFinishedProductGrossWeightChecks.findMany.mockReturnValue(
      'gross-checks-query',
    );
    prisma.$transaction.mockResolvedValue([
      1,
      1,
      [
        {
          id: 8,
          production_order_id: 100,
          unit_1_net_weight: 12.5,
          unit: 'g',
          created_at: new Date('2026-01-02T08:00:00.000Z'),
          productionOrder: { item: { item_code: 'BTP001' } },
        },
      ],
      [
        {
          id: 9,
          production_order_id: 100,
          unit_1_gross_weight: 13.1,
          unit: 'g',
          created_at: new Date('2026-01-01T08:00:00.000Z'),
          productionOrder: { item: { item_code: 'BTP001' } },
        },
      ],
    ]);

    await expect(
      service.exportSemiFinishedWeightChecks({ page: 1, limit: 500 }),
    ).resolves.toMatchObject({
      data: [
        expect.objectContaining({
          check_type: 'gross',
          unit_1_weight: 13.1,
        }),
        expect.objectContaining({
          check_type: 'net',
          unit_1_weight: 12.5,
        }),
      ],
      pagination: expect.objectContaining({ total: 2 }),
    });

    expect(
      prisma.productionOrderSemiFinishedProductNetWeightChecks.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        take: 500,
      }),
    );
    expect(
      prisma.productionOrderSemiFinishedProductGrossWeightChecks.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        take: 500,
      }),
    );
  });
});
