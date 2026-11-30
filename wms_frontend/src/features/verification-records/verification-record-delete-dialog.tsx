"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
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
import service from "@/services/warehouse-verification-records.service";
import { verificationError } from "./verification-record-format";

export default function VerificationRecordDeleteDialog({
  id,
  recordCode,
  onDeleted,
}: {
  id: number;
  recordCode: string;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  function changeOpen(next: boolean) {
    if (deleting) return;
    setError("");
    setOpen(next);
  }

  async function deleteRecord() {
    if (deleting) return;
    setDeleting(true);
    setError("");
    try {
      await service.deleteRecord(id);
      setOpen(false);
      toast.success("Đã xóa biên bản xác minh.");
      onDeleted();
    } catch (error) {
      setError(verificationError(error, "Không thể xóa biên bản xác minh."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="px-2 text-red-700 hover:bg-red-50 hover:text-red-800 sm:px-3"
          aria-label="Xóa biên bản"
          title="Xóa biên bản"
        >
          <Trash2 className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Xóa biên bản</span>
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={!deleting}>
        <DialogHeader>
          <DialogTitle>Xóa biên bản {recordCode}?</DialogTitle>
          <DialogDescription>
            Biên bản, các chi tiết lỗi và ảnh minh chứng sẽ bị xóa vĩnh viễn.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={deleting}
            onClick={() => changeOpen(false)}
          >
            Hủy
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleting}
            onClick={() => void deleteRecord()}
          >
            {deleting ? "Đang xóa…" : "Xác nhận xóa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
