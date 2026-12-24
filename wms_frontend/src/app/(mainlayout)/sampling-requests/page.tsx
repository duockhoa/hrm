"use client";

import { ExternalLink } from "lucide-react";
import InfiniteRecordLoadStatus from "@/components/infinite-record-load-status/infinite-record-load-status";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";
import {
  WarehouseListColumns,
  WarehouseListHeader,
  WarehouseListTable,
  WarehouseListTitle,
} from "@/components/warehouse-list/warehouse-list";
import { formatReceiptQuantity } from "@/features/warehouse-receipt-items/receipt-formatters";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useInfiniteRecordList } from "@/hooks/use-infinite-record-list";
import { useSkeletonRowCount } from "@/hooks/use-skeleton-row-count";
import { useWarehouseReceiptAccess } from "@/hooks/use-warehouse-receipt-access";
import useSearchStore from "@/store/search.store";

const url = "/sampling-requests";
const columns = [
  "Thời gian gửi",
  "Người gửi",
  "Loại",
  "Mã hàng",
  "Tên hàng",
  "Số lượng",
  "Nhà sản xuất",
  "Số lô",
  "Hạn dùng",
  "Vị trí lấy mẫu",
  "Phiếu",
];

type SentRequest = {
  id: string;
  sentAt: string;
  requester: string;
  type: "NL" | "TP";
  documentUrl: string | null;
  materials: {
    materialCode: string;
    sampleName: string;
    quantity: string;
    supplier: string;
    lotNumber: string;
    expiryDate: string;
    samplingLocation: string;
  }[];
};

const sentTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  dateStyle: "short",
  timeStyle: "short",
});

function RequestRows({ request }: { request: SentRequest }) {
  const finished = request.type === "TP";
  return request.materials.map((item, index) => {
    const [quantity, ...unit] = item.quantity.split(" ");
    return (
      <TableRow key={index} className="[&>td]:border-r [&>td]:px-3 [&>td]:py-2">
        <TableCell>{sentTime.format(new Date(request.sentAt))}</TableCell>
        <TableCell>{request.requester}</TableCell>
        <TableCell>
          <span
            className={`rounded px-2 py-1 text-xs font-medium ${finished ? "bg-emerald-50 text-emerald-800" : "bg-blue-50 text-blue-800"}`}
          >
            {finished ? "Thành phẩm" : "Nguyên liệu"}
          </span>
        </TableCell>
        <TableCell className="font-medium">{item.materialCode}</TableCell>
        <TableCell className="min-w-48 max-w-80 whitespace-normal">
          {item.sampleName}
        </TableCell>
        <TableCell className="text-right tabular-nums">
          {formatReceiptQuantity(quantity)} {unit.join(" ")}
        </TableCell>
        <TableCell className="min-w-36 max-w-64 whitespace-normal">
          {item.supplier || "—"}
        </TableCell>
        <TableCell>{item.lotNumber}</TableCell>
        <TableCell>{item.expiryDate || "—"}</TableCell>
        <TableCell className="max-w-60 whitespace-normal">
          {item.samplingLocation}
        </TableCell>

        <TableCell>
          {request.documentUrl?.startsWith("https://") ? (
            <a
              href={request.documentUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Mở PYCLM ${item.materialCode}, lô ${item.lotNumber}`}
              className="inline-flex items-center gap-1 text-blue-700 hover:underline"
            >
              Mở phiếu <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          ) : (
            "—"
          )}
        </TableCell>
      </TableRow>
    );
  });
}

export default function SamplingRequestsPage() {
  const access = useWarehouseReceiptAccess();
  const keys = access.permissions?.permissionKeys ?? [];
  const products =
    keys.includes("production-orders.read") ||
    keys.includes("production-orders.sampling-requests.send");
  const allowed = access.canRead || products;
  const keyword = useSearchStore((state) => state.searchByPath[url] ?? "");
  const search = useDebouncedValue(keyword.trim());
  const skeletonRows = useSkeletonRowCount(40);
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
  } = useInfiniteRecordList<SentRequest>({
    url,
    filters: { search: search || undefined },
    pageSize: 30,
    storageKey: "sentSamplingRequestsScroll",
    cacheScope: `${access.cacheScope}:${products}`,
    revalidateOnMount: true,
    enabled: !access.loading && !access.error && allowed,
  });
  const loading = access.loading || isLoading;
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg bg-white shadow-md">
      <WarehouseListHeader>
        <WarehouseListTitle href={url}>PYCLM đã gửi</WarehouseListTitle>
      </WarehouseListHeader>
      <div ref={containerRef} className="min-h-0 flex-1 overflow-auto">
        <WarehouseListTable
          aria-label="Danh sách PYCLM đã gửi"
          aria-busy={loading}
        >
          <WarehouseListColumns columns={columns} />
          <TableBody>
            {loading
              ? Array.from({ length: skeletonRows }, (_, i) => (
                  <TableRow key={i} aria-hidden="true">
                    {columns.map((column) => (
                      <TableCell key={column} className="px-3">
                        <Skeleton className="h-5 min-w-12" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : !access.error && allowed && records.length
                ? records.map((request) => (
                    <RequestRows key={request.id} request={request} />
                  ))
                : !error && (
                    <TableRow>
                      <TableCell
                        colSpan={columns.length}
                        className="h-32 text-center text-gray-500"
                      >
                        {access.error
                          ? "Không thể tải quyền truy cập."
                          : !allowed
                            ? "Bạn không có quyền xem PYCLM đã gửi."
                            : search
                              ? "Không tìm thấy PYCLM phù hợp."
                              : "Chưa có PYCLM nào được gửi."}
                      </TableCell>
                    </TableRow>
                  )}
          </TableBody>
        </WarehouseListTable>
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
    </div>
  );
}
