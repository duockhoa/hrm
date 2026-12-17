import { Prisma } from '@prisma/client';
import * as z from 'zod/v4';
import {
  literalContains,
  searchUserFields,
} from '../../common/utils/record-list-query';
import type { PrismaService } from '../../prisma.service';

const text = z.string().normalize().trim().min(1).max(191).optional();

export const userSearchSchema = z.strictObject({
  user_id: z.number().int().min(1).max(2147483647).optional(),
  keyword: text.describe('Tìm theo họ tên, tài khoản hoặc email.'),
  department: text.describe('Tìm trong tên phòng ban.'),
  position: text.describe('Tìm trong tên chức vụ.'),
  status: text.describe('Trạng thái tài khoản chính xác, ví dụ active.'),
  page: z.number().int().min(1).max(1000000).default(1),
  limit: z.number().int().min(1).max(100).default(20),
});

export type UserSearchInput = z.output<typeof userSearchSchema>;

export async function searchUsers(
  prisma: PrismaService,
  { user_id, keyword, department, position, status, page, limit }: UserSearchInput,
) {
  const where = {
    deleted_at: null,
    ...(user_id !== undefined && { id: user_id }),
    ...(keyword && searchUserFields(keyword)),
    ...(department && { department: literalContains(department) }),
    ...(position && { position: literalContains(position) }),
    ...(status && { status }),
  } satisfies Prisma.UsersWhereInput;
  const [data, total] = await prisma.$transaction(
    [
      prisma.users.findMany({
        where,
        select: {
          id: true,
          username: true,
          name: true,
          email: true,
          department: true,
          position: true,
          status: true,
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.users.count({ where }),
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );

  return {
    data,
    pagination: { page, limit, total, has_more: page * limit < total },
  };
}
