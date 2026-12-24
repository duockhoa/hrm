import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import { ProductionOrderDeviationsService } from './production-order-deviations.service';
import { ProductionOrderDeviationNotificationService } from './production-order-deviation-notification.service';

describe('ProductionOrderDeviationsService', () => {
  let service: ProductionOrderDeviationsService;
  const notificationService = { notifyCreated: jest.fn() };
  let prismaService: {
    $transaction: jest.Mock;
    productionOrderDeviations: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    productionOrderDeviationImages: {
      findFirst: jest.Mock;
      createMany: jest.Mock;
      updateMany: jest.Mock;
    };
    productionOrders: {
      findUnique: jest.Mock;
    };
    users: {
      findFirst: jest.Mock;
    };
  };

  beforeEach(async () => {
    notificationService.notifyCreated.mockReset().mockResolvedValue(undefined);
    prismaService = {
      $transaction: jest.fn((input) => Array.isArray(input) ? Promise.all(input) : input(prismaService)),
      productionOrderDeviations: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      productionOrderDeviationImages: {
        findFirst: jest.fn(),
        createMany: jest.fn(),
        updateMany: jest.fn(),
      },
      productionOrders: {
        findUnique: jest.fn(),
      },
      users: {
        findFirst: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductionOrderDeviationsService,
        {
          provide: ProductionOrderDeviationNotificationService,
          useValue: notificationService,
        },
        {
          provide: PrismaService,
          useValue: prismaService,
        },
      ],
    }).compile();

    service = module.get<ProductionOrderDeviationsService>(
      ProductionOrderDeviationsService,
    );
  });

  it('preserves array and authenticated image paths for legacy filtered lists', async () => {
    prismaService.productionOrders.findUnique.mockResolvedValue({ id: 2031 });
    prismaService.productionOrderDeviations.findMany.mockResolvedValue([
      { id: 1, images: [{ image_path: '/production-order-deviations/images/test.jpg' }] },
    ]);
    const result = await service.findAll('2031');
    expect(result).toEqual([expect.objectContaining({ id: 1, deviation_images: ['/production-order-deviations/images/test.jpg'] })]);
    expect(prismaService.productionOrderDeviations.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { production_order_id: 2031, deleted_at: null },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    }));
    expect(prismaService.productionOrderDeviations.count).not.toHaveBeenCalled();
  });

  it('uses the same active/scoped filters for the page and total', async () => {
    prismaService.productionOrderDeviations.findMany.mockResolvedValue([
      { id: 1, images: [{ image_path: '/production-order-deviations/images/test.jpg' }] },
    ]);
    prismaService.productionOrderDeviations.count.mockResolvedValue(45);
    const result = await service.findAll({ search: 'aspirin 001', reporter_id: 7, page: 2, limit: 20 });
    expect(result).toEqual({ data: [expect.objectContaining({ id: 1, deviation_image: '/production-order-deviations/images/test.jpg' })], total: 45, page: 2, limit: 20 });
    const query = prismaService.productionOrderDeviations.findMany.mock.calls[0][0];
    expect(query).toMatchObject({ take: 20, skip: 20, where: { deleted_at: null, reporter_id: 7 } });
    expect(query.where.AND).toHaveLength(2);
    expect(prismaService.productionOrderDeviations.count).toHaveBeenCalledWith({ where: query.where });
    expect(prismaService.$transaction).toHaveBeenCalledWith(expect.any(Array), { isolationLevel: 'RepeatableRead' });
  });

  it('keeps the count on an empty out-of-range page', async () => {
    prismaService.productionOrderDeviations.findMany.mockResolvedValue([]);
    prismaService.productionOrderDeviations.count.mockResolvedValue(2);
    expect(await service.findAll({ page: 10 })).toEqual({ data: [], total: 2, page: 10, limit: 50 });
  });

  it('preserves missing production order errors for the existing filter', async () => {
    prismaService.productionOrders.findUnique.mockResolvedValue(null);
    await expect(service.findAll({ production_order_id: 2031 })).rejects.toThrow('Production order not found');
    expect(prismaService.productionOrderDeviations.findMany).not.toHaveBeenCalled();
  });

  it('creates a production order deviation with normalized data', async () => {
    const createdDeviation = {
      id: 1,
      production_order_id: 2031,
      deviation_content: 'Sai lech khoi luong',
      images: [
        {
          image_path: '/production-order-deviations/images/image-1.jpg',
        },
        {
          image_path: '/production-order-deviations/images/image-2.jpg',
        },
      ],
      handling_plan: 'Kiem tra lai cong doan',
      handling_result: 'Da cach ly lo anh huong',
      cause: 'Sai thong so may',
      cause_classification: 'Thiet bi',
      affected_quantity: new Prisma.Decimal('12.5'),
      affected_quantity_unit: 'kg',
      handled_quantity: new Prisma.Decimal('8.25'),
      handled_quantity_unit: 'kg',
      destroyed_quantity: new Prisma.Decimal('4.25'),
      destroyed_quantity_unit: 'kg',
      approver_id: null,
      reporter_id: 7,
    };

    prismaService.productionOrders.findUnique.mockResolvedValue({ id: 2031 });
    prismaService.users.findFirst.mockResolvedValue({ id: 7 });
    prismaService.productionOrderDeviations.create.mockResolvedValue({
      id: 1,
      production_order_id: 2031,
    });
    prismaService.productionOrderDeviations.findFirst.mockResolvedValue(
      createdDeviation,
    );

    await expect(
      service.create({
        production_order_id: '2031',
        deviation_content: '  Sai lech khoi luong  ',
        deviation_images: [
          '/production-order-deviations/images/image-1.jpg',
          '/production-order-deviations/images/image-2.jpg',
        ],
        handling_plan: '  Kiem tra lai cong doan  ',
        handling_result: '  Da cach ly lo anh huong  ',
        cause: '  Sai thong so may  ',
        cause_classification: '  Thiet bi  ',
        affected_quantity: '12,5',
        affected_quantity_unit: '  kg  ',
        handled_quantity: '8,25',
        handled_quantity_unit: '  kg  ',
        destroyed_quantity: 4.25,
        destroyed_quantity_unit: '  kg  ',
        reporter_id: '7',
      }),
    ).resolves.toEqual({
      ...createdDeviation,
      deviation_images: [
        '/production-order-deviations/images/image-1.jpg',
        '/production-order-deviations/images/image-2.jpg',
      ],
      deviation_image: '/production-order-deviations/images/image-1.jpg',
    });

    expect(prismaService.productionOrderDeviations.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          is_private: false,
          production_order_id: 2031,
          deviation_content: 'Sai lech khoi luong',
          handling_plan: 'Kiem tra lai cong doan',
          handling_result: 'Da cach ly lo anh huong',
          cause: 'Sai thong so may',
          cause_classification: 'Thiet bi',
          affected_quantity: new Prisma.Decimal('12.5'),
          affected_quantity_unit: 'kg',
          handled_quantity: new Prisma.Decimal('8.25'),
          handled_quantity_unit: 'kg',
          destroyed_quantity: new Prisma.Decimal('4.25'),
          destroyed_quantity_unit: 'kg',
          approver_id: null,
          reporter_id: 7,
        },
      }),
    );
    expect(
      prismaService.productionOrderDeviationImages.createMany,
    ).toHaveBeenCalledWith({
      data: [
        {
          deviation_id: 1,
          image_path: '/production-order-deviations/images/image-1.jpg',
        },
        {
          deviation_id: 1,
          image_path: '/production-order-deviations/images/image-2.jpg',
        },
      ],
    });
    expect(notificationService.notifyCreated).toHaveBeenCalledTimes(1);
    expect(notificationService.notifyCreated).toHaveBeenCalledWith(
      createdDeviation,
    );
  });

  it('creates a production order deviation without handling plan', async () => {
    const createdDeviation = {
      id: 1,
      production_order_id: 2031,
      deviation_content: 'Sai lech khoi luong',
      handling_plan: null,
      reporter_id: 7,
      images: [],
    };

    prismaService.productionOrders.findUnique.mockResolvedValue({ id: 2031 });
    prismaService.users.findFirst.mockResolvedValue({ id: 7 });
    prismaService.productionOrderDeviations.create.mockResolvedValue({
      id: 1,
      production_order_id: 2031,
    });
    prismaService.productionOrderDeviations.findFirst.mockResolvedValue(
      createdDeviation,
    );

    await expect(
      service.create({
        production_order_id: 2031,
        deviation_content: 'Sai lech khoi luong',
        reporter_id: 7,
      }),
    ).resolves.toEqual({
      ...createdDeviation,
      deviation_images: [],
      deviation_image: null,
    });

    expect(prismaService.productionOrderDeviations.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          handling_plan: null,
        }),
      }),
    );
  });

  it('keeps private submissions out of distribution emails and preserves the creator', async () => {
    prismaService.productionOrders.findUnique.mockResolvedValue({ id: 2031 });
    prismaService.users.findFirst.mockResolvedValue({ id: 7 });
    prismaService.productionOrderDeviations.create.mockResolvedValue({ id: 1 });
    prismaService.productionOrderDeviations.findFirst.mockResolvedValue({
      id: 1, is_private: true, reporter_id: 7, images: [],
    });
    await service.create({
      production_order_id: 2031, deviation_content: 'Test', reporter_id: 7, is_private: 'true',
    });
    expect(prismaService.productionOrderDeviations.create.mock.calls[0][0].data.is_private).toBe(true);
    expect(notificationService.notifyCreated).not.toHaveBeenCalled();
    await service.update(1, { is_private: 'false', reporter_id: 9 });
    expect(prismaService.productionOrderDeviations.update.mock.calls[0][0].data).toEqual({ is_private: false });
    await expect(service.update(1, { is_private: 'invalid' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects empty updates', async () => {
    prismaService.productionOrderDeviations.findFirst.mockResolvedValue({
      id: 1,
      images: [],
    });

    await expect(service.update(1, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prismaService.$transaction).not.toHaveBeenCalled();
  });

  it('notifies only after the creation transaction commits', async () => {
    let committed = false;
    prismaService.productionOrders.findUnique.mockResolvedValue({ id: 2031 });
    prismaService.users.findFirst.mockResolvedValue({ id: 7 });
    prismaService.productionOrderDeviations.create.mockResolvedValue({ id: 1 });
    prismaService.productionOrderDeviations.findFirst.mockResolvedValue({
      id: 1,
      images: [],
    });
    prismaService.$transaction.mockImplementation(async (callback) => {
      const result = await callback(prismaService);
      committed = true;
      return result;
    });
    notificationService.notifyCreated.mockImplementation(async () => {
      expect(committed).toBe(true);
    });

    await service.create({
      production_order_id: 2031,
      deviation_content: 'Sai lệch',
      reporter_id: 7,
    });
    expect(notificationService.notifyCreated).toHaveBeenCalledTimes(1);
  });

  it('does not notify when the creation transaction fails', async () => {
    prismaService.productionOrders.findUnique.mockResolvedValue({ id: 2031 });
    prismaService.users.findFirst.mockResolvedValue({ id: 7 });
    prismaService.$transaction.mockRejectedValue(
      new Error('Transaction failed'),
    );

    await expect(
      service.create({
        production_order_id: 2031,
        deviation_content: 'Sai lệch',
        reporter_id: 7,
      }),
    ).rejects.toThrow('Transaction failed');
    expect(notificationService.notifyCreated).not.toHaveBeenCalled();
  });

  it('does not send emails when a deviation is updated or deleted', async () => {
    const deviation = { id: 1, images: [] };
    prismaService.productionOrderDeviations.findFirst.mockResolvedValue(
      deviation,
    );
    prismaService.productionOrderDeviations.update.mockResolvedValue(deviation);

    await service.update(1, { deviation_content: 'Nội dung đã sửa' });
    await service.delete(1);

    expect(notificationService.notifyCreated).not.toHaveBeenCalled();
  });
});
