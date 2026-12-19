import { Prisma } from '@prisma/client';

export async function getPurchaseReceiptAllocationTotals(
  db: Prisma.TransactionClient,
  receiptIds: number[],
  {
    exceptDocEntry,
    postedOnly = false,
  }: {
    exceptDocEntry?: number;
    postedOnly?: boolean;
  } = {},
) {
  if (!receiptIds.length) return new Map<number, Prisma.Decimal>();
  const totals = await db.purchaseGoodsReceiptDraftAllocations.groupBy({
    by: ['receipt_id'],
    where: {
      receipt_id: { in: receiptIds },
      ...(postedOnly && { selection: { sap_state: 'posted' } }),
      ...(exceptDocEntry === undefined
        ? {}
        : { doc_entry: { not: exceptDocEntry } }),
    },
    _sum: { quantity: true },
  });
  return new Map(
    totals.map((row) => [
      row.receipt_id,
      row._sum.quantity ?? new Prisma.Decimal(0),
    ]),
  );
}
