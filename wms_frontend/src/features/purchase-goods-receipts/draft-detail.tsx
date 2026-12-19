"use client";

import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { WarehouseDetailPanel } from "@/components/warehouse-list/warehouse-list-detail";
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
import type { ReactNode } from "react";
import useSWR from "swr";
import { DraftLoadError } from "./draft-presentation";
import ReceiptSelectionDialog from "./receipt-selection-dialog";
import PurchaseSapDialog from "./purchase-sap-dialog";

const lineColumns = [
  "STT",
  "Mã hàng hóa",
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
];
const infoSectionClassName =
  "grid gap-4 border-b border-gray-200 pb-4 @2xl:grid-cols-2";
const lotQuantityFormatter = new Intl.NumberFormat("vi-VN", {
  useGrouping: false,
  maximumFractionDigits: 3,
});

export default function PurchaseGoodsReceiptDetail({
  docEntry,
}: {
  docEntry: number;
}) {
  const access = useWarehouseReceiptAccess();
  const canRead = access.scope === "all";
  const canPost = access.permissions?.permissionKeys.includes(
    "purchase-goods-receipts.post-sap",
  );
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
    <WarehouseDetailPanel
      listHref={purchaseGoodsReceiptsPath}
      listLabel="Phiếu nhập kho hàng mua nháp"
      title={draft ? `#${draft.docNum}` : `SAP #${docEntry}`}
      actions={
        canRead &&
        !error &&
        draft?.documentStatus === "bost_Open" && (
          <>
            {!draft.sapState && (
              <ReceiptSelectionDialog
                key={docEntry}
                draft={draft}
                cacheScope={access.cacheScope}
                onSaved={(receiptSelection) => {
                  void mutate(
                    (current) => ({ ...(current ?? draft), receiptSelection }),
                    { revalidate: false },
                  );
                }}
                onConflict={() => void mutate().catch(() => {})}
              />
            )}
            {canPost && draft.sapState !== "posted" && (
              <PurchaseSapDialog
                key={`sap-${docEntry}`}
                draft={draft}
                cacheScope={access.cacheScope}
                refresh={() => void mutate().catch(() => {})}
              />
            )}
          </>
        )
      }
    >
      {access.loading || isLoading ? (
        <DraftDetailSkeleton />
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
        draft && (
          <>
            {draft.sapState && (
              <div
                role="status"
                className="mx-4 mt-2 rounded-md border bg-muted p-3 text-sm"
              >
                {draft.sapState === "posted"
                  ? `Đã nhập kho trên SAP · Phiếu #${draft.sapDocNum} · DocEntry ${draft.sapDocEntry}`
                  : draft.sapState === "patching"
                    ? "Đang cập nhật lô trên phiếu nháp SAP."
                    : "Chờ đối soát phiếu nhập kho SAP. Phân bổ đã được khóa."}
              </div>
            )}
            <DraftContent draft={draft} />
          </>
        )
      )}
    </WarehouseDetailPanel>
  );
}

function DraftDetailSkeleton() {
  return (
    <>
      <p role="status" className="sr-only">
        Đang tải chi tiết phiếu nháp…
      </p>
      <div className="space-y-4" aria-hidden="true">
        <div className={infoSectionClassName}>
          {[5, 4].map((fieldCount, column) => (
            <div
              key={column}
              className="grid grid-cols-[2fr_3fr] gap-x-4 gap-y-2"
            >
              {Array.from({ length: fieldCount * 2 }, (_, field) => (
                <Skeleton key={field} className="h-5 w-full" />
              ))}
            </div>
          ))}
          <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-4 gap-y-2 border-t border-gray-200 pt-3 @2xl:col-span-2">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        </div>
        <DraftItemsTable>
          {Array.from({ length: 3 }, (_, row) => (
            <TableRow key={row} className="hover:bg-transparent">
              {lineColumns.map((label) => (
                <TableCell key={label}>
                  <Skeleton className="h-5 w-full min-w-8" />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </DraftItemsTable>
      </div>
    </>
  );
}

function DraftItemsTable({
  count,
  children,
}: {
  count?: number;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby="items-title">
      <h2
        id="items-title"
        className="border-b border-gray-200 pb-2 text-sm font-semibold"
      >
        Hàng hóa
        {count !== undefined && (
          <span className="ml-1 font-normal text-muted-foreground">
            ({count})
          </span>
        )}
      </h2>
      <Table aria-labelledby="items-title">
        <TableHeader>
          <TableRow>
            {lineColumns.map((label) => (
              <TableHead key={label} scope="col">
                {label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </section>
  );
}

function DraftContent({ draft }: { draft: PurchaseGoodsReceiptDraftDetail }) {
  const rows = getDisplayRows(draft);
  return (
    <div className="space-y-4">
      <section className={infoSectionClassName} aria-label="Thông tin phiếu">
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
        </dl>
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-2 border-t border-gray-200 pt-3 text-sm @2xl:col-span-2 [&>dd]:whitespace-pre-wrap">
          <Field label="Ghi chú" value={draft.note} />
          <Field label="Diễn giải bút toán" value={draft.journalMemo} />
        </dl>
      </section>

      <DraftItemsTable count={rows.length}>
        {rows.map(
          (
            { key, line, allocatedQuantity, showLineQuantity, lotDescription },
            index,
          ) => {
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
              <TableRow key={key}>
                <TableCell>{index + 1}</TableCell>
                <TableCell className="font-medium">
                  {line.itemCode || "—"}
                </TableCell>
                <TableCell className="min-w-48 whitespace-normal">
                  {line.description || "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {showLineQuantity &&
                    (formatReceiptQuantity(line.quantity) || "—")}
                  {allocatedQuantity != null && (
                    <div className="text-xs text-muted-foreground">
                      Phân bổ: {formatReceiptQuantity(allocatedQuantity)}
                    </div>
                  )}
                </TableCell>
                <TableCell>{line.unit || "—"}</TableCell>
                <TableCell>{line.warehouse || "—"}</TableCell>
                <TableCell>{line.lotNumber || batchNumbers || "—"}</TableCell>
                <TableCell>
                  {formatExpiryDate(line.expiryDate) || expiryDates || "—"}
                </TableCell>
                <TableCell className="max-w-64 whitespace-normal">
                  {lotDescription || batchNotes || "—"}
                </TableCell>
                <TableCell className="max-w-64 whitespace-normal">
                  {line.note || "—"}
                </TableCell>
                <TableCell>{line.lotNote || "—"}</TableCell>
                <TableCell>{line.productionDateNote || "—"}</TableCell>
              </TableRow>
            );
          },
        )}
        {rows.length === 0 && (
          <TableRow>
            <TableCell
              colSpan={lineColumns.length}
              className="px-4 py-6 text-center text-muted-foreground"
            >
              Phiếu chưa có dòng hàng.
            </TableCell>
          </TableRow>
        )}
      </DraftItemsTable>
    </div>
  );
}

function getDisplayRows(draft: PurchaseGoodsReceiptDraftDetail) {
  return draft.lines.flatMap((line) => {
    const selected = (draft.receiptSelection?.items ?? []).filter(
      (receipt) => receipt.lineNumber === line.lineNumber,
    );
    if (!selected.length)
      return [
        {
          key: String(line.lineNumber),
          line,
          allocatedQuantity: null,
          showLineQuantity: true,
          lotDescription: "",
        },
      ];
    return selected.map((receipt, index) => {
      const manufacturerLot = receipt.manufacturerLot?.trim();
      const quantity = receipt.allocatedQuantity;
      return {
        key: `${line.lineNumber}:${receipt.receiptId}`,
        allocatedQuantity: quantity,
        showLineQuantity: index === 0,
        lotDescription: [
          manufacturerLot ? `Lô NSX${manufacturerLot}` : "",
          quantity == null ? "" : `SL ${lotQuantityFormatter.format(quantity)}`,
        ]
          .filter(Boolean)
          .join(" - "),
        line: {
          ...line,
          description: receipt.description || line.description,
          lotNumber: receipt.lotNumber || line.lotNumber,
          expiryDate: receipt.expiryDate || line.expiryDate,
        },
      };
    });
  });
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
