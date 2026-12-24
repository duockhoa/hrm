import { Prisma } from '@prisma/client';
import { auditContext, type AuditRequest } from '../audit/audit-context';
import { PRODUCTION_ORDER_DEVIATION_PERMISSIONS } from '../modules/production-order-deviations/production-order-deviations.permissions';

export function hasDeviationPermission(
  user: NonNullable<AuditRequest['user']>,
  key: string,
) {
  return user.permissions
    ? user.permissions.includes(key)
    : user.userRoles?.some(
        ({ roles }) =>
          !roles?.deleted_at &&
          roles?.rolePermissions?.some(
            ({ permissions }) => permissions?.name === key,
          ),
      );
}

// A request without a personal identity (e.g. API-key exports) can only see ordinary records.
export function restrictedDeviationViewer() {
  const context = auditContext.getStore();
  if (!context) return null;
  const user = context.request.user;
  if (!user?.id || !Number.isSafeInteger(user.id) || user.id < 1) return 0;
  if (
    hasDeviationPermission(
      user,
      PRODUCTION_ORDER_DEVIATION_PERMISSIONS.READ_PRIVATE,
    )
  )
    return null;
  return user.id;
}

export function deviationVisibility(viewer: number) {
  if (!viewer) return { is_private: false };
  return { OR: [{ is_private: false }, { reporter_id: viewer }] };
}

export function deviationVisibilitySql(alias: 'd' | 'r') {
  const viewer = restrictedDeviationViewer();
  if (viewer === null) return Prisma.sql`1=1`;
  const table = Prisma.raw(alias);
  if (!viewer) return Prisma.sql`${table}.is_private = FALSE`;
  return Prisma.sql`(${table}.is_private = FALSE OR ${table}.reporter_id = ${viewer})`;
}
