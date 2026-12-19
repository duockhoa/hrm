"use client";

import InfiniteRecordLoadStatus from "@/components/infinite-record-load-status/infinite-record-load-status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";
import {
  WarehouseListColumns,
  WarehouseListTable,
} from "@/components/warehouse-list/warehouse-list";
import {
  formatExpiryDate,
  formatReceiptQuantity,
} from "@/features/warehouse-receipt-items/receipt-formatters";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useInfiniteRecordList } from "@/hooks/use-infinite-record-list";
import {
  type PurchaseGoodsReceiptDraftDetail,
  type PurchaseGoodsReceiptItem,
  type PurchaseGoodsReceiptSelection,
  purchaseGoodsReceiptItemsUrl,
  purchaseGoodsReceiptsService,
} from "@/services/purchase-goods-receipts.service";
import { isAxiosError } from "axios";
import { ListChecks } from "lucide-react";
import { useState } from "react";

const columns = [
  "Chọn",
  "Mã hàng",
  "Tên hàng",
  "Nhà cung cấp",
  "Số lô",
  "Hạn dùng",
  "SL thực tế",
  "Còn lại",
  "ĐVT",
  "Ngày nhận",
];

export default function ReceiptSelectionDialog({
  draft,
  disabled,
  cacheScope,
  onSaved,
  onConflict,
}: {
  draft: PurchaseGoodsReceiptDraftDetail;
  disabled?: boolean;
  cacheScope: string;
  onSaved: (selection: PurchaseGoodsReceiptSelection) => void;
  onConflict: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving) setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="text-xs"
          disabled={disabled}
        >
          <ListChecks className="size-4" aria-hidden="true" /> Chọn hàng
        </Button>
      </DialogTrigger>
      {open && (
        <DialogContent
          className="flex max-h-[90dvh] min-h-0 flex-col sm:max-w-5xl"
          showCloseButton={!saving}
        >
          <DialogHeader>
            <DialogTitle>Chọn hàng đã kiểm nhập kho</DialogTitle>
            <DialogDescription>
              Chọn lô hàng cho phiếu #{draft.docNum}. WMS tự phân bổ từ số lượng
              thực tế còn lại theo từng dòng phiếu.
            </DialogDescription>
          </DialogHeader>
          <ReceiptSelectionForm
            draft={draft}
            cacheScope={cacheScope}
            saving={saving}
            onSaving={setSaving}
            onCancel={() => setOpen(false)}
            onConflict={onConflict}
            onSaved={(selection) => {
              onSaved(selection);
              setOpen(false);
            }}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}

function ReceiptSelectionForm({
  draft,
  cacheScope,
  saving,
  onSaving,
  onCancel,
  onSaved,
  onConflict,
}: {
  draft: PurchaseGoodsReceiptDraftDetail;
  cacheScope: string;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onCancel: () => void;
  onSaved: (selection: PurchaseGoodsReceiptSelection) => void;
  onConflict: () => void;
}) {
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false);
  const [initial] = useState(
    draft.receiptSelection ?? { revision: 0, items: [] },
  );
  const [selected, setSelected] = useState<Map<number, number | null>>(
    () =>
      new Map(
        initial.items.map(({ receiptId, lineNumber }) => [
          receiptId,
          lineNumber,
        ]),
      ),
  );
  const search = useDebouncedValue(query.trim());
  const {
    records,
    isLoading,
    isLoadingMore,
    error,
    hasMore,
    retry,
    loadMore,
    containerRef,
    sentinelRef,
  } = useInfiniteRecordList<
    PurchaseGoodsReceiptItem & { id: number; remainingQuantity: number | null }
  >({
    url: purchaseGoodsReceiptItemsUrl(draft.docEntry),
    filters: { search: search || undefined },
    cacheScope,
    storageKey: "purchaseGoodsReceiptItemsScroll",
    revalidateOnMount: true,
  });

  const linesByCode = new Map<
    string,
    PurchaseGoodsReceiptDraftDetail["lines"]
  >();
  for (const line of draft.lines) {
    const code = line.itemCode?.trim().toUpperCase();
    if (!code) continue;
    const lines = linesByCode.get(code) ?? [];
    lines.push(line);
    linesByCode.set(code, lines);
  }
  const items = Array.from(selected).flatMap(([receiptId, lineNumber]) =>
    lineNumber === null ? [] : [{ receiptId, lineNumber }],
  );
  const hasChanges =
    selected.size !== initial.items.length ||
    initial.items.some(
      ({ receiptId, lineNumber, allocatedQuantity }) =>
        selected.get(receiptId) !== lineNumber || allocatedQuantity == null,
    );
  const canSave =
    !saving && !conflict && hasChanges && items.length === selected.size;

  async function save() {
    if (!canSave) return;
    onSaving(true);
    setMessage("");
    try {
      onSaved(
        await purchaseGoodsReceiptsService.saveSelection(
          draft.docEntry,
          initial.revision,
          items,
        ),
      );
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        setConflict(true);
        onConflict();
      }
      const apiMessage = isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : undefined;
      setMessage(
        typeof apiMessage === "string"
          ? apiMessage
          : "Không thể lưu hàng đã chọn. Vui lòng thử lại.",
      );
    } finally {
      onSaving(false);
    }
  }

  return (
    <>
      <Input
        aria-label="Tìm hàng nhập kho"
        placeholder="Tìm mã hàng, tên hàng, số lô hoặc nhà cung cấp…"
        maxLength={200}
        value={query}
        disabled={saving}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div
        ref={containerRef}
        className="min-h-0 overflow-auto rounded-md border"
      >
        <WarehouseListTable
          aria-label="Danh sách hàng đã kiểm nhập kho"
          aria-busy={isLoading}
        >
          <WarehouseListColumns columns={columns} />
          <TableBody>
            {isLoading
              ? Array.from({ length: 5 }, (_, index) => (
                  <TableRow key={index} aria-hidden="true">
                    {columns.map((column) => (
                      <TableCell key={column} className="px-3">
                        <Skeleton className="h-4 min-w-8" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : records.map((receipt) => {
                  const checked = selected.has(receipt.id);
                  const previouslyAllocated = initial.items.some(
                    (item) =>
                      item.receiptId === receipt.id &&
                      (item.allocatedQuantity ?? 0) > 0,
                  );
                  const lines =
                    linesByCode.get(receipt.itemCode.toUpperCase()) ?? [];
                  const canSelect =
                    lines.length > 0 &&
                    (previouslyAllocated ||
                      (receipt.remainingQuantity ?? 0) > 0);
                  return (
                    <TableRow
                      key={receipt.id}
                      data-state={checked ? "selected" : undefined}
                    >
                      <TableCell className="px-3">
                        <input
                          type="checkbox"
                          className="size-4 align-middle accent-blue-600"
                          aria-label={`Chọn ${receipt.itemCode}, lô ${receipt.lotNumber}, dòng ${receipt.id}`}
                          checked={checked}
                          disabled={saving || (!checked && !canSelect)}
                          onChange={(event) => {
                            const next = new Map(selected);
                            if (event.target.checked)
                              next.set(
                                receipt.id,
                                lines.length === 1 ? lines[0].lineNumber : null,
                              );
                            else next.delete(receipt.id);
                            setSelected(next);
                          }}
                        />
                      </TableCell>
                      <TableCell className="px-3">
                        {receipt.itemCode}
                        {checked && lines.length > 1 && (
                          <select
                            aria-label={`Dòng phiếu cho ${receipt.itemCode}, lô ${receipt.lotNumber}`}
                            className="mt-1 block max-w-48 rounded border bg-white p-1 text-xs"
                            value={selected.get(receipt.id) ?? ""}
                            disabled={saving}
                            onChange={(event) =>
                              setSelected(
                                new Map(selected).set(
                                  receipt.id,
                                  Number(event.target.value),
                                ),
                              )
                            }
                          >
                            <option value="" disabled>
                              Chọn dòng phiếu
                            </option>
                            {lines.map((line) => (
                              <option
                                key={line.lineNumber}
                                value={line.lineNumber}
                              >
                                Dòng {line.lineNumber + 1} ·{" "}
                                {line.warehouse || "—"} ·{" "}
                                {formatReceiptQuantity(line.quantity)}{" "}
                                {line.unit}
                              </option>
                            ))}
                          </select>
                        )}
                      </TableCell>
                      <TableCell className="min-w-36 whitespace-normal px-3">
                        {receipt.description || "—"}
                      </TableCell>
                      <TableCell className="min-w-36 whitespace-normal px-3">
                        {receipt.supplierName || receipt.supplierCode || "—"}
                        {receipt.supplierCode &&
                          draft.supplierCode &&
                          receipt.supplierCode !== draft.supplierCode && (
                            <div className="text-xs text-amber-700">
                              Khác nhà cung cấp trên phiếu
                            </div>
                          )}
                      </TableCell>
                      <TableCell className="px-3">
                        {receipt.lotNumber || "—"}
                      </TableCell>
                      <TableCell className="px-3">
                        {formatExpiryDate(receipt.expiryDate) || "—"}
                      </TableCell>
                      <TableCell className="px-3 text-right tabular-nums">
                        {formatReceiptQuantity(receipt.quantity) || "—"}
                      </TableCell>
                      <TableCell className="px-3 text-right tabular-nums">
                        {formatReceiptQuantity(receipt.remainingQuantity) ||
                          "—"}
                      </TableCell>
                      <TableCell className="px-3">
                        {receipt.unit || "—"}
                      </TableCell>
                      <TableCell className="px-3">
                        {new Date(receipt.receivedAt).toLocaleDateString(
                          "vi-VN",
                          { timeZone: "Asia/Ho_Chi_Minh" },
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
            {!isLoading && !error && records.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="py-8 text-center text-muted-foreground"
                >
                  Không tìm thấy hàng nhập kho phù hợp.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </WarehouseListTable>
        {(error || hasMore) && (
          <InfiniteRecordLoadStatus
            sentinelRef={sentinelRef}
            count={records.length}
            error={error}
            loading={isLoadingMore}
            hasMore={hasMore}
            onRetry={retry}
            onLoadMore={loadMore}
          />
        )}
      </div>
      {message && (
        <p role="alert" className="text-sm text-red-700">
          {message}
        </p>
      )}
      <DialogFooter className="sm:items-center">
        <span className="mr-auto text-sm text-muted-foreground" role="status">
          Đã chọn {selected.size} dòng
        </span>
        <Button variant="outline" onClick={onCancel} disabled={saving}>
          {conflict ? "Đóng" : "Hủy"}
        </Button>
        <Button onClick={() => void save()} disabled={!canSave}>
          {saving ? "Đang lưu…" : "Lưu"}
        </Button>
      </DialogFooter>
    </>
  );
}
