"use client";

import { type ComponentProps, type FormEvent, useState } from "react";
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
  type VerificationDefectDraft,
} from "@/services/warehouse-verification-records.service";
import VerificationDefectFields, {
  readVerificationDefect,
  type VerificationQuantityDefaults,
  validateVerificationDefect,
} from "./verification-defect-fields";
import {
  verificationError,
  verificationImageGallery,
} from "./verification-record-format";

type DefectAction =
  { type: "add" } | { type: "edit" | "delete"; defect: VerificationDefect };

type VerificationDefectDialogProps = {
  onClose: () => void;
  quantityDefaults?: VerificationQuantityDefaults;
} & (
  | {
      recordId: number;
      action: DefectAction;
      onSaved: (defect: VerificationDefect | null, removedId?: number) => void;
    }
  | {
      initialDraft?: VerificationDefectDraft;
      onSaveDraft: (draft: VerificationDefectDraft) => void;
      onCloseAutoFocus: ComponentProps<
        typeof DialogContent
      >["onCloseAutoFocus"];
    }
);

export default function VerificationDefectDialog(
  props: VerificationDefectDialogProps,
) {
  const { onClose } = props;
  const draftMode = "onSaveDraft" in props;
  const action = draftMode ? undefined : props.action;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [files, setFiles] = useState<File[]>(
    draftMode ? (props.initialDraft?.files ?? []) : [],
  );
  const [removedImageIds, setRemovedImageIds] = useState<number[]>([]);
  const defect = action && "defect" in action ? action.defect : undefined;
  const deleting = action?.type === "delete";
  const initialValue = draftMode ? props.initialDraft?.detail : defect;
  const images =
    !draftMode && defect
      ? verificationImageGallery(props.recordId, defect).filter(
          (image) => !removedImageIds.includes(image.id),
        )
      : [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    setError("");
    if (!draftMode && deleting && defect) {
      setBusy(true);
      try {
        await service.deleteDefect(props.recordId, defect.id);
        toast.success("Đã xóa chi tiết lỗi.");
        props.onSaved(null, defect.id);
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
    if (draftMode) {
      props.onSaveDraft({ detail: payload, files });
      return;
    }

    setBusy(true);
    try {
      const saved = defect
        ? await service.updateDefect(
            props.recordId,
            defect.id,
            payload,
            files,
            removedImageIds,
          )
        : await service.createDefect(props.recordId, payload, files);
      toast.success(
        defect ? "Đã cập nhật chi tiết lỗi." : "Đã thêm chi tiết lỗi.",
      );
      props.onSaved(saved);
    } catch (error) {
      setError(verificationError(error, "Không thể lưu chi tiết lỗi."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent
      {...(!deleting && { "aria-describedby": undefined })}
      className="max-h-[calc(100dvh-2rem)] overflow-x-hidden overflow-y-auto"
      showCloseButton={!busy}
      onCloseAutoFocus={draftMode ? props.onCloseAutoFocus : undefined}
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
            : initialValue
              ? "Sửa chi tiết lỗi"
              : "Thêm chi tiết lỗi"}
        </DialogTitle>
        {deleting && (
          <DialogDescription>
            {`Xác nhận xóa lỗi “${defect?.defect_description}” khỏi biên bản.`}
          </DialogDescription>
        )}
      </DialogHeader>
      <form onSubmit={submit} className="min-w-0 space-y-4">
        {!deleting && (
          <VerificationDefectFields
            initialValue={initialValue}
            quantityDefaults={props.quantityDefaults}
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
