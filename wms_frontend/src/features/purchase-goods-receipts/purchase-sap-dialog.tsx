"use client";

import { useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { PackageCheck } from "lucide-react";
import { useSWRConfig } from "swr";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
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
import {
  purchaseSap,
  purchaseGoodsReceiptsPath,
  type PurchasePreview,
  type PurchaseGoodsReceiptDraftDetail,
} from "@/services/purchase-goods-receipts.service";

export default function PurchaseSapDialog({
  draft,
  cacheScope,
  refresh,
}: {
  draft: PurchaseGoodsReceiptDraftDetail;
  cacheScope: string;
  refresh: () => void;
}) {
  const { mutate } = useSWRConfig();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [username, setUsername] = useState("");
  const [login, setLogin] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<PurchasePreview>();
  const pending = Boolean(draft.sapState);
  const ready =
    draft.lines.length > 0 &&
    draft.lines.every((line) => {
      const sum = draft.receiptSelection.items
        .filter((item) => item.lineNumber === line.lineNumber)
        .reduce(
          (total, item) =>
            total + Math.round((item.allocatedQuantity ?? 0) * 1000),
          0,
        );
      return sum > 0 && sum === Math.round((line.quantity ?? 0) * 1000);
    });

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await action();
    } catch (err) {
      setPreview(undefined);
      const response = isAxiosError(err) ? err.response : undefined;
      if (response?.status === 428) {
        setLogin(true);
        setError("Vui lòng đăng nhập lại SAP.");
      } else {
        const message = response?.data?.message;
        setError(
          typeof message === "string"
            ? message
            : "Chưa nhận được kết quả. Hãy tải lại phiếu để kiểm tra trạng thái.",
        );
      }
      if (response?.status === 409 || !response) refresh();
    } finally {
      setBusy("");
    }
  }

  async function prepare(account: { active: boolean; username?: string }) {
    setUsername(account.username ?? "");
    setLogin(!account.active);
    if (!account.active || pending) return;
    const data = await purchaseSap.preview(draft.docEntry);
    if (data.revision !== draft.receiptSelection.revision) {
      refresh();
      setError("Phân bổ đã thay đổi. Hãy mở lại phiếu để kiểm tra.");
      return;
    }
    setPreview(data);
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    event.currentTarget.reset();
    void run("Đang đăng nhập SAP…", async () => {
      await prepare(
        await purchaseSap.login(String(form.get("username")), password),
      );
    });
  }

  function confirm() {
    if (busy || (!preview && !pending)) return;
    void run(
      pending ? "Đang đối soát…" : "Đang ghi nhận trên SAP…",
      async () => {
        try {
          const result = await purchaseSap.submit(
            draft.docEntry,
            pending ? undefined : preview?.token,
          );
          if (result.state === "posted")
            toast.success(
              `Đã nhập kho SAP · Phiếu #${result.docNum} · DocEntry ${result.docEntry}`,
            );
          else if (result.state === "reset")
            toast.info(
              "Đã mở lại phiếu nháp. Hãy kiểm tra phân bổ trước khi ghi nhận.",
            );
          else toast.info(`Chờ đối soát SAP · Mã ${result.reference}`);
          setOpen(false);
        } finally {
          refresh();
          void mutate([purchaseGoodsReceiptsPath, cacheScope]).catch(() => {});
        }
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        setPreview(undefined);
        setLogin(false);
        setUsername("");
        if (next)
          void run("Đang kiểm tra SAP…", async () =>
            prepare(await purchaseSap.session()),
          );
      }}
    >
      <DialogTrigger asChild>
        <Button
          size="sm"
          className="text-xs"
          disabled={!pending && !ready}
          title={
            !pending && !ready ? "Cần lưu đủ phân bổ trên từng dòng" : undefined
          }
        >
          <PackageCheck className="size-4" />
          {pending ? "Đối soát SAP" : "Ghi nhận nhập kho SAP"}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="flex max-h-[90dvh] flex-col sm:max-w-3xl"
        showCloseButton={!busy}
      >
        <DialogHeader>
          <DialogTitle>
            {pending
              ? "Đối soát phiếu nhập kho SAP"
              : "Ghi nhận nhập kho hàng mua"}
          </DialogTitle>
          <DialogDescription>
            Phiếu nháp #{preview?.docNum ?? draft.docNum} · SAP {draft.docEntry}{" "}
            · {preview?.supplierCode ?? draft.supplierCode} ·{" "}
            {formatExpiryDate(preview?.postingDate ?? draft.postingDate)}
          </DialogDescription>
        </DialogHeader>
        {login ? (
          <form className="grid gap-3" onSubmit={signIn}>
            <label className="grid gap-1 text-sm">
              Tài khoản SAP
              <Input
                name="username"
                autoComplete="username"
                required
                defaultValue={username}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Mật khẩu SAP
              <Input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <Button disabled={!!busy}>Đăng nhập SAP</Button>
          </form>
        ) : (
          username && (
            <div className="flex items-center justify-between text-sm">
              <span>
                Tài khoản SAP · <strong>{username}</strong>
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={!!busy}
                onClick={() => {
                  setPreview(undefined);
                  setLogin(true);
                  setError("");
                }}
              >
                Đổi tài khoản
              </Button>
            </div>
          )
        )}
        {preview && (
          <div className="min-h-0 overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  {[
                    "Dòng / Hàng",
                    "Đơn mua (ID)",
                    "Kho",
                    "Lô",
                    "Hạn dùng",
                    "SL phân bổ",
                  ].map((title) => (
                    <TableHead key={title}>{title}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.lines.flatMap((line) =>
                  line.batches.map((batch) => (
                    <TableRow key={line.lineNumber + ":" + batch.number}>
                      <TableCell>
                        {line.lineNumber + 1} · {line.itemCode}
                      </TableCell>
                      <TableCell>{line.baseEntry ?? "—"}</TableCell>
                      <TableCell>{line.warehouse}</TableCell>
                      <TableCell>
                        {batch.number}
                        <div className="text-xs text-muted-foreground">
                          {line.tracked
                            ? batch.existing
                              ? "Đã có trên SAP"
                              : "Tạo mới"
                            : "SAP không quản lý lô"}
                        </div>
                      </TableCell>
                      <TableCell>
                        {formatExpiryDate(batch.expiryDate) || "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatReceiptQuantity(batch.allocated)} {line.unit}
                        {batch.quantity !== batch.allocated && (
                          <div className="text-xs">
                            SL tồn kho{" "}
                            {batch.quantity.toLocaleString("vi-VN", {
                              maximumFractionDigits: 6,
                            })}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  )),
                )}
              </TableBody>
            </Table>
          </div>
        )}
        {preview && (
          <p className="text-sm text-muted-foreground">
            Khi xác nhận, WMS sẽ lưu mã đối soát vào Reference2, cập nhật lô
            trên phiếu nháp và chuyển phiếu thành phiếu nhập kho chính thức.
          </p>
        )}
        {busy && (
          <p role="status" className="text-sm">
            {busy}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={!!busy}
            onClick={() => setOpen(false)}
          >
            Đóng
          </Button>
          {!login && (pending || preview) && (
            <Button disabled={!!busy} onClick={confirm}>
              {pending ? "Kiểm tra kết quả" : "Xác nhận nhập kho SAP"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
