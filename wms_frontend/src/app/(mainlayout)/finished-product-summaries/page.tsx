"use client";
import {
  ReceiptFilterButton,
  type ReceiptFilters,
} from "@/features/warehouse-receipt-items/receipt-filters";
import { summaryFilterGroups } from "@/features/warehouse-receipt-items/list-filter-groups";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useSkeletonRowCount } from "@/hooks/use-skeleton-row-count";

import { Button } from "@/components/ui/button";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FinishedProductSummaryDetail } from "@/features/finished-product-summary";
import { BatchSamplingDraftButton } from "@/features/warehouse-receipt-items/receipt-sampling-draft-form";
import useMobile from "@/hooks/use-mobile";
import { API_ROUTES } from "@/lib/api-routes";
import { getSearchScopePath } from "@/lib/search-utils";
import useSearchStore from "@/store/search.store";
import useUserStore from "@/store/user.store";
import userService from "@/services/user.service";
import useSWR from "swr";
import { SquareCheck, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useMemo, useState } from "react";
import { AiOutlineRight } from "react-icons/ai";
import InfiniteRecordLoadStatus from "@/components/infinite-record-load-status/infinite-record-load-status";
import { useInfiniteRecordList } from "@/hooks/use-infinite-record-list";

type FinishedProductSummaryUser = {
  id?: string | number;
  username?: string | null;
  name?: string | null;
  email?: string | null;
  department?: string | null;
  position?: string | null;
};

type FinishedProductSummaryOrder = {
  id?: string | number | null;
  item_code?: string | null;
  production_order_code?: string | null;
  status?: string | null;
  type?: string | null;
  planned_quatity?: string | number | null;
  planned_quantity?: string | number | null;
  unit?: string | null;
  lot_no?: string | null;
  date_manufacture?: string | null;
  expire_date?: string | null;
  pyclm?: {
    isSent?: boolean | null;
    status?: string | null;
    googleDocUrl?: string | null;
    sentAt?: string | null;
    location?: string | null;
    sender?: FinishedProductSummaryUser | null;
  } | null;
  item?: {
    item_code?: string | null;
    item_name?: string | null;
    unit?: string | null;
  } | null;
};

type FinishedProductSummary = {
  id: string | number;
  production_order_id?: string | number | null;
  package_count?: string | number | null;
  boxes_per_package?: string | number | null;
  loose_box_count?: string | number | null;
  total_quantity?: string | number | null;
  created_at?: string | null;
  updated_at?: string | null;
  warehouse_confirmed_at?: string | null;
  sap_production_receipt_number?: number | null;
  warehouseConfirmedBy?: FinishedProductSummaryUser | null;
  productionOrder?: FinishedProductSummaryOrder | null;
  production_order?: FinishedProductSummaryOrder | null;
  createdBy?: FinishedProductSummaryUser | null;
  created_by?: FinishedProductSummaryUser | null;
};

const formatNumber = (value: string | number | null | undefined) => {
  if (value === null || value === undefined || value === "") {
    return "";
  }

  const numberValue = Number(value);

  return Number.isNaN(numberValue)
    ? String(value)
    : numberValue.toLocaleString("vi-VN");
};

const formatDate = (value: string | null | undefined) => {
  if (!value) return "";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("vi-VN");
};

const toNumber = (value: string | number | null | undefined) => {
  const numberValue = Number(value ?? 0);
  return Number.isNaN(numberValue) ? 0 : numberValue;
};

const getTotalQuantity = (summary: FinishedProductSummary) =>
  summary.total_quantity ??
  toNumber(summary.package_count) * toNumber(summary.boxes_per_package) +
    toNumber(summary.loose_box_count);

const getProductionOrder = (summary: FinishedProductSummary) =>
  summary.productionOrder ?? summary.production_order ?? null;

const getCreatedBy = (summary: FinishedProductSummary) =>
  summary.createdBy ?? summary.created_by ?? null;

const getUserLabel = (user: FinishedProductSummaryUser | null | undefined) =>
  user?.name ?? user?.username ?? user?.email ?? "";

const isPyclmSent = (pyclm: FinishedProductSummaryOrder["pyclm"]) => {
  if (pyclm?.isSent !== null && pyclm?.isSent !== undefined) {
    return pyclm.isSent;
  }

  const status = pyclm?.status?.trim().toLowerCase();

  return ["sent", "done", "completed"].includes(status ?? "");
};

const SUMMARY_COLUMN_COUNT = 14;

function SummaryStatus({ done, label }: { done: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span
        aria-hidden="true"
        className={`size-3 shrink-0 rounded-full ${
          done ? "bg-green-600" : "bg-red-600"
        }`}
      />
      <span>{label}</span>
    </span>
  );
}

function FinishedProductSummariesSkeleton({
  isSelecting,
}: {
  isSelecting: boolean;
}) {
  const skeletonRows = useSkeletonRowCount();
  return (
    <>
      {Array.from({ length: skeletonRows }).map((_, rowIndex) => (
        <TableRow key={rowIndex}>
          {isSelecting && (
            <TableCell className="border-r px-2">
              <Skeleton className="mx-auto size-4" />
            </TableCell>
          )}
          {Array.from({ length: SUMMARY_COLUMN_COUNT }).map((__, cellIndex) => (
            <TableCell key={cellIndex} className="border-r">
              <Skeleton className="h-4 w-full min-w-16" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

const getDateGroupKey = (value: string | null | undefined) => {
  if (!value) return "unknown";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const groupSummariesByCreatedDate = (summaries: FinishedProductSummary[]) => {
  const groups: {
    key: string;
    label: string;
    summaries: FinishedProductSummary[];
  }[] = [];
  const groupMap = new Map<string, (typeof groups)[number]>();

  summaries.forEach((summary) => {
    const key = getDateGroupKey(summary.created_at);
    const existingGroup = groupMap.get(key);

    if (existingGroup) {
      existingGroup.summaries.push(summary);
      return;
    }

    const group = {
      key,
      label: summary.created_at
        ? formatDate(summary.created_at)
        : "Không rõ ngày tạo",
      summaries: [summary],
    };

    groups.push(group);
    groupMap.set(key, group);
  });

  return groups;
};

function EmptyDetailState() {
  return (
    <div className="flex h-full min-h-[320px] items-center justify-center rounded border border-dashed bg-white p-8 text-center text-sm text-gray-500">
      Chọn một tổng kết thành phẩm trong bảng để xem chi tiết.
    </div>
  );
}

export default function FinishedProductSummariesPage() {
  const pathname = usePathname();
  const isMobile = useMobile();
  const [filters, setFilters] = useState<ReceiptFilters>({});
  const [selectedSummaryId, setSelectedSummaryId] = useState<
    string | number | null
  >(null);
  const [selectedRows, setSelectedRows] = useState<Map<string, number> | null>(
    null,
  );
  const [detailSapReceipts, setDetailSapReceipts] = useState<
    Partial<Record<string, number | null>>
  >({});
  const handleSapReceiptChange = useCallback(
    (summaryId: string | number, documentNumber: number | null) => {
      setDetailSapReceipts((current) =>
        current[summaryId] === documentNumber
          ? current
          : { ...current, [summaryId]: documentNumber },
      );
    },
    [],
  );
  const isSelecting = selectedRows !== null;
  const columnCount = SUMMARY_COLUMN_COUNT + Number(isSelecting);
  const userId = useUserStore((state) => state.user?.id);
  const { data: permissions, error: permissionsError } = useSWR(
    isSelecting && userId ? [API_ROUTES.users.myPermissions, userId] : null,
    () => userService.fetchMyPermissions(),
  );
  const canDraft =
    !permissionsError &&
    permissions?.permissionKeys.includes(
      "production-orders.sampling-requests.send",
    );
  const searchScopePath = getSearchScopePath(pathname);
  const searchKeyword = useSearchStore(
    (state) => state.searchByPath[searchScopePath] ?? "",
  );
  const isSearching =
    searchKeyword.trim().length > 0 || Object.keys(filters).length > 0;
  const serverSearch = useDebouncedValue(searchKeyword.trim());
  const {
    records: summaries,
    error,
    isLoading,
    isLoadingMore,
    hasMore,
    containerRef,
    sentinelRef,
    loadMore,
    retry,
  } = useInfiniteRecordList<FinishedProductSummary>({
    url: API_ROUTES.productionOrders.finishedProductSummaries,
    filters: { ...filters, search: serverSearch || undefined },
    observe: !isMobile || selectedSummaryId === null,
    storageKey: "finishedProductSummaryListScroll",
  });
  const filteredSummaries = summaries;
  const groupedSummaries = useMemo(
    () => groupSummariesByCreatedDate(filteredSummaries),
    [filteredSummaries],
  );
  const selectedSummary = useMemo(
    () =>
      summaries.find(
        (summary) =>
          selectedSummaryId !== null &&
          String(summary.id) === String(selectedSummaryId),
      ),
    [selectedSummaryId, summaries],
  );
  const selectedProductionOrder = selectedSummary
    ? getProductionOrder(selectedSummary)
    : null;
  const selectedSummaryTitle = selectedSummary
    ? [
        selectedProductionOrder?.item?.item_name,
        selectedProductionOrder?.lot_no,
      ]
        .filter(Boolean)
        .join(" - ") || `#${selectedSummary.id}`
    : selectedSummaryId
      ? `#${selectedSummaryId}`
      : "";
  const selectedSummaryExists = filteredSummaries.some(
    (summary) =>
      selectedSummaryId !== null &&
      String(summary.id) === String(selectedSummaryId),
  );
  const shouldShowMobileDetail = isMobile && selectedSummaryId !== null;

  function toggleRow(id: string, orderId: number) {
    setSelectedRows((current) => {
      if (current === null) return current;
      const next = new Map(current);
      if (!next.delete(id)) next.set(id, orderId);
      return next;
    });
  }

  const listPanel = (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg bg-white shadow-md">
      <div className="sticky top-0 z-20 w-full bg-white p-2">
        <div className="flex items-center justify-between border-b border-gray-200 pb-2">
          {isSelecting ? (
            <>
              <div className="flex items-center gap-2">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Thoát chế độ chọn nhiều"
                  onClick={() => setSelectedRows(null)}
                >
                  <X className="size-4" />
                </Button>
                <span role="status" className="text-sm">
                  Đã chọn {selectedRows.size} dòng
                </span>
              </div>
              {canDraft && (
                <BatchSamplingDraftButton
                  ids={Array.from(new Set(selectedRows.values()))}
                  requestType="TP"
                  disabled={Array.from(selectedRows.values()).some(
                    (id) => !Number.isSafeInteger(id) || id <= 0,
                  )}
                  onSaved={() => setSelectedRows(null)}
                />
              )}
            </>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-2 font-medium text-gray-900">
                <AiOutlineRight className="shrink-0" />
                <Link href="/finished-product-summaries">
                  Danh sách tổng kết thành phẩm
                </Link>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Chọn nhiều dòng"
                  title="Chọn nhiều dòng"
                  disabled={isLoading || summaries.length === 0}
                  onClick={() => {
                    setSelectedSummaryId(null);
                    setSelectedRows(new Map());
                  }}
                >
                  <SquareCheck className="size-5" />
                </Button>
                <ReceiptFilterButton
                  title="Lọc tổng kết thành phẩm"
                  groups={summaryFilterGroups}
                  filters={filters}
                  onApply={(next) => {
                    setFilters(next);
                    setSelectedRows(null);
                    setSelectedSummaryId(null);
                  }}
                  disabled={false}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <div
        ref={containerRef}
        className="min-h-0 flex-1 overflow-x-auto overflow-y-auto"
      >
        {error && summaries.length === 0 ? (
          <div className="m-4 rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            Không thể tải danh sách tổng kết thành phẩm.
          </div>
        ) : (
          <table className="w-full min-w-[1400px] caption-bottom border-t text-[13px]">
            <TableHeader className="sticky top-0 z-10 bg-white">
              <TableRow className="hover:bg-transparent">
                {isSelecting && (
                  <TableHead className="w-10 border-r px-2">
                    <span className="sr-only">Chọn dòng</span>
                  </TableHead>
                )}
                <TableHead className="w-24 border-r px-2 font-bold text-gray-900">
                  Mã sản phẩm
                </TableHead>
                <TableHead className="w-72 border-r px-3 font-bold text-gray-900">
                  Tên sản phẩm
                </TableHead>
                <TableHead className="border-r px-3 font-bold text-gray-900">
                  Số lô
                </TableHead>
                <TableHead className="border-r px-3 text-right font-bold text-gray-900">
                  Cỡ lô
                </TableHead>
                <TableHead className="border-r px-3 text-center font-bold text-gray-900">
                  NSX
                </TableHead>
                <TableHead className="border-r px-3 text-center font-bold text-gray-900">
                  HSD
                </TableHead>
                <TableHead className="w-20 whitespace-normal border-r px-2 text-right font-bold text-gray-900">
                  Số kiện
                </TableHead>
                <TableHead className="w-24 whitespace-normal border-r px-2 text-right font-bold text-gray-900">
                  Số hộp/kiện
                </TableHead>
                <TableHead className="w-20 whitespace-normal border-r px-2 text-right font-bold text-gray-900">
                  Số hộp lẻ
                </TableHead>
                <TableHead className="w-24 whitespace-normal border-r px-2 text-right font-bold text-gray-900">
                  Tổng số lượng
                </TableHead>
                <TableHead className="border-r px-3 font-bold text-gray-900">
                  Gửi PYCLM
                </TableHead>
                <TableHead className="w-28 border-r px-3 font-bold text-gray-900">
                  Nhập SAP
                </TableHead>
                <TableHead className="border-r px-3 font-bold text-gray-900">
                  NV Kho Xác Nhận
                </TableHead>
                <TableHead className="border-r px-3 font-bold text-gray-900">
                  Người tạo
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <FinishedProductSummariesSkeleton isSelecting={isSelecting} />
              ) : groupedSummaries.length > 0 ? (
                groupedSummaries.map((group) => (
                  <Fragment key={group.key}>
                    <TableRow className="bg-gray-50 hover:bg-gray-50">
                      <TableCell
                        colSpan={columnCount}
                        className="border-r px-3 font-semibold text-gray-900"
                      >
                        {group.label}
                      </TableCell>
                    </TableRow>
                    {group.summaries.map((summary) => {
                      const productionOrder = getProductionOrder(summary);
                      const createdBy = getCreatedBy(summary);
                      const sentPyclm = isPyclmSent(productionOrder?.pyclm);
                      const rowId = String(summary.id);
                      const listSapReceipt =
                        summary.sap_production_receipt_number;
                      const detailSapReceipt = detailSapReceipts[rowId];
                      const enteredSap =
                        detailSapReceipt != null || listSapReceipt != null;
                      const hasSapStatus =
                        detailSapReceipt !== undefined ||
                        listSapReceipt !== undefined;
                      const orderId = Number(
                        productionOrder?.id ?? summary.production_order_id,
                      );
                      const isSelected = isSelecting
                        ? selectedRows.has(rowId)
                        : selectedSummaryId !== null &&
                          rowId === String(selectedSummaryId);

                      return (
                        <TableRow
                          key={summary.id}
                          tabIndex={isSelecting ? undefined : 0}
                          aria-selected={isSelected}
                          data-state={isSelected ? "selected" : undefined}
                          className={`cursor-pointer ${
                            isSelected
                              ? "bg-blue-50 hover:bg-blue-100"
                              : "hover:bg-gray-50"
                          }`}
                          onClick={() => {
                            if (isSelecting) toggleRow(rowId, orderId);
                            else setSelectedSummaryId(summary.id);
                          }}
                          onKeyDown={(event) => {
                            if (isSelecting) return;
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setSelectedSummaryId(summary.id);
                            }
                          }}
                        >
                          {isSelecting && (
                            <TableCell className="border-r px-2 text-center">
                              <input
                                type="checkbox"
                                aria-label={`Chọn tổng kết thành phẩm #${rowId}`}
                                checked={isSelected}
                                onClick={(event) => event.stopPropagation()}
                                onChange={() => toggleRow(rowId, orderId)}
                                className="size-4 cursor-pointer align-middle accent-blue-600"
                              />
                            </TableCell>
                          )}
                          <TableCell className="border-r px-2">
                            {productionOrder?.item_code ??
                              productionOrder?.item?.item_code}
                          </TableCell>
                          <TableCell className="max-w-72 whitespace-normal break-words border-r px-3">
                            {productionOrder?.item?.item_name}
                          </TableCell>
                          <TableCell className="border-r px-3">
                            {productionOrder?.lot_no}
                          </TableCell>
                          <TableCell className="border-r px-3 text-right">
                            {[
                              formatNumber(
                                productionOrder?.planned_quatity ??
                                  productionOrder?.planned_quantity,
                              ),
                              productionOrder?.unit ??
                                productionOrder?.item?.unit,
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          </TableCell>
                          <TableCell className="border-r px-3 text-center">
                            {formatDate(productionOrder?.date_manufacture)}
                          </TableCell>
                          <TableCell className="border-r px-3 text-center">
                            {formatDate(productionOrder?.expire_date)}
                          </TableCell>
                          <TableCell className="border-r px-2 text-right">
                            {formatNumber(summary.package_count)}
                          </TableCell>
                          <TableCell className="border-r px-2 text-right">
                            {formatNumber(summary.boxes_per_package)}
                          </TableCell>
                          <TableCell className="border-r px-2 text-right">
                            {formatNumber(summary.loose_box_count)}
                          </TableCell>
                          <TableCell className="border-r px-2 text-right font-semibold">
                            {formatNumber(getTotalQuantity(summary))}
                          </TableCell>
                          <TableCell className="border-r px-3">
                            <SummaryStatus
                              done={sentPyclm}
                              label={sentPyclm ? "Đã gửi" : "Chưa gửi"}
                            />
                          </TableCell>
                          <TableCell className="border-r px-3">
                            {hasSapStatus ? (
                              <SummaryStatus
                                done={enteredSap}
                                label={enteredSap ? "Đã nhập" : "Chưa nhập"}
                              />
                            ) : (
                              <span className="whitespace-nowrap text-gray-500">
                                Chưa rõ
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="border-r px-3">
                            {summary.warehouse_confirmed_at
                              ? summary.warehouseConfirmedBy?.name ||
                                summary.warehouseConfirmedBy?.username ||
                                ""
                              : ""}
                          </TableCell>
                          <TableCell className="border-r px-3">
                            {getUserLabel(createdBy)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </Fragment>
                ))
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={columnCount}
                    className="h-32 text-center text-sm text-gray-500"
                  >
                    {isSearching
                      ? "Không tìm thấy tổng kết thành phẩm phù hợp."
                      : "Chưa có tổng kết thành phẩm nào."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </table>
        )}
        <InfiniteRecordLoadStatus
          sentinelRef={sentinelRef}
          count={summaries.length}
          error={error}
          loading={isLoadingMore}
          hasMore={hasMore}
          onRetry={retry}
          onLoadMore={loadMore}
        />
      </div>
    </div>
  );

  const detailPanel = selectedSummaryId ? (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white">
      <div className="sticky top-0 z-20 w-full bg-white p-2">
        <div className="flex w-full justify-between border-b border-gray-200 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              className="shrink-0"
              href="/finished-product-summaries"
              onClick={() => setSelectedSummaryId(null)}
            >
              Tổng kết thành phẩm
            </Link>
            <AiOutlineRight className="shrink-0" />
            <p className="truncate">{selectedSummaryTitle}</p>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 shrink-0"
            onClick={() => setSelectedSummaryId(null)}
            aria-label="Thoát detail"
          >
            <X className="size-5" />
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-2 md:p-4">
        <FinishedProductSummaryDetail
          id={selectedSummaryId}
          onClose={() => setSelectedSummaryId(null)}
          onSapReceiptChange={handleSapReceiptChange}
          showCloseButton={false}
        />
      </div>
    </div>
  ) : (
    <EmptyDetailState />
  );

  if (shouldShowMobileDetail) {
    return <div className="h-full overflow-auto">{detailPanel}</div>;
  }

  return (
    <div className="h-full overflow-hidden rounded-lg bg-white shadow-md">
      <ResizablePanelGroup>
        <ResizablePanel
          defaultSize={selectedSummaryExists ? 55 : 100}
          minSize={35}
          className="min-h-0 min-w-0 overflow-hidden"
        >
          {listPanel}
        </ResizablePanel>

        {selectedSummaryId ? (
          <>
            <ResizableHandle />
            <ResizablePanel
              defaultSize={45}
              minSize={30}
              className="min-h-0 min-w-0 overflow-auto bg-blue-50"
            >
              {detailPanel}
            </ResizablePanel>
          </>
        ) : null}
      </ResizablePanelGroup>
    </div>
  );
}
