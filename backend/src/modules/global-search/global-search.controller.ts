import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma.service';
import { jwtAuthGuard } from '../../guards/jwt-auth.guard';
import { NetworkPolicyGuard } from '../../guards/network-policy.guard';
import {
  type ReceiptScopeUser,
  warehouseReceiptScopeForUser,
} from '../../access/warehouse-receipt-scope';
import {
  literalContains,
  searchDocumentId,
} from '../../common/utils/record-list-query';
import { ITEM_PERMISSIONS } from '../items/items.permissions';
import { USER_PERMISSIONS } from '../users/users.permissions';
import { PRODUCTION_ORDER_PERMISSIONS } from '../production-orders/production-orders.permissions';

const limit = 5;
type App = 'hsl' | 'wms' | 'hrm';
type Hit = {
  app: App;
  path: string;
  title: string;
  detail: string;
  group: string;
};
const itemSelect = { item_code: true, item_name: true };

// Avoid substring scans on names for lot numbers and known inventory codes.
const searchNames = (q: string) => !/^(?:\d+|(?:BTP|TP|NL)\d[\w.-]*)$/i.test(q);

@Controller('global-search')
@UseGuards(jwtAuthGuard, NetworkPolicyGuard)
export class GlobalSearchController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async search(
    @Req() { user }: { user: ReceiptScopeUser & { id: number } },
    @Query('app') app: App,
    @Query('q') input?: string,
    @Query('recent') recent?: string,
  ) {
    const q = typeof input === 'string' ? input.normalize('NFC').trim() : '';
    if (
      !['hsl', 'hrm', 'wms'].includes(app) ||
      (recent !== undefined
        ? input !== undefined ||
          typeof recent !== 'string' ||
          !/^[1-9]\d{0,9}(,[1-9]\d{0,9}){0,4}$/.test(recent)
        : q.length < 3 || q.length > 80)
    )
      throw new BadRequestException(
        'Từ khóa hoặc danh sách vừa xem không hợp lệ.',
      );
    const ids = recent?.split(',').map(Number);
    if (ids?.some((id) => id > 2147483647)) throw new BadRequestException();

    const apps = await this.db.applications.findMany({
      where: {
        is_active: true,
        key: { in: ['hsl', 'hrm', 'wms'] },
        userApplications: { some: { user_id: user.id } },
      },
      select: { key: true, url: true },
    });
    const urls = new Map(apps.map((row) => [row.key.toLowerCase(), row.url]));
    if (!urls.has(app)) throw new ForbiddenException();
    const keys = new Set(
      user.permissions ??
        user.userRoles?.flatMap(({ roles }) =>
          roles?.deleted_at
            ? []
            : (roles?.rolePermissions?.map((row) => row.permissions?.name) ??
              []),
        ),
    );
    const can = (p: { LIST: string; READ: string }) =>
      keys.has(p.LIST) && keys.has(p.READ);
    const jobs: Promise<Hit[]>[] = [];
    if (
      (!ids || app === 'hsl') &&
      urls.has('hsl') &&
      can(PRODUCTION_ORDER_PERMISSIONS)
    )
      jobs.push(this.orders(q, ids));
    const scope = warehouseReceiptScopeForUser(user);
    if ((!ids || app === 'wms') && urls.has('wms') && scope.kind !== 'none')
      jobs.push(
        this.receipts(q, ids, scope.kind === 'own' ? scope.userId : undefined),
      );
    if (!ids && can(ITEM_PERMISSIONS) && (urls.has('hsl') || urls.has('wms')))
      jobs.push(
        this.items(q, urls.has('hsl'), app === 'wms' || !urls.has('hsl')),
      );
    if ((!ids || app === 'hrm') && urls.has('hrm') && can(USER_PERMISSIONS))
      jobs.push(this.people(q, ids));

    const hits = (await Promise.all(jobs)).flat();
    if (ids) {
      hits.sort(
        (a, b) =>
          ids.indexOf(Number(a.path.split('/').pop())) -
          ids.indexOf(Number(b.path.split('/').pop())),
      );
    } else {
      hits.sort((a, b) => Number(b.app === app) - Number(a.app === app));
    }
    return hits.map((hit) => ({
      ...hit,
      base: hit.app === app ? null : urls.get(hit.app),
    }));
  }

  private async orders(q: string, ids?: number[]): Promise<Hit[]> {
    const startsWith = literalContains(q).contains;
    const id = searchDocumentId(q);
    const rows = await this.db.productionOrders.findMany({
      where: ids
        ? { id: { in: ids } }
        : {
            OR: [
              { lot_no: { startsWith } },
              { production_order_code: { startsWith } },
              { item_code: { startsWith } },
              ...(id === undefined ? [] : [{ id }]),
              ...(searchNames(q)
                ? [{ item: { is: { item_name: literalContains(q) } } }]
                : []),
            ],
          },
      select: {
        id: true,
        lot_no: true,
        production_order_code: true,
        item: { select: itemSelect },
      },
      orderBy: { id: 'desc' },
      take: limit,
    });
    return rows.map((row) => ({
      app: 'hsl',
      group: 'Lô sản xuất',
      title: row.item.item_name,
      detail: [
        row.lot_no && 'Lô ' + row.lot_no,
        row.production_order_code || row.item.item_code,
      ]
        .filter(Boolean)
        .join(' · '),
      path:
        '/' +
        (/^TP/i.test(row.item.item_code)
          ? 'finished-product-production-orders'
          : 'home') +
        '/' +
        row.id,
    }));
  }

  private async receipts(
    q: string,
    ids?: number[],
    owner?: number,
  ): Promise<Hit[]> {
    const startsWith = literalContains(q).contains;
    const rows = await this.db.warehouseReceiptItems.findMany({
      where: {
        entered_by_id: owner,
        ...(ids
          ? { id: { in: ids } }
          : {
              OR: [
                { lot_number: { startsWith } },
                { manufacturer_lot_number: { startsWith } },
                { item_code: { startsWith } },
                ...(searchNames(q)
                  ? [{ item: { is: { item_name: literalContains(q) } } }]
                  : []),
              ],
            }),
      },
      select: {
        id: true,
        lot_number: true,
        manufacturer_lot_number: true,
        item: { select: itemSelect },
      },
      orderBy: { id: 'desc' },
      take: limit,
    });
    return rows.map((row) => ({
      app: 'wms',
      group: 'Kiểm hàng nhập kho',
      title: row.item.item_name,
      detail: [
        row.item.item_code,
        'Lô ' + row.lot_number,
        row.manufacturer_lot_number && 'Lô NSX ' + row.manufacturer_lot_number,
      ]
        .filter(Boolean)
        .join(' · '),
      path: '/home/' + row.id,
    }));
  }

  private async items(
    q: string,
    all: boolean,
    warehouse: boolean,
  ): Promise<Hit[]> {
    const where: Prisma.ItemsWhereInput = {
      deleted_at: null,
      OR: [
        { item_code: { startsWith: literalContains(q).contains } },
        ...(searchNames(q) ? [{ item_name: literalContains(q) }] : []),
      ],
    };
    if (!all)
      where.NOT = ['TP', 'BTP'].map((startsWith) => ({
        item_code: { startsWith },
      }));
    const rows = await this.db.items.findMany({
      where,
      select: itemSelect,
      orderBy: { item_code: 'asc' },
      take: limit,
    });
    return rows.map(({ item_code: code, item_name }) => {
      const route = /^TP/i.test(code)
        ? 'finished-products'
        : /^BTP/i.test(code)
          ? 'semi-finished-products'
          : warehouse
            ? 'items'
            : 'raw-materials';
      return {
        app: route === 'items' ? 'wms' : 'hsl',
        group: 'Danh mục hàng',
        title: item_name,
        detail: code,
        path: '/' + route + '/' + encodeURIComponent(code),
      };
    });
  }

  private async people(q: string, ids?: number[]): Promise<Hit[]> {
    const rows = await this.db.users.findMany({
      where: {
        deleted_at: null,
        ...(ids
          ? { id: { in: ids } }
          : {
              OR: [
                { username: { startsWith: literalContains(q).contains } },
                ...(searchNames(q) ? [{ name: literalContains(q) }] : []),
              ],
            }),
      },
      select: { id: true, name: true, username: true },
      orderBy: { username: 'asc' },
      take: limit,
    });
    return rows.map((row) => ({
      app: 'hrm',
      group: 'Nhân sự',
      title: row.name,
      detail: row.username,
      path: '/home/' + row.id,
    }));
  }
}
