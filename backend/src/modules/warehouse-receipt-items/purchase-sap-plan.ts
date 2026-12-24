import {
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PurchaseLineDto } from './dto/purchase-sap-edits.dto';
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
    WarehouseCode?: string;
    Quantity?: number;
    U_SL?: string | null;
    U_HSD?: string | null;
    U_GC4?: string | null;
    U_DGL: string | null;
    U_GC?: string | null;
    U_GC5?: string | null;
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

export function applyPurchaseEdits(
  source: PurchaseSnapshot,
  edits: PurchaseLineDto[],
): PurchaseSnapshot {
  const stale = () =>
    new ConflictException('Phân bổ đã thay đổi. Hãy mở lại phiếu để kiểm tra.');
  if (edits.length !== source.lines.length) throw stale();
  const items: PurchaseSnapshot['receiptSelection']['items'] = [];
  const lines = source.lines.map((line) => {
    const edit = edits.find((entry) => entry.lineNumber === line.lineNumber);
    const selected = source.receiptSelection.items.filter(
      (item) => item.lineNumber === line.lineNumber,
    );
    if (!edit || !selected.length || selected.length !== edit.lots.length)
      throw stale();
    let total = new Prisma.Decimal(0);
    for (const receipt of selected) {
      const lot = edit.lots.find(
        (entry) => entry.receiptId === receipt.receiptId,
      );
      if (!lot || !receipt.allocatedQuantity) throw stale();
      total = total.plus(lot.quantity);
      items.push({
        ...receipt,
        allocatedQuantity: lot.quantity,
        lotNumber: lot.lotNumber,
        expiryDate: lot.expiryDate ? new Date(lot.expiryDate) : null,
      });
    }
    if (!line.quantity || !(line.inventoryQuantity > 0)) throw stale();
    const inventory = total.mul(line.inventoryQuantity).div(line.quantity);
    if (inventory.decimalPlaces() > 6)
      throw new UnprocessableEntityException(
        `SL quy đổi của ${line.itemCode} vượt quá 6 chữ số thập phân.`,
      );
    return {
      ...line,
      warehouse: edit.warehouse ?? line.warehouse,
      quantity: total.toNumber(),
      inventoryQuantity: inventory.toNumber(),
      lotDescription: edit.lotDescription.trim() || null,
      note: edit.note.trim() || null,
      lotNote: edit.lotNote.trim() || null,
      productionDateNote: edit.productionDateNote.trim() || null,
    };
  });
  return {
    ...source,
    lines,
    receiptSelection: { ...source.receiptSelection, items },
  };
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
  original?: PurchaseSnapshot,
) {
  const edited = !!original;
  const lines: PlanLines = [];
  const tracking = new Map<
    string,
    Awaited<ReturnType<typeof sap.getReceiptItemTracking>>
  >();
  const dates = new Map<string, string | null>();
  for (const [index, line] of draft.lines.entries()) {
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
      !edited &&
      ((line.batches.length && (!tracked || !batchesMatch(line, batches))) ||
        (line.lotNumber && line.lotNumber !== single?.number) ||
        (line.expiryDate && date(line.expiryDate) !== single?.expiryDate))
    )
      throw new ConflictException(
        `Lô hoặc hạn dùng đã lưu trên SAP khác WMS ở dòng ${line.lineNumber + 1}. Hãy đối chiếu phiếu nháp.`,
      );
    const patch = {
      LineNum: line.lineNumber,
      ...(original && original.lines[index].warehouse !== line.warehouse
        ? { WarehouseCode: line.warehouse }
        : {}),
      U_SL: single?.number ?? (edited ? null : undefined),
      U_HSD: single?.expiryDate ?? (edited ? null : undefined),
      U_GC4: edited ? line.lotNote : line.lotNote || single?.number,
      U_DGL: edited
        ? line.lotDescription
        : line.lotDescription ||
          groups.map((g) => `Lô ${g.number} - SL ${g.allocated}`).join(', '),
      ...(edited
        ? {
            Quantity: line.quantity!,
            U_GC: line.note,
            U_GC5: line.productionDateNote,
          }
        : {}),
      BatchNumbers:
        tracked && !batchesMatch(line, batches)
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

function matchesLotDescription(
  row: Line,
  plan: PlanLines[number],
  posted: boolean,
) {
  if ((row.lotDescription || null) === plan.patch.U_DGL) return true;
  // SAP can rebuild U_DGL from the inventory batches during conversion.
  if (!posted || !plan.tracked || !plan.batches.length) return false;
  const generated = plan.batches
    .map((batch) => `Lô ${batch.number} - SL ${batch.quantity}`)
    .join(' / ');
  return row.lotDescription === generated;
}

export function matchesDocument(
  source: PurchaseSnapshot,
  lines: PlanLines,
  actual: Document,
  reference: string,
  options: { posted: true } | { posted: false; recalculateTotals: boolean },
) {
  return (
    actual.reference === reference &&
    actual.cancelled === 'tNO' &&
    actual.supplierCode === source.supplierCode &&
    source.lines.length === actual.lines.length &&
    actual.currency === source.currency &&
    ((!options.posted && options.recalculateTotals) ||
      (actual.total === source.total &&
        actual.foreignTotal === source.foreignTotal &&
        actual.vat === source.vat &&
        actual.foreignVat === source.foreignVat)) &&
    date(actual.postingDate) === date(source.postingDate) &&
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
        (plan.patch.U_SL === undefined ||
          (row.lotNumber || null) === plan.patch.U_SL) &&
        (plan.patch.U_HSD === undefined ||
          date(row.expiryDate) === plan.patch.U_HSD) &&
        (plan.patch.Quantity === undefined ||
          (matchesLotDescription(row, plan, options.posted) &&
            (row.note || null) === plan.patch.U_GC &&
            (row.lotNote || null) === plan.patch.U_GC4 &&
            (row.productionDateNote || null) === plan.patch.U_GC5)) &&
        batchesMatch(row, plan.tracked ? plan.batches : [])
      );
    })
  );
}
