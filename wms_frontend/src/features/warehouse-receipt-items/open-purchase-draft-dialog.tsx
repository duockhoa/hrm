"use client";

import { FolderOpen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { OptionListSkeleton } from "@/components/ui/option-list-skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  purchaseGoodsReceiptsPath,
  purchaseGoodsReceiptsService,
} from "@/services/purchase-goods-receipts.service";
import { formatExpiryDate } from "./receipt-formatters";

export default function OpenPurchaseDraftDialog({
  itemCode,
  cacheScope,
}: {
  itemCode: string;
  cacheScope: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<number | null>(null);
  const { data, error, isLoading, mutate } = useSWR(
    open ? [purchaseGoodsReceiptsPath, "by-item", itemCode, cacheScope] : null,
    () => purchaseGoodsReceiptsService.listByItemCode(itemCode),
    { shouldRetryOnError: false },
  );
  const selected = error
    ? undefined
    : data?.find((draft) => draft.docEntry === selection);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setSelection(null);
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex cursor-pointer flex-col items-center p-0.5 md:p-1"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-500 text-white hover:bg-blue-600 md:h-10 md:w-10">
            <FolderOpen aria-hidden="true" className="size-5" />
          </span>
          <span className="mt-1 w-[90px] text-center text-[12px] font-semibold leading-tight text-gray-700 md:text-[14px]">
            Đến PNK nháp
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Chọn phiếu nhập kho nháp</DialogTitle>
          <DialogDescription>Phiếu có mã hàng {itemCode}</DialogDescription>
        </DialogHeader>
        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 text-sm"
          >
            Không thể tải phiếu nhập kho nháp.
            <Button
              variant="outline"
              size="sm"
              onClick={() => void mutate().catch(() => {})}
            >
              Thử lại
            </Button>
          </div>
        ) : isLoading && !data ? (
          <OptionListSkeleton
            label="Đang tải phiếu nhập kho nháp"
            variant="cards"
          />
        ) : data?.length ? (
          <fieldset className="min-h-0 space-y-2 overflow-y-auto p-1">
            <legend className="sr-only">Phiếu nhập kho nháp</legend>
            {data.map((draft) => (
              <label
                key={draft.docEntry}
                className="flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm has-checked:border-primary has-checked:bg-muted"
              >
                <input
                  type="radio"
                  name="purchase-draft"
                  className="mt-1 accent-primary"
                  checked={selection === draft.docEntry}
                  onChange={() => setSelection(draft.docEntry)}
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    #{draft.docNum} · SAP {draft.docEntry}
                  </span>
                  <span className="block break-words text-muted-foreground">
                    {draft.supplierName || draft.supplierCode || "—"}
                    {draft.postingDate
                      ? " · " + formatExpiryDate(draft.postingDate)
                      : ""}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p role="status" className="text-sm">
            Không có phiếu nháp nào chứa mã hàng {itemCode}.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Hủy
          </Button>
          <Button
            disabled={!selected}
            onClick={() => {
              if (!selected) return;
              setOpen(false);
              router.push(`${purchaseGoodsReceiptsPath}/${selected.docEntry}`);
            }}
          >
            OK
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
