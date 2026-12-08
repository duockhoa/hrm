import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from 'src/prisma.service';
import {
  ExportConnectionSessionsDto,
  GetConnectionSessionsDto,
} from './dto/connection-sessions.dto';

export const RECONNECT_GRACE_MS = 90_000;
export const STALE_CONNECTION_MS = 120_000;
export const CONNECTED_THRESHOLD_MS = 60_000;

type Connection = { id: number; connection_key: string };
export type ConnectionApplicationKey = 'hsl' | 'wms';
type ConnectionMetadata = {
  socketId: string;
  ipAddress?: string;
  userAgent?: string;
};

const historyOrder: Prisma.UserAppSessionsOrderByWithRelationInput[] = [
  { connected_at: 'desc' },
  { id: 'desc' },
];

function connectionStatus(
  session: {
    ended_at: Date | null;
    disconnected_at: Date | null;
    last_seen_at: Date;
  },
  cutoff: Date,
) {
  if (session.ended_at) return 'ended';
  return session.disconnected_at || session.last_seen_at <= cutoff
    ? 'reconnecting'
    : 'connected';
}

@Injectable()
export class AppConnectionSessionsService {
  private readonly logger = new Logger(AppConnectionSessionsService.name);
  private sweeping = false;

  constructor(private readonly prisma: PrismaService) {}

  async connect(
    applicationKey: ConnectionApplicationKey,
    userId: number,
    clientSessionId: string,
    metadata: ConnectionMetadata,
  ) {
    const activeKey = `${applicationKey}:${userId}:${clientSessionId}`;
    await this.expireSessions(activeKey);
    const now = new Date();
    const connectionKey = randomUUID();
    const common = {
      connection_key: connectionKey,
      socket_id: metadata.socketId,
      last_seen_at: now,
      disconnected_at: null,
      disconnect_reason: null,
      ip_address: metadata.ipAddress?.slice(0, 45),
      user_agent: metadata.userAgent?.slice(0, 1000),
    };
    const args: Prisma.UserAppSessionsUpsertArgs = {
      where: { active_key: activeKey },
      create: {
        ...common,
        application_key: applicationKey,
        user_id: userId,
        client_session_id: clientSessionId,
        active_key: activeKey,
        connected_at: now,
      },
      update: { ...common, connection_count: { increment: 1 } },
    };
    // Concurrent reload/reconnect handshakes can race on MySQL's unique key.
    try {
      return await this.prisma.userAppSessions.upsert(args);
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      )
        throw error;
      return this.prisma.userAppSessions.upsert(args);
    }
  }

  async touch(connection: Connection) {
    const result = await this.prisma.userAppSessions.updateMany({
      where: { ...connection, ended_at: null, disconnected_at: null },
      data: { last_seen_at: new Date() },
    });
    return result.count > 0;
  }

  async disconnect(connection: Connection, reason: string) {
    // An old socket must never disconnect a newer connection of the same tab.
    return this.prisma.userAppSessions.updateMany({
      where: { ...connection, ended_at: null, disconnected_at: null },
      data: {
        disconnected_at: new Date(),
        disconnect_reason: reason.slice(0, 100),
      },
    });
  }

  async end(
    applicationKey: ConnectionApplicationKey,
    userId: number,
    clientSessionId: string,
  ) {
    const now = new Date();
    await this.prisma.userAppSessions.updateMany({
      where: {
        application_key: applicationKey,
        user_id: userId,
        client_session_id: clientSessionId,
        ended_at: null,
      },
      data: {
        active_key: null,
        ended_at: now,
        disconnected_at: now,
        last_seen_at: now,
        end_reason: 'logout',
        disconnect_reason: 'logout',
      },
    });
    return { success: true };
  }

  @Interval(30_000)
  async sweepExpiredSessions() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      await this.expireSessions();
    } catch (error) {
      this.logger.error(
        'Unable to finalize expired application sessions',
        error,
      );
    } finally {
      this.sweeping = false;
    }
  }

  async expireSessions(activeKey?: string) {
    const now = Date.now();
    const stale = await this.prisma.userAppSessions.findMany({
      where: {
        ended_at: null,
        ...(activeKey ? { active_key: activeKey } : {}),
        OR: [
          { disconnected_at: { lte: new Date(now - RECONNECT_GRACE_MS) } },
          {
            disconnected_at: null,
            last_seen_at: { lte: new Date(now - STALE_CONNECTION_MS) },
          },
        ],
      },
      take: 500,
      orderBy: { last_seen_at: 'asc' },
      select: {
        id: true,
        connection_key: true,
        last_seen_at: true,
        disconnected_at: true,
      },
    });
    for (const session of stale) {
      // Compare the snapshot too: a heartbeat/reconnect may arrive during the sweep.
      await this.prisma.userAppSessions.updateMany({
        where: { ...session, ended_at: null },
        data: {
          active_key: null,
          ended_at: session.disconnected_at ?? session.last_seen_at,
          end_reason: 'connection_lost',
        },
      });
    }
  }

  private historyWhere(
    applicationKey: ConnectionApplicationKey,
    query: ExportConnectionSessionsDto,
  ) {
    const where: Prisma.UserAppSessionsWhereInput = {
      application_key: applicationKey,
    };
    const keyword = query.keyword?.trim();
    if (keyword) {
      where.user = {
        OR: ['name', 'username', 'email'].map((field) => ({
          [field]: { contains: keyword },
        })),
      };
    }
    // The filters describe calendar days in Vietnam, independent of server TZ.
    const dateBoundary = (day: string) => {
      const date = new Date(`${day}T00:00:00+07:00`);
      if (
        !Number.isFinite(date.getTime()) ||
        new Date(date.getTime() + 7 * 3_600_000).toISOString().slice(0, 10) !==
          day
      ) {
        throw new BadRequestException('Ngày lọc không hợp lệ');
      }
      return date;
    };
    const from = query.connected_from
      ? dateBoundary(query.connected_from)
      : undefined;
    const to = query.connected_to
      ? dateBoundary(query.connected_to)
      : undefined;
    if (from && to && from > to)
      throw new BadRequestException('Từ ngày phải trước hoặc bằng đến ngày');
    if (from || to)
      where.connected_at = {
        gte: from,
        lt: to ? new Date(to.getTime() + 86_400_000) : undefined,
      };
    return where;
  }

  async findForExport(
    applicationKey: ConnectionApplicationKey,
    query: ExportConnectionSessionsDto,
    exportedAt: Date,
  ) {
    const rows = await this.prisma.userAppSessions.findMany({
      where: this.historyWhere(applicationKey, query),
      orderBy: historyOrder,
      select: {
        id: true,
        connected_at: true,
        last_seen_at: true,
        disconnected_at: true,
        ended_at: true,
        connection_count: true,
        ip_address: true,
        user: { select: { name: true, username: true } },
      },
    });
    const cutoff = new Date(exportedAt.getTime() - CONNECTED_THRESHOLD_MS);
    return rows.map((session) => ({
      ...session,
      status: connectionStatus(session, cutoff),
    }));
  }

  async findAll(
    applicationKey: ConnectionApplicationKey,
    query: GetConnectionSessionsDto,
  ) {
    const { page = 1, limit = 20 } = query;
    const where = this.historyWhere(applicationKey, query);

    const cutoff = new Date(Date.now() - CONNECTED_THRESHOLD_MS);
    const states: Record<string, Prisma.UserAppSessionsWhereInput> = {
      connected: {
        ended_at: null,
        disconnected_at: null,
        last_seen_at: { gt: cutoff },
      },
      reconnecting: {
        ended_at: null,
        OR: [
          { disconnected_at: { not: null } },
          { last_seen_at: { lte: cutoff } },
        ],
      },
      ended: { ended_at: { not: null } },
    };
    const filtered = query.status
      ? { AND: [where, states[query.status]] }
      : where;
    const cursorMode = query.pagination === 'cursor';
    let boundary: Prisma.UserAppSessionsWhereInput | undefined;
    if (query.cursor !== undefined) {
      try {
        const value = JSON.parse(
          Buffer.from(query.cursor, 'base64url').toString(),
        ) as { at: string; id: number };
        const at = new Date(value.at);
        if (
          !cursorMode ||
          !Number.isInteger(value.id) ||
          value.id < 1 ||
          value.id > 2147483647 ||
          at.toISOString() !== value.at
        )
          throw new Error('Invalid cursor');
        boundary = {
          OR: [
            { connected_at: { lt: at } },
            { connected_at: at, id: { lt: value.id } },
          ],
        };
      } catch {
        throw new BadRequestException('Cursor không hợp lệ');
      }
    }
    const [data, total, connected, reconnecting, ended] =
      await this.prisma.$transaction([
        this.prisma.userAppSessions.findMany({
          where: boundary ? { AND: [filtered, boundary] } : filtered,
          ...(cursorMode ? {} : { skip: (page - 1) * limit }),
          take: cursorMode ? limit + 1 : limit,
          orderBy: historyOrder,
          select: {
            id: true,
            application_key: true,
            connected_at: true,
            last_seen_at: true,
            disconnected_at: true,
            ended_at: true,
            end_reason: true,
            disconnect_reason: true,
            connection_count: true,
            ip_address: true,
            user_agent: true,
            user: {
              select: {
                id: true,
                username: true,
                name: true,
                email: true,
                department: true,
              },
            },
          },
        }),
        this.prisma.userAppSessions.count({ where: filtered }),
        ...['connected', 'reconnecting', 'ended'].map((status) =>
          this.prisma.userAppSessions.count({
            where: { AND: [where, states[status]] },
          }),
        ),
      ]);
    const hasMore = cursorMode && data.length > limit;
    const rows = cursorMode ? data.slice(0, limit) : data;
    const last = rows[rows.length - 1];
    return {
      data: rows.map((session) => ({
        ...session,
        status: connectionStatus(session, cutoff),
      })),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
        ...(cursorMode
          ? {
              has_more: hasMore,
              next_cursor:
                hasMore && last
                  ? Buffer.from(
                      JSON.stringify({
                        at: last.connected_at.toISOString(),
                        id: last.id,
                      }),
                    ).toString('base64url')
                  : null,
            }
          : {}),
      },
      summary: { connected, reconnecting, ended },
    };
  }
}
