import { Button } from "@/components/ui/button";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AiOutlineRight } from "react-icons/ai";

export function WarehouseListDetailLayout({
  list,
  detail,
  isMobile,
  defaultDetailPercent = 45,
  minListPercent = 35,
}: {
  list: ReactNode;
  detail: ReactNode;
  isMobile: boolean;
  defaultDetailPercent?: number;
  minListPercent?: number;
}) {
  if (isMobile && detail) {
    return <div className="h-full overflow-auto">{detail}</div>;
  }

  return (
    <div className="h-full min-h-0 overflow-hidden rounded-lg bg-white shadow-md">
      <ResizablePanelGroup>
        <ResizablePanel
          defaultSize={detail ? `${100 - defaultDetailPercent}%` : "100%"}
          minSize={`${minListPercent}%`}
          className="min-h-0 min-w-0 overflow-hidden"
        >
          {list}
        </ResizablePanel>
        {detail && (
          <>
            <ResizableHandle />
            <ResizablePanel
              defaultSize={`${defaultDetailPercent}%`}
              minSize="30%"
              className="min-h-0 min-w-0 overflow-hidden bg-blue-50"
            >
              {detail}
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </div>
  );
}

export function WarehouseDetailPanel({
  listHref,
  listLabel,
  title,
  actions,
  onClose,
  children,
}: {
  listHref: string;
  listLabel: string;
  title: string;
  actions?: ReactNode;
  onClose?: () => void;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={`${listLabel} ${title}`}
      className="flex h-full min-h-0 flex-col overflow-hidden bg-white"
    >
      <header className="sticky top-0 z-20 w-full shrink-0 bg-white p-2">
        <div className="flex w-full flex-wrap justify-between gap-2 border-b border-gray-200 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              className="shrink-0"
              href={listHref}
              onClick={
                onClose &&
                ((event) => {
                  event.preventDefault();
                  onClose();
                })
              }
            >
              {listLabel}
            </Link>
            <AiOutlineRight className="shrink-0" aria-hidden="true" />
            <p className="truncate">{title}</p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {actions}
            {onClose ? (
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                aria-label="Đóng chi tiết"
              >
                <X className="size-5" aria-hidden="true" />
              </Button>
            ) : (
              <Button asChild variant="ghost" size="icon">
                <Link
                  href={listHref}
                  aria-label="Đóng chi tiết"
                  title="Đóng chi tiết"
                >
                  <X className="size-5" aria-hidden="true" />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>
      <div className="@container min-h-0 flex-1 overflow-auto p-2 md:p-4">
        {children}
      </div>
    </section>
  );
}
