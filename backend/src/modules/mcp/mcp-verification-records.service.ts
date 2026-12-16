import { ForbiddenException, Injectable } from '@nestjs/common';
import { WarehouseVerificationDefectType } from '@prisma/client';
import * as z from 'zod/v4';
import type { ReceiptScopeUser } from '../../access/warehouse-receipt-scope';
import { PrismaService } from '../../prisma.service';
import { NetworkPoliciesService } from '../network-policies/network-policies.service';
import {
  verificationWmsApplication,
  WarehouseVerificationRecordsService,
} from '../warehouse-verification-records/warehouse-verification-records.service';

const text = (max: number) =>
  z.string().normalize().trim().min(1).max(max).optional();
const date = z.iso.date().refine((value) => value >= '1000-01-01');

export const verificationRecordSearchSchema = z
  .object({
    search: text(200).describe('Tìm theo mã biên bản hoặc địa điểm xác minh.'),
    record_code: text(100),
    item_code: text(191).describe('Mã hàng chính xác.'),
    item_name: text(191),
    lot_number: text(100),
    from_date: date.optional(),
    to_date: date.optional(),
    created_by: text(191).describe('Tên hoặc tài khoản người lập.'),
    defect_type: z.enum(WarehouseVerificationDefectType).optional(),
    warehouse_approval_status: z.enum(['signed', 'unsigned']).optional(),
    email_status: z.enum(['sent', 'not_sent']).optional(),
    page: z.number().int().min(1).max(1000000).default(1),
    limit: z.number().int().min(1).max(100).default(20),
  })
  .strict()
  .refine(
    ({ from_date, to_date }) => !from_date || !to_date || from_date <= to_date,
    {
      message: 'from_date phải trước hoặc bằng to_date.',
      path: ['to_date'],
    },
  );

export const verificationRecordReadSchema = z
  .object({ id: z.number().int().min(1).max(2147483647) })
  .strict();

@Injectable()
export class McpVerificationRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policies: NetworkPoliciesService,
    private readonly records: WarehouseVerificationRecordsService,
  ) {}

  async search(
    input: z.output<typeof verificationRecordSearchSchema>,
    identity: ReceiptScopeUser,
    ip?: string,
  ) {
    const user = await this.requireWmsAccess(identity, ip);
    const { data, page, limit, total } = await this.records.list(input, user);
    return {
      data,
      pagination: { page, limit, total, has_more: page * limit < total },
    };
  }

  async get(id: number, identity: ReceiptScopeUser, ip?: string) {
    const user = await this.requireWmsAccess(identity, ip);
    return this.records.detail(id, user);
  }

  private async requireWmsAccess(identity: ReceiptScopeUser, ip?: string) {
    const id = identity.id;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
      throw new ForbiddenException('Bạn không có quyền truy cập WMS.');
    }
    const assignment = await this.prisma.userApplications.findFirst({
      where: { user_id: id, application: verificationWmsApplication },
      select: { user: { select: { network_policy_code: true } } },
    });
    if (!assignment)
      throw new ForbiddenException('Bạn không có quyền truy cập WMS.');
    await this.policies.assertAllowed(assignment.user.network_policy_code, ip);
    return { id, permissions: identity.permissions };
  }
}
