"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { create } from "zustand";
import InfiniteRecordLoadStatus from "@/components/infinite-record-load-status/infinite-record-load-status";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ReceiptFilterButton,
  type FilterGroup,
  type ReceiptFilters,
} from "@/features/warehouse-receipt-items/receipt-filters";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useInfiniteRecordList } from "@/hooks/use-infinite-record-list";
import { API_ROUTES } from "@/lib/api-routes";
import {
  type VerificationRecordListRow,
  verificationDefectLabels,
} from "@/services/warehouse-verification-records.service";
import useSearchStore from "@/store/search.store";
import { formatVerificationDay } from "./verification-record-format";

const route = "/verification-records";
const filterGroups: FilterGroup[] = [
  { label: "Mã biên bản", keys: ["record_code"], type: "text", maxLength: 100 },
  {
    label: "Mã hàng",
    keys: ["item_code"],
    type: "text",
    placeholder: "Nhập chính xác mã hàng",
  },
  { label: "Tên hàng", keys: ["item_name"], type: "text" },
  { label: "Số lô", keys: ["lot_number"], type: "text" },
  { label: "Ngày xác minh", keys: ["from_date", "to_date"], type: "date" },
  {
    label: "Người lập phiếu",
    keys: ["created_by"],
    type: "text",
    placeholder: "Nhập tên hoặc tài khoản",
  },
  {
    label: "Loại sai lỗi",
    keys: ["defect_type"],
    type: "select",
    options: Object.entries(verificationDefectLabels),
  },
  {
    label: "Phê duyệt của thủ kho hoặc TP KHKV",
    keys: ["warehouse_approval_status"],
    type: "select",
    options: [
      ["signed", "Đã phê duyệt"],
      ["unsigned", "Chưa phê duyệt"],
    ],
  },
  {
    label: "Gửi email",
    keys: ["email_status"],
    type: "select",
    options: [
      ["sent", "Đã gửi"],
      ["not_sent", "Chưa gửi"],
    ],
  },
];

const useVerificationFilters = create<{
  filters: ReceiptFilters;
  setFilters: (filters: ReceiptFilters) => void;
}>((set) => ({ filters: {}, setFilters: (filters) => set({ filters }) }));

export default function VerificationRecords({
  selectedId,
}: {
  selectedId?: number;
}) {
  const search = useSearchStore((state) => state.searchByPath[route] ?? "");
  const query = useDebouncedValue(search.trim().slice(0, 200));
  const { filters, setFilters } = useVerificationFilters();
  const {
    records,
    error,
    isLoading,
    isLoadingMore,
    hasMore,
    containerRef,
    sentinelRef,
    loadMore,
    retry,
    saveScrollPosition,
  } = useInfiniteRecordList<VerificationRecordListRow>({
    url: API_ROUTES.warehouseVerificationRecords.base,
    filters: { ...filters, search: query || undefined },
    storageKey: "verificationRecordListScroll",
    revalidateOnMount: true,
  });
  const groups = new Map<string, VerificationRecordListRow[]>();
  for (const record of records) {
    const day = formatVerificationDay(record.created_at);
    const group = groups.get(day);
    if (group) group.push(record);
    else groups.set(day, [record]);
  }

  return (
    <section
      ref={containerRef}
      aria-label="Danh sách biên bản xác minh"
      className="flex h-full min-h-0 flex-col overflow-auto rounded-lg bg-white shadow-md"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-white p-2">
        <Link
          href={route}
          scroll={false}
          className="flex items-center gap-2 text-sm"
        >
          <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
          Biên bản xác minh
        </Link>
        <ReceiptFilterButton
          groups={filterGroups}
          title="Lọc biên bản xác minh"
          filters={filters}
          onApply={setFilters}
          disabled={false}
        />
      </header>

      <div className="flex flex-col gap-2 p-2 pt-0">
        {isLoading
          ? Array.from({ length: 10 }, (_, index) => (
              <div
                key={index}
                className="min-h-[100px] space-y-2 border-b px-3 py-4"
                aria-hidden="true"
              >
                <Skeleton className="h-4 w-32 max-w-full" />
                <Skeleton className="h-4 w-48 max-w-full" />
              </div>
            ))
          : Array.from(groups, ([day, entries]) => (
              <section key={day} aria-label={day}>
                <h2 className="border-b bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-900">
                  {day}
                </h2>
                {entries.map((record) => {
                  const receipt = record.warehouseReceiptItem;
                  const order = record.productionOrder;
                  const subject = receipt ?? order;
                  const lot = receipt?.lot_number ?? order?.lot_no;
                  const defectTypes = record.defect_types
                    ?.map((type) => verificationDefectLabels[type])
                    .join(" · ");
                  return (
                    <Link
                      key={record.id}
                      href={`${route}/${record.id}`}
                      scroll={false}
                      aria-current={selectedId === record.id ? "page" : undefined}
                      onClick={() =>
                        saveScrollPosition({ restoreOnNextFrame: true })
                      }
                      className="flex min-h-[100px] items-center gap-3 border-b border-gray-200 px-3 py-4 hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 aria-[current=page]:bg-blue-50 aria-[current=page]:hover:bg-blue-100"
                    >
                      <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                        {subject && (
                          <p className="text-sm font-bold text-gray-900">
                            {[subject.item_code, subject.item?.item_name]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                        {lot && (
                          <p className="text-sm font-bold text-gray-900">
                            Lô {lot}
                          </p>
                        )}
                        <p className="text-xs text-gray-600">
                          {defectTypes || "Chưa có phân loại lỗi"}
                        </p>
                      </div>
                      <div className="max-w-[40%] shrink-0 space-y-1 text-right text-xs text-gray-600 wrap-anywhere">
                        <p className="font-semibold text-gray-900">
                          {record.record_code}
                        </p>
                        <p>{record.createdBy.name || record.createdBy.username}</p>
                        <Badge
                          variant="outline"
                          className={
                            record.email_sent_at
                              ? "max-w-full whitespace-normal border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "max-w-full whitespace-normal border-gray-200 bg-gray-50 text-gray-700"
                          }
                        >
                          {record.email_sent_at ? "Đã gửi email" : "Chưa gửi email"}
                        </Badge>
                      </div>
                    </Link>
                  );
                })}
              </section>
            ))}
        {!isLoading && !records.length && !error && !hasMore && (
          <p className="p-4 text-center text-sm text-gray-500">
            {query || Object.keys(filters).length > 0
              ? "Không tìm thấy biên bản phù hợp."
              : "Chưa có biên bản xác minh."}
          </p>
        )}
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
    </section>
  );
}
