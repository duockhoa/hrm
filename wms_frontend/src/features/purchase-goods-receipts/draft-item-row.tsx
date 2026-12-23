import type { FormEvent, ReactNode } from "react";
import { Ellipsis, Pencil, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TableRow, TableCell } from "@/components/ui/table";
import {
  formatExpiryDate,
  formatReceiptQuantity,
} from "@/features/warehouse-receipt-items/receipt-formatters";
import type {
  PurchaseGoodsReceiptDraftDetail,
  PurchaseLineEdit,
} from "@/services/purchase-goods-receipts.service";
import { describe } from "./purchase-sap-fields";

const notes = [
  ["lotDescription", "Diễn giải lô"],
  ["note", "Ghi chú 1"],
  ["lotNote", "Ghi chú số lô"],
  ["productionDateNote", "Ghi chú ngày sản xuất"],
] as const;

export default function DraftItemRow({
  draft,
  line,
  lotIndex,
  index,
  editable,
  editing,
  setEditing,
  onSave,
  allocationAction,
}: {
  draft: PurchaseGoodsReceiptDraftDetail;
  line: PurchaseLineEdit;
  lotIndex: number;
  index: number;
  editable: boolean;
  editing: string | null;
  setEditing: (key: string | null) => void;
  onSave: (line: PurchaseLineEdit) => void;
  allocationAction?: (
    source: PurchaseGoodsReceiptDraftDetail["lines"][number],
    index: number,
  ) => ReactNode;
}) {
  const source = draft.lines.find(
    (item) => item.lineNumber === line.lineNumber,
  )!;
  const lot = line.lots[lotIndex];
  const warehouse = line.warehouse ?? source.warehouse;
  const warehouses = draft.warehouseOptions ?? [];
  const allocation = draft.receiptSelection.items.find(
    (item) =>
      item.lineNumber === line.lineNumber && item.receiptId === lot.receiptId,
  );
  const formId = `edit-${draft.docEntry}-${line.lineNumber}-${lot.receiptId}`;
  const active = editable && editing === formId;
  const total =
    line.lots.reduce((sum, item) => sum + Math.round(item.quantity * 1000), 0) /
    1000;
  const showBatches = !allocation && source.batches.length > 1;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const updated = {
      ...lot,
      quantity: Number(read("quantity")),
      lotNumber: read("lotNumber"),
      expiryDate: read("expiryDate") || null,
    };
    const lots = line.lots.map((item) => (item === lot ? updated : item));
    const description = read("lotDescription");
    const selectedWarehouse = read("warehouse");
    onSave({
      ...line,
      warehouse:
        selectedWarehouse === source.warehouse ? undefined : selectedWarehouse,
      lots,
      lotDescription:
        description === describe(line.lots, draft)
          ? describe(lots, draft)
          : description,
      note: read("note"),
      lotNote:
        line.lots.length === 1 &&
        source.lotNote == null &&
        lot.receiptId &&
        line.lotNote === lot.lotNumber &&
        read("lotNote") === line.lotNote &&
        lot.lotNumber
          ? updated.lotNumber
          : read("lotNote"),
      productionDateNote: read("productionDateNote"),
    });
  }
  return (
    <TableRow
      className={active ? "bg-blue-50 hover:bg-blue-50" : undefined}
      onKeyDown={(event) => {
        if (!active) return;
        if (event.key === "Escape") {
          event.preventDefault();
          setEditing(null);
        }
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          event.target.form?.requestSubmit();
        }
      }}
    >
      <TableCell>{index + 1}</TableCell>
      <TableCell className="font-medium">{source.itemCode || "—"}</TableCell>
      <TableCell className="min-w-48 whitespace-normal">
        {allocation?.description || source.description || "—"}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {active ? (
          <Input
            autoFocus
            form={formId}
            name="quantity"
            aria-label="Số lượng"
            type="number"
            inputMode="decimal"
            min="0.001"
            step="0.001"
            max="999999999.999"
            required
            defaultValue={lot.quantity || ""}
            className="h-8 min-w-24 bg-white text-right"
          />
        ) : (
          lotIndex === 0 && (formatReceiptQuantity(total) || "—")
        )}
        {lotIndex === 0 &&
          source.quantity != null &&
          source.quantity !== total && (
            <div className="text-xs text-muted-foreground">
              Nháp SAP: {formatReceiptQuantity(source.quantity)}
            </div>
          )}
        {allocation && (
          <div className="text-xs text-muted-foreground">
            Phân bổ: {formatReceiptQuantity(allocation.allocatedQuantity)}
          </div>
        )}
        {!active && line.lots.length > 1 && (
          <div className="text-xs">
            SL lô: {formatReceiptQuantity(lot.quantity)}
          </div>
        )}
      </TableCell>
      <TableCell>{source.unit || "—"}</TableCell>
      <TableCell>
        {active ? (
          <select
            form={formId}
            name="warehouse"
            aria-label={`Kho dòng ${index + 1}`}
            className="h-8 min-w-28 rounded-md border border-input bg-white px-2 text-sm"
            defaultValue={warehouse ?? ""}
            required
          >
            <option value="" disabled>
              Chọn kho
            </option>
            {source.warehouse && !warehouses.includes(source.warehouse) && (
              <option value={source.warehouse}>{source.warehouse}</option>
            )}
            {warehouses.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        ) : (
          warehouse || "—"
        )}
        {line.warehouse && line.warehouse !== source.warehouse && (
          <div className="text-xs text-muted-foreground">
            Nháp SAP: {source.warehouse || "—"}
          </div>
        )}
        {active && line.lots.length > 1 && (
          <div className="text-xs text-muted-foreground">
            Áp dụng cho {line.lots.length} lô cùng dòng
          </div>
        )}
      </TableCell>
      <TableCell>
        {active ? (
          <Input
            form={formId}
            name="lotNumber"
            aria-label="Số lô"
            required={!!lot.receiptId}
            pattern=".*\S.*"
            maxLength={100}
            defaultValue={lot.lotNumber}
            className="h-8 min-w-32 bg-white"
          />
        ) : showBatches &&
          !source.lotNumber &&
          lot.lotNumber === (source.batches[0].number ?? "") ? (
          source.batches
            .map((batch) => batch.number)
            .filter(Boolean)
            .join(", ") || "—"
        ) : (
          lot.lotNumber || "—"
        )}
      </TableCell>
      <TableCell>
        {active ? (
          <Input
            form={formId}
            name="expiryDate"
            aria-label="Hạn dùng"
            type="date"
            defaultValue={lot.expiryDate ?? ""}
            className="h-8 min-w-36 bg-white"
          />
        ) : showBatches &&
          !source.expiryDate &&
          lot.expiryDate ===
            (source.batches[0].expiryDate?.slice(0, 10) ?? null) ? (
          source.batches
            .map((batch) => formatExpiryDate(batch.expiryDate))
            .filter(Boolean)
            .join(", ") || "—"
        ) : (
          formatExpiryDate(lot.expiryDate) || "—"
        )}
      </TableCell>
      {notes.map(([key, label]) => (
        <TableCell key={key} className="max-w-64 whitespace-normal break-words">
          {active ? (
            <Input
              form={formId}
              name={key}
              aria-label={label}
              maxLength={4000}
              defaultValue={line[key]}
              className="h-8 min-w-32 bg-white"
            />
          ) : (
            line[key] || "—"
          )}
        </TableCell>
      ))}
      {(editable || allocationAction) && (
        <TableCell className="sticky right-0 w-px bg-white text-right shadow-[-1px_0_0_var(--border)]">
          {active ? (
            <form
              id={formId}
              onSubmit={save}
              className="flex items-center gap-1"
            >
              <Button type="submit" size="sm" className="h-8">
                <Check />
                Lưu
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() => setEditing(null)}
              >
                <X />
                Hủy
              </Button>
            </form>
          ) : (
            <div className="flex items-center justify-end gap-1">
              {allocationAction?.({ ...source, warehouse }, index)}
              {editable && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={!!editing}
                      aria-label={`Thao tác dòng ${index + 1} · ${source.itemCode}`}
                    >
                      <Ellipsis />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEditing(formId)}>
                      <Pencil />
                      Sửa
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          )}
        </TableCell>
      )}
    </TableRow>
  );
}
