"use client";

import { Loader2, Mail } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import service from "@/services/warehouse-verification-records.service";
import { verificationError } from "./verification-record-format";

export default function VerificationReceiptEmailButton({
  id,
  recordCode,
}: {
  id: number;
  recordCode: string;
}) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  function changeOpen(next: boolean) {
    if (submitting.current) return;
    setError("");
    setOpen(next);
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const data = new FormData(event.currentTarget);
    const recipient = String(data.get("recipient") ?? "").trim();
    submitting.current = true;
    setSending(true);
    setError("");
    try {
      await service.sendPdfEmail(id, { recipient });
      setOpen(false);
      toast.success(`Đã gửi biên bản đến ${recipient}.`);
    } catch (error) {
      setError(
        verificationError(
          error,
          "Chưa xác nhận được thư đã gửi. Hãy kiểm tra hộp thư đã gửi trước khi thử lại.",
        ),
      );
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="px-2 sm:px-3"
          aria-label="Gửi email"
          title="Gửi email"
        >
          <Mail className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Gửi email</span>
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={!sending}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        onEscapeKeyDown={(event) => {
          if (submitting.current) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (submitting.current) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Gửi biên bản qua email</DialogTitle>
          <DialogDescription>
            Tiêu đề, nội dung và PDF được tạo từ biên bản đã lưu.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={send} className="min-w-0 space-y-4">
          <fieldset disabled={sending} className="min-w-0 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="verification-email-recipient">Người nhận</Label>
              <Input
                id="verification-email-recipient"
                name="recipient"
                type="email"
                autoComplete="off"
                maxLength={254}
                required
              />
            </div>
          </fieldset>
          <p className="rounded-md border px-3 py-2 text-sm break-all">
            bien-ban-xac-minh-{recordCode}.pdf
          </p>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={sending} onClick={() => changeOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={sending}>
              {sending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {sending ? "Đang gửi…" : "Gửi email"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
