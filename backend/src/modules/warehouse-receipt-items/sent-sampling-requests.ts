import type { WarehouseReceiptScope } from 'src/access/warehouse-receipt-scope';
import type { PrismaService } from 'src/prisma.service';
import type { RecordListQueryDto } from '../../common/dto/record-list-query.dto';
import {
  normalizeRecordSearch,
  recordPagination,
  recordSearchTerms,
} from '../../common/utils/record-list-query';

type Material = {
  materialCode: string;
  sampleName: string;
  quantity: string;
  supplier: string;
  lotNumber: string;
  expiryDate: string;
  samplingLocation: string;
};
type Source = { receiptId?: number | null; productionOrderId?: number | null };
export type SentRequest = {
  id: string;
  sentAt: Date;
  requester: string;
  type: 'NL' | 'TP';
  documentUrl: string | null;
  materials: Material[];
};

export async function listSentSamplingRequests(
  db: PrismaService,
  query: RecordListQueryDto,
  scope: WarehouseReceiptScope,
  canReadProducts: boolean,
) {
  const { page, limit } = recordPagination(query);
  const terms = recordSearchTerms(query.search).map(normalizeRecordSearch);
  const data: SentRequest[] = [];
  let total = 0;
  // The journal preserves resends and the exact material values sent in each document.
  // Read bounded chunks because access and search apply to the nested JSON lines.
  const chunkSize = 300;
  let cursor: string | undefined;
  do {
    const batches = await db.warehouseReceiptSamplingSendBatches.findMany({
      where: { status: 'completed', sent_at: { not: null } },
      select: {
        id: true,
        sent_at: true,
        google_doc_url: true,
        payload: true,
        draft_snapshot: true,
      },
      orderBy: [{ sent_at: 'desc' }, { id: 'desc' }],
      take: chunkSize,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });
    const requests = batches.flatMap((batch) => {
      const payload = batch.payload as unknown as Pick<
        SentRequest,
        'type' | 'requester' | 'materials'
      >;
      const sources = batch.draft_snapshot as unknown as Source[];
      if (
        !batch.sent_at ||
        !Array.isArray(payload?.materials) ||
        !Array.isArray(sources) ||
        sources.length !== payload.materials.length ||
        !sources.length
      )
        return [];
      const type = payload.type ?? 'NL';
      if (
        type === 'TP'
          ? !canReadProducts
          : type !== 'NL' || scope.kind === 'none'
      )
        return [];
      return [
        {
          id: batch.id,
          sentAt: batch.sent_at,
          documentUrl: batch.google_doc_url,
          type,
          requester: payload.requester,
          materials: payload.materials,
          sources,
        },
      ];
    });
    const receiptIds = requests.flatMap((r) =>
      r.sources.flatMap((s) => s.receiptId ?? []),
    );
    const orderIds = requests.flatMap((r) =>
      r.sources.flatMap((s) => s.productionOrderId ?? []),
    );
    // Resolve source IDs through the scoped Prisma client before exposing a shared document.
    const receipts =
      scope.kind === 'own' && receiptIds.length
        ? await db.warehouseReceiptItems.findMany({
            where: { id: { in: receiptIds }, entered_by_id: scope.userId },
            select: { id: true },
          })
        : [];
    const orders = orderIds.length
      ? await db.productionOrders.findMany({
          where: { id: { in: orderIds } },
          select: { id: true },
        })
      : [];
    const allowedReceipts = new Set(receipts.map((row) => row.id));
    const allowedOrders = new Set(orders.map((row) => row.id));
    for (const { sources, ...request } of requests) {
      const materials = request.materials.filter((_, index) => {
        const source = sources[index];
        return request.type === 'TP'
          ? allowedOrders.has(source.productionOrderId ?? -1)
          : scope.kind === 'all' || allowedReceipts.has(source.receiptId ?? -1);
      });
      if (!materials.length) continue;
      if (terms.length) {
        const text = normalizeRecordSearch(
          [
            request.requester,
            request.type,
            request.type === 'TP' ? 'Thành phẩm' : 'Nguyên liệu',
            ...materials.flatMap((item) => Object.values(item)),
          ].join(' '),
        );
        if (!terms.every((term) => text.includes(term))) continue;
      }
      total++;
      if (total > (page - 1) * limit && data.length < limit) {
        data.push({
          ...request,
          materials,
          documentUrl:
            materials.length === sources.length ? request.documentUrl : null,
        });
      }
    }
    cursor =
      batches.length === chunkSize ? batches[batches.length - 1].id : undefined;
  } while (cursor);
  return { data, total, page, limit };
}
