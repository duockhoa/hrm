"use client";
import { SearchIcon, XIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { Input } from "@/components/ui/input";
import { getSearchScopePath } from "@/lib/search-utils";
import useSearchStore from "@/store/search.store";
import { CONNECTION_HISTORY_URL } from "@/features/connection-history/connection-history.service";
import { API_ROUTES } from "@/lib/api-routes";
import { refreshItemCatalog } from "@/lib/item-catalog-refresh";

const SEARCH_PLACEHOLDERS: Record<string, string> = {
  "/home": "Tìm lô BTP...",
  "/finished-product-production-orders": "Tìm lô TP...",
  "/finished-products": "Tìm thành phẩm...",
  "/semi-finished-products": "Tìm BTP...",
  "/raw-materials": "Tìm nguyên liệu...",
  "/pressure-differentials": "Tìm xưởng...",
  "/cleaning-checklists": "Tìm xưởng...",
  "/maintenance-requests": "Tìm sự cố...",
  "/product-orders": "Tìm lô sản xuất...",
  "/finished-product-summaries": "Tìm lô TP...",
  "/production-order-deviations": "Tìm sai lệch...",
  "/production-order-date-checks": "Tìm phiếu In Date...",
  "/filter-usage-records": "Tìm cột lọc...",
  "/pending-mixing-records": "Tìm phiếu pha chế...",
  "/pending-weighing-records": "Tìm phiếu cân...",
  "/sampling-requests": "Tìm PYCLM đã gửi...",
  "/equipment-operation-records": "Tìm thiết bị...",
  "/reports": "Tìm báo cáo...",
  "/connection-history": "Tìm kết nối...",
  "/features": "Tìm tính năng...",
  "/personal-email-settings": "Tìm loại email...",
  "/setting": "Tìm cài đặt...",
  "/versions": "Tìm phiên bản...",
  "/about": "Tìm thông tin...",
};

const API_SEARCH_URLS: Record<string, string[]> = {
  "/connection-history": [CONNECTION_HISTORY_URL],
  "/pressure-differentials": [API_ROUTES.productionWorkshops.includingInactive],
  "/cleaning-checklists": [API_ROUTES.productionWorkshops.includingInactive],
  "/filter-usage-records": [API_ROUTES.filterCatalogs.includingInactive],
  "/pending-mixing-records": [API_ROUTES.productionOrders.pendingMixingRecords],
  "/pending-weighing-records": [API_ROUTES.productionOrders.pendingWeighingRecords],
  "/sampling-requests": [API_ROUTES.productionOrders.sentSamplingRequests],
  "/finished-products": [API_ROUTES.items.finishedProducts],
  "/raw-materials": [API_ROUTES.items.rawMaterials],
  "/semi-finished-products": [API_ROUTES.items.semiFinishedProducts],
  "/home": [API_ROUTES.productionOrders.semiFinishedProducts],
  "/finished-product-production-orders": [
    API_ROUTES.productionOrders.finishedProducts,
  ],
  "/product-orders": [
    API_ROUTES.productionOrders.semiFinishedProducts,
    API_ROUTES.productionOrders.finishedProducts,
  ],
  "/finished-product-summaries": [
    API_ROUTES.productionOrders.finishedProductSummaries,
  ],
  "/production-order-deviations": ["/production-order-deviations"],
  "/production-order-date-checks": ["/production-orders/date-checks"],
};

export default function Search() {
  const pathname = usePathname();
  const searchScopePath = getSearchScopePath(pathname);

  return <SearchInput key={searchScopePath} searchScopePath={searchScopePath} />;
}

function SearchInput({ searchScopePath }: { searchScopePath: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const { mutate } = useSWRConfig();
  const isConnectionHistory = searchScopePath === "/connection-history";
  const apiSearchUrls = API_SEARCH_URLS[searchScopePath];
  const isApiSearch = Boolean(apiSearchUrls);
  const search = useSearchStore(
    (state) => state.searchByPath[searchScopePath] ?? "",
  );
  const setSearch = useSearchStore((state) => state.setSearch);
  const [draft, setDraft] = useState(search);
  const inputValue = isApiSearch ? draft : search;
  const hasSearch = inputValue.length > 0;

  useEffect(() => {
    if (!isApiSearch || draft.trim() === search.trim()) return;

    const timer = setTimeout(() => {
      setSearch(searchScopePath, draft.trim());
    }, 1_000);

    return () => clearTimeout(timer);
  }, [draft, isApiSearch, search, searchScopePath, setSearch]);

  const handleSearchChange = (value: string) => {
    if (isApiSearch) setDraft(value);
    else setSearch(searchScopePath, value);
  };

  return (
    <form
      role="search"
      className="relative"
      onSubmit={(event) => {
        event.preventDefault();
        if (isApiSearch) {
          const keyword = draft.trim();
          setDraft(keyword);
          setSearch(searchScopePath, keyword);
          if (keyword === search.trim()) {
            void mutate(
              (key) =>
                apiSearchUrls?.includes(Array.isArray(key) ? key[0] : key) ?? false,
            );
            for (const url of apiSearchUrls ?? []) {
              void refreshItemCatalog(url).catch(() => { /* The list displays errors. */ });
            }
          }
        }
        ref.current?.focus();
      }}
    >
      <Input
        type="text"
        aria-label="Tìm kiếm"
        placeholder={SEARCH_PLACEHOLDERS[searchScopePath] ?? "Tìm kiếm..."}
        maxLength={isConnectionHistory ? 100 : isApiSearch ? 200 : undefined}
        className="rounded-full  md:w-40 w-0 focus:w-40  md:focus:w-100 focus:ring-0 focus-visible:ring-0 transition-all duration-300 ease-in-out pr-8"
        value={inputValue}
        onChange={(e) => handleSearchChange(e.target.value)}
        ref={ref}
      />
      <button
        type={hasSearch ? "button" : "submit"}
        aria-label={hasSearch ? "Xóa từ khóa tìm kiếm" : "Tìm kiếm"}
        className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-gray-400 hover:text-gray-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
        onClick={() => {
          if (!hasSearch) return;

          setDraft("");
          setSearch(searchScopePath, "");
          ref.current?.focus();
        }}
      >
        {hasSearch ? (
          <XIcon aria-hidden="true" size={16} />
        ) : (
          <SearchIcon aria-hidden="true" className="size-5" />
        )}
      </button>
    </form>
  );
}
