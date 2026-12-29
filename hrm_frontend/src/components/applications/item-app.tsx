"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Clock3, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

type ItemAppProps = {
  link: string;
  name: string;
  icon?: ReactNode;
  className?: string;
  tileClassName?: string;
  disabled?: boolean;
  disabledReason?: string;
};

const DEFAULT_DISABLED_REASON = "Bạn chưa được cấp quyền truy cập ứng dụng này";

export default function ItemApp({
  link,
  name,
  icon,
  className,
  tileClassName,
  disabled = false,
  disabledReason = DEFAULT_DISABLED_REASON,
}: ItemAppProps) {
  const content = (
    <>
      <div
        className={cn(
          "relative flex size-[var(--tile)] items-center justify-center rounded-[28%] border border-white/10 shadow-[0_12px_24px_rgba(0,0,0,0.28)]",
          "transition duration-200 motion-reduce:transition-none",
          disabled
            ? "bg-gradient-to-b from-gray-500 to-gray-700 grayscale"
            : [
                "bg-[linear-gradient(180deg,#50B7FF_0%,#2F95F3_58%,#2E73ED_100%)]",
                "group-hover:-translate-y-1 group-hover:scale-[1.02] group-hover:shadow-[0_16px_28px_rgba(0,0,0,0.34)]",
                "motion-reduce:group-hover:translate-y-0 motion-reduce:group-hover:scale-100",
              ],
          !disabled && tileClassName,
        )}
      >
        <span aria-hidden="true" className="contents">
          {icon ?? <Clock3 className="size-1/2 text-white" strokeWidth={2.4} />}
        </span>
        {disabled ? (
          // Không chỉ dựa vào màu xám: thêm biểu tượng khóa để nhận biết trạng thái.
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border border-white/20 bg-slate-900 text-white/90 shadow"
          >
            <Lock className="size-3.5" strokeWidth={2.4} />
          </span>
        ) : null}
      </div>

      <span
        className={cn(
          "max-w-full text-[clamp(0.75rem,1.8dvh,0.9375rem)] [overflow-wrap:anywhere] font-semibold leading-tight tracking-[0.01em] drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)]",
          disabled ? "text-gray-300" : "text-white",
        )}
      >
        {name}
      </span>
    </>
  );

  const wrapperClassName = cn(
    "group flex w-full flex-col items-center gap-[1dvh] rounded-2xl text-center",
    disabled && "cursor-not-allowed opacity-80",
    className,
  );

  if (disabled) {
    return (
      <div
        role="group"
        aria-label={`${name} - ${disabledReason}`}
        aria-disabled="true"
        title={disabledReason}
        className={wrapperClassName}
      >
        {content}
      </div>
    );
  }

  return (
    <Link
      href={link}
      aria-label={name}
      className={cn(
        wrapperClassName,
        "outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#031125]",
      )}
    >
      {content}
    </Link>
  );
}
