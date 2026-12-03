"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isAxiosError } from "axios";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { AiOutlineRight } from "react-icons/ai";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import InfiniteRecordLoadStatus from "@/components/infinite-record-load-status/infinite-record-load-status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useInfiniteRecordList } from "@/hooks/use-infinite-record-list";
import { useWarehouseReceiptAccess } from "@/hooks/use-warehouse-receipt-access";
import { useSkeletonRowCount } from "@/hooks/use-skeleton-row-count";
import { getSearchScopePath } from "@/lib/search-utils";
import useSearchStore from "@/store/search.store";
import useUserStore from "@/store/user.store";
import {
  COMBINED_SAMPLING_DRAFTS_URL,
  receiptSamplingDraftCacheKey,
  receiptSamplingDraftsService,
  type ReceiptSamplingDraft,
} from "@/services/warehouse-receipt-sampling-drafts.service";
import {
  formatExpiryDate,
  formatReceiptQuantity,
} from "@/features/warehouse-receipt-items/receipt-formatters";
import ReceiptSamplingSendButton from "@/features/warehouse-receipt-items/receipt-sampling-send-button";

const rawColumns = [
  "Mã hàng",
  "Tên hàng",
  "Số lượng",
  "Đơn vị tính",
  "Nhà cung cấp",
  "Số lô",
  "Hạn dùng",
  "Vị trí lấy mẫu",
  "Thao tác",
];

export default function SamplingRequestDraftsPage() {
  const access = useWarehouseReceiptAccess();
  const columns = rawColumns;
  const userId = useUserStore((state) => state.user?.id);
  const { mutate: mutateCache } = useSWRConfig();
  const [draftToDelete, setDraftToDelete] =
    useState<ReceiptSamplingDraft | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const scope = getSearchScopePath(usePathname());
  const keyword = useSearchStore((state) => state.searchByPath[scope] ?? "");
  const search = useDebouncedValue(keyword.trim());
  const skeletonRows = useSkeletonRowCount();
  const {
    records,
    total,
    error,
    isLoading,
    isLoadingMore,
    hasMore,
    containerRef,
    sentinelRef,
    loadMore,
    retry,
    mutate,
  } = useInfiniteRecordList<ReceiptSamplingDraft>({
    url: COMBINED_SAMPLING_DRAFTS_URL,
    filters: { search: search || undefined },
    storageKey: "receiptSamplingDraftListScroll",
    revalidateOnMount: true,
    enabled: Boolean(userId) && !access.loading && !access.error,
    cacheScope: access.cacheScope,
  });

  function selectDraft(draft: ReceiptSamplingDraft | null) {
    setDeleteError("");
    setDraftToDelete(draft);
  }

  async function deleteDraft() {
    if (!draftToDelete || !userId || deleting) return;
    const draft = draftToDelete;
    setDeleting(true);
    setDeleteError("");
    try {
      await receiptSamplingDraftsService.remove(draft.id);
      const sourceId =
        draft.request_type === "TP"
          ? draft.production_order_id
          : draft.warehouse_receipt_item_id;
      if (sourceId !== null) {
        void mutateCache(
          receiptSamplingDraftCacheKey(sourceId, userId, draft.request_type),
          null,
          { revalidate: false },
        ).catch(() => {});
      }
      selectDraft(null);
      toast.success("Đã xóa bản nháp PYCLM.");
      await mutate().catch(() => {});
    } catch (error) {
      const message = isAxiosError(error)
        ? error.response?.data?.message
        : undefined;
      setDeleteError(
        typeof message === "string" ? message : "Không thể xóa bản nháp PYCLM.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg bg-white shadow-md">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b p-3">
        <div className="flex items-center gap-2">
          <AiOutlineRight />
          <h1>Danh sách gửi PYCLM</h1>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          <ReceiptSamplingSendButton
            key={userId}
            disabled={
              !userId ||
              deleting ||
              isLoading ||
              Boolean(error) ||
              (!search && total === 0)
            }
            onSent={() => mutate()}
          />
        </div>
      </div>
      <div ref={containerRef} className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[1200px] text-[13px]">
          <TableHeader className="sticky top-0 z-10 bg-gray-50">
            <TableRow>
              {columns.map((column) => (
                <TableHead
                  key={column}
                  className="border-r px-3 font-bold text-gray-900 last:border-r-0"
                >
                  {column}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: skeletonRows }, (_, row) => (
                <TableRow key={row}>
                  {columns.map((column) => (
                    <TableCell key={column} className="px-3">
                      <Skeleton className="h-5 w-full min-w-16" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : records.length ? (
              records.map((draft) => (
                <TableRow key={draft.id}>
                  <TableCell className="border-r px-3">
                    {draft.request_type === "TP" ? (
                      draft.item_code
                    ) : draft.item_code ? (
                      <Link
                        href={`/items/${encodeURIComponent(draft.item_code)}`}
                        className="text-blue-600 hover:underline"
                      >
                        {draft.item_code}
                      </Link>
                    ) : (
                      ""
                    )}
                  </TableCell>
                  <TableCell className="max-w-80 whitespace-pre-wrap border-r px-3">
                    {draft.item_name}
                  </TableCell>
                  <TableCell className="border-r px-3 text-right">
                    {formatReceiptQuantity(draft.quantity)}
                  </TableCell>
                  <TableCell className="border-r px-3">{draft.unit}</TableCell>
                  <TableCell className="max-w-80 whitespace-pre-wrap border-r px-3">
                    {draft.request_type === "TP"
                      ? "Cty CP Dược Khoa"
                      : draft.supplier_name}
                  </TableCell>
                  <TableCell className="border-r px-3">
                    {draft.request_type === "TP" ? (
                      draft.lot_number
                    ) : (
                      <Link
                        href={`/home/${draft.warehouse_receipt_item_id}`}
                        className="text-blue-600 hover:underline"
                        aria-label={`Xem kiểm hàng nhập kho ${draft.lot_number ?? draft.warehouse_receipt_item_id}`}
                      >
                        {draft.lot_number ||
                          `#${draft.warehouse_receipt_item_id}`}
                      </Link>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap border-r px-3">
                    {formatExpiryDate(draft.expiry_date) ||
                      draft.expiry_date_text ||
                      ""}
                  </TableCell>
                  <TableCell className="max-w-80 whitespace-pre-wrap border-r px-3">
                    {draft.location}
                  </TableCell>
                  <TableCell className="w-px whitespace-nowrap px-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-red-700 hover:bg-red-50 hover:text-red-800"
                      disabled={deleting}
                      aria-label={`Xóa bản nháp PYCLM ${draft.item_code ?? ""} – lô ${draft.lot_number ?? "chưa có số lô"}`}
                      onClick={() => selectDraft(draft)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      Xóa
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            ) : !error ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center text-gray-500"
                >
                  {search
                    ? "Không tìm thấy bản nháp PYCLM phù hợp."
                    : "Chưa có bản nháp PYCLM nào."}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </table>
        <InfiniteRecordLoadStatus
          sentinelRef={sentinelRef}
          count={records.length}
          error={error}
          loading={isLoadingMore}
          hasMore={hasMore}
          onRetry={retry}
          onLoadMore={loadMore}
        />
      </div>
      <Dialog
        open={draftToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) selectDraft(null);
        }}
      >
        <DialogContent showCloseButton={!deleting}>
          <DialogHeader>
            <DialogTitle>Xóa bản nháp PYCLM?</DialogTitle>
            <DialogDescription>
              Bản nháp {draftToDelete?.item_name || draftToDelete?.item_code}
              {draftToDelete?.lot_number && ` (lô ${draftToDelete.lot_number})`} sẽ
              được xóa khỏi danh sách gửi.
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <p role="alert" className="text-sm text-red-700">
              {deleteError}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => selectDraft(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void deleteDraft()}
            >
              {deleting ? "Đang xóa…" : "Xác nhận xóa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
