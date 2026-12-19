import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { forVerificationParticipant } from 'src/access/verification-participant-access';
import {
  ReceiptScopeUser,
  warehouseReceiptScopeForUser,
} from 'src/access/warehouse-receipt-scope';
import {
  literalContains,
  recordDateRange,
  searchUserFields,
} from 'src/common/utils/record-list-query';
import { PrismaService } from 'src/prisma.service';
import { EventNames } from 'src/event.interface';
import { WMS_VERIFICATION_PARTICIPANT_NOTIFICATION } from '../notifications/notifications.service';
import { PRODUCTION_ORDER_PERMISSIONS } from '../production-orders/production-orders.permissions';
import {
  CreateVerificationDetailDto,
  UpdateVerificationDetailDto,
} from './warehouse-verification-record-details.dto';
import {
  CreateVerificationRecordDto,
  UpdateVerificationRecordDto,
  VerificationImageParamsDto,
  VerificationListQueryDto,
  VerificationRecordFiltersDto,
  VerificationSubjectsQueryDto,
} from './warehouse-verification-records.dto';
import {
  findVerificationImage,
  removeVerificationImages,
  saveVerificationImages,
} from './verification-image-files';

export type VerificationUser = ReceiptScopeUser & { id: number };
export const verificationWmsApplication = { key: 'wms', is_active: true } as const;

const receiptSelect = {
  id: true,
  item_code: true,
  lot_number: true,
  received_at: true,
  quantity: true,
  item: { select: { item_name: true, unit: true } },
} satisfies Prisma.WarehouseReceiptItemsSelect;

const orderSelect = {
  id: true,
  item_code: true,
  production_order_code: true,
  lot_no: true,
  creation_date: true,
  planned_quatity: true,
  item: { select: { item_name: true, unit: true } },
} satisfies Prisma.ProductionOrdersSelect;

const creatorSelect = { id: true, name: true, username: true } as const;
const participantSelect = { ...creatorSelect, avatar: true } as const;
const detailInclude = {
  createdBy: { select: creatorSelect },
  images: {
    orderBy: { id: 'asc' },
    select: { id: true, original_filename: true },
  },
} as const;
const participantsInclude = {
  orderBy: { id: 'asc' },
  select: { user: { select: participantSelect }, approved_at: true },
} satisfies Prisma.WarehouseVerificationRecords$participantsArgs;

const recordInclude = {
  createdBy: { select: creatorSelect },
  warehouseReceiptItem: { select: receiptSelect },
  productionOrder: { select: orderSelect },
} satisfies Prisma.WarehouseVerificationRecordsInclude;

const recordOmit = { email_sent_by_id: true } as const;
const bbxmSequenceId = 2;
const approveWarehousePermission =
  'warehouse-verification-records.approve-warehouse';
const wmsParticipantWhere = {
  deleted_at: null,
  userApplications: {
    some: { application: verificationWmsApplication },
  },
} satisfies Prisma.UsersWhereInput;

const warehouseApprovalSelect = {
  warehouse_approved_at: true,
  warehouseApprovedBy: { select: creatorSelect },
} satisfies Prisma.WarehouseVerificationRecordsSelect;

const recordDetailInclude = {
  ...recordInclude,
  details: { orderBy: { id: 'asc' }, include: detailInclude },
  participants: participantsInclude,
  warehouseApprovedBy: warehouseApprovalSelect.warehouseApprovedBy,
} as const satisfies Prisma.WarehouseVerificationRecordsInclude;

function withWarehouseApprovalAvailability<
  T extends {
    warehouse_approved_at: Date | null;
    participants: { approved_at: Date | null }[];
  },
>(record: T, user: VerificationUser) {
  return {
    ...record,
    can_approve_warehouse:
      hasWarehouseApprovalPermission(user) &&
      !record.warehouse_approved_at &&
      record.participants.length > 0 &&
      record.participants.every(({ approved_at }) => approved_at !== null),
  };
}

async function validateParticipantIds(
  tx: Prisma.TransactionClient,
  ids: number[],
) {
  if (!ids.length) return;
  const available = await tx.users.count({
    where: { id: { in: ids }, ...wmsParticipantWhere },
  });
  if (available !== ids.length) {
    throw new BadRequestException(
      'Có người tham gia không còn khả dụng hoặc chưa được cấp quyền truy cập WMS. Vui lòng chọn lại.',
    );
  }
}

async function notifyParticipants(
  tx: Prisma.TransactionClient,
  record: { id: number; record_code: string },
  participantIds: number[],
  actorId: number,
) {
  if (!participantIds.length) return;
  await tx.notifications.createMany({
    data: participantIds.map((user_id) => ({
      user_id,
      actor_user_id: actorId,
      type: WMS_VERIFICATION_PARTICIPANT_NOTIFICATION,
      title: 'Yêu cầu xác nhận biên bản xác minh',
      message: `Bạn được mời ký xác nhận biên bản ${record.record_code}.`,
      action_url: `/verification-records/${record.id}`,
    })),
  });
}

function verificationPermissions(user: VerificationUser) {
  return (
    user.permissions ??
    user.userRoles?.flatMap(({ roles }) =>
      roles?.deleted_at
        ? []
        : (roles?.rolePermissions ?? []).map(
            ({ permissions }) => permissions?.name,
          ),
    ) ??
    []
  );
}

function canReadOrders(user: VerificationUser) {
  return verificationPermissions(user).some(
    (permission) =>
      permission === PRODUCTION_ORDER_PERMISSIONS.LIST ||
      permission === PRODUCTION_ORDER_PERMISSIONS.READ,
  );
}

function hasWarehouseApprovalPermission(user: VerificationUser) {
  return verificationPermissions(user).includes(approveWarehousePermission);
}

function recordScope(
  user: VerificationUser,
): Prisma.WarehouseVerificationRecordsWhereInput {
  const allowed: Prisma.WarehouseVerificationRecordsWhereInput[] = [];
  const receiptScope = warehouseReceiptScopeForUser(user);
  if (receiptScope.kind === 'all') {
    allowed.push({ warehouse_receipt_item_id: { not: null } });
  } else if (receiptScope.kind === 'own') {
    allowed.push({
      warehouseReceiptItem: { is: { entered_by_id: receiptScope.userId } },
    });
  }
  if (canReadOrders(user)) {
    // The scoped Prisma client also enforces the user's production order limit.
    allowed.push({ production_order_id: { not: null } });
  }
  return allowed.length ? { OR: allowed } : { id: { in: [] } };
}

function verificationRecordFilters(options: VerificationRecordFiltersDto) {
  const filters: Prisma.WarehouseVerificationRecordsWhereInput[] = [];
  const {
    search,
    record_code,
    item_code,
    item_name,
    lot_number,
    created_by,
    defect_type,
    warehouse_approval_status,
    email_status,
  } = options;

  if (search) {
    filters.push({
      OR: [
        { record_code: { contains: search } },
        { location: { contains: search } },
      ],
    });
  }
  if (record_code) filters.push({ record_code: literalContains(record_code) });
  if (item_code || item_name || lot_number) {
    const item = {
      ...(item_code && { item_code }),
      ...(item_name && {
        item: { is: { item_name: literalContains(item_name) } },
      }),
    };
    const lot = lot_number ? literalContains(lot_number) : undefined;
    filters.push({
      OR: [
        { warehouseReceiptItem: { is: { ...item, lot_number: lot } } },
        { productionOrder: { is: { ...item, lot_no: lot } } },
      ],
    });
  }
  const createdAt = recordDateRange(options, '+07:00');
  if (createdAt) filters.push({ created_at: createdAt });
  if (created_by)
    filters.push({ createdBy: { is: searchUserFields(created_by) } });
  if (defect_type) filters.push({ details: { some: { defect_type } } });
  if (warehouse_approval_status)
    filters.push({
      warehouse_approved_at:
        warehouse_approval_status === 'signed' ? { not: null } : null,
    });
  if (email_status)
    filters.push({
      email_sent_at: email_status === 'sent' ? { not: null } : null,
    });
  return filters;
}

function verificationDetailWhere(
  id: number,
  detailId: number,
  user: VerificationUser,
): Prisma.WarehouseVerificationRecordDetailsWhereUniqueInput {
  return {
    id: detailId,
    verification_record_id: id,
    verificationRecord: { is: recordScope(user) },
  };
}

function calculateDefectRate(
  verifiedQuantity: string | Prisma.Decimal,
  defectQuantity: string | Prisma.Decimal,
) {
  const checked = new Prisma.Decimal(verifiedQuantity);
  const defective = new Prisma.Decimal(defectQuantity);
  if (checked.lte(0)) {
    throw new BadRequestException('Số lượng kiểm tra phải lớn hơn 0.');
  }
  if (defective.lt(0) || defective.gt(checked)) {
    throw new BadRequestException('Số lượng lỗi phải từ 0 đến số lượng kiểm tra.');
  }
  return defective.times(100).dividedBy(checked).toDecimalPlaces(13).toFixed();
}

function isPrismaError(error: unknown, code: string) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

async function nextVerificationNumber(tx: Prisma.TransactionClient) {
  const increment = {
    where: { id: bbxmSequenceId },
    data: { last_number: { increment: 1n } },
  };
  try {
    const sequence = await tx.warehouseVerificationCodeSequence.update(increment);
    return sequence.last_number;
  } catch (error) {
    if (!isPrismaError(error, 'P2025')) throw error;
  }

  const [seed] = await tx.$queryRaw<{ last_number: bigint }[]>`
    SELECT COALESCE(MAX(CAST(SUBSTRING(record_code, 5) AS UNSIGNED)), 0) AS last_number
    FROM warehouse_verification_records
    WHERE record_code REGEXP '^BBXM[0-9]{1,18}$'
  `;
  await tx.warehouseVerificationCodeSequence.createMany({
    data: [{ id: bbxmSequenceId, last_number: seed.last_number }],
    skipDuplicates: true,
  });
  const sequence = await tx.warehouseVerificationCodeSequence.update(increment);
  return sequence.last_number;
}

@Injectable()
export class WarehouseVerificationRecordsService {
  private readonly emailOrDeletePending = new Set<number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  async list(
    options: VerificationRecordFiltersDto,
    user: VerificationUser,
  ) {
    const { page = 1, limit = 20 } = options;
    const scope = recordScope(user);
    const filters = verificationRecordFilters(options);
    const where = filters.length ? { AND: [scope, ...filters] } : scope;
    const [records, total] = await this.prisma.$transaction(
      [
        this.prisma.warehouseVerificationRecords.findMany({
          where,
          omit: recordOmit,
          include: {
            ...recordInclude,
            details: {
              select: { defect_type: true },
              orderBy: { id: 'asc' },
            },
          },
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.warehouseVerificationRecords.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const data = records.map(({ details, ...record }) => ({
      ...record,
      defect_types: [...new Set(details.map(({ defect_type }) => defect_type))],
    }));
    return { data, total, page, limit };
  }

  async detail(id: number, user: VerificationUser) {
    const query = {
      omit: recordOmit,
      include: recordDetailInclude,
    } as const;
    const record = await this.prisma.warehouseVerificationRecords.findFirst({
      ...query,
      where: { AND: [{ id }, recordScope(user)] },
    });
    if (record) {
      return {
        ...withWarehouseApprovalAvailability(record, user),
        can_manage: true,
      };
    }
    const assigned = await forVerificationParticipant(id, user.id, async () =>
      this.prisma.warehouseVerificationRecords.findFirst({
        ...query,
        where: { id, participants: { some: { user_id: user.id } } },
      }),
    );
    if (!assigned) {
      throw new NotFoundException('Không tìm thấy biên bản xác minh.');
    }
    return { ...assigned, can_approve_warehouse: false, can_manage: false };
  }

  async detailForReceiptPdf(id: number, user: VerificationUser) {
    const memberSelect = {
      ...creatorSelect,
      department: true,
      position: true,
    } as const;
    const record = await this.prisma.warehouseVerificationRecords.findFirst({
      where: { AND: [{ id }, recordScope(user)] },
      select: {
        record_code: true,
        location: true,
        created_at: true,
        createdBy: { select: memberSelect },
        warehouseReceiptItem: {
          select: { ...receiptSelect, actual_quantity: true, unit: true },
        },
        participants: {
          ...participantsInclude,
          select: { user: { select: memberSelect }, approved_at: true },
        },
        details: {
          orderBy: { id: 'asc' },
          select: {
            defect_type: true,
            defect_description: true,
            defect_rate: true,
            defect_quantity: true,
            verified_quantity: true,
            unit: true,
            proposed_action: true,
            note: true,
            images: {
              orderBy: { id: 'asc' },
              select: { storage_key: true, original_filename: true },
            },
          },
        },
        ...warehouseApprovalSelect,
      },
    });
    if (!record)
      throw new NotFoundException('Không tìm thấy biên bản xác minh.');
    if (!record.warehouseReceiptItem) {
      throw new BadRequestException('Chỉ hỗ trợ xuất PDF cho hàng nhập kho.');
    }
    return { ...record, warehouseReceiptItem: record.warehouseReceiptItem };
  }

  recordEmailSent(id: number, userId: number) {
    return this.prisma.warehouseVerificationRecords.update({
      where: { id },
      data: { email_sent_at: new Date(), email_sent_by_id: userId },
      select: { email_sent_at: true },
    });
  }

  async withEmailOrDeleteLock<T>(id: number, action: () => Promise<T>) {
    if (this.emailOrDeletePending.has(id)) {
      throw new ConflictException(
        'Biên bản đang được gửi email hoặc xóa. Vui lòng thử lại.',
      );
    }
    this.emailOrDeletePending.add(id);
    try {
      return await action();
    } finally {
      this.emailOrDeletePending.delete(id);
    }
  }

  private async editUnconfirmedRecord<T>(
    id: number,
    user: VerificationUser,
    edit: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Keep the approval check and the write in one transaction.
          const record = await tx.warehouseVerificationRecords.findFirst({
            where: { AND: [{ id }, recordScope(user)] },
            select: { warehouse_approved_at: true },
          });
          if (!record) {
            throw new NotFoundException('Không tìm thấy biên bản xác minh.');
          }
          if (record.warehouse_approved_at) {
            throw new ConflictException(
              'Biên bản đã được phê duyệt. Không thể chỉnh sửa biên bản hoặc chi tiết lỗi.',
            );
          }
          return edit(tx);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isPrismaError(error, 'P2034')) {
        throw new ConflictException('Biên bản đã thay đổi. Vui lòng tải lại.');
      }
      throw error;
    }
  }

  async update(
    id: number,
    { location, participant_user_ids }: UpdateVerificationRecordDto,
    user: VerificationUser,
  ) {
    const where = { id, AND: [recordScope(user)] };
    try {
      const { record, added } = await this.editUnconfirmedRecord(id, user, async (tx) => {
        const participantIds =
          participant_user_ids && new Set(participant_user_ids);
        let added: number[] = [];
        let removed: number[] = [];
        if (participantIds) {
          const current = await tx.warehouseVerificationRecords.findUnique({
            where,
            select: { participants: { select: { user_id: true } } },
          });
          if (!current) {
            throw new NotFoundException('Không tìm thấy biên bản xác minh.');
          }
          const existingIds = new Set(
            current.participants.map(({ user_id }) => user_id),
          );
          added = [...participantIds].filter(
            (userId) => !existingIds.has(userId),
          );
          removed = [...existingIds].filter(
            (userId) => !participantIds.has(userId),
          );
          await validateParticipantIds(tx, added);
        }
        const updated = await tx.warehouseVerificationRecords.update({
          where,
          data: {
            location,
            ...(removed.length || added.length
              ? {
                  participants: {
                    ...(removed.length && {
                      deleteMany: {
                        user_id: { in: removed },
                        approved_at: null,
                      },
                    }),
                    ...(added.length && {
                      createMany: {
                        data: added.map((user_id) => ({ user_id })),
                      },
                    }),
                  },
                }
              : {}),
          },
          include: recordDetailInclude,
          omit: recordOmit,
        });
        if (
          participantIds &&
          updated.participants.some(({ user }) => !participantIds.has(user.id))
        ) {
          throw new ConflictException(
            'Không thể bỏ người tham gia đã ký xác minh.',
          );
        }
        await notifyParticipants(tx, updated, added, user.id);
        return { record: updated, added };
      });
      if (added.length) this.events.emit(EventNames.WMS_NOTIFICATIONS_CHANGED, added);
      return {
        ...withWarehouseApprovalAvailability(record, user),
        can_manage: true,
      };
    } catch (error) {
      if (isPrismaError(error, 'P2025')) {
        throw new NotFoundException('Không tìm thấy biên bản xác minh.');
      }
      if (isPrismaError(error, 'P2002') || isPrismaError(error, 'P2003')) {
        throw new ConflictException(
          'Biên bản hoặc danh sách người tham gia đã thay đổi. Vui lòng tải lại.',
        );
      }
      throw error;
    }
  }

  async approveWarehouse(id: number, user: VerificationUser) {
    if (!hasWarehouseApprovalPermission(user)) {
      throw new ForbiddenException(
        'Bạn chưa có quyền phê duyệt biên bản xác minh.',
      );
    }
    const where = { AND: [{ id }, recordScope(user)] };
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.warehouseVerificationRecords.updateMany({
            where: {
              ...where,
              warehouse_approved_at: null,
              participants: { some: {}, none: { approved_at: null } },
            },
            data: {
              warehouse_approved_by_id: user.id,
              warehouse_approved_at: new Date(),
            },
          });
          const approval = await tx.warehouseVerificationRecords.findFirst({
            where,
            select: warehouseApprovalSelect,
          });
          if (!approval) {
            throw new NotFoundException('Không tìm thấy biên bản xác minh.');
          }
          if (!approval.warehouse_approved_at) {
            throw new ConflictException(
              'Biên bản cần có người tham gia và tất cả phải ký trước khi phê duyệt.',
            );
          }
          return approval;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isPrismaError(error, 'P2034')) {
        throw new ConflictException('Biên bản đã thay đổi. Vui lòng tải lại.');
      }
      throw error;
    }
  }

  async approveParticipant(id: number, user: VerificationUser) {
    const where = {
      verification_record_id: id,
      user_id: user.id,
    } satisfies Prisma.WarehouseVerificationRecordParticipantsWhereInput;

    return forVerificationParticipant(id, user.id, async () => {
      await this.prisma.warehouseVerificationRecordParticipants.updateMany({
        where: { ...where, approved_at: null },
        data: { approved_at: new Date() },
      });
      const participant =
        await this.prisma.warehouseVerificationRecordParticipants.findFirst({
          where,
          select: { approved_at: true },
        });
      if (!participant) {
        throw new NotFoundException('Không tìm thấy lượt phê duyệt của bạn.');
      }
      return participant;
    });
  }

  async participantOptions(
    { search, page = 1, limit = 10 }: VerificationListQueryDto,
    user: VerificationUser,
  ) {
    if (
      warehouseReceiptScopeForUser(user).kind === 'none' &&
      !canReadOrders(user)
    ) {
      throw new ForbiddenException('Bạn chưa có quyền lập biên bản xác minh.');
    }
    const where: Prisma.UsersWhereInput = {
      ...wmsParticipantWhere,
      ...(search && {
        OR: [
          { name: { contains: search } },
          { username: { contains: search } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction(
      [
        this.prisma.users.findMany({
          where,
          select: participantSelect,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.users.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { data, total, page, limit };
  }

  async createDetail(
    id: number,
    dto: CreateVerificationDetailDto,
    user: VerificationUser,
    files: Express.Multer.File[] = [],
  ) {
    const defect_rate = calculateDefectRate(
      dto.verified_quantity,
      dto.defect_quantity,
    );

    try {
      return await saveVerificationImages(files, user.id, (images) =>
        this.editUnconfirmedRecord(id, user, (tx) =>
          tx.warehouseVerificationRecordDetails.create({
            data: {
              ...dto,
              defect_rate,
              verification_record_id: id,
              created_by_id: user.id,
              ...(images.length && { images: { create: images } }),
            },
            include: detailInclude,
          }),
        ),
      );
    } catch (error) {
      if (isPrismaError(error, 'P2003')) {
        throw new NotFoundException('Không tìm thấy biên bản xác minh.');
      }
      throw error;
    }
  }

  async updateDetail(
    id: number,
    detailId: number,
    { remove_image_ids, ...dto }: UpdateVerificationDetailDto,
    user: VerificationUser,
    files: Express.Multer.File[] = [],
  ) {
    if (
      !files.length &&
      !remove_image_ids &&
      Object.values(dto).every((value) => value === undefined)
    ) {
      throw new BadRequestException('Nhập ít nhất một trường cần cập nhật.');
    }

    const where = verificationDetailWhere(id, detailId, user);
    const measurementsChanged =
      dto.verified_quantity !== undefined ||
      dto.defect_quantity !== undefined ||
      dto.unit !== undefined;
    const removeIds = remove_image_ids?.split(',').map(Number) ?? [];
    if (removeIds.some((id) => id > 2147483647)) {
      throw new BadRequestException('Mã ảnh không hợp lệ.');
    }
    let removed: { id: number; storage_key: string }[] = [];
    try {
      const saved = await saveVerificationImages(files, user.id, (images) =>
        this.editUnconfirmedRecord(id, user, async (tx) => {
          let defect_rate: string | undefined;
          if (measurementsChanged || removeIds.length) {
            const current =
              await tx.warehouseVerificationRecordDetails.findUnique({
                where,
                select: {
                  verified_quantity: true,
                  defect_quantity: true,
                  unit: true,
                  images: removeIds.length > 0 && {
                    where: { id: { in: removeIds } },
                    select: { id: true, storage_key: true },
                  },
                },
              });
            if (!current)
              throw new NotFoundException('Không tìm thấy chi tiết biên bản.');
            removed = current.images ?? [];
            if (measurementsChanged) {
              const defective = dto.defect_quantity ?? current.defect_quantity;
              if (defective == null || !(dto.unit ?? current.unit)) {
                throw new BadRequestException(
                  'Nhập số lượng lỗi và đơn vị tính cho chi tiết này.',
                );
              }
              defect_rate = calculateDefectRate(
                dto.verified_quantity ?? current.verified_quantity,
                defective,
              );
            }
          }
          return tx.warehouseVerificationRecordDetails.update({
            where,
            data: {
              ...dto,
              ...(defect_rate !== undefined && { defect_rate }),
              ...((images.length || removed.length) && {
                images: {
                  create: images,
                  ...(removed.length && {
                    deleteMany: { id: { in: removed.map(({ id }) => id) } },
                  }),
                },
              }),
            },
            include: detailInclude,
          });
        }),
      );
      await removeVerificationImages(removed);
      return saved;
    } catch (error) {
      if (isPrismaError(error, 'P2025')) {
        throw new NotFoundException('Không tìm thấy chi tiết biên bản.');
      }
      throw error;
    }
  }

  async getImage(
    { id, detailId, imageId }: VerificationImageParamsDto,
    user: VerificationUser,
    thumbnail: boolean,
  ) {
    const readDetail = (
      where: Prisma.WarehouseVerificationRecordDetailsWhereUniqueInput,
    ) =>
      this.prisma.warehouseVerificationRecordDetails.findUnique({
        where,
        select: {
          images: {
            where: { id: imageId },
            select: { storage_key: true },
          },
        },
      });
    const detail =
      (await readDetail(verificationDetailWhere(id, detailId, user))) ??
      (await forVerificationParticipant(id, user.id, async () =>
        readDetail({
          id: detailId,
          verification_record_id: id,
          verificationRecord: {
            is: { participants: { some: { user_id: user.id } } },
          },
        }),
      ));
    const image = detail?.images[0];
    const file =
      image && (await findVerificationImage(image.storage_key, thumbnail));
    if (!file) throw new NotFoundException('Không tìm thấy ảnh minh chứng.');
    return file;
  }

  async deleteDetail(id: number, detailId: number, user: VerificationUser) {
    const where = verificationDetailWhere(id, detailId, user);
    try {
      const images = await this.editUnconfirmedRecord(id, user, async (tx) => {
        const detail = await tx.warehouseVerificationRecordDetails.findUnique({
          where,
          select: { images: { select: { id: true, storage_key: true } } },
        });
        if (!detail)
          throw new NotFoundException('Không tìm thấy chi tiết biên bản.');
        if (detail.images.length) {
          await tx.warehouseVerificationDetailImages.deleteMany({
            where: {
              verification_record_detail_id: detailId,
              id: { in: detail.images.map(({ id }) => id) },
            },
          });
        }
        await tx.warehouseVerificationRecordDetails.delete({ where });
        return detail.images;
      });
      await removeVerificationImages(images);
    } catch (error) {
      if (isPrismaError(error, 'P2003')) {
        throw new ConflictException(
          'Chi tiết biên bản đã thay đổi. Vui lòng tải lại.',
        );
      }
      if (isPrismaError(error, 'P2025')) {
        throw new NotFoundException('Không tìm thấy chi tiết biên bản.');
      }
      throw error;
    }
  }

  deleteRecord(id: number, user: VerificationUser) {
    return this.withEmailOrDeleteLock(id, () => this.removeRecord(id, user));
  }

  private async removeRecord(id: number, user: VerificationUser) {
    const where = { id, AND: [recordScope(user)] };
    try {
      const { images, recipients } = await this.prisma.$transaction(async (tx) => {
        const record = await tx.warehouseVerificationRecords.findUnique({
          where,
          select: {
            warehouse_approved_at: true,
            participants: {
              where: { approved_at: { not: null } },
              take: 1,
              select: { id: true },
            },
            details: {
              select: { images: { select: { storage_key: true } } },
            },
          },
        });
        if (!record) {
          throw new NotFoundException('Không tìm thấy biên bản xác minh.');
        }
        if (!record.warehouse_approved_at && record.participants.length) {
          throw new ConflictException(
            'Biên bản đã có chữ ký của người tham gia. Chờ phê duyệt trước khi xóa.',
          );
        }
        const detailWhere = { verification_record_id: id };
        await tx.warehouseVerificationDetailImages.deleteMany({
          where: { verificationDetail: { is: detailWhere } },
        });
        await tx.warehouseVerificationRecordDetails.deleteMany({
          where: detailWhere,
        });
        await tx.warehouseVerificationRecords.delete({ where });
        const notificationWhere = {
          type: WMS_VERIFICATION_PARTICIPANT_NOTIFICATION,
          action_url: `/verification-records/${id}`,
        };
        const recipients = await tx.notifications.findMany({
          where: notificationWhere,
          select: { user_id: true },
          distinct: ['user_id'],
        });
        await tx.notifications.deleteMany({ where: notificationWhere });
        return { images: record.details.flatMap(({ images }) => images), recipients };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      if (recipients.length) {
        this.events.emit(
          EventNames.WMS_NOTIFICATIONS_CHANGED,
          recipients.map(({ user_id }) => user_id),
        );
      }
      await removeVerificationImages(images);
    } catch (error) {
      if (isPrismaError(error, 'P2003') || isPrismaError(error, 'P2034')) {
        throw new ConflictException('Biên bản đã thay đổi. Vui lòng tải lại.');
      }
      if (isPrismaError(error, 'P2025')) {
        throw new NotFoundException('Không tìm thấy biên bản xác minh.');
      }
      throw error;
    }
  }

  async subjects(
    { type, search, page = 1, limit = 10 }: VerificationSubjectsQueryDto,
    user: VerificationUser,
  ) {
    this.assertSubjectAccess(type, user);
    const skip = (page - 1) * limit;
    const itemSearch = search
      ? [
          { item_code: { contains: search } },
          { item: { is: { item_name: { contains: search } } } },
        ]
      : [];

    if (type === 'receipt') {
      const where: Prisma.WarehouseReceiptItemsWhereInput = search
        ? { OR: [...itemSearch, { lot_number: { contains: search } }] }
        : {};
      const [rows, total] = await this.prisma.$transaction(
        [
          this.prisma.warehouseReceiptItems.findMany({
            where,
            select: receiptSelect,
            orderBy: [{ received_at: 'desc' }, { id: 'desc' }],
            skip,
            take: limit,
          }),
          this.prisma.warehouseReceiptItems.count({ where }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
      return {
        data: rows.map((row) => ({
          id: row.id,
          item_code: row.item_code,
          item_name: row.item.item_name,
          unit: row.item.unit,
          suggested_quantity: row.quantity,
          lot_number: row.lot_number,
          reference: null,
          date: row.received_at,
        })),
        total,
        page,
        limit,
      };
    }

    const where: Prisma.ProductionOrdersWhereInput = search
      ? {
          OR: [
            ...itemSearch,
            { lot_no: { contains: search } },
            { production_order_code: { contains: search } },
          ],
        }
      : {};
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.productionOrders.findMany({
          where,
          select: orderSelect,
          orderBy: [{ creation_date: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
        }),
        this.prisma.productionOrders.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      data: rows.map((row) => ({
        id: row.id,
        item_code: row.item_code,
        item_name: row.item.item_name,
        unit: row.item.unit,
        suggested_quantity: row.planned_quatity,
        lot_number: row.lot_no,
        reference: row.production_order_code,
        date: row.creation_date,
      })),
      total,
      page,
      limit,
    };
  }

  async create(
    dto: CreateVerificationRecordDto,
    user: VerificationUser,
    files: Express.Multer.File[] = [],
  ) {
    if (dto.defect && dto.defects !== undefined) {
      throw new BadRequestException('Chỉ gửi một định dạng chi tiết lỗi.');
    }
    const submittedDefects = dto.defect
      ? [{ ...dto.defect, image_count: files.length }]
      : (dto.defects ?? []);
    const defects = submittedDefects.map((defect) => ({
      ...defect,
      defect_rate: calculateDefectRate(
        defect.verified_quantity,
        defect.defect_quantity,
      ),
    }));
    const imageCount = defects.reduce(
      (total, defect) => total + (defect.image_count ?? 0),
      0,
    );
    if (files.length !== imageCount) {
      throw new BadRequestException(
        'Số ảnh minh chứng không khớp với các dòng chi tiết lỗi.',
      );
    }
    const receiptId = dto.warehouse_receipt_item_id ?? null;
    const orderId = dto.production_order_id ?? null;
    if ((receiptId === null) === (orderId === null)) {
      throw new BadRequestException(
        'Chọn đúng một dòng hàng nhập kho hoặc một lệnh sản xuất.',
      );
    }

    const type = receiptId === null ? 'production_order' : 'receipt';
    this.assertSubjectAccess(type, user);
    const subject =
      receiptId !== null
        ? await this.prisma.warehouseReceiptItems.findUnique({
            where: { id: receiptId },
            select: { id: true },
          })
        : await this.prisma.productionOrders.findUnique({
            where: { id: orderId! },
            select: { id: true },
          });
    if (!subject)
      throw new NotFoundException('Không tìm thấy đối tượng xác minh.');

    const participantIds = dto.participant_user_ids ?? [];
    const record = await saveVerificationImages(files, user.id, async (images) => {
      let offset = 0;
      const details = defects.map(({ image_count, ...defect }) => {
        const end = offset + (image_count ?? 0);
        const rowImages = images.slice(offset, end);
        offset = end;
        return {
          ...defect,
          created_by_id: user.id,
          ...(rowImages.length && { images: { create: rowImages } }),
        };
      });
      for (let attempt = 0; ; attempt++) {
        try {
          return await this.prisma.$transaction(async (tx) => {
            await validateParticipantIds(tx, participantIds);
            // Keep the sequence locked until the new record is committed.
            const number = await nextVerificationNumber(tx);
            const approvalTime = hasWarehouseApprovalPermission(user)
              ? new Date()
              : null;
            const record = await tx.warehouseVerificationRecords.create({
              data: {
                record_code: `BBXM${String(number).padStart(4, '0')}`,
                location: dto.location,
                warehouse_receipt_item_id: receiptId,
                production_order_id: orderId,
                created_by_id: user.id,
                ...(approvalTime && {
                  created_at: approvalTime,
                  warehouse_approved_at: approvalTime,
                  warehouse_approved_by_id: user.id,
                }),
                ...(details.length && { details: { create: details } }),
                ...(participantIds.length && {
                  participants: {
                    createMany: {
                      data: participantIds.map((user_id) => ({ user_id })),
                    },
                  },
                }),
              },
              include: { ...recordInclude, participants: participantsInclude },
              omit: recordOmit,
            });
            await notifyParticipants(tx, record, participantIds, user.id);
            return record;
          });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === 'P2034' && attempt < 2) continue;
            if (error.code === 'P2003') {
              throw new ConflictException(
                'Dữ liệu liên kết đã thay đổi. Vui lòng tải lại và chọn lại đối tượng.',
              );
            }
          }
          throw error;
        }
      }
    });
    if (participantIds.length) {
      this.events.emit(EventNames.WMS_NOTIFICATIONS_CHANGED, participantIds);
    }
    return record;
  }

  private assertSubjectAccess(
    type: VerificationSubjectsQueryDto['type'],
    user: VerificationUser,
  ) {
    const allowed =
      type === 'receipt'
        ? warehouseReceiptScopeForUser(user).kind !== 'none'
        : canReadOrders(user);
    if (!allowed) {
      throw new ForbiddenException('Bạn chưa có quyền xem loại đối tượng này.');
    }
  }
}
