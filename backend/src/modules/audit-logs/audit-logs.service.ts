import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import { restrictedDeviationViewer } from '../../access/deviation-visibility';
import { GetAuditLogsDto } from './dto/get-audit-logs.dto';
import { GetAuditLogPageDto } from './dto/get-audit-log-page.dto';

export type AuditEntityScope = {
  entityType: string;
  ids: number[];
  afterAuditId?: bigint;
};

@Injectable()
export class AuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: GetAuditLogsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const keyword = query.keyword?.trim();
    let entityId: bigint | undefined;
    if (query.entity_id !== undefined) {
      if (!/^[1-9]\d{0,18}$/.test(query.entity_id)) {
        throw new BadRequestException('Invalid entity_id');
      }
      entityId = BigInt(query.entity_id);
      if (entityId > 9223372036854775807n) {
        throw new BadRequestException('Invalid entity_id');
      }
    }
    const where: Prisma.AuditLogsWhereInput = {
      ...(query.entity_type?.trim() && {
        entity_type: query.entity_type.trim(),
      }),
      ...(entityId !== undefined && { entity_id: entityId }),
      ...(query.entity_key?.trim() && { entity_key: query.entity_key.trim() }),
      ...(query.action && { action: query.action }),
      ...(keyword && {
        OR: [
          { entity_type: { contains: keyword } },
          { entity_name: { contains: keyword } },
          { entity_key: { contains: keyword } },
          { actor_name: { contains: keyword } },
          { reason: { contains: keyword } },
        ],
      }),
    };

    // Historical UPDATE entries may contain only a changed field. Check the
    // current deviation and image access before paginating the audit trail.
    if (restrictedDeviationViewer() !== null) {
      const deviations = await this.prisma.productionOrderDeviations.findMany({
        select: { id: true, images: { select: { id: true } } },
      });
      where.AND = {
        OR: [
          {
            entity_type: {
              notIn: [
                'production_order_deviations',
                'production_order_deviation_images',
              ],
            },
          },
          {
            entity_type: 'production_order_deviations',
            entity_id: { in: deviations.map(({ id }) => BigInt(id)) },
          },
          {
            entity_type: 'production_order_deviation_images',
            entity_id: {
              in: deviations.flatMap(({ images }) =>
                images.map(({ id }) => BigInt(id)),
              ),
            },
          },
        ],
      };
    }
    return this.findMatching(where, page, limit);
  }

  async findForEntities(
    entities: AuditEntityScope[],
    query: GetAuditLogPageDto,
  ) {
    const scopes = entities
      .filter((entity) => entity.ids.length > 0)
      .map((entity) => ({
        entity_type: entity.entityType,
        entity_id: { in: entity.ids.map((id) => BigInt(id)) },
        ...(entity.afterAuditId !== undefined && {
          id: { gt: entity.afterAuditId },
        }),
      }));
    return this.findMatching(
      { OR: scopes },
      query.page ?? 1,
      query.limit ?? 20,
    );
  }

  async findLastAssignmentAuditIds(
    entityType: string,
    ids: number[],
    foreignKey: string,
    parentId: number,
  ) {
    if (!ids.length) return new Map<number, bigint>();
    const assignments = await this.prisma.auditLogs.groupBy({
      by: ['entity_id'],
      where: {
        entity_type: entityType,
        entity_id: { in: ids.map((id) => BigInt(id)) },
        action: 'UPDATE',
        new_values: { path: `$.${foreignKey}`, equals: parentId },
      },
      _max: { id: true },
    });
    return new Map(
      assignments.flatMap(({ entity_id, _max }) =>
        _max.id === null ? [] : [[Number(entity_id), _max.id] as const],
      ),
    );
  }

  async findHistoricalEntityIds(
    entityType: string,
    foreignKey: string,
    parentIds: number[],
  ) {
    if (!parentIds.length) return [];
    const logs = await this.prisma.auditLogs.findMany({
      where: {
        entity_type: entityType,
        OR: parentIds.flatMap((id) => [
          { old_values: { path: `$.${foreignKey}`, equals: id } },
          { new_values: { path: `$.${foreignKey}`, equals: id } },
        ]),
      },
      select: { entity_id: true },
      distinct: ['entity_id'],
    });
    return logs
      .map((log) => Number(log.entity_id))
      .filter((id) => Number.isSafeInteger(id) && id > 0 && id <= 2147483647);
  }

  async findForItem(itemCode: string, query: GetAuditLogPageDto) {
    // Old UPDATE logs contain only changed fields. Recover ownership from
    // current rows and earlier CREATE/DELETE snapshots, including removed rows.
    const [settings, historical] = await Promise.all([
      this.prisma.itemFeatures.findMany({
        where: { item_code: itemCode },
        select: { id: true, feature: { select: { label: true } } },
      }),
      this.prisma.auditLogs.findMany({
        where: {
          entity_type: 'item_features',
          OR: [
            { old_values: { path: '$.item_code', equals: itemCode } },
            { new_values: { path: '$.item_code', equals: itemCode } },
          ],
        },
        select: { entity_id: true },
        distinct: ['entity_id'],
      }),
    ]);
    const featureIds = [
      ...new Set([
        ...settings.map((setting) => BigInt(setting.id)),
        ...historical.map((log) => log.entity_id),
      ]),
    ];
    const result = await this.findMatching(
      {
        OR: [
          {
            entity_type: {
              in: ['items', 'production_specifications', 'item_feature_config'],
            },
            entity_key: itemCode,
          },
          {
            entity_type: 'item_features',
            OR: [{ entity_key: itemCode }, { entity_id: { in: featureIds } }],
          },
        ],
      },
      query.page ?? 1,
      query.limit ?? 20,
    );
    const featureNames = new Map(
      settings.map((setting) => [String(setting.id), setting.feature?.label]),
    );
    return {
      ...result,
      data: result.data.map((entry) => ({
        ...entry,
        entity_name:
          entry.entity_name ||
          (entry.entity_type === 'item_features'
            ? (featureNames.get(entry.entity_id) ?? null)
            : null),
      })),
    };
  }

  private async findMatching(
    where: Prisma.AuditLogsWhereInput,
    page: number,
    limit: number,
  ) {
    const [logs, total] = await this.prisma.$transaction([
      this.prisma.auditLogs.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          entity_type: true,
          entity_id: true,
          entity_key: true,
          entity_name: true,
          action: true,
          old_values: true,
          new_values: true,
          actor_id: true,
          actor_name: true,
          reason: true,
          request_id: true,
          created_at: true,
        },
      }),
      this.prisma.auditLogs.count({ where }),
    ]);

    return {
      data: logs.map((log) => ({
        ...log,
        id: log.id.toString(),
        entity_id: log.entity_id.toString(),
        actor_id: log.actor_id?.toString() ?? null,
      })),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }
}
