import {
  formatExpiryDate,
  formatReceiptQuantity,
} from "@/features/warehouse-receipt-items/receipt-formatters";
import type {
  PurchaseGoodsReceiptDraftDetail,
  PurchaseLineEdit,
  PurchasePreview,
} from "@/services/purchase-goods-receipts.service";

type EditLot = PurchaseLineEdit["lots"][number];

export function describe(
  lots: EditLot[],
  draft: PurchaseGoodsReceiptDraftDetail,
) {
  return lots
    .map((lot) => {
      const manufacturerLot = draft.receiptSelection.items
        .find((item) => item.receiptId === lot.receiptId)
        ?.manufacturerLot?.trim();
      const label = manufacturerLot
        ? `Lô NSX${manufacturerLot}`
        : `Lô ${lot.lotNumber}`;
      return `${label} - SL ${lot.quantity || ""}`;
    })
    .join(", ");
}

export function initialLines(
  draft: PurchaseGoodsReceiptDraftDetail,
): PurchaseLineEdit[] {
  return draft.lines.map((line) => {
    const lots = draft.receiptSelection.items
      .filter(
        (item) =>
          item.lineNumber === line.lineNumber && item.allocatedQuantity != null,
      )
      .map((item) => ({
        receiptId: item.receiptId,
        quantity: item.allocatedQuantity ?? 0,
        lotNumber: item.lotNumber,
        expiryDate: (item.expiryDate || line.expiryDate)?.slice(0, 10) || null,
      }));
    if (!lots.length) {
      const batch = line.batches[0];
      lots.push({
        receiptId: 0,
        quantity: line.quantity ?? 0,
        lotNumber: line.lotNumber || batch?.number || "",
        expiryDate:
          (line.expiryDate || batch?.expiryDate)?.slice(0, 10) || null,
      });
    }
    return {
      lineNumber: line.lineNumber,
      lots,
      lotDescription:
        line.lotDescription ??
        (lots[0].receiptId
          ? describe(lots, draft)
          : line.batches
              .map((batch) => batch.note)
              .filter(Boolean)
              .join(" · ")),
      note: line.note ?? "",
      lotNote:
        line.lotNote ??
        (lots.length === 1 && lots[0].receiptId && !draft.sapState
          ? lots[0].lotNumber
          : ""),
      productionDateNote: line.productionDateNote ?? "",
    };
  });
}

export type SavedLine = {
  etag?: string;
  itemCode: string | null;
  original: PurchaseLineEdit;
  edited: PurchaseLineEdit;
};

export function draftLines(
  draft: PurchaseGoodsReceiptDraftDetail,
  saved: SavedLine[],
) {
  return initialLines(draft).map((line, index) => {
    const entry = saved.find(
      (row) =>
        row.etag === draft.etag &&
        row.edited.lineNumber === line.lineNumber &&
        row.itemCode === draft.lines[index].itemCode,
    );
    if (!entry || draft.sapState) return line;
    const { original, edited } = entry;
    const lots = line.lots.map((lot) => {
      // A line edited before selection can be matched to one newly allocated lot.
      const id =
        !original.lots[0].receiptId && line.lots.length === 1
          ? 0
          : lot.receiptId;
      const before = original.lots.find((item) => item.receiptId === id);
      const after = edited.lots.find((item) => item.receiptId === id);
      if (!before || !after) return lot;
      return {
        ...lot,
        quantity:
          before.quantity === after.quantity ? lot.quantity : after.quantity,
        lotNumber:
          before.lotNumber === after.lotNumber
            ? lot.lotNumber
            : after.lotNumber,
        expiryDate:
          before.expiryDate === after.expiryDate
            ? lot.expiryDate
            : after.expiryDate,
      };
    });
    return {
      ...line,
      warehouse: edited.warehouse,
      lots,
      lotDescription:
        edited.lotDescription === original.lotDescription
          ? line.lotDescription === describe(line.lots, draft)
            ? describe(lots, draft)
            : line.lotDescription
          : edited.lotDescription,
      note: edited.note === original.note ? line.note : edited.note,
      lotNote:
        edited.lotNote === original.lotNote
          ? lots.length === 1 &&
            lots[0].receiptId &&
            draft.lines[index].lotNote == null
            ? lots[0].lotNumber
            : line.lotNote
          : edited.lotNote,
      productionDateNote:
        edited.productionDateNote === original.productionDateNote
          ? line.productionDateNote
          : edited.productionDateNote,
    };
  });
}

export default function PurchaseSapFields({
  lines,
  preview,
}: {
  lines: PurchaseLineEdit[];
  preview: PurchasePreview;
}) {
  return (
    <div className="min-h-0 space-y-3 overflow-y-auto">
      {preview.lines.map((line) => {
        const edit = lines.find((item) => item.lineNumber === line.lineNumber)!;
        return (
          <section
            key={line.lineNumber}
            className="rounded-md border p-3 text-sm"
          >
            <h3 className="font-semibold">
              {line.itemCode} · Kho {line.warehouse}
              {line.baseEntry ? ` · Đơn mua (ID) ${line.baseEntry}` : ""}
            </h3>
            {line.batches.map((batch) => (
              <div
                key={batch.number}
                className="flex flex-wrap justify-between gap-2 border-b py-2"
              >
                <span>
                  {batch.number} ·{" "}
                  {line.tracked
                    ? batch.existing
                      ? "Đã có trên SAP"
                      : "Tạo mới"
                    : "SAP không quản lý lô"}
                </span>
                <span>
                  Hạn dùng {formatExpiryDate(batch.expiryDate) || "—"}
                </span>
                <strong>
                  {formatReceiptQuantity(batch.allocated)} {line.unit}
                </strong>
                {batch.quantity !== batch.allocated && (
                  <span>
                    SL tồn kho{" "}
                    {batch.quantity.toLocaleString("vi-VN", {
                      maximumFractionDigits: 6,
                    })}
                  </span>
                )}
              </div>
            ))}
            <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 [&>dd]:break-words [&>dt]:text-muted-foreground">
              <dt>Diễn giải lô</dt>
              <dd>{edit.lotDescription || "—"}</dd>
              <dt>Ghi chú 1</dt>
              <dd>{edit.note || "—"}</dd>
              <dt>Ghi chú số lô</dt>
              <dd>{edit.lotNote || "—"}</dd>
              <dt>Ghi chú ngày sản xuất</dt>
              <dd>{edit.productionDateNote || "—"}</dd>
            </dl>
          </section>
        );
      })}
    </div>
  );
}
