import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { EventNames } from 'src/event.interface';
import { PrismaService } from 'src/prisma.service';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { GetNotificationsDto } from './dto/get-notifications.dto';

export const WMS_VERIFICATION_PARTICIPANT_NOTIFICATION =
  'wms-verification-participant';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  async findAllForUser(userId: number, query: GetNotificationsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.NotificationsWhereInput = {
      user_id: userId,
      ...(query.type && { type: query.type }),
      ...(query.unread_only ? { is_read: false } : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.notifications.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        include: {
          actorUser: {
            select: { id: true, username: true, name: true, avatar: true },
          },
        },
      }),
      this.prisma.notifications.count({ where }),
    ]);

    return {
      data,
      meta: { page, limit, total, total_pages: Math.ceil(total / limit) },
    };
  }

  async findOneForUser(id: number, userId: number) {
    const notification = await this.prisma.notifications.findFirst({
      where: { id, user_id: userId },
      include: {
        actorUser: {
          select: { id: true, username: true, name: true, avatar: true },
        },
      },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    return notification;
  }

  async create(dto: CreateNotificationDto, actorUserId: number) {
    const type = dto.type?.trim() || 'system';
    if (
      type.localeCompare(WMS_VERIFICATION_PARTICIPANT_NOTIFICATION, 'en', {
        sensitivity: 'base',
      }) === 0
    ) {
      throw new ForbiddenException('Loại thông báo này do WMS tự tạo.');
    }
    await this.ensureUserExists(dto.user_id);

    return this.prisma.notifications.create({
      data: {
        user_id: dto.user_id,
        actor_user_id: actorUserId,
        title: dto.title.trim(),
        message: dto.message.trim(),
        type,
        action_url: this.normalizeOptionalString(dto.action_url),
        metadata:
          dto.metadata === null
            ? Prisma.JsonNull
            : (dto.metadata as Prisma.InputJsonValue | undefined),
        expires_at: dto.expires_at ?? undefined,
      },
    });
  }

  async markAsRead(id: number, userId: number) {
    const notification = await this.findOneForUser(id, userId);
    const saved = await this.prisma.notifications.update({
      where: { id },
      data: { is_read: true, read_at: new Date() },
    });
    if (notification.type === WMS_VERIFICATION_PARTICIPANT_NOTIFICATION) {
      this.events.emit(EventNames.WMS_NOTIFICATIONS_CHANGED, [userId]);
    }
    return saved;
  }

  async markAllAsRead(userId: number) {
    const result = await this.prisma.notifications.updateMany({
      where: { user_id: userId, is_read: false },
      data: { is_read: true, read_at: new Date() },
    });
    if (result.count) this.events.emit(EventNames.WMS_NOTIFICATIONS_CHANGED, [userId]);
    return result;
  }

  async unreadCount(userId: number, type?: string) {
    const count = await this.prisma.notifications.count({
      where: { user_id: userId, is_read: false, ...(type && { type }) },
    });

    return { count };
  }

  async delete(id: number, userId: number) {
    const notification = await this.findOneForUser(id, userId);
    const deleted = await this.prisma.notifications.delete({ where: { id } });
    if (notification.type === WMS_VERIFICATION_PARTICIPANT_NOTIFICATION) {
      this.events.emit(EventNames.WMS_NOTIFICATIONS_CHANGED, [userId]);
    }
    return deleted;
  }

  private async ensureUserExists(userId: number) {
    const user = await this.prisma.users.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('Recipient user not found');
    }
  }

  private normalizeOptionalString(value: string | null | undefined) {
    if (value === undefined || value === null) {
      return null;
    }

    return value.trim() || null;
  }
}
