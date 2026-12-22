"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { X } from "lucide-react";
import InfiniteRecordLoadStatus from "@/components/infinite-record-load-status/infinite-record-load-status";
import { WarehouseListDetailLayout } from "@/components/warehouse-list/warehouse-list-detail";
import {
  ReceiptFilterButton,
  type ReceiptFilters,
} from "@/features/warehouse-receipt-items/receipt-filters";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useInfiniteRecordList } from "@/hooks/use-infinite-record-list";
import useMobile from "@/hooks/use-mobile";
import useTablet from "@/hooks/use-tablet";
import { API_ROUTES } from "@/lib/api-routes";
import useSearchStore from "@/store/search.store";
import {
  groupLots,
  lotStatus,
  productionLotFilters,
  type ProductionLot,
} from "./lots";

const route = "/warehouse-dispatches";
function LotSkeleton({ more = false }: { more?: boolean }) {
  return (
    <div
      role="status"
      aria-label="Đang tải lô sản xuất"
      className="overflow-hidden"
    >
      {!more && (
        <div className="bg-gray-50 px-3 py-2">
          <Skeleton className="h-5 w-24" />
        </div>
      )}
      {Array.from({ length: more ? 2 : 10 }, (_, index) => (
        <div
          key={index}
          className="flex min-h-[100px] items-center justify-between gap-4 border-b border-gray-200 px-3 py-4"
        >
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4 max-w-64" />
            <Skeleton className="h-4 w-20" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function LotRow({
  lot,
  active,
  onSelect,
  href,
}: {
  lot: ProductionLot;
  active: boolean;
  onSelect: () => void;
  href: string;
}) {
  const status = lotStatus(lot.status);
  const sent = lot.pyclm?.isSent;
  const quantity = lot.planned_quatity;
  return (
    <Link
      href={href}
      scroll={false}
      prefetch={false}
      onClick={onSelect}
      aria-current={active ? "true" : undefined}
      className={`flex min-h-[100px] items-center gap-4 border-b border-gray-200 px-3 py-4 ${active ? "bg-blue-50 hover:bg-blue-100" : "hover:bg-gray-50"}`}
    >
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-words text-sm font-bold text-gray-900">
          {lot.item?.item_name ?? lot.item_code}
        </p>
        <p className="mt-1 truncate text-sm text-gray-600">
          {lot.lot_no}{" "}
          <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
            {lot.item_code.toUpperCase().startsWith("TP") ? "TP" : "BTP"}
          </span>
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-sm text-gray-700">
          {quantity != null && Number(quantity).toLocaleString("vi-VN")}{" "}
          {lot.unit ?? lot.item?.unit}
        </p>
        <p className={`mt-1 text-xs font-semibold ${status.color}`}>
          {status.label}
        </p>
        <span
          aria-label={sent ? "Đã gửi PYCLM" : "Chưa gửi PYCLM"}
          title={sent ? "Đã gửi PYCLM" : "Chưa gửi PYCLM"}
          role="img"
          className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${
            sent
              ? "bg-green-50 text-green-700 ring-green-200"
              : "bg-red-50 text-red-700 ring-red-200"
          }`}
        >
          <span className="size-2 rounded-full bg-current" />
          PYCLM
        </span>
      </div>
    </Link>
  );
}

function DispatchList() {
  const params = useSearchParams();
  const selected = params.get("lot");
  const mobile = useMobile();
  const tablet = useTablet();
  const [filters, setFilters] = useState<ReceiptFilters>({});
  const keyword = useSearchStore((state) => state.searchByPath[route] ?? "");
  const search = useDebouncedValue(keyword.trim());
  const {
    records,
    containerRef,
    sentinelRef,
    isLoading,
    isLoadingMore,
    error,
    hasMore,
    retry,
    loadMore,
    saveScrollPosition,
  } = useInfiniteRecordList<ProductionLot>({
    url: API_ROUTES.productionOrders.dispatchLots,
    filters: { ...filters, search: search || undefined },
    storageKey: "dispatchLotListScroll",
    observe: !mobile || !selected,
  });
  const groups = useMemo(() => groupLots(records), [records]);

  return (
    <WarehouseListDetailLayout
      isMobile={mobile}
      defaultDetailPercent={tablet ? 75 : 70}
      minListPercent={tablet ? 20 : 30}
      detail={
        selected ? (
          <section
            aria-label="Chi tiết phiếu xuất kho sản xuất"
            className="h-full bg-white p-2"
          >
            <Link
              href={route}
              scroll={false}
              aria-label="Đóng chi tiết"
              className="ml-auto flex size-9 items-center justify-center rounded-md hover:bg-gray-100"
            >
              <X className="size-5" />
            </Link>
          </section>
        ) : null
      }
      list={
        <div className="flex h-full min-h-0 flex-col bg-white p-2">
          <header className="flex items-center justify-between gap-2 border-b pb-2">
            <h1>Phiếu xuất kho sản xuất</h1>
            <ReceiptFilterButton
              title="Lọc lô sản xuất"
              groups={productionLotFilters}
              filters={filters}
              onApply={setFilters}
              disabled={false}
            />
          </header>
          <div ref={containerRef} className="min-h-0 flex-1 overflow-y-auto">
            {isLoading && <LotSkeleton />}
            {groups.map(([date, lots]) => (
              <section key={date} className="flex flex-col gap-2">
                <h2 className="border-b bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-900">
                  {date}
                </h2>
                {lots.map((lot) => (
                  <LotRow
                    key={lot.id}
                    lot={lot}
                    active={selected === String(lot.id)}
                    href={route + "?lot=" + encodeURIComponent(lot.id)}
                    onSelect={() =>
                      saveScrollPosition({ restoreOnNextFrame: true })
                    }
                  />
                ))}
              </section>
            ))}
            {!groups.length && !isLoading && !error && !hasMore && (
              <p className="p-4 text-center text-sm text-gray-500">
                {search || Object.keys(filters).length
                  ? "Không tìm thấy lô phù hợp."
                  : "Chưa có lô nào."}
              </p>
            )}
            {!isLoading && isLoadingMore && <LotSkeleton more />}
            <InfiniteRecordLoadStatus
              sentinelRef={sentinelRef}
              count={groups.length}
              error={error}
              loading={isLoadingMore}
              hasMore={hasMore}
              onRetry={retry}
              onLoadMore={loadMore}
            />
          </div>
        </div>
      }
    />
  );
}

export default function WarehouseDispatchesPage() {
  return (
    <Suspense
      fallback={
        <div className="h-full overflow-hidden rounded-lg bg-white p-2">
          <LotSkeleton />
        </div>
      }
    >
      <DispatchList />
    </Suspense>
  );
}
