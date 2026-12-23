"use client";
import { SearchIcon, XIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { getSearchScopePath } from "@/lib/search-utils";
import useSearchStore from "@/store/search.store";

const SEARCH_PLACEHOLDERS: Record<string, string> = {
  "/home": "Tìm hàng nhập...",
  "/sampling-request-drafts": "Tìm PYCLM...",
  "/sampling-requests": "Tìm PYCLM đã gửi...",
  "/warehouse-temperature-humidity-checks": "Tìm kho...",
  "/finished-product-summaries": "Tìm lô TP...",
  "/verification-records": "Tìm biên bản...",
  "/items": "Tìm nguyên liệu...",
  "/purchase-goods-receipts": "Tìm phiếu nháp...",
  "/warehouse-dispatches": "Tìm lô sản xuất...",
  "/stocktakes": "Tìm kỳ kiểm kê...",
  "/connection-history": "Tìm kết nối...",
  "/personal-email-settings": "Tìm loại email...",
  "/setting": "Tìm cài đặt...",
  "/about": "Tìm thông tin...",
};

export default function Search() {
  const ref = useRef<HTMLInputElement>(null);
  const pathname = usePathname();
  const searchScopePath = getSearchScopePath(pathname);
  const search = useSearchStore(
    (state) => state.searchByPath[searchScopePath] ?? "",
  );
  const setSearch = useSearchStore((state) => state.setSearch);
  const hasSearch = search.length > 0;

  const handleSearchChange = (value: string) => {
    setSearch(searchScopePath, value);
  };

  return (
    <div className="relative">
      <Input
        type="text"
        aria-label="Tìm kiếm"
        placeholder={SEARCH_PLACEHOLDERS[searchScopePath] ?? "Tìm kiếm..."}
        className="rounded-full  md:w-40 w-0 focus:w-40  md:focus:w-100 focus:ring-0 focus-visible:ring-0 transition-all duration-300 ease-in-out pr-8"
        value={search}
        onChange={(e) => handleSearchChange(e.target.value)}
        ref={ref}
      />
      <button
        type="button"
        aria-label={hasSearch ? "Xóa từ khóa tìm kiếm" : "Tìm kiếm"}
        className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-gray-400 hover:text-gray-600"
        onClick={() => {
          if (hasSearch) handleSearchChange("");
          ref.current?.focus();
        }}
      >
        {hasSearch ? (
          <XIcon aria-hidden="true" size={16} />
        ) : (
          <SearchIcon aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
