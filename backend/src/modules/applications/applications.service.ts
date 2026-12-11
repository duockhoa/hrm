import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { UpdateApplicationDto } from './dto/update-application.dto';
import {
  APPLICATION_COLORS,
  APPLICATION_ICONS,
  APPLICATION_URL_PATTERN,
} from './applications.visuals';

@Injectable()
export class ApplicationsService {
  constructor(private readonly prismaService: PrismaService) {}

  async findAll(includeInactive = true) {
    return this.prismaService.applications.findMany({
      where: includeInactive ? undefined : { is_active: true },
      orderBy: [{ default_order: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
  }

  async findById(id: number) {
    const application = await this.prismaService.applications.findUnique({
      where: { id },
    });

    if (!application) {
      throw new NotFoundException('Application not found');
    }

    return application;
  }

  async findUsers(id: number) {
    await this.findById(id);

    return this.prismaService.users.findMany({
      where: {
        userApplications: {
          some: { application_id: id },
        },
      },
      select: {
        id: true,
        username: true,
        name: true,
        email: true,
        avatar: true,
        department: true,
        position: true,
        status: true,
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  async syncUsers(id: number, userIds: number[]) {
    await this.findById(id);
    const normalizedUserIds = this.normalizeIds(userIds, 'userIds');
    await this.ensureUsersExist(normalizedUserIds);

    await this.prismaService.$transaction(async (prisma) => {
      await prisma.userApplications.deleteMany({
        where: { application_id: id },
      });

      if (normalizedUserIds.length > 0) {
        await prisma.userApplications.createMany({
          data: normalizedUserIds.map((userId) => ({
            application_id: id,
            user_id: userId,
          })),
        });
      }
    });

    return this.findUsers(id);
  }

  async create(dto: CreateApplicationDto) {
    const data = this.buildCreateData(dto);
    await this.ensureKeyIsAvailable(data.key);

    return this.prismaService.applications.create({
      data,
    });
  }

  async update(id: number, dto: UpdateApplicationDto) {
    await this.findById(id);
    const data = await this.buildUpdateData(id, dto);

    return this.prismaService.applications.update({
      where: { id },
      data,
    });
  }

  async delete(id: number) {
    await this.findById(id);

    return this.prismaService.applications.delete({
      where: { id },
    });
  }

  /** Danh sách app đang hoạt động kèm cờ has_access cho user hiện tại. */
  async findLauncher(userId: number) {
    const [applications, granted] = await Promise.all([
      this.findAll(false),
      this.prismaService.userApplications.findMany({
        where: { user_id: userId },
        select: { application_id: true },
      }),
    ]);
    const grantedIds = new Set(granted.map((item) => item.application_id));

    return applications.map((application) => ({
      id: application.id,
      key: application.key,
      name: application.name,
      description: application.description,
      url: application.url,
      icon: application.icon,
      color: application.color,
      requires_access: application.requires_access,
      default_order: application.default_order,
      has_access:
        !application.requires_access || grantedIds.has(application.id),
    }));
  }

  private normalizeUrl(value: unknown) {
    const url = this.normalizeOptionalString(value, 'url', 500);

    if (url && !APPLICATION_URL_PATTERN.test(url)) {
      throw new BadRequestException(
        'url must be an internal path or an http(s) URL',
      );
    }

    return url;
  }

  private normalizeEnum(
    value: unknown,
    fieldName: string,
    allowed: readonly string[],
  ) {
    const normalizedValue = this.normalizeOptionalString(value, fieldName, 50);

    if (normalizedValue && !allowed.includes(normalizedValue)) {
      throw new BadRequestException(
        `${fieldName} must be one of: ${allowed.join(', ')}`,
      );
    }

    return normalizedValue;
  }

  private normalizeBoolean(value: unknown, fieldName: string) {
    if (value === undefined) {
      return undefined;
    }

    if (typeof value !== 'boolean') {
      throw new BadRequestException(`${fieldName} must be a boolean`);
    }

    return value;
  }

  private buildCreateData(
    dto: CreateApplicationDto,
  ): Prisma.ApplicationsUncheckedCreateInput {
    return {
      key: this.normalizeRequiredString(dto.key, 'key', 100),
      name: this.normalizeRequiredString(dto.name, 'name', 255),
      description: this.normalizeOptionalString(dto.description, 'description'),
      url: this.normalizeUrl(dto.url),
      icon: this.normalizeEnum(dto.icon, 'icon', APPLICATION_ICONS),
      color: this.normalizeEnum(dto.color, 'color', APPLICATION_COLORS),
      requires_access:
        this.normalizeBoolean(dto.requires_access, 'requires_access') ?? true,
      default_order: this.normalizeInteger(dto.default_order, 'default_order'),
      is_active: dto.is_active ?? true,
    };
  }

  private async buildUpdateData(
    id: number,
    dto: UpdateApplicationDto,
  ): Promise<Prisma.ApplicationsUncheckedUpdateInput> {
    const data: Prisma.ApplicationsUncheckedUpdateInput = {};

    if (dto.key !== undefined) {
      const key = this.normalizeRequiredString(dto.key, 'key', 100);
      await this.ensureKeyIsAvailable(key, id);
      data.key = key;
    }

    if (dto.name !== undefined) {
      data.name = this.normalizeRequiredString(dto.name, 'name', 255);
    }

    if (dto.description !== undefined) {
      data.description = this.normalizeOptionalString(
        dto.description,
        'description',
      );
    }

    if (dto.url !== undefined) {
      data.url = this.normalizeUrl(dto.url);
    }

    if (dto.icon !== undefined) {
      data.icon = this.normalizeEnum(dto.icon, 'icon', APPLICATION_ICONS);
    }

    if (dto.color !== undefined) {
      data.color = this.normalizeEnum(dto.color, 'color', APPLICATION_COLORS);
    }

    if (dto.requires_access !== undefined) {
      data.requires_access = this.normalizeBoolean(
        dto.requires_access,
        'requires_access',
      );
    }
    if (dto.default_order !== undefined) {
      data.default_order = this.normalizeInteger(
        dto.default_order,
        'default_order',
      );
    }

    if (dto.is_active !== undefined) {
      if (typeof dto.is_active !== 'boolean') {
        throw new BadRequestException('is_active must be a boolean');
      }

      data.is_active = dto.is_active;
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('No update data provided');
    }

    return data;
  }

  private async ensureKeyIsAvailable(key: string, currentId?: number) {
    const existing = await this.prismaService.applications.findUnique({
      where: { key },
    });

    if (existing && existing.id !== currentId) {
      throw new ConflictException('Application key already exists');
    }
  }

  private async ensureUsersExist(userIds: number[]) {
    if (userIds.length === 0) {
      return;
    }

    const users = await this.prismaService.users.findMany({
      where: { id: { in: userIds } },
      select: { id: true },
    });
    const existingUserIds = new Set(users.map((user) => user.id));
    const missingUserIds = userIds.filter(
      (userId) => !existingUserIds.has(userId),
    );

    if (missingUserIds.length > 0) {
      throw new NotFoundException(
        `Users not found: ${missingUserIds.join(', ')}`,
      );
    }
  }

  private normalizeIds(ids: number[], fieldName: string) {
    if (!Array.isArray(ids)) {
      throw new BadRequestException(`${fieldName} must be an array`);
    }

    return [
      ...new Set(
        ids.map((id) => {
          const normalizedId = Number(id);
          if (!Number.isInteger(normalizedId) || normalizedId <= 0) {
            throw new BadRequestException(
              `${fieldName} must contain positive integers`,
            );
          }

          return normalizedId;
        }),
      ),
    ];
  }

  private normalizeRequiredString(
    value: unknown,
    fieldName: string,
    maxLength: number,
  ) {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new BadRequestException(`${fieldName} is required`);
    }

    const normalizedValue = value.trim();

    if (normalizedValue.length > maxLength) {
      throw new BadRequestException(
        `${fieldName} must not exceed ${maxLength} characters`,
      );
    }

    return normalizedValue;
  }

  private normalizeOptionalString(
    value: unknown,
    fieldName: string,
    maxLength?: number,
  ) {
    if (value === undefined) {
      return undefined;
    }

    if (value === null) {
      return null;
    }

    if (typeof value !== 'string') {
      throw new BadRequestException(`${fieldName} must be a string`);
    }

    const normalizedValue = value.trim();

    if (!normalizedValue) {
      return null;
    }

    if (maxLength !== undefined && normalizedValue.length > maxLength) {
      throw new BadRequestException(
        `${fieldName} must not exceed ${maxLength} characters`,
      );
    }

    return normalizedValue;
  }

  private normalizeInteger(value: unknown, fieldName: string) {
    if (value === undefined || value === null) {
      return 0;
    }

    const normalizedValue = Number(value);

    if (!Number.isInteger(normalizedValue)) {
      throw new BadRequestException(`${fieldName} must be an integer`);
    }

    return normalizedValue;
  }
}
