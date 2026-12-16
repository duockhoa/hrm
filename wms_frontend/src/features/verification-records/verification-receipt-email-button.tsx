"use client";

import { Loader2, Mail } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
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
import { cn } from "@/lib/utils";
import service from "@/services/warehouse-verification-records.service";
import { verificationError } from "./verification-record-format";

export default function VerificationReceiptEmailButton({
  id,
  recordCode,
  approved,
  sent,
  onSent,
}: {
  id: number;
  recordCode: string;
  approved: boolean;
  sent: boolean;
  onSent: (sentAt: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const approvalHintId = useId();

  function changeOpen(next: boolean) {
    if (!approved || submitting.current) return;
    setError("");
    setOpen(next);
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!approved || submitting.current) return;
    submitting.current = true;
    setSending(true);
    setError("");
    try {
      const { recipients, email_sent_at } = await service.sendPdfEmail(id);
      onSent(email_sent_at);
      setOpen(false);
      toast.success(
        recipients.length <= 2
          ? `Đã gửi biên bản đến ${recipients.join(", ")}.`
          : `Đã gửi biên bản cho ${recipients.length} người nhận.`,
      );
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
    <Dialog open={approved && open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          disabled={!approved}
          aria-label="Gửi email"
          aria-describedby={approved ? undefined : approvalHintId}
          className="group inline-flex cursor-pointer flex-col items-center rounded-md p-0.5 disabled:cursor-not-allowed md:p-1"
        >
          <span
            className={cn(
              "flex size-9 items-center justify-center rounded-full text-white md:size-10",
              !approved && "bg-gray-400",
              approved &&
                (sent
                  ? "bg-green-600 group-hover:bg-green-700"
                  : "bg-blue-500 group-hover:bg-blue-600"),
            )}
          >
            <Mail className="size-5" aria-hidden="true" />
          </span>
          <span
            className={cn(
              "mt-1 w-[90px] text-center text-xs font-semibold leading-tight md:text-sm",
              sent ? "text-green-700" : "text-gray-700",
            )}
          >
            Gửi email
          </span>
          {!approved && (
            <span id={approvalHintId} className="mt-1 text-xs text-gray-600">
              Chờ phê duyệt
            </span>
          )}
        </button>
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
          <DialogTitle>
            {sent ? "Gửi lại biên bản qua email" : "Gửi biên bản qua email"}
          </DialogTitle>
          <DialogDescription>
            Hệ thống ưu tiên người nhận cá nhân, sau đó đến người nhận mặc định và email tài khoản của bạn.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={send} className="min-w-0 space-y-4">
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
              {sending ? "Đang gửi…" : sent ? "Gửi lại email" : "Gửi email"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
