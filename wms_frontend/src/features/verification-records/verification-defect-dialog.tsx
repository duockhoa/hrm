"use client";

import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import service, {
  type VerificationDefect,
} from "@/services/warehouse-verification-records.service";
import VerificationDefectFields, {
  readVerificationDefect,
  validateVerificationDefect,
} from "./verification-defect-fields";
import {
  verificationError,
  verificationImageGallery,
} from "./verification-record-format";

type DefectAction =
  { type: "add" } | { type: "edit" | "delete"; defect: VerificationDefect };

export default function VerificationDefectDialog({
  recordId,
  action,
  onClose,
  onSaved,
}: {
  recordId: number;
  action: DefectAction;
  onClose: () => void;
  onSaved: (defect: VerificationDefect | null, removedId?: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [removedImageIds, setRemovedImageIds] = useState<number[]>([]);
  const defect = "defect" in action ? action.defect : undefined;
  const deleting = action.type === "delete";
  const images = defect
    ? verificationImageGallery(recordId, defect).filter(
        (image) => !removedImageIds.includes(image.id),
      )
    : [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (deleting && defect) {
      setBusy(true);
      try {
        await service.deleteDefect(recordId, defect.id);
        toast.success("Đã xóa chi tiết lỗi.");
        onSaved(null, defect.id);
      } catch (error) {
        setError(verificationError(error, "Không thể xóa chi tiết lỗi."));
      } finally {
        setBusy(false);
      }
      return;
    }

    const payload = readVerificationDefect(new FormData(event.currentTarget));
    const validationError = validateVerificationDefect(payload);
    if (validationError) {
      setError(validationError);
      return;
    }

    setBusy(true);
    try {
      const saved = defect
        ? await service.updateDefect(
            recordId,
            defect.id,
            payload,
            files,
            removedImageIds,
          )
        : await service.createDefect(recordId, payload, files);
      toast.success(
        defect ? "Đã cập nhật chi tiết lỗi." : "Đã thêm chi tiết lỗi.",
      );
      onSaved(saved);
    } catch (error) {
      setError(verificationError(error, "Không thể lưu chi tiết lỗi."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent
      className="max-h-[calc(100dvh-2rem)] overflow-x-hidden overflow-y-auto"
      showCloseButton={!busy}
      onInteractOutside={(event) => {
        if (busy) event.preventDefault();
      }}
      onEscapeKeyDown={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {deleting
            ? "Xóa chi tiết lỗi"
            : defect
              ? "Sửa chi tiết lỗi"
              : "Thêm chi tiết lỗi"}
        </DialogTitle>
        <DialogDescription>
          {deleting
            ? `Xác nhận xóa lỗi “${defect?.defect_description}” khỏi biên bản.`
            : "Ghi nhận số lượng, loại sai lỗi và đề nghị xử lý."}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="min-w-0 space-y-4">
        {!deleting && (
          <VerificationDefectFields
            initialValue={defect}
            files={files}
            images={images}
            disabled={busy}
            onFilesChange={setFiles}
            onRemoveImage={(imageId) =>
              setRemovedImageIds((ids) => [...ids, imageId])
            }
          />
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            Hủy
          </Button>
          <Button
            type="submit"
            variant={deleting ? "destructive" : "default"}
            disabled={busy}
          >
            {deleting
              ? busy
                ? "Đang xóa…"
                : "Xóa chi tiết"
              : busy
                ? "Đang lưu…"
                : "Lưu chi tiết"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

export type { DefectAction };
