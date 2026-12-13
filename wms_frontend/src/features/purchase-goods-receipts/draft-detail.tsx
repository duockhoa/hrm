"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatExpiryDate,
  formatReceiptQuantity,
} from "@/features/warehouse-receipt-items/receipt-formatters";
import { useWarehouseReceiptAccess } from "@/hooks/use-warehouse-receipt-access";
import {
  type PurchaseGoodsReceiptDraftDetail,
  purchaseGoodsReceiptsPath,
  purchaseGoodsReceiptsService,
} from "@/services/purchase-goods-receipts.service";
import { isAxiosError } from "axios";
import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import {
  DraftLoadError,
  DraftStatus,
  formatDraftMoney,
} from "./draft-presentation";

const lineColumns = [
  "STT",
  "Mã hàng hóa",
  "Mã ĐK",
  "Mô tả hàng hóa",
  "Số lượng",
  "ĐVT",
  "Kho",
  "Số lô",
  "Hạn sử dụng",
  "Diễn giải lô",
  "Ghi chú 1",
  "Ghi chú số lô",
  "Ghi chú ngày sản xuất",
  "Tổng giá trị xuất",
];

export default function PurchaseGoodsReceiptDetail({
  docEntry,
}: {
  docEntry: number;
}) {
  const access = useWarehouseReceiptAccess();
  const canRead = access.scope === "all";
  const {
    data: draft,
    error,
    isLoading,
    mutate,
  } = useSWR(
    canRead ? [purchaseGoodsReceiptsPath, docEntry, access.cacheScope] : null,
    () => purchaseGoodsReceiptsService.detail(docEntry),
    { shouldRetryOnError: false },
  );
  const missing = isAxiosError(error) && error.response?.status === 404;

  return (
    <article
      className="min-h-full min-w-0 overflow-hidden rounded-lg bg-white shadow-md"
      aria-labelledby="draft-title"
    >
      <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3.5">
        <Link
          href={purchaseGoodsReceiptsPath}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Danh sách phiếu
          nháp
        </Link>
        <ChevronRight
          className="size-4 text-muted-foreground"
          aria-hidden="true"
        />
        <h1 id="draft-title" className="text-base font-semibold">
          {draft
            ? `Phiếu nhập kho hàng mua ${draft.docNum}`
            : "Chi tiết phiếu nhập kho hàng mua"}
        </h1>
        {draft && <DraftStatus status={draft.documentStatus} />}
      </header>
      {access.loading || isLoading ? (
        <p role="status" className="px-4 py-5 text-sm text-muted-foreground">
          Đang tải chi tiết phiếu nháp…
        </p>
      ) : access.error ? (
        <DraftLoadError message="Không thể tải quyền truy cập." />
      ) : !canRead ? (
        <DraftLoadError message="Bạn cần quyền xem toàn bộ phiếu nhập kho để mở phiếu nháp từ SAP." />
      ) : error ? (
        <DraftLoadError
          message={
            missing
              ? "Không tìm thấy phiếu nhập kho nháp."
              : "Không thể tải chi tiết phiếu nháp từ SAP."
          }
          retry={missing ? undefined : () => void mutate().catch(() => {})}
        />
      ) : (
        draft && <DraftContent draft={draft} />
      )}
    </article>
  );
}

function DraftContent({ draft }: { draft: PurchaseGoodsReceiptDraftDetail }) {
  return (
    <div className="space-y-5 p-4">
      <section
        className="grid gap-5 rounded-md border bg-slate-50 p-4 lg:grid-cols-2"
        aria-label="Thông tin phiếu"
      >
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
          <Field label="Mã nhà cung cấp" value={draft.supplierCode} />
          <Field label="Tên nhà cung cấp" value={draft.supplierName} />
          <Field label="Tham chiếu NCC" value={draft.supplierReference} />
          <Field label="Mã yêu cầu mua" value={draft.purchaseRequestCode} />
          <Field label="Mã đơn hàng mua" value={draft.purchaseOrderCode} />
        </dl>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
          <Field label="Mã phiếu SAP" value={draft.docEntry} />
          <Field
            label="Ngày nhập"
            value={formatExpiryDate(draft.postingDate)}
          />
          <Field label="Ngày đến hạn" value={formatExpiryDate(draft.dueDate)} />
          <Field
            label="Ngày chứng từ"
            value={formatExpiryDate(draft.documentDate)}
          />
          <Field label="Tiền tệ" value={draft.currency} />
        </dl>
      </section>

      <section
        className="overflow-hidden rounded-md border"
        aria-labelledby="items-title"
      >
        <h2
          id="items-title"
          className="border-b px-3 py-2.5 text-sm font-semibold"
        >
          Hàng hóa{" "}
          <span className="ml-1 font-normal text-muted-foreground">
            ({draft.lines.length})
          </span>
        </h2>
        <Table aria-labelledby="items-title">
          <TableHeader className="bg-slate-100">
            <TableRow>
              {lineColumns.map((label) => (
                <TableHead key={label} scope="col">
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {draft.lines.map((line) => {
              const batchNumbers = line.batches
                .map((batch) => batch.number)
                .filter(Boolean)
                .join(", ");
              const expiryDates = line.batches
                .map((batch) => formatExpiryDate(batch.expiryDate))
                .filter(Boolean)
                .join(", ");
              const batchNotes = line.batches
                .map((batch) => batch.note)
                .filter(Boolean)
                .join(" · ");
              return (
                <TableRow key={line.lineNumber}>
                  <TableCell>{line.lineNumber + 1}</TableCell>
                  <TableCell className="font-medium">
                    {line.itemCode || "—"}
                  </TableCell>
                  <TableCell>{line.registrationCode || "—"}</TableCell>
                  <TableCell className="min-w-48 whitespace-normal">
                    {line.description || "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatReceiptQuantity(line.quantity) || "—"}
                  </TableCell>
                  <TableCell>{line.unit || "—"}</TableCell>
                  <TableCell>{line.warehouse || "—"}</TableCell>
                  <TableCell>{line.lotNumber || batchNumbers || "—"}</TableCell>
                  <TableCell>
                    {formatExpiryDate(line.expiryDate) || expiryDates || "—"}
                  </TableCell>
                  <TableCell className="max-w-64 whitespace-normal">
                    {batchNotes || "—"}
                  </TableCell>
                  <TableCell className="max-w-64 whitespace-normal">
                    {line.note || "—"}
                  </TableCell>
                  <TableCell>{line.lotNote || "—"}</TableCell>
                  <TableCell>{line.productionDateNote || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatReceiptQuantity(line.issueValue) || "—"}
                  </TableCell>
                </TableRow>
              );
            })}
            {draft.lines.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={lineColumns.length}
                  className="px-4 py-6 text-center text-muted-foreground"
                >
                  Phiếu chưa có dòng hàng.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>

      <section
        className="grid gap-4 lg:grid-cols-[1fr_minmax(16rem,24rem)]"
        aria-label="Ghi chú và tổng tiền"
      >
        <dl className="space-y-2 rounded-md border p-4 text-sm">
          <dt className="font-medium">Ghi chú</dt>
          <dd className="whitespace-pre-wrap wrap-break-word">
            {draft.note || "—"}
          </dd>
          {draft.journalMemo && (
            <>
              <dt className="pt-2 font-medium">Diễn giải bút toán</dt>
              <dd>{draft.journalMemo}</dd>
            </>
          )}
        </dl>
        <dl className="space-y-3 rounded-md border p-4 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Thuế</dt>
            <dd className="tabular-nums">
              {formatDraftMoney(draft.vat, draft.foreignVat, draft.currency)}
            </dd>
          </div>
          <div className="flex justify-between gap-3 border-t pt-3 font-semibold">
            <dt>Tổng tiền thanh toán</dt>
            <dd className="tabular-nums">
              {formatDraftMoney(
                draft.total,
                draft.foreignTotal,
                draft.currency,
              )}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

function Field({
  label,
  value,
}: {
  label: string;
  value: string | number | null;
}) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-break-word font-medium">
        {value === null || value === "" ? "—" : value}
      </dd>
    </>
  );
}
