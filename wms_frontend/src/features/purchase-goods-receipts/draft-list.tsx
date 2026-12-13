"use client";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatExpiryDate } from "@/features/warehouse-receipt-items/receipt-formatters";
import { useWarehouseReceiptAccess } from "@/hooks/use-warehouse-receipt-access";
import { matchesSearchKeyword } from "@/lib/search-utils";
import {
  type PurchaseGoodsReceiptDraft,
  purchaseGoodsReceiptsPath,
  purchaseGoodsReceiptsService,
} from "@/services/purchase-goods-receipts.service";
import useSearchStore from "@/store/search.store";
import { ChevronRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import {
  DraftLoadError,
  DraftStatus,
  formatDraftMoney,
} from "./draft-presentation";

const PAGE_SIZE = 25;
const columns = [
  "Số phiếu",
  "Mã nhà cung cấp",
  "Nhà cung cấp",
  "Tham chiếu NCC",
  "Ngày nhập",
  "Ngày đến hạn",
  "Mã yêu cầu mua",
  "Mã đơn hàng mua",
  "Số dòng",
  "Tổng tiền",
  "Trạng thái",
];

export default function PurchaseGoodsReceiptDraftList() {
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
  const drafts =
    data?.filter((draft) =>
      matchesSearchKeyword(
        [
          draft.docNum,
          draft.docEntry,
          draft.supplierCode,
          draft.supplierName,
          draft.supplierReference,
          draft.purchaseRequestCode,
          draft.purchaseOrderCode,
        ],
        search,
      ),
    ) ?? [];

  return (
    <section
      className="flex min-h-full min-w-0 flex-col overflow-hidden rounded-lg bg-white shadow-md"
      aria-labelledby="drafts-title"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <h1
          id="drafts-title"
          className="flex items-center gap-2 text-base font-semibold"
        >
          <ChevronRight className="size-4" aria-hidden="true" /> Phiếu nhập kho
          hàng mua nháp
        </h1>
        {canRead && (
          <Button
            variant="outline"
            size="sm"
            onClick={refresh}
            disabled={isValidating}
          >
            <RefreshCw
              className={isValidating ? "animate-spin" : undefined}
              aria-hidden="true"
            />{" "}
            Làm mới
          </Button>
        )}
      </header>
      {access.loading || isLoading ? (
        <p role="status" className="px-4 py-5 text-sm text-muted-foreground">
          Đang tải phiếu nháp…
        </p>
      ) : access.error ? (
        <DraftLoadError message="Không thể tải quyền truy cập." />
      ) : !canRead ? (
        <DraftLoadError message="Bạn cần quyền xem toàn bộ phiếu nhập kho để mở danh sách phiếu nháp từ SAP." />
      ) : (
        <>
          {error && (
            <DraftLoadError
              message="Không thể tải danh sách phiếu nháp từ SAP."
              retry={refresh}
            />
          )}
          {(!error || data) && (
            <DraftTable
              key={search}
              drafts={drafts}
              hasSearch={Boolean(search)}
            />
          )}
        </>
      )}
    </section>
  );
}

function DraftTable({
  drafts,
  hasSearch,
}: {
  drafts: PurchaseGoodsReceiptDraft[];
  hasSearch: boolean;
}) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(drafts.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;

  return (
    <>
      <Table aria-label="Phiếu nhập kho hàng mua nháp">
        <TableHeader className="bg-slate-100">
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column} scope="col">
                {column}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {drafts.slice(start, start + PAGE_SIZE).map((draft) => {
            const href = `${purchaseGoodsReceiptsPath}/${draft.docEntry}`;
            return (
              <TableRow
                key={draft.docEntry}
                className="cursor-pointer"
                onClick={(event) => {
                  if (!(event.target as HTMLElement).closest("a"))
                    router.push(href);
                }}
              >
                <TableCell>
                  <Link
                    href={href}
                    className="font-semibold text-blue-700 hover:underline"
                    aria-label={`Mở phiếu ${draft.docNum}, mã SAP ${draft.docEntry}`}
                  >
                    {draft.docNum}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    SAP #{draft.docEntry}
                  </div>
                </TableCell>
                <TableCell>{draft.supplierCode || "—"}</TableCell>
                <TableCell className="min-w-52 whitespace-normal">
                  {draft.supplierName || "—"}
                </TableCell>
                <TableCell>{draft.supplierReference || "—"}</TableCell>
                <TableCell>
                  {formatExpiryDate(draft.postingDate) || "—"}
                </TableCell>
                <TableCell>{formatExpiryDate(draft.dueDate) || "—"}</TableCell>
                <TableCell>{draft.purchaseRequestCode || "—"}</TableCell>
                <TableCell>{draft.purchaseOrderCode || "—"}</TableCell>
                <TableCell className="tabular-nums">
                  {draft.lineCount}
                </TableCell>
                <TableCell className="tabular-nums">
                  {formatDraftMoney(
                    draft.total,
                    draft.foreignTotal,
                    draft.currency,
                  )}
                </TableCell>
                <TableCell>
                  <DraftStatus status={draft.documentStatus} />
                </TableCell>
              </TableRow>
            );
          })}
          {drafts.length === 0 && (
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
      </Table>
      {drafts.length > 0 && (
        <footer className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm">
          <p className="text-muted-foreground">
            {start + 1}–{Math.min(start + PAGE_SIZE, drafts.length)} /{" "}
            {drafts.length} phiếu
          </p>
          {pageCount > 1 && (
            <nav
              aria-label="Phân trang phiếu nháp"
              className="flex items-center gap-2"
            >
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
              >
                Trước
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === pageCount}
                onClick={() => setPage(currentPage + 1)}
              >
                Sau
              </Button>
            </nav>
          )}
        </footer>
      )}
    </>
  );
}
