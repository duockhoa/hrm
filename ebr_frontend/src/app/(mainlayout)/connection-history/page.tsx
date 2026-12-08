"use client";

import { useState } from "react";
import useSWR from "swr";
import { isAxiosError } from "axios";
import { Activity, RefreshCw, Clock3, Unplug } from "lucide-react";
import ConnectionHistoryExportDialog from "@/features/connection-history/connection-history-export-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { API_ROUTES } from "@/lib/api-routes";
import { userService } from "@/services/index.service";
import useSearchStore from "@/store/search.store";
import {
  type ConnectionSession,
  type ConnectionStatus,
} from "@/features/connection-history/connection-history.service";

import { useInfiniteConnectionHistory } from "@/features/connection-history/use-infinite-connection-history";
import InfiniteRecordLoadStatus from "@/components/infinite-record-load-status/infinite-record-load-status";
import { useTableSkeletonRowCount } from "@/hooks/use-table-skeleton-row-count";

const dateFormatter = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});
const formatDate = (value: string | null) =>
  value ? dateFormatter.format(new Date(value)) : "—";
const statusInfo = {
  connected: {
    label: "Đang kết nối",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  reconnecting: {
    label: "Chờ kết nối lại",
    className: "border-amber-200 bg-amber-50 text-amber-700",
  },
  ended: {
    label: "Đã kết thúc",
    className: "border-slate-200 bg-slate-100 text-slate-600",
  },
};
function duration(session: ConnectionSession) {
  const end =
    session.ended_at ??
    (session.status === "connected"
      ? null
      : (session.disconnected_at ?? session.last_seen_at));
  const seconds = Math.max(
    0,
    Math.floor(
      ((end ? new Date(end).getTime() : Date.now()) -
        new Date(session.connected_at).getTime()) /
        1000,
    ),
  );
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours
    ? `${hours} giờ ${minutes} phút`
    : minutes
      ? `${minutes} phút`
      : `${seconds} giây`;
}
function ConnectionHistoryTableSkeleton({ rows }: { rows: number }) {
  return Array.from({ length: rows }, (_, index) => (
    <TableRow key={index} aria-hidden="true" className="h-16">
      <TableCell className="pl-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-1 h-3 w-24" />
      </TableCell>
      {Array.from({ length: 3 }, (_, cellIndex) => (
        <TableCell key={cellIndex}>
          <Skeleton className="h-3 w-32" />
        </TableCell>
      ))}
      <TableCell>
        <Skeleton className="h-4 w-20" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-5 w-28 rounded-full" />
      </TableCell>
      <TableCell>
        <Skeleton className="mx-auto h-4 w-8" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-3 w-24" />
      </TableCell>
    </TableRow>
  ));
}

export default function ConnectionHistoryPage() {
  const keyword = useSearchStore(
    (state) => state.searchByPath["/connection-history"] ?? "",
  ).trim();
  const [status, setStatus] = useState<ConnectionStatus>();
  const [connectedFrom, setConnectedFrom] = useState("");
  const [connectedTo, setConnectedTo] = useState("");
  const invalidDateRange = Boolean(
    connectedFrom && connectedTo && connectedFrom > connectedTo,
  );
  const skeletonRows = useTableSkeletonRowCount();
  const {
    data: permissions,
    error: permissionsError,
    mutate: retryPermissions,
  } = useSWR(API_ROUTES.users.myPermissions, userService.fetchMyPermissions);
  const canRead = permissions?.permissionKeys.includes("users.list");
  const {
    records,
    summary,
    error,
    loading,
    loadingMore,
    hasMore,
    containerRef,
    sentinelRef,
    loadMore,
    retry,
    refresh,
    isValidating,
  } = useInfiniteConnectionHistory(
    Boolean(canRead) && !invalidDateRange,
    keyword,
    status,
    connectedFrom,
    connectedTo,
  );
  const showSkeleton = !permissions || loading;

  if (permissionsError)
    return (
      <div
        role="alert"
        className="rounded-lg bg-white p-6 text-sm text-red-600"
      >
        Không thể kiểm tra quyền xem lịch sử kết nối.
        <Button
          variant="outline"
          className="ml-3"
          onClick={() => void retryPermissions()}
        >
          Thử lại
        </Button>
      </div>
    );
  if (permissions && !canRead)
    return (
      <div
        role="alert"
        className="rounded-lg bg-white p-6 text-sm text-gray-600"
      >
        Bạn chưa có quyền xem lịch sử kết nối. Vui lòng liên hệ quản trị viên.
      </div>
    );

  return (
    <div
      className="flex h-full min-h-0 min-w-0 flex-col gap-3 overflow-hidden"
      aria-busy={showSkeleton}
    >
      {showSkeleton && (
        <span role="status" className="sr-only">
          Đang tải lịch sử kết nối...
        </span>
      )}
      <div className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
        {(
          [
            {
              key: "connected",
              title: "Đang kết nối",
              icon: Activity,
              color: "text-emerald-600 bg-emerald-50",
            },
            {
              key: "reconnecting",
              title: "Chờ kết nối lại",
              icon: Clock3,
              color: "text-amber-600 bg-amber-50",
            },
            {
              key: "ended",
              title: "Đã kết thúc",
              icon: Unplug,
              color: "text-slate-600 bg-slate-100",
            },
          ] as const
        ).map(({ key, title, icon: Icon, color }) => (
          <button
            key={key}
            type="button"
            aria-label={title}
            aria-pressed={status === key}
            disabled={!permissions}
            onClick={() => {
              setStatus((current) => (current === key ? undefined : key));
            }}
            className={`flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-lg border px-2 py-3 text-left shadow-sm transition-colors sm:px-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${
              status === key
                ? "border-blue-500 bg-blue-50 ring-2 ring-blue-100"
                : "border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50/50"
            }`}
          >
            <div>
              <span className="block text-sm text-gray-500">{title}</span>
              <div className="mt-1 text-2xl font-semibold text-gray-900">
                {showSkeleton && !summary ? (
                  <Skeleton className="h-8 w-16" />
                ) : summary ? (
                  summary[key].toLocaleString("vi-VN")
                ) : (
                  "—"
                )}
              </div>
            </div>
            <span
              className={`hidden shrink-0 rounded-lg p-3 sm:block ${color}`}
            >
              <Icon className="size-5" />
            </span>
          </button>
        ))}
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-b p-2 text-sm">
          <label className="flex items-center gap-2">
            Từ ngày
            <input
              type="date"
              value={connectedFrom}
              max={connectedTo || undefined}
              onChange={(event) => setConnectedFrom(event.target.value)}
              className="rounded-md border px-2 py-1"
            />
          </label>
          <label className="flex items-center gap-2">
            Đến ngày
            <input
              type="date"
              value={connectedTo}
              min={connectedFrom || undefined}
              onChange={(event) => setConnectedTo(event.target.value)}
              className="rounded-md border px-2 py-1"
            />
          </label>
          <Button
            variant="outline"
            size="sm"
            disabled={!canRead || isValidating || invalidDateRange}
            onClick={() => void refresh().catch(() => {})}
          >
            <RefreshCw /> Làm mới
          </Button>
          <ConnectionHistoryExportDialog
            connectedFrom={connectedFrom}
            connectedTo={connectedTo}
            keyword={keyword}
            disabled={!canRead}
          />
        </div>
        <div ref={containerRef} className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[1000px] table-fixed text-sm [&_th]:whitespace-normal [&_th]:break-words [&_td]:truncate [&_td>div]:truncate [&_[data-slot=skeleton]]:max-w-full">
            <colgroup>
              {[20, 13, 13, 13, 10, 14, 7, 10].map((width, index) => (
                <col key={index} style={{ width: `${width}%` }} />
              ))}
            </colgroup>
            <TableHeader className="sticky top-0 z-10 bg-gray-50">
              <TableRow>
                <TableHead className="pl-4">Phiên / Người dùng</TableHead>
                <TableHead>Mở EBR lúc</TableHead>
                <TableHead>Lần cuối kết nối</TableHead>
                <TableHead>Ngắt / Kết thúc lúc</TableHead>
                <TableHead>Thời lượng phiên</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Số lần kết nối</TableHead>
                <TableHead>Địa chỉ IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invalidDateRange ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    role="alert"
                    className="py-12 text-center text-red-600"
                  >
                    Từ ngày phải trước hoặc bằng đến ngày.
                  </TableCell>
                </TableRow>
              ) : showSkeleton ? (
                <ConnectionHistoryTableSkeleton
                  rows={Math.ceil(skeletonRows / 2)}
                />
              ) : error && !records.length ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="py-12 text-center text-red-600"
                    role="alert"
                  >
                    {isAxiosError(error) && error.response?.status === 403
                      ? "Bạn chưa có quyền xem lịch sử kết nối."
                      : "Không thể tải lịch sử kết nối. Vui lòng thử lại sau."}
                  </TableCell>
                </TableRow>
              ) : !records.length ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="py-12 text-center text-gray-500"
                  >
                    {keyword
                      ? "Không tìm thấy phiên kết nối phù hợp với từ khóa."
                      : status
                        ? "Chưa có phiên kết nối thuộc trạng thái này."
                        : "Chưa có lịch sử kết nối."}
                  </TableCell>
                </TableRow>
              ) : (
                records.map((session) => (
                  <TableRow key={session.id} className="h-16">
                    <TableCell className="pl-4">
                      <div
                        className="font-medium text-gray-900"
                        title={session.user.name || session.user.username}
                      >
                        {session.user.name || session.user.username}
                      </div>
                      <div className="mt-1 text-xs text-gray-500">
                        {session.user.department?.trim() || "Chưa có bộ phận"} ·{" "}
                        {session.user.username}
                      </div>
                    </TableCell>
                    <TableCell
                      className="text-xs"
                      title={formatDate(session.connected_at)}
                    >
                      {formatDate(session.connected_at)}
                    </TableCell>
                    <TableCell
                      className="text-xs"
                      title={formatDate(session.last_seen_at)}
                    >
                      {formatDate(session.last_seen_at)}
                    </TableCell>
                    <TableCell
                      className="text-xs"
                      title={formatDate(
                        session.ended_at ?? session.disconnected_at,
                      )}
                    >
                      {formatDate(session.ended_at ?? session.disconnected_at)}
                    </TableCell>
                    <TableCell className="text-sm" title={duration(session)}>
                      {duration(session)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`max-w-full overflow-hidden ${statusInfo[session.status].className}`}
                        title={statusInfo[session.status].label}
                      >
                        <span className="size-1.5 rounded-full bg-current" />
                        {statusInfo[session.status].label}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center text-sm">
                      {session.connection_count}
                    </TableCell>
                    <TableCell
                      className="font-mono text-xs"
                      title={session.ip_address ?? undefined}
                    >
                      {session.ip_address || "—"}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </table>
          <InfiniteRecordLoadStatus
            sentinelRef={sentinelRef}
            count={records.length}
            error={error}
            loading={loadingMore}
            hasMore={hasMore}
            onRetry={retry}
            onLoadMore={loadMore}
          />
        </div>
      </div>
    </div>
  );
}
