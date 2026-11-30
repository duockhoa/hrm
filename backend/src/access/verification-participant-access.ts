import { AsyncLocalStorage } from 'node:async_hooks';

const participantAccess = new AsyncLocalStorage<{
  recordId: number;
  userId: number;
}>();

export function forVerificationParticipant<T>(
  recordId: number,
  userId: number,
  query: () => Promise<T>,
) {
  return participantAccess.run({ recordId, userId }, query);
}

// A signature assignment grants access to this verification record only.
export function verificationParticipantWhere(model: string, operation: string) {
  const access = participantAccess.getStore();
  if (!access) return;
  const { recordId, userId } = access;
  const assigned = { id: recordId, participants: { some: { user_id: userId } } };
  if (model === 'WarehouseVerificationRecords' && operation === 'findFirst') {
    return assigned;
  }
  if (
    model === 'WarehouseVerificationRecordDetails' &&
    operation === 'findUnique'
  ) {
    return { verificationRecord: { is: assigned } };
  }
  if (
    model === 'WarehouseVerificationRecordParticipants' &&
    (operation === 'findFirst' || operation === 'updateMany')
  ) {
    return { verification_record_id: recordId, user_id: userId };
  }
}
