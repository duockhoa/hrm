"use client";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";
import {
  WarehouseListColumns,
  WarehouseListHeader,
  WarehouseListTable,
  WarehouseListTitle,
} from "@/components/warehouse-list/warehouse-list";
import { useSkeletonRowCount } from "@/hooks/use-skeleton-row-count";
import { useWarehouseReceiptAccess } from "@/hooks/use-warehouse-receipt-access";
import { matchesSearchKeyword } from "@/lib/search-utils";
import {
  type PurchaseGoodsReceiptDraft,
  purchaseGoodsReceiptsPath,
  purchaseGoodsReceiptsService,
} from "@/services/purchase-goods-receipts.service";
import useSearchStore from "@/store/search.store";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { DraftLoadError } from "./draft-presentation";

const columns = [
  "#",
  "Số phiếu nhập",
  "Mã nhà cung cấp",
  "Tên nhà cung cấp",
  "Mã hàng",
  "Tên hàng",
  "Số lượng",
  "Mã yêu cầu mua",
];

const quantityFormat = new Intl.NumberFormat("vi-VN", {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

type DraftRow = {
  draft: PurchaseGoodsReceiptDraft;
  line: PurchaseGoodsReceiptDraft["lines"][number] | null;
};

export default function PurchaseGoodsReceiptDraftList({
  selectedId,
}: {
  selectedId: number | null;
}) {
  const access = useWarehouseReceiptAccess();
  const canRead = access.scope === "all";
  const search = useSearchStore(
    (state) => state.searchByPath[purchaseGoodsReceiptsPath] ?? "",
  ).trim();
  const { data, error, isLoading, isValidating, mutate } = useSWR(
    canRead ? [purchaseGoodsReceiptsPath, access.cacheScope] : null,
    purchaseGoodsReceiptsService.list,
    { shouldRetryOnError: false },
  );
  const refresh = () => void mutate().catch(() => {});
  const loading = access.loading || isLoading;
  const rows = [...(data ?? [])]
    .sort((first, second) => second.docEntry - first.docEntry)
    .flatMap<DraftRow>((draft) =>
      (draft.lines?.length ? draft.lines : [null]).map((line) => ({
        draft,
        line,
      })),
    )
    .filter(({ draft, line }) =>
      matchesSearchKeyword(
        [
          draft.docNum,
          draft.docEntry,
          draft.supplierCode,
          draft.supplierName,
          draft.supplierReference,
          draft.purchaseRequestCode,
          draft.purchaseOrderCode,
          line?.itemCode,
          line?.description,
        ],
        search,
      ),
    );

  return (
    <section
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-white"
      aria-labelledby="drafts-title"
    >
      <WarehouseListHeader>
        <WarehouseListTitle id="drafts-title" href={purchaseGoodsReceiptsPath}>
          Phiếu nhập kho hàng mua nháp
        </WarehouseListTitle>
        {canRead && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Làm mới"
            title="Làm mới"
            onClick={refresh}
            disabled={isValidating}
          >
            <RefreshCw
              className={isValidating ? "size-4 animate-spin" : "size-4"}
              aria-hidden="true"
            />
          </Button>
        )}
      </WarehouseListHeader>
      {!loading && access.error ? (
        <DraftLoadError message="Không thể tải quyền truy cập." />
      ) : !loading && !canRead ? (
        <DraftLoadError message="Bạn cần quyền xem toàn bộ phiếu nhập kho để mở danh sách phiếu nháp từ SAP." />
      ) : (
        <>
          {!loading && error && (
            <DraftLoadError
              message="Không thể tải danh sách phiếu nháp từ SAP."
              retry={refresh}
            />
          )}
          {(loading || !error || data) && (
            <DraftTable
              rows={rows}
              hasSearch={Boolean(search)}
              loading={loading}
              selectedId={selectedId}
            />
          )}
        </>
      )}
    </section>
  );
}

function DraftTable({
  rows,
  hasSearch,
  loading,
  selectedId,
}: {
  rows: DraftRow[];
  hasSearch: boolean;
  loading: boolean;
  selectedId: number | null;
}) {
  const router = useRouter();
  const skeletonRows = useSkeletonRowCount(52);

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      {loading && (
        <p role="status" className="sr-only">
          Đang tải phiếu nháp…
        </p>
      )}
      <WarehouseListTable aria-labelledby="drafts-title" aria-busy={loading}>
        <WarehouseListColumns columns={columns} />
        <TableBody>
          {loading
            ? Array.from({ length: skeletonRows }, (_, row) => (
                <TableRow
                  key={row}
                  aria-hidden="true"
                  className="h-[52px] hover:bg-transparent"
                >
                  {columns.map((column) => (
                    <TableCell
                      key={column}
                      className="border-r px-3 last:border-r-0"
                    >
                      <Skeleton className="h-4 w-full min-w-16 max-w-48" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            : rows.map(({ draft, line }, index) => {
                const href = `${purchaseGoodsReceiptsPath}/${draft.docEntry}`;
                const isSelected = selectedId === draft.docEntry;
                return (
                  <TableRow
                    key={`${draft.docEntry}-${line?.lineNumber ?? "empty"}`}
                    className={`cursor-pointer ${isSelected ? "bg-blue-50 hover:bg-blue-100" : "hover:bg-gray-50"}`}
                    onClick={(event) => {
                      if (!(event.target as HTMLElement).closest("a"))
                        router.push(href);
                    }}
                  >
                    <TableCell className="border-r px-3 tabular-nums">
                      {index + 1}
                    </TableCell>
                    <TableCell className="border-r px-3">
                      <Link
                        href={href}
                        className="font-semibold text-blue-700 hover:underline"
                        aria-label={`Mở phiếu ${draft.docNum}, mã SAP ${draft.docEntry}`}
                        aria-current={isSelected ? "page" : undefined}
                      >
                        {draft.docNum}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        SAP #{draft.docEntry}
                      </div>
                      {draft.sapState && (
                        <div className="text-xs text-amber-700">
                          {draft.sapState === "patching"
                            ? "Đang cập nhật lô"
                            : "Chờ đối soát SAP"}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="border-r px-3">
                      {draft.supplierCode || "—"}
                    </TableCell>
                    <TableCell className="min-w-52 whitespace-normal border-r px-3">
                      {draft.supplierName || "—"}
                    </TableCell>
                    <TableCell className="border-r px-3">
                      {line?.itemCode || "—"}
                    </TableCell>
                    <TableCell className="min-w-52 whitespace-normal border-r px-3">
                      {line?.description || "—"}
                    </TableCell>
                    <TableCell className="border-r px-3 text-right tabular-nums">
                      {line?.quantity == null
                        ? "—"
                        : quantityFormat.format(line.quantity)}
                    </TableCell>
                    <TableCell className="px-3">
                      {draft.purchaseRequestCode || "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
          {!loading && rows.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="px-4 py-8 text-center text-muted-foreground"
              >
                {hasSearch
                  ? "Không tìm thấy phiếu nháp phù hợp."
                  : "SAP hiện không có phiếu nhập kho hàng mua nháp đang mở."}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </WarehouseListTable>
    </div>
  );
}
