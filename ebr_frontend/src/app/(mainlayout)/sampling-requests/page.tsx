"use client";

import { ExternalLink } from "lucide-react";
import { AiOutlineRight } from "react-icons/ai";
import InfiniteRecordLoadStatus from "@/components/infinite-record-load-status/infinite-record-load-status";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useInfiniteRecordList } from "@/hooks/use-infinite-record-list";
import { useTableSkeletonRowCount } from "@/hooks/use-table-skeleton-row-count";
import { API_ROUTES } from "@/lib/api-routes";
import useSearchStore from "@/store/search.store";

const columns = [
  "Thời gian gửi",
  "Người gửi",
  "Loại",
  "Mã hàng",
  "Tên hàng",
  "Số lượng",
  "Mã lệnh sản xuất",
  "Số lô",
  "Hạn dùng",
  "Vị trí lấy mẫu",
  "Phiếu",
];

type SentRequest = {
  id: number;
  sent_at: string;
  requester: string | null;
  itemCode: string;
  itemName: string | null;
  quantity: number;
  unit: string;
  orderCode: string | null;
  lotNumber: string;
  expiryDate: string;
  location: string | null;
  google_doc_url: string | null;
};

const sentTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  dateStyle: "short",
  timeStyle: "short",
});

function RequestRow({ request }: { request: SentRequest }) {
  const code = request.itemCode.trim().toUpperCase();
  const finished = code.startsWith("TP");
  const type = finished
    ? "Thành phẩm"
    : code.startsWith("BTP")
      ? "Bán thành phẩm"
      : code.startsWith("NL")
        ? "Nguyên liệu"
        : "Khác";
  return (
    <TableRow className="[&>td]:border-r [&>td]:px-3 [&>td]:py-2">
      <TableCell>{sentTime.format(new Date(request.sent_at))}</TableCell>
      <TableCell>{request.requester || "—"}</TableCell>
      <TableCell>
        <span
          className={`rounded px-2 py-1 text-xs font-medium ${finished ? "bg-emerald-50 text-emerald-800" : "bg-blue-50 text-blue-800"}`}
        >
          {type}
        </span>
      </TableCell>
      <TableCell className="font-medium">{request.itemCode}</TableCell>
      <TableCell className="min-w-48 max-w-80 whitespace-normal">
        {request.itemName || "—"}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {request.quantity.toLocaleString("vi-VN")} {request.unit}
      </TableCell>
      <TableCell>{request.orderCode || "—"}</TableCell>
      <TableCell>{request.lotNumber || "—"}</TableCell>
      <TableCell>
        {request.expiryDate.replace(/^(\d{2})(\d{2})(\d{2})$/, "$1/$2/$3") ||
          "—"}
      </TableCell>
      <TableCell className="max-w-60 whitespace-normal">
        {request.location || "—"}
      </TableCell>
      <TableCell>
        {request.google_doc_url?.startsWith("https://") ? (
          <a
            href={request.google_doc_url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Mở PYCLM ${request.itemCode}, lô ${request.lotNumber}`}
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
}

export default function SentSamplingRequestsPage() {
  const search = useSearchStore(
    (state) => state.searchByPath["/sampling-requests"] ?? "",
  ).trim();
  const skeletonRows = useTableSkeletonRowCount();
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
    url: API_ROUTES.productionOrders.sentSamplingRequests,
    filters: { search: search || undefined },
    pageSize: 30,
    storageKey: "sentSamplingRequestsScroll",
  });
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg bg-white shadow-md">
      <header className="shrink-0 bg-white p-2">
        <h1 className="flex items-center gap-2 border-b border-gray-200 pb-2">
          <AiOutlineRight aria-hidden="true" /> PYCLM đã gửi
        </h1>
      </header>
      <div ref={containerRef} className="min-h-0 flex-1 overflow-auto">
        <table
          aria-label="PYCLM đã gửi"
          aria-busy={isLoading}
          className="w-full border-t text-[13px]"
        >
          <TableHeader className="sticky top-0 z-10 bg-white">
            <TableRow className="hover:bg-transparent">
              {columns.map((column) => (
                <TableHead
                  key={column}
                  scope="col"
                  className="border-r px-3 font-bold text-gray-900"
                >
                  {column}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading
              ? Array.from({ length: skeletonRows }, (_, index) => (
                  <TableRow key={index} aria-hidden="true">
                    {columns.map((column) => (
                      <TableCell key={column} className="px-3">
                        <Skeleton className="h-5 min-w-12" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : records.length
                ? records.map((request) => (
                    <RequestRow key={request.id} request={request} />
                  ))
                : !error && (
                    <TableRow>
                      <TableCell
                        colSpan={columns.length}
                        className="h-32 text-center text-gray-500"
                      >
                        {search
                          ? "Không tìm thấy PYCLM phù hợp."
                          : "Chưa có PYCLM nào được gửi."}
                      </TableCell>
                    </TableRow>
                  )}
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
    </div>
  );
}
