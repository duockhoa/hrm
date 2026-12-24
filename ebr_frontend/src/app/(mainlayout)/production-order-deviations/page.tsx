"use client";
import {
  ListFilterButton,
  type ListFilters,
} from "@/components/list-filter-button";
import { deviationFilters } from "@/lib/basic-list-filters";
import { useState as useFilterState } from "react";

import { useInfiniteRecordList } from "@/hooks/use-infinite-record-list";
import InfiniteRecordLoadStatus from "@/components/infinite-record-load-status/infinite-record-load-status";

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DeviationVisibility } from "@/features/production-order-deviations/components/deviation-visibility";
import { useTableSkeletonRowCount } from "@/hooks/use-table-skeleton-row-count";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ProductionOrderDeviationDetail } from "@/features/production-order-deviations";
import useMobile from "@/hooks/use-mobile";
import { API_ROUTES } from "@/lib/api-routes";
import { getSearchScopePath } from "@/lib/search-utils";
import useSearchStore from "@/store/search.store";
import { X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useMemo, useState } from "react";
import { AiOutlineRight } from "react-icons/ai";

type DeviationUser = {
  name?: string | null;
  username?: string | null;
  email?: string | null;
};

type DeviationProductionOrder = {
  id?: string | number | null;
  production_order_code?: string | null;
  lot_no?: string | null;
  item_code?: string | null;
  description?: string | null;
  item?: {
    item_name?: string | null;
  } | null;
};

type ProductionOrderDeviation = {
  id: string | number;
  production_order_id?: string | number | null;
  is_private?: boolean;
  deviation_content?: string | null;
  handling_plan?: string | null;
  handling_result?: string | null;
  cause?: string | null;
  cause_classification?: string | null;
  affected_quantity?: string | number | null;
  affected_quantity_unit?: string | null;
  handled_quantity?: string | number | null;
  handled_quantity_unit?: string | null;
  destroyed_quantity?: string | number | null;
  destroyed_quantity_unit?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  reporter?: DeviationUser | null;
  approver?: DeviationUser | null;
  productionOrder?: DeviationProductionOrder | null;
  production_order?: DeviationProductionOrder | null;
};

const formatText = (value: string | number | null | undefined) => {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value);
};

const formatQuantityWithUnit = (
  quantity: string | number | null | undefined,
  unit: string | null | undefined,
) => [formatText(quantity), unit].filter(Boolean).join(" ");

const getUserLabel = (user: DeviationUser | null | undefined) =>
  user?.name ?? user?.username ?? user?.email ?? "";

const getProductionOrder = (deviation: ProductionOrderDeviation) =>
  deviation.productionOrder ?? deviation.production_order ?? null;

const getLotLabel = (deviation: ProductionOrderDeviation) => {
  const productionOrder = getProductionOrder(deviation);

  return productionOrder?.lot_no ?? "";
};

const getProductLabel = (deviation: ProductionOrderDeviation) => {
  const productionOrder = getProductionOrder(deviation);

  return (
    productionOrder?.item?.item_name ??
    productionOrder?.description ??
    productionOrder?.item_code ??
    ""
  );
};

const getDeviationDetailTitle = (
  deviation: ProductionOrderDeviation | null | undefined,
) => {
  if (!deviation) {
    return "";
  }

  const productLabel = getProductLabel(deviation);
  const lotLabel = getLotLabel(deviation);

  return [productLabel, lotLabel].filter(Boolean).join(" - ");
};

const formatDateGroup = (value: string | null | undefined) => {
  if (!value) {
    return "Không rõ ngày tạo";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleDateString("vi-VN");
};

const getDateGroupKey = (value: string | null | undefined) => {
  if (!value) {
    return "unknown";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const groupDeviationsByCreatedDate = (
  deviations: ProductionOrderDeviation[],
) => {
  const groups: {
    key: string;
    label: string;
    deviations: ProductionOrderDeviation[];
  }[] = [];
  const groupMap = new Map<string, (typeof groups)[number]>();

  deviations.forEach((deviation) => {
    const createdAt = deviation.created_at;
    const key = getDateGroupKey(createdAt);
    const existingGroup = groupMap.get(key);

    if (existingGroup) {
      existingGroup.deviations.push(deviation);
      return;
    }

    const group = {
      key,
      label: formatDateGroup(createdAt),
      deviations: [deviation],
    };

    groups.push(group);
    groupMap.set(key, group);
  });

  return groups;
};

function DeviationsTableSkeleton() {
  const rowCount = useTableSkeletonRowCount();
  return (
    <>
      {Array.from({ length: rowCount }).map((_, rowIndex) => (
        <TableRow key={rowIndex}>
          {Array.from({ length: 9 }).map((__, cellIndex) => (
            <TableCell key={cellIndex} className="border-r">
              <Skeleton className="h-4 w-full min-w-16" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

function EmptyDetailState() {
  return (
    <div className="flex h-full min-h-[320px] items-center justify-center rounded border border-dashed bg-white p-8 text-center text-sm text-gray-500">
      Chọn một sai lệch trong bảng để xem chi tiết.
    </div>
  );
}

export default function ProductionOrderDeviationsPage() {
  const [filters, setFilters] = useFilterState<ListFilters>({});
  const pathname = usePathname();
  const isMobile = useMobile();
  const [selectedDeviationId, setSelectedDeviationId] = useState<
    string | number | null
  >(null);
  const [detailHeaderActionsElement, setDetailHeaderActionsElement] =
    useState<HTMLDivElement | null>(null);
  const searchScopePath = getSearchScopePath(pathname);
  const searchKeyword = useSearchStore(
    (state) => state.searchByPath[searchScopePath] ?? "",
  ).trim();
  const isSearching =
    searchKeyword.trim().length > 0 || Object.keys(filters).length > 0;

  const {
    records: deviations,
    error,
    isLoading,
    isLoadingMore,
    hasMore,
    containerRef,
    sentinelRef,
    loadMore,
    retry,
    saveScrollPosition,
  } = useInfiniteRecordList<ProductionOrderDeviation>({
    url: API_ROUTES.productionOrderDeviations.base,
    filters: { ...filters, search: searchKeyword || undefined },
    storageKey: "deviationListScroll",
  });
  const filteredDeviations = deviations;
  const groupedDeviations = useMemo(
    () => groupDeviationsByCreatedDate(filteredDeviations),
    [filteredDeviations],
  );
  const selectedDeviation = useMemo(
    () =>
      (deviations ?? []).find(
        (deviation) =>
          selectedDeviationId !== null &&
          deviation.id !== null &&
          deviation.id !== undefined &&
          String(deviation.id) === String(selectedDeviationId),
      ),
    [deviations, selectedDeviationId],
  );
  const selectedDeviationTitle =
    getDeviationDetailTitle(selectedDeviation) ||
    (selectedDeviationId ? `#${selectedDeviationId}` : "");

  const selectedDeviationExists = filteredDeviations.some(
    (deviation) =>
      selectedDeviationId !== null &&
      deviation.id !== null &&
      deviation.id !== undefined &&
      String(deviation.id) === String(selectedDeviationId),
  );
  const shouldShowMobileDetail = isMobile && selectedDeviationId !== null;

  const listPanel = (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg bg-white shadow-md">
      <div className="sticky top-0 z-20 w-full pr-12 bg-white p-2">
        <div className="absolute right-2 top-2">
          <ListFilterButton
            groups={deviationFilters}
            filters={filters}
            onApply={setFilters}
            disabled={false}
            title="Lọc dữ liệu"
          />
        </div>
        <div className="flex w-full justify-between border-b border-gray-200 pb-2">
          <div className="flex items-center gap-2">
            <AiOutlineRight />
            <Link href="/production-order-deviations">Sai lệch</Link>
          </div>
        </div>
      </div>

      <div
        ref={containerRef}
        className="min-h-0 flex-1 overflow-x-auto overflow-y-auto"
      >
        <table className="w-full min-w-[1200px] caption-bottom border-t text-[13px]">
          <TableHeader className="sticky top-0 z-10 bg-white">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-72 border-r px-3 font-bold text-gray-900">
                Sản phẩm
              </TableHead>
              <TableHead className="w-32 border-r px-3 font-bold text-gray-900">
                Số lô
              </TableHead>
              <TableHead className="w-36 border-r px-3 font-bold text-gray-900">
                Chế độ hiển thị
              </TableHead>
              <TableHead className="w-80 border-r px-3 font-bold text-gray-900">
                Nội dung sai lệch
              </TableHead>
              <TableHead className="w-48 border-r px-3 font-bold text-gray-900">
                Nguyên nhân
              </TableHead>
              <TableHead className="w-48 border-r px-3 font-bold text-gray-900">
                Phân loại nguyên nhân
              </TableHead>
              <TableHead className="w-40 border-r px-3 font-bold text-gray-900">
                SL ảnh hưởng
              </TableHead>
              <TableHead className="w-40 border-r px-3 font-bold text-gray-900">
                SL xử lý
              </TableHead>
              <TableHead className="w-40 px-3 font-bold text-gray-900">
                Người báo cáo
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <DeviationsTableSkeleton />
            ) : groupedDeviations.length > 0 ? (
              groupedDeviations.map((group) => (
                <Fragment key={group.key}>
                  <TableRow className="bg-gray-50 hover:bg-gray-50">
                    <TableCell
                      colSpan={9}
                      className="border-r px-3 font-semibold text-gray-900"
                    >
                      {group.label}
                    </TableCell>
                  </TableRow>
                  {group.deviations.map((deviation, index) => {
                    const deviationId = deviation.id;
                    const isSelectable =
                      deviationId !== null && deviationId !== undefined;
                    const isSelected =
                      selectedDeviationId !== null &&
                      deviationId !== null &&
                      deviationId !== undefined &&
                      String(selectedDeviationId) === String(deviationId);

                    return (
                      <TableRow
                        key={deviation.id ?? `${group.key}-${index}`}
                        tabIndex={isSelectable ? 0 : undefined}
                        aria-selected={isSelected}
                        data-state={isSelected ? "selected" : undefined}
                        className={`${isSelectable ? "cursor-pointer" : ""} ${
                          isSelected
                            ? "bg-blue-50 hover:bg-blue-100"
                            : "hover:bg-gray-50"
                        }`}
                        onClick={() => {
                          if (isSelectable) {
                            saveScrollPosition();
                            setSelectedDeviationId(deviationId);
                          }
                        }}
                        onKeyDown={(event) => {
                          if (!isSelectable) {
                            return;
                          }

                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            saveScrollPosition();
                            setSelectedDeviationId(deviationId);
                          }
                        }}
                      >
                        <TableCell className="max-w-72 whitespace-normal break-words border-r px-3">
                          {getProductLabel(deviation)}
                        </TableCell>
                        <TableCell className="border-r px-3">
                          {getLotLabel(deviation)}
                        </TableCell>
                        <TableCell className="border-r px-3">
                          <DeviationVisibility isPrivate={deviation.is_private} />
                        </TableCell>
                        <TableCell className="max-w-80 whitespace-normal break-words border-r px-3">
                          {deviation.deviation_content}
                        </TableCell>
                        <TableCell className="max-w-48 whitespace-normal break-words border-r px-3">
                          {deviation.cause}
                        </TableCell>
                        <TableCell className="max-w-48 whitespace-normal break-words border-r px-3">
                          {deviation.cause_classification}
                        </TableCell>
                        <TableCell className="border-r px-3">
                          {formatQuantityWithUnit(
                            deviation.affected_quantity,
                            deviation.affected_quantity_unit,
                          )}
                        </TableCell>
                        <TableCell className="border-r px-3">
                          {formatQuantityWithUnit(
                            deviation.handled_quantity,
                            deviation.handled_quantity_unit,
                          )}
                        </TableCell>
                        <TableCell className="px-3">
                          {getUserLabel(deviation.reporter)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </Fragment>
              ))
            ) : !error ? (
              <TableRow>
                <TableCell
                  colSpan={9}
                  className="h-32 text-center text-sm text-gray-500"
                >
                  {isSearching
                    ? "Không tìm thấy sai lệch phù hợp."
                    : "Chưa có sai lệch nào."}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </table>
        <InfiniteRecordLoadStatus
          sentinelRef={sentinelRef}
          count={deviations.length}
          error={error}
          loading={isLoadingMore}
          hasMore={hasMore}
          onRetry={retry}
          onLoadMore={loadMore}
        />
      </div>
    </div>
  );

  const detailPanel = selectedDeviationId ? (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white">
      <div className="sticky top-0 z-20 w-full bg-white p-2">
        <div className="flex w-full justify-between border-b border-gray-200 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              className="shrink-0"
              href="/production-order-deviations"
              onClick={() => setSelectedDeviationId(null)}
            >
              Sai lệch
            </Link>
            <AiOutlineRight className="shrink-0" />
            <p className="truncate">{selectedDeviationTitle}</p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div
              ref={setDetailHeaderActionsElement}
              className="flex items-center gap-2"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 shrink-0"
              onClick={() => setSelectedDeviationId(null)}
              aria-label="Thoát detail"
            >
              <X className="size-5" />
            </Button>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-2 md:p-4">
        <ProductionOrderDeviationDetail
          id={selectedDeviationId}
          onClose={() => setSelectedDeviationId(null)}
          showCloseButton={false}
          externalActionsContainer={detailHeaderActionsElement}
        />
      </div>
    </div>
  ) : (
    <EmptyDetailState />
  );

  return (
    <>
      {shouldShowMobileDetail ? (
        <div className="h-full overflow-auto">{detailPanel}</div>
      ) : null}
      <div
        className={`h-full overflow-hidden rounded-lg bg-white shadow-md${shouldShowMobileDetail ? " hidden" : ""}`}
      >
        <ResizablePanelGroup>
          <ResizablePanel
            defaultSize={selectedDeviationExists ? 55 : 100}
            minSize={35}
            className="min-h-0 min-w-0 overflow-hidden"
          >
            {listPanel}
          </ResizablePanel>

          {selectedDeviationId && !isMobile ? (
            <>
              <ResizableHandle />
              <ResizablePanel
                defaultSize={45}
                minSize={30}
                className="min-h-0 min-w-0 overflow-hidden bg-blue-50"
              >
                {detailPanel}
              </ResizablePanel>
            </>
          ) : null}
        </ResizablePanelGroup>
      </div>
    </>
  );
}
