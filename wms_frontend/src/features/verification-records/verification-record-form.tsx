"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import useSWRInfinite from "swr/infinite";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_RECEIPT_IMAGES_PER_UPLOAD } from "@/features/warehouse-receipt-items/receipt-attachments";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { RecordListPage } from "@/hooks/use-infinite-record-list";
import { API_ROUTES } from "@/lib/api-routes";
import service, {
  type VerificationDefectDraft,
  type VerificationParticipant,
  type VerificationSubject,
} from "@/services/warehouse-verification-records.service";
import useUserStore from "@/store/user.store";
import {
  readVerificationDefect,
  validateVerificationDefect,
} from "./verification-defect-fields";
import VerificationDefectTable, {
  type VerificationDefectRow,
  verificationDefectRowPrefix,
} from "./verification-defect-table";
import VerificationParticipantPicker from "./verification-participant-picker";
import {
  formatVerificationDate,
  verificationError,
} from "./verification-record-format";

const locationOptions = [
  "Nhà máy CTy CP Dược Khoa Bắc Ninh",
  "Kho I -Nhà máy Cty CP Dược Khoa",
  "Kho II -Nhà máy Cty CP Dược Khoa",
  "Kho III -Nhà máy Cty CP Dược Khoa",
  "Kho TP -Nhà máy Cty CP Dược Khoa",
  "Kho BBC1 -Nhà máy Cty CP Dược Khoa",
  "Phòng ĐBCL - Cty CP Dược Khoa",
];
const customLocationOption = "other";

function subjectReference(subject: VerificationSubject) {
  return subject.type === "receipt"
    ? `Dòng nhập #${subject.id}`
    : `Lệnh ${subject.reference || "#" + subject.id}`;
}

function subjectLabel(subject: VerificationSubject) {
  return subject.type === "receipt" ? "Nguyên liệu" : "Lô sản xuất";
}

function subjectDisplay(subject: VerificationSubject) {
  return `${subjectLabel(subject)} · ${subject.item_code} · Lô ${subject.lot_number || "—"}`;
}

function subjectKey(subject: VerificationSubject) {
  return `${subject.type}-${subject.id}`;
}

function hasMoreSubjects(page: RecordListPage<VerificationSubject>) {
  return page.data.length > 0 && page.page * page.limit < page.total;
}

export default function VerificationRecordForm({
  onCancel,
  onSaved,
  fixedSubject,
}: {
  onCancel: () => void;
  onSaved: () => void;
  fixedSubject?: VerificationSubject;
}) {
  const router = useRouter();
  const enteredBy = useUserStore(
    (state) => state.user?.name || state.user?.username || "",
  );
  const [location, setLocation] = useState("");
  const [customLocation, setCustomLocation] = useState("");
  const [subjectsOpen, setSubjectsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim());
  const searchPending = query !== search.trim();
  const [selected, setSelected] = useState<VerificationSubject | null>(null);
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [participants, setParticipants] = useState<VerificationParticipant[]>(
    [],
  );
  const [defectRows, setDefectRows] = useState<VerificationDefectRow[]>([]);
  const [expandedDefectId, setExpandedDefectId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const submitting = useRef(false);

  const { data, error, isLoading, isValidating, mutate, size, setSize } =
    useSWRInfinite(
      (index, previous: RecordListPage<VerificationSubject> | null) => {
        if (
          fixedSubject ||
          !subjectsOpen ||
          searchPending ||
          (previous && !hasMoreSubjects(previous))
        ) {
          return null;
        }
        return [
          API_ROUTES.warehouseVerificationRecords.subjects,
          query,
          index + 1,
        ] as const;
      },
      ([, text, pageNumber]) => service.subjects(text, pageNumber),
      {
        revalidateFirstPage: false,
        revalidateOnFocus: false,
        shouldRetryOnError: false,
      },
    );
  const subjects = useMemo(
    () =>
      Array.from(
        new Map(
          data?.flatMap((page) =>
            page.data.map((subject) => [subjectKey(subject), subject] as const),
          ),
        ).values(),
      ),
    [data],
  );
  const lastPage = data?.[data.length - 1];

  function changeSubjectsOpen(open: boolean) {
    setSubjectsOpen(open);
    if (!open) setSearch("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const resolvedLocation =
      location === customLocationOption ? customLocation.trim() : location;
    const subject = fixedSubject ?? selected;
    if (!resolvedLocation || !subject) {
      setSaveError(
        !resolvedLocation && location === customLocationOption
          ? "Nhập địa điểm lập."
          : fixedSubject
            ? "Chọn địa điểm lập."
            : "Chọn địa điểm lập và đối tượng xác minh.",
      );
      return;
    }
    const form = new FormData(event.currentTarget);
    const defects: VerificationDefectDraft[] = [];
    let imageCount = 0;
    for (const [index, { id, files }] of defectRows.entries()) {
      const detail = readVerificationDefect(
        form,
        verificationDefectRowPrefix(id),
      );
      if (!files.length && !Object.values(detail).some(Boolean)) continue;
      const error = validateVerificationDefect(detail);
      if (error) {
        setExpandedDefectId(id);
        setSaveError(`Lỗi ${index + 1}. ${error}`);
        return;
      }
      defects.push({ detail, files });
      imageCount += files.length;
    }
    if (imageCount > MAX_RECEIPT_IMAGES_PER_UPLOAD) {
      setSaveError(
        `Mỗi biên bản được lưu tối đa ${MAX_RECEIPT_IMAGES_PER_UPLOAD} ảnh minh chứng trong lần tạo.`,
      );
      return;
    }
    submitting.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const record = await service.create(
        {
          location: resolvedLocation,
          participant_user_ids: participants.map(({ id }) => id),
          ...(subject.type === "receipt"
            ? { warehouse_receipt_item_id: subject.id }
            : { production_order_id: subject.id }),
        },
        defects,
      );
      toast.success(`Đã tạo biên bản ${record.record_code}.`);
      onSaved();
      router.push(`/verification-records/${record.id}`);
    } catch (error) {
      setSaveError(
        verificationError(error, "Không thể lưu biên bản. Vui lòng thử lại."),
      );
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <DialogContent
      className="max-h-[calc(100dvh-2rem)] overflow-x-hidden overflow-y-auto sm:max-w-2xl"
      aria-describedby={undefined}
      showCloseButton={!saving}
      onEscapeKeyDown={(event) => {
        if (submitting.current || subjectsOpen || participantsOpen) {
          event.preventDefault();
        }
        if (subjectsOpen) changeSubjectsOpen(false);
      }}
      onInteractOutside={(event) => {
        if (submitting.current) event.preventDefault();
      }}
    >
      <DialogHeader className="px-4">
        <DialogTitle className="text-center text-xl">
          Tạo biên bản xác minh
        </DialogTitle>
      </DialogHeader>
      <form ref={formRef} onSubmit={submit} className="min-w-0 space-y-4">
        <fieldset disabled={saving} className="min-w-0 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="verification-location">Địa điểm lập</Label>
            <select
              id="verification-location"
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              required
            >
              <option value="" disabled>
                Chọn địa điểm lập
              </option>
              {locationOptions.map((option) => (
                <option key={option}>{option}</option>
              ))}
              <option value={customLocationOption}>Khác</option>
            </select>
          </div>
          {location === customLocationOption && (
            <div className="space-y-2">
              <Label htmlFor="verification-custom-location">
                Nhập địa điểm lập
              </Label>
              <Input
                id="verification-custom-location"
                value={customLocation}
                onChange={(event) => setCustomLocation(event.target.value)}
                maxLength={255}
                required
              />
            </div>
          )}

          {fixedSubject ? (
            <div
              className="space-y-2"
              role="group"
              aria-labelledby="fixed-verification-subject"
            >
              <p id="fixed-verification-subject" className="text-sm font-medium">
                Đối tượng xác minh
              </p>
              <div className="break-words rounded-md border bg-muted/30 px-3 py-2 text-sm">
                <p>{fixedSubject.item_name}</p>
                <p className="text-muted-foreground">
                  {subjectDisplay(fixedSubject)}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="verification-subject-search">
                Chọn đối tượng xác minh
              </Label>
              <Combobox
                open={subjectsOpen}
                onOpenChange={changeSubjectsOpen}
                autoHighlight
                filter={null}
                items={subjects}
                value={selected}
                onValueChange={(subject) => {
                  setSelected(subject);
                  setSaveError("");
                }}
                onInputValueChange={(value, { reason }) => {
                  if (reason === "input-change" || reason === "input-clear") {
                    setSearch(value);
                  }
                }}
                itemToStringLabel={subjectDisplay}
                isItemEqualToValue={(item, value) =>
                  item.type === value.type && item.id === value.id
                }
                disabled={saving}
              >
                <ComboboxInput
                  id="verification-subject-search"
                  className="w-full"
                  maxLength={200}
                  placeholder="Mã lệnh, mã hàng, tên hàng hoặc số lô"
                  showTrigger={false}
                  showClear
                />
                {subjectsOpen && (
                  <ComboboxContent portalContainer={formRef}>
                    {searchPending || (isLoading && !data) ? (
                      <p role="status" className="p-2 text-sm text-gray-500">
                        Đang tải đối tượng…
                      </p>
                    ) : (!error || subjects.length > 0) && (
                      <>
                        <ComboboxEmpty>
                          Không tìm thấy đối tượng phù hợp.
                        </ComboboxEmpty>
                        <ComboboxList
                          className="max-h-[min(14rem,calc(var(--available-height)-3.5rem))]"
                          onScroll={(event) => {
                            if (
                              !lastPage ||
                              !hasMoreSubjects(lastPage) ||
                              isValidating ||
                              error
                            ) return;
                            const { scrollHeight, scrollTop, clientHeight } =
                              event.currentTarget;
                            if (scrollHeight - scrollTop - clientHeight <= 40) {
                              void setSize(size + 1).catch(() => {});
                            }
                          }}
                        >
                          {(subject: VerificationSubject) => (
                            <ComboboxItem
                              key={subjectKey(subject)}
                              value={subject}
                            >
                              <div className="min-w-0 break-words">
                                <span className="block font-medium">
                                  {subject.item_code} · {subject.item_name}
                                </span>
                                <span className="block text-gray-600">
                                  {subjectLabel(subject)} ·{" "}
                                  {subjectReference(subject)} · Lô{" "}
                                  {subject.lot_number || "—"} ·{" "}
                                  {formatVerificationDate(subject.date)}
                                </span>
                              </div>
                            </ComboboxItem>
                          )}
                        </ComboboxList>
                        {data && isValidating && size > data.length && (
                          <p role="status" className="p-2 text-sm text-gray-500">
                            Đang tải thêm đối tượng…
                          </p>
                        )}
                      </>
                    )}
                    {error && (
                      <div className="flex flex-wrap items-center gap-2 p-2 text-sm">
                        <p role="alert">
                          {verificationError(
                            error,
                            "Không thể tải đối tượng xác minh.",
                          )}
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void mutate().catch(() => {})}
                        >
                          Thử lại
                        </Button>
                      </div>
                    )}
                  </ComboboxContent>
                )}
              </Combobox>
            </div>
          )}
          <VerificationParticipantPicker
            value={participants}
            onChange={setParticipants}
            open={participantsOpen}
            onOpenChange={setParticipantsOpen}
            portalContainer={formRef}
            disabled={saving}
          />
          <VerificationDefectTable
            rows={defectRows}
            setRows={setDefectRows}
            expandedId={expandedDefectId}
            onExpandedChange={setExpandedDefectId}
            disabled={saving}
          />
          <div className="space-y-2">
            <Label htmlFor="verification-entered-by">Người tạo</Label>
            <Input id="verification-entered-by" value={enteredBy} readOnly />
          </div>
        </fieldset>
        {saveError && (
          <p role="alert" className="text-sm text-red-700">
            {saveError}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={saving}
          >
            Hủy
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Đang lưu…" : "Lưu biên bản"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
