import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { GlobalSearchController } from './global-search.controller';

describe('Global search', () => {
  const request = (...permissions: string[]) => ({
    user: { id: 7, permissions },
  });
  const list = () => ({ findMany: jest.fn().mockResolvedValue([]) });
  const db = {
    applications: list(),
    productionOrders: list(),
    items: list(),
    warehouseReceiptItems: list(),
    users: list(),
  };
  const search = new GlobalSearchController(db as unknown as PrismaService);
  const item = { item_code: 'BTP00172', item_name: 'Elossy' };
  const orders = request('production-orders.list', 'production-orders.read');
  beforeEach(() => {
    jest.clearAllMocks();
    db.applications.findMany.mockResolvedValue(
      ['hsl', 'wms', 'hrm'].map((key) => ({
        key,
        url: 'https://' + key + '.example.com',
      })),
    );
  });

  it('rejects short or oversized terms and invalid recent IDs before hitting MySQL', async () => {
    for (const q of ['  ', 'ab', 'a'.repeat(81)])
      await expect(search.search(orders, 'hsl', q)).rejects.toThrow(
        BadRequestException,
      );
    for (const recent of ['0', '-1', '1,2,3,4,5,6', '2147483648'])
      await expect(
        search.search(orders, 'hsl', undefined, recent),
      ).rejects.toThrow(BadRequestException);
    expect(db.applications.findMany).not.toHaveBeenCalled();
  });

  it('requires an assigned application and checks each dataset independently', async () => {
    db.applications.findMany.mockResolvedValue([{ key: 'wms', url: null }]);
    await expect(search.search(orders, 'hsl', 'Elossy')).rejects.toThrow(
      ForbiddenException,
    );
    expect(await search.search(orders, 'wms', 'Elossy')).toEqual([]);
    expect(db.productionOrders.findMany).not.toHaveBeenCalled();
    expect(db.users.findMany).not.toHaveBeenCalled();
    expect(db.items.findMany).not.toHaveBeenCalled();
    expect(db.warehouseReceiptItems.findMany).not.toHaveBeenCalled();
  });

  it('keeps receipt ownership and escapes LIKE metacharacters', async () => {
    await search.search(
      request('warehouse-receipt-items.read-own'),
      'wms',
      'A_%',
    );
    expect(db.warehouseReceiptItems.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 5,
        where: expect.objectContaining({
          entered_by_id: 7,
          OR: expect.arrayContaining([
            { lot_number: { startsWith: 'A\\_\\%' } },
          ]),
        }),
      }),
    );
  });

  it('rechecks recent records, preserves recency and selects the correct detail routes', async () => {
    db.productionOrders.findMany.mockResolvedValueOnce([
      { id: 9, item, lot_no: '123' },
      { id: 4, item: { ...item, item_code: 'TP100' }, lot_no: '234' },
    ]);
    const hits = await search.search(orders, 'hsl', undefined, '4,5,9');
    expect(hits.map((row) => row.path)).toEqual([
      '/finished-product-production-orders/4',
      '/home/9',
    ]);
    expect(db.productionOrders.findMany.mock.calls[0][0].where).toEqual({
      id: { in: [4, 5, 9] },
    });
    expect(db.items.findMany).not.toHaveBeenCalled();
  });

  it('limits each group and returns only navigation metadata across applications', async () => {
    db.items.findMany.mockResolvedValueOnce([
      item,
      { item_code: 'NL 1', item_name: 'Test' },
    ]);
    db.users.findMany.mockResolvedValueOnce([
      { id: 2, name: 'Test', username: 'test' },
    ]);
    const hits = await search.search(
      request('items.read', 'items.list', 'users.read', 'users.list'),
      'wms',
      'BTP00172',
    );
    expect(hits.map((row) => row.path)).toEqual([
      '/items/NL%201',
      '/semi-finished-products/BTP00172',
      '/home/2',
    ]);
    expect(hits[0].base).toBeNull();
    expect(hits[1].base).toBe('https://hsl.example.com');
    expect(db.users.findMany.mock.calls[0][0]).toMatchObject({
      take: 5,
      select: { id: true, name: true, username: true },
    });
    expect(db.items.findMany.mock.calls[0][0].where.OR).toEqual([
      { item_code: { startsWith: 'BTP00172' } },
    ]);
  });
});
