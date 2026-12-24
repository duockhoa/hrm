"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Search,
  Command,
  History,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import axiosClient from "@/lib/axios-client";
import useMobile from "@/hooks/use-mobile";
import { useSidebarStore } from "@/store/sidebar-store";

const names = { hsl: "EBR", wms: "WMS", hrm: "HRM" };
type App = keyof typeof names;
export type SearchMenu = { name: string; url: string; icon: React.ReactNode }[];
type Hit = {
  app: App;
  title: string;
  detail: string;
  path: string;
  group: string;
  base?: string | null;
};
type Option = Hit & { href: string; icon?: React.ReactNode };

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d");

function destination(hit: Hit, app: App) {
  if (hit.app === app) return hit.path;
  const base =
    hit.app === "hrm" && !hit.base?.startsWith("http")
      ? process.env.NEXT_PUBLIC_ALL_APPLICATIONS_URL
      : hit.base;
  if (!base) return null;
  try {
    const url = new URL(base);
    if (
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(url.hostname))
    )
      return url.origin + hit.path;
  } catch {
    /* Skip unconfigured applications. */
  }
  return null;
}

function recentIds(key: string) {
  try {
    return (sessionStorage.getItem(key) ?? "")
      .split(",")
      .filter((id) => /^[1-9]\d{0,9}$/.test(id))
      .slice(0, 5);
  } catch {
    return [];
  }
}

export default function GlobalSearch({
  menu,
  app,
  userId,
}: {
  menu: SearchMenu;
  app: App;
  userId: number;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const key = "quick-search:" + app + ":" + userId;
  useEffect(() => {
    const match = pathname.match(
      /^\/(home|finished-product-production-orders)\/([1-9]\d{0,9})\/?$/,
    );
    if (!match || !userId) return;
    const id = match[2];
    try {
      sessionStorage.setItem(
        key,
        [id, ...recentIds(key).filter((value) => value !== id)]
          .slice(0, 5)
          .join(","),
      );
    } catch {
      /* Storage is optional. */
    }
  }, [key, pathname, userId]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "k"
      )
        return;
      event.preventDefault();
      if (!event.repeat) setOpen((value) => !value);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          title="Tìm nhanh toàn hệ thống (Ctrl + K)"
          aria-label="Tìm nhanh toàn hệ thống"
          aria-keyshortcuts="Control+k Meta+k"
          className="absolute left-1 top-1/2 z-10 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-blue-600 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          <Command aria-hidden="true" className="size-4" />
        </button>
      </DialogTrigger>
      <DialogContent className="top-[8dvh] flex max-h-[84dvh] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Tìm nhanh toàn hệ thống</DialogTitle>
        <DialogDescription className="sr-only">
          Dùng phím mũi tên để chọn và Enter để mở kết quả.
        </DialogDescription>
        {open && (
          <SearchPanel
            key={key}
            menu={menu}
            app={app}
            recent={userId ? recentIds(key).join(",") : ""}
            close={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SearchPanel({
  menu,
  app,
  recent,
  close,
}: {
  menu: SearchMenu;
  app: App;
  recent: string;
  close: () => void;
}) {
  const router = useRouter();
  const mobile = useMobile();
  const closeSidebar = useSidebarStore((state) => state.closeSidebar);
  const [text, setText] = useState("");
  const [selected, setSelected] = useState(0);
  const [response, setResponse] = useState<{
    query: string;
    hits: Hit[];
    failed?: boolean;
  }>();
  const list = useRef<HTMLDivElement>(null);
  const q = text.trim().normalize("NFC");
  const request = q.length >= 3 || (!q && !!recent);
  const ready = request && response?.query === q;
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      async () => {
        try {
          const { data } = await axiosClient.get<Hit[]>("/global-search", {
            params: q ? { app, q } : { app, recent },
            signal: controller.signal,
            timeout: 10000,
          });
          if (!controller.signal.aborted) setResponse({ query: q, hits: data });
        } catch {
          if (!controller.signal.aborted)
            setResponse({ query: q, hits: [], failed: true });
        }
      },
      q ? 400 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [app, q, recent, request]);

  const terms = normalize(q).split(/\s+/);
  const menus: Option[] = menu
    .filter((item) =>
      terms.every((term) => normalize(item.name).includes(term)),
    )
    .slice(0, 5)
    .map((item) => ({
      app,
      path: item.url,
      href: item.url,
      title: item.name,
      group: "Chức năng",
      detail: "",
      icon: item.icon,
    }));
  const rows: Option[] = ready
    ? response.hits.flatMap((hit) => {
        const href = destination(hit, app);
        return href ? [{ ...hit, href, group: q ? hit.group : "Vừa xem" }] : [];
      })
    : [];
  const options = q ? [...menus, ...rows] : [...rows, ...menus];
  const active = Math.min(selected, options.length - 1);
  const navigate = (option: Option) => {
    if (option.app !== app)
      window.open(option.href, "_blank", "noopener,noreferrer");
    else {
      if (mobile) closeSidebar();
      router.push(option.href, { scroll: false });
    }
    close();
  };
  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [active, q, ready]);
  return (
    <>
      <div className="flex shrink-0 items-center gap-3 border-b px-4 py-4 pr-12">
        <Search className="size-5 shrink-0 text-blue-600" />
        <input
          autoFocus
          role="combobox"
          aria-label="Tìm nhanh"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls="quick-results"
          aria-activedescendant={
            active >= 0 ? "quick-hit-" + active : undefined
          }
          placeholder="Tìm chức năng, lô, mã lệnh, sản phẩm, nhân sự…"
          maxLength={80}
          className="min-w-0 flex-1 bg-transparent text-base outline-none"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setSelected(0);
            list.current?.scrollTo(0, 0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || !options.length) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setSelected(
                (active +
                  (event.key === "ArrowDown" ? 1 : -1) +
                  options.length) %
                  options.length,
              );
            } else if (event.key === "Enter") {
              event.preventDefault();
              navigate(options[active]);
            }
          }}
        />
      </div>
      <div
        ref={list}
        id="quick-results"
        role="listbox"
        aria-label="Kết quả tìm nhanh"
        className="min-h-0 overflow-y-auto overscroll-contain p-2"
      >
        {options.map((option, index) => (
          <div key={option.app + option.path} role="presentation">
            {option.group !== options[index - 1]?.group && (
              <div
                role="presentation"
                className="px-3 pt-3 pb-1 text-xs font-semibold text-slate-500"
              >
                {option.group}
              </div>
            )}
            <div
              id={"quick-hit-" + index}
              role="option"
              aria-selected={index === active}
              onClick={() => navigate(option)}
              className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-slate-50 aria-selected:bg-blue-50 aria-selected:text-blue-900"
            >
              <span className="shrink-0 text-blue-600">
                {option.icon ??
                  (q ? (
                    <Search className="size-4" />
                  ) : (
                    <History className="size-4" />
                  ))}
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <div className="truncate font-medium">{option.title}</div>
                {option.detail && (
                  <div className="truncate text-xs text-slate-600">
                    {option.detail}
                  </div>
                )}
              </div>
              <span className="flex items-center gap-1 text-xs text-slate-500">
                {names[option.app]}
                {option.app !== app && <ArrowUpRight className="size-3.5" />}
              </span>
            </div>
          </div>
        ))}
      </div>
      {(!options.length || (ready && response.failed)) && (
        <p role="status" className="px-4 pb-4 text-center text-sm text-slate-500">
          {request && !ready
            ? "Đang tìm…"
            : ready && response.failed
              ? "Không tải được dữ liệu. Hãy thử lại."
              : "Không tìm thấy kết quả"}
        </p>
      )}
    </>
  );
}
