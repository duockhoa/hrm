"use client";

import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import service, {
  type VerificationRecordDetail,
} from "@/services/warehouse-verification-records.service";
import VerificationLocationFields, {
  readVerificationLocation,
} from "./verification-location-fields";
import VerificationParticipantPicker from "./verification-participant-picker";
import { verificationError } from "./verification-record-format";

export default function VerificationRecordEditDialog({
  record,
  onClose,
  onSaved,
}: {
  record: VerificationRecordDetail;
  onClose: () => void;
  onSaved: (saved: VerificationRecordDetail) => void;
}) {
  const [participants, setParticipants] = useState(() =>
    record.participants.map(({ user }) => user),
  );
  const signedIds = new Set(
    record.participants.flatMap(({ user, approved_at }) =>
      approved_at ? [user.id] : [],
    ),
  );
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const location = readVerificationLocation(
      new FormData(event.currentTarget),
    );
    if (!location) {
      setError("Nhập địa điểm lập.");
      return;
    }
    submitting.current = true;
    setSaving(true);
    setError("");
    try {
      const saved = await service.update(record.id, {
        location,
        participant_user_ids: participants.map(({ id }) => id),
      });
      toast.success("Đã cập nhật biên bản xác minh.");
      onSaved(saved);
    } catch (error) {
      setError(
        verificationError(error, "Không thể cập nhật biên bản xác minh."),
      );
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <DialogContent
      aria-describedby={undefined}
      className="max-h-[calc(100dvh-2rem)] overflow-x-hidden overflow-y-auto sm:max-w-xl"
      showCloseButton={!saving}
      onEscapeKeyDown={(event) => {
        if (submitting.current || participantsOpen) event.preventDefault();
      }}
      onInteractOutside={(event) => {
        if (submitting.current) event.preventDefault();
      }}
    >
      <DialogHeader className="px-4">
        <DialogTitle className="text-center text-xl">
          Chỉnh sửa biên bản xác minh
        </DialogTitle>
      </DialogHeader>
      <form ref={formRef} onSubmit={submit} className="min-w-0 space-y-4">
        <fieldset disabled={saving} className="min-w-0 space-y-4">
          <VerificationLocationFields initialLocation={record.location} />
          <VerificationParticipantPicker
            value={participants}
            onChange={setParticipants}
            open={participantsOpen}
            onOpenChange={setParticipantsOpen}
            portalContainer={formRef}
            disabled={saving}
            signedIds={signedIds}
          />
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={onClose}
          >
            Hủy
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Đang lưu…" : "Lưu thay đổi"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
