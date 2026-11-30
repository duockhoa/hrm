"use client";

import { BellIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import axiosClient from "@/lib/axios-client";
import { WMS_NOTIFICATIONS_CHANGED } from "@/features/connection-history/wms-presence-connection";
import { Badge } from "../ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
type VerificationNotification = {
  id: number;
  title: string;
  message: string;
  is_read: boolean;
  action_url: string | null;
  created_at: string;
};

type NotificationPage = {
  data: VerificationNotification[];
  meta: { total_pages: number };
};

const type = "wms-verification-participant";
const dateTime = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

export default function Notification({ userId }: { userId?: number }) {
  const router = useRouter();
  const { data: unread, mutate: refreshCount } = useSWR(
    userId ? ["/notifications/unread-count", userId] as const : null,
    async ([url]) =>
      (await axiosClient.get<{ count: number }>(url, { params: { type } })).data,
  );
  const { data, error, isLoading, isValidating, size, setSize, mutate } =
    useSWRInfinite<NotificationPage>(
      (index, previous: NotificationPage | null) =>
        userId && (!previous || index < previous.meta.total_pages)
          ? ["/notifications", userId, index + 1] as const
          : null,
      async ([url, , page]: readonly [string, number, number]) =>
        (await axiosClient.get<NotificationPage>(url, { params: { type, page } }))
          .data,
    );
  const refresh = useCallback(() => {
    if (!userId) return;
    void Promise.allSettled([mutate(), refreshCount()]);
  }, [userId, mutate, refreshCount]);
  useEffect(() => {
    window.addEventListener(WMS_NOTIFICATIONS_CHANGED, refresh);
    return () => window.removeEventListener(WMS_NOTIFICATIONS_CHANGED, refresh);
  }, [refresh]);

  const count = unread?.count ?? 0;
  const notifications = data?.flatMap((page) => page.data) ?? [];
  const hasMore = size < (data?.[0]?.meta.total_pages ?? 0);

  async function openUnread(id: number, href: string) {
    try {
      await axiosClient.patch(`/notifications/${id}/read`);
    } catch {
      toast.error("Không thể đánh dấu thông báo đã đọc. Vui lòng thử lại.");
      return;
    }
    refresh();
    router.push(href);
  }

  return (
    <div className="flex items-center gap-2">
      <DropdownMenu
        onOpenChange={(open) => {
          if (open) refresh();
        }}
      >
        <DropdownMenuTrigger
          className="relative rounded-md p-1 focus-visible:outline-2 focus-visible:outline-blue-600"
          aria-label={count ? `Thông báo, ${count} chưa đọc` : "Thông báo"}
        >
          <BellIcon size={22} aria-hidden="true" />
          {count > 0 && (
            <Badge
              variant="destructive"
              className="absolute -top-1 -right-1 h-4 min-w-4 px-1"
            >
              {count > 99 ? "99+" : count}
            </Badge>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[min(26rem,calc(100vw-2rem))]">
          <DropdownMenuLabel className="text-base font-semibold">
            Thông báo
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {notifications.map((notification) => {
            const href = notification.action_url;
            if (!href || !/^\/verification-records\/[1-9]\d*$/.test(href)) {
              return null;
            }
            return (
              <DropdownMenuItem
                key={notification.id}
                asChild
                className={notification.is_read ? "p-3" : "bg-blue-50 p-3"}
              >
                <Link
                  href={href}
                  prefetch={false}
                  onNavigate={(event) => {
                    if (notification.is_read) return;
                    event.preventDefault();
                    void openUnread(notification.id, href);
                  }}
                >
                  <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                    <p className={notification.is_read ? "" : "font-semibold"}>
                      {notification.title}
                    </p>
                    <p>{notification.message}</p>
                    <time
                      dateTime={notification.created_at}
                      className="block text-xs text-muted-foreground"
                    >
                      {dateTime.format(new Date(notification.created_at))}
                    </time>
                  </div>
                  {!notification.is_read && (
                    <span className="size-2 shrink-0 rounded-full bg-blue-600">
                      <span className="sr-only">Chưa đọc</span>
                    </span>
                  )}
                </Link>
              </DropdownMenuItem>
            );
          })}
          {error ? (
            <DropdownMenuItem
              onSelect={(event) => {
                event.preventDefault();
                void mutate();
              }}
            >
              Không tải được thông báo. Thử lại
            </DropdownMenuItem>
          ) : isLoading || !notifications.length ? (
            <p className="p-3 text-sm text-muted-foreground" role="status">
              {isLoading ? "Đang tải thông báo…" : "Chưa có thông báo"}
            </p>
          ) : null}
          {hasMore && !error && (
            <DropdownMenuItem
              disabled={isValidating}
              onSelect={(event) => {
                event.preventDefault();
                void setSize(size + 1);
              }}
            >
              {isValidating ? "Đang tải…" : "Xem thêm"}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
