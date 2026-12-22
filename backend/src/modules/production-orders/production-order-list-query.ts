import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  normalizeRecordSearch as normalizeLotSearch,
  recordDateRange,
} from 'src/common/utils/record-list-query';
import { GetProductionOrderListDto } from './dto/get-production-order-list.dto';

// Prisma contains uses SQL LIKE. Escape LIKE metacharacters so user input is literal.
export const escapeLotSearch = (value: string) =>
  value.replace(/[\\%_]/g, '\\$&');

export { normalizeLotSearch };

const productionStatuses = {
  planned: {
    label: 'Đã lên kế hoạch',
    values: ['boposPlanned', 'boppPlanned', 'Planned', 'P'],
  },
  released: {
    label: 'Đã phát hành',
    values: ['boposReleased', 'boppReleased', 'Released', 'R'],
  },
  closed: {
    label: 'Đã đóng',
    values: ['boposClosed', 'boppClosed', 'Closed', 'L'],
  },
  cancelled: {
    label: 'Đã huỷ',
    values: ['boposCancelled', 'boppCancelled', 'Cancelled', 'C'],
  },
};
const statusSearchLabels = Object.values(productionStatuses);

export function productionOrderListWhere(
  finished: boolean | 'all',
  options: GetProductionOrderListDto,
): Prisma.ProductionOrdersWhereInput {
  const where: Prisma.ProductionOrdersWhereInput = {};
  if (finished !== 'all') {
    where.item_code = finished ? { startsWith: 'TP' } : { not: { startsWith: 'TP' } };
  }
  const and: Prisma.ProductionOrdersWhereInput[] = [];
  if (options.lot_number)
    and.push({ lot_no: { contains: escapeLotSearch(options.lot_number) } });
  if (options.item_name)
    and.push({
      item: {
        is: { item_name: { contains: escapeLotSearch(options.item_name) } },
      },
    });
  if (options.item_code) and.push({ item_code: options.item_code });
  if (options.status) and.push({ status: options.status });
  if (options.status_group)
    and.push({
      status: { in: productionStatuses[options.status_group].values },
    });
  if (options.production_order_code)
    and.push({
      production_order_code: {
        contains: escapeLotSearch(options.production_order_code),
      },
    });

  const terms = [
    ...new Set(
      (options.search ?? '')
        .normalize('NFC')
        .trim()
        .split(/\s+/u)
        .filter(Boolean),
    ),
  ];
  if (terms.length > 10) {
    throw new BadRequestException('search must contain at most 10 terms');
  }
  for (const term of terms) {
    const contains = escapeLotSearch(term);
    const or: Prisma.ProductionOrdersWhereInput[] = [
      { lot_no: { contains } },
      { production_order_code: { contains } },
      { item_code: { contains } },
      { description: { contains } },
      { status: { contains } },
      { item: { is: { item_name: { contains } } } },
    ];
    const statuses = statusSearchLabels
      .filter(({ label }) =>
        normalizeLotSearch(label).includes(normalizeLotSearch(term)),
      )
      .flatMap(({ values }) => values);
    if (statuses.length) or.push({ status: { in: statuses } });
    // Numeric terms also match the exact SAP document number; leading zeros are allowed.
    if (/^\d+$/.test(term) && Number(term) <= 2147483647) {
      or.push({ id: Number(term) });
    }
    and.push({ OR: or });
  }

  const dateRanges = [
    [options.date_field ?? 'creation_date', options.from_date, options.to_date],
    ['start_date', options.start_from_date, options.start_to_date],
    [
      'date_manufacture',
      options.manufacture_from_date,
      options.manufacture_to_date,
    ],
  ] as const;
  for (const [field, from_date, to_date] of dateRanges) {
    const range = recordDateRange({ from_date, to_date });
    if (!range) continue;
    const { lt, ...start } = range;
    const lastSupportedDay = to_date === '9999-12-31';
    if (field === 'date_manufacture') {
      // SAP stores manufacture dates as ISO strings, optionally with a time.
      const end = lastSupportedDay
        ? '9999-12-32'
        : lt instanceof Date
          ? lt.toISOString().slice(0, 10)
          : undefined;
      and.push({
        date_manufacture: {
          ...(from_date ? { gte: from_date } : { not: '' }),
          ...(end ? { lt: end } : {}),
        },
      });
    } else {
      and.push({
        [field]: lastSupportedDay
          ? { ...start, lte: new Date('9999-12-31T23:59:59.999Z') }
          : range,
      });
    }
  }
  if (and.length) where.AND = and;
  return where;
}
