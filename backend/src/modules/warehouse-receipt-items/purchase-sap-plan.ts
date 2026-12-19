import {
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  SapB1ServiceLayerClient,
  SapUserSession,
} from '../sap-b1-connector/sap-b1-service-layer.client';
import {
  PurchaseGoodsReceiptsService,
  unitKey,
} from './purchase-goods-receipts.service';

export type PurchaseSnapshot = Awaited<
  ReturnType<PurchaseGoodsReceiptsService['withSelection']>
>;
type Document = NonNullable<
  Awaited<ReturnType<SapB1ServiceLayerClient['getPurchaseGoodsReceiptDraft']>>
>;
type Line = Document['lines'][number];
type Batch = {
  number: string;
  quantity: number;
  allocated: number;
  expiryDate: string | null;
  existing: boolean;
};
export type PlanLines = Array<{
  lineNumber: number;
  itemCode: string;
  warehouse: string;
  baseEntry: number | null;
  unit: string | null;
  tracked: boolean;
  batches: Batch[];
  patch: {
    LineNum: number;
    U_SL?: string;
    U_HSD?: string;
    U_GC4?: string;
    U_DGL: string;
    BatchNumbers?: Array<{
      BatchNumber: string;
      Quantity: number;
      BaseLineNumber: number;
      ExpiryDate?: string;
    }>;
  };
}>;
const date = (value?: string | null) => value?.slice(0, 10) || null;

export function checkOpen(draft: Document) {
  if (
    draft.documentStatus !== 'bost_Open' ||
    draft.cancelled !== 'tNO' ||
    draft.authorization !== 'dasWithout' ||
    !draft.lines.length ||
    !draft.etag
  )
    throw new ConflictException(
      'Phiếu nháp đã thay đổi hoặc chưa đủ điều kiện ghi nhận.',
    );
}

function batchesMatch(line: Line, batches: Batch[]) {
  return (
    line.batches.length === batches.length &&
    batches.every((batch) =>
      line.batches.some(
        (row) =>
          row.number === batch.number &&
          row.quantity === batch.quantity &&
          date(row.expiryDate) === batch.expiryDate,
      ),
    )
  );
}

function groupLots(draft: PurchaseSnapshot, line: Line) {
  const groups = new Map<
    string,
    { quantity: Prisma.Decimal; expiryDate: string | null }
  >();
  let total = new Prisma.Decimal(0);
  for (const item of draft.receiptSelection.items.filter(
    (item) => item.lineNumber === line.lineNumber,
  )) {
    if (
      !item.lotNumber.trim() ||
      !item.allocatedQuantity ||
      item.allocatedQuantity <= 0 ||
      !line.unit ||
      unitKey(item.unit) !== unitKey(line.unit) ||
      item.allocatedQuantity > (item.quantity ?? 0)
    )
      throw new ConflictException(
        `Hãy kiểm tra lại phân bổ của lô ${item.lotNumber}.`,
      );
    const number = item.lotNumber.trim();
    const expiryDate = item.expiryDate?.toISOString().slice(0, 10) ?? null;
    const prior = groups.get(number);
    if (prior && prior.expiryDate !== expiryDate)
      throw new ConflictException(
        `Lô ${number} có nhiều hạn sử dụng trong WMS.`,
      );
    total = total.plus(item.allocatedQuantity);
    groups.set(number, {
      expiryDate,
      quantity: (prior?.quantity ?? new Prisma.Decimal(0)).plus(
        item.allocatedQuantity,
      ),
    });
  }
  if (
    !line.quantity ||
    !total.eq(line.quantity) ||
    !(line.inventoryQuantity > 0)
  )
    throw new ConflictException(
      `Dòng ${line.lineNumber + 1} (${line.itemCode}) chưa phân bổ đủ hoặc thiếu SL tồn kho SAP.`,
    );
  return Array.from(groups, ([number, group]) => {
    const quantity = group.quantity.mul(line.inventoryQuantity).div(total);
    if (quantity.decimalPlaces() > 6)
      throw new UnprocessableEntityException(
        `SL quy đổi của lô ${number} vượt quá 6 chữ số thập phân.`,
      );
    return {
      number,
      expiryDate: group.expiryDate,
      quantity: quantity.toNumber(),
      allocated: group.quantity.toNumber(),
    };
  });
}

export async function prepareLines(
  draft: PurchaseSnapshot,
  sap: SapB1ServiceLayerClient,
  session: SapUserSession,
) {
  const lines: PlanLines = [];
  const tracking = new Map<
    string,
    Awaited<ReturnType<typeof sap.getReceiptItemTracking>>
  >();
  const dates = new Map<string, string | null>();
  for (const line of draft.lines) {
    const code = line.itemCode;
    if (!code || !line.warehouse || line.hasBins)
      throw new UnprocessableEntityException(
        `Dòng ${line.lineNumber + 1} thiếu mã hàng, kho hoặc có phân bổ vị trí. Hãy kiểm tra trên SAP.`,
      );
    const groups = groupLots(draft, line);
    const item =
      tracking.get(code) ?? (await sap.getReceiptItemTracking(code, session));
    tracking.set(code, item);
    if (
      item.ManageSerialNumbers !== 'tNO' ||
      !['tYES', 'tNO'].includes(item.ManageBatchNumbers)
    )
      throw new UnprocessableEntityException(
        `Kiểm tra quản lý lô hoặc số sê-ri của ${code} trên SAP.`,
      );
    const tracked = item.ManageBatchNumbers === 'tYES';
    const batches: Batch[] = [];
    for (const group of groups) {
      const key = JSON.stringify([code, group.number]);
      if (dates.has(key) && dates.get(key) !== group.expiryDate)
        throw new ConflictException(
          `Hạn sử dụng lô ${group.number} khác nhau giữa các dòng.`,
        );
      dates.set(key, group.expiryDate);
      const current = tracked
        ? await sap.getReceiptBatch(code, group.number, session)
        : null;
      if (
        current &&
        (current.Batch !== group.number ||
          date(current.ExpirationDate) !== group.expiryDate)
      )
        throw new ConflictException(
          `Lô ${group.number} của ${code} khác dữ liệu SAP. HSD SAP ${date(current.ExpirationDate) ?? 'trống'}, WMS ${group.expiryDate ?? 'trống'}.`,
        );
      batches.push({ ...group, existing: !!current });
    }
    const single = batches.length === 1 ? batches[0] : null;
    if (
      (line.batches.length && (!tracked || !batchesMatch(line, batches))) ||
      (line.lotNumber && line.lotNumber !== single?.number) ||
      (line.expiryDate && date(line.expiryDate) !== single?.expiryDate)
    )
      throw new ConflictException(
        `Lô hoặc hạn dùng đã lưu trên SAP khác WMS ở dòng ${line.lineNumber + 1}. Hãy đối chiếu phiếu nháp.`,
      );
    const patch = {
      LineNum: line.lineNumber,
      U_SL: single?.number,
      U_HSD: single?.expiryDate ?? undefined,
      U_GC4: line.lotNote || single?.number,
      U_DGL:
        line.lotDescription ||
        groups.map((g) => `Lô ${g.number} - SL ${g.allocated}`).join(', '),
      BatchNumbers:
        tracked && !line.batches.length
          ? batches.map((batch) => ({
              BatchNumber: batch.number,
              Quantity: batch.quantity,
              BaseLineNumber: line.lineNumber,
              ExpiryDate: batch.expiryDate ?? undefined,
            }))
          : undefined,
    };
    lines.push({
      lineNumber: line.lineNumber,
      itemCode: code,
      warehouse: line.warehouse,
      baseEntry: line.baseType === 22 ? line.baseEntry : null,
      unit: line.unit,
      tracked,
      batches,
      patch,
    });
  }
  return lines;
}

export function matchesDocument(
  source: PurchaseSnapshot,
  lines: PlanLines,
  actual: Document,
  reference: string,
) {
  return (
    actual.reference === reference &&
    actual.cancelled === 'tNO' &&
    actual.supplierCode === source.supplierCode &&
    source.lines.length === actual.lines.length &&
    actual.currency === source.currency &&
    actual.total === source.total &&
    actual.foreignTotal === source.foreignTotal &&
    actual.vat === source.vat &&
    actual.foreignVat === source.foreignVat &&
    actual.postingDate === source.postingDate &&
    actual.dueDate === source.dueDate &&
    actual.documentDate === source.documentDate &&
    source.lines.every((original, index) => {
      const row = actual.lines.find(
        (line) => line.lineNumber === original.lineNumber,
      );
      const plan = lines[index];
      return (
        row &&
        row.itemCode === original.itemCode &&
        row.quantity === original.quantity &&
        row.inventoryQuantity === original.inventoryQuantity &&
        row.warehouse === original.warehouse &&
        row.unit === original.unit &&
        row.price === original.price &&
        row.vatGroup === original.vatGroup &&
        row.baseType === original.baseType &&
        row.baseEntry === original.baseEntry &&
        row.baseLine === original.baseLine &&
        (!plan.patch.U_SL || row.lotNumber === plan.patch.U_SL) &&
        (!plan.patch.U_HSD || date(row.expiryDate) === plan.patch.U_HSD) &&
        batchesMatch(row, plan.tracked ? plan.batches : [])
      );
    })
  );
}
