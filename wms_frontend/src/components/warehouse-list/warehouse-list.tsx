import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { AiOutlineRight } from "react-icons/ai";

export function WarehouseListHeader({ children }: { children: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 w-full shrink-0 bg-white p-2">
      <div className="flex w-full flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
        {children}
      </div>
    </header>
  );
}

export function WarehouseListTitle({
  href,
  id,
  children,
}: {
  href: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <h1 id={id} className="flex items-center gap-2">
      <AiOutlineRight aria-hidden="true" />
      <Link href={href}>{children}</Link>
    </h1>
  );
}

export function WarehouseListTable({
  className,
  ...props
}: ComponentProps<"table">) {
  return (
    <table
      className={cn("w-full caption-bottom border-t text-[13px]", className)}
      {...props}
    />
  );
}

export function WarehouseListColumns({
  columns,
  leadingColumn,
}: {
  columns: readonly string[];
  leadingColumn?: ReactNode;
}) {
  return (
    <TableHeader className="sticky top-0 z-10 bg-white">
      <TableRow className="hover:bg-transparent">
        {leadingColumn}
        {columns.map((label) => (
          <TableHead
            key={label}
            scope="col"
            className="border-r px-3 font-bold text-gray-900 last:border-r-0"
          >
            {label}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}
