"use client";

import { type ComponentProps, useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import ReceiptImagePicker from "@/features/warehouse-receipt-items/receipt-image-picker";
import {
  MAX_VERIFICATION_IMAGES_PER_UPLOAD,
  type VerificationDefect,
  type VerificationDefectInput,
  verificationDefectLabels,
} from "@/services/warehouse-verification-records.service";
import { formatVerificationDefectRate } from "./verification-record-format";

const quantityPattern = /^\d{1,9}(?:\.\d{1,3})?$/;

function normalizeQuantity(value: string) {
  return value.trim().replace(",", ".");
}

function validCheckedQuantity(value: string) {
  return quantityPattern.test(value) && Number(value) > 0;
}

function validDefectQuantity(value: string, checked: string) {
  return quantityPattern.test(value) && Number(value) <= Number(checked);
}

export function previewVerificationDefectRate(
  checked: string,
  defective: string,
) {
  const verifiedQuantity = normalizeQuantity(checked);
  const defectQuantity = normalizeQuantity(defective);
  if (
    !validCheckedQuantity(verifiedQuantity) ||
    !validDefectQuantity(defectQuantity, verifiedQuantity)
  ) {
    return "—";
  }

  return formatVerificationDefectRate(
    (Number(defectQuantity) * 100) / Number(verifiedQuantity),
  );
}

export type VerificationQuantityDefaults = {
  unit?: string | null;
  suggestedQuantity?: string | number | null;
};

export function readVerificationDefect(form: FormData): VerificationDefectInput {
  const readText = (name: string) => String(form.get(name) ?? "").trim();
  return {
    verified_quantity: normalizeQuantity(readText("verified_quantity")),
    defect_quantity: normalizeQuantity(readText("defect_quantity")),
    unit: readText("unit"),
    defect_description: readText("defect_description"),
    defect_type: readText("defect_type") as VerificationDefectInput["defect_type"],
    proposed_action: readText("proposed_action") || null,
    note: readText("note") || null,
  };
}

export function validateVerificationDefect(payload: VerificationDefectInput) {
  if (!validCheckedQuantity(payload.verified_quantity)) {
    return "Số lượng kiểm tra phải lớn hơn 0 và có tối đa 3 chữ số thập phân.";
  }
  if (!validDefectQuantity(payload.defect_quantity, payload.verified_quantity)) {
    return "Số lượng lỗi phải từ 0 đến số lượng kiểm tra và có tối đa 3 chữ số thập phân.";
  }
  if (!payload.unit) return "Chọn hoặc nhập đơn vị tính.";
  if (!payload.defect_description) return "Nhập mô tả lỗi.";
  if (!Object.hasOwn(verificationDefectLabels, payload.defect_type)) {
    return "Chọn loại sai lỗi.";
  }
  return null;
}

export default function VerificationDefectFields({
  initialValue,
  quantityDefaults,
  files,
  images = [],
  disabled,
  onFilesChange,
  onRemoveImage,
}: {
  initialValue?: VerificationDefectInput | VerificationDefect;
  quantityDefaults?: VerificationQuantityDefaults;
  files: File[];
  images?: ComponentProps<typeof ReceiptImagePicker>["images"];
  disabled: boolean;
  onFilesChange: (files: File[]) => void;
  onRemoveImage?: (id: number) => void;
}) {
  const suggestion = String(quantityDefaults?.suggestedQuantity ?? "");
  const [verifiedQuantity, setVerifiedQuantity] = useState(
    initialValue?.verified_quantity ??
      (validCheckedQuantity(suggestion) ? suggestion : ""),
  );
  const [defectQuantity, setDefectQuantity] = useState(
    initialValue?.defect_quantity ?? "",
  );
  const [unit, setUnit] = useState(initialValue?.unit ?? "");
  const rate = previewVerificationDefectRate(verifiedQuantity, defectQuantity);
  const unitOptionsId = useId();
  const unitOptions = new Set([
    quantityDefaults?.unit?.trim(),
    "Cái", "Viên", "Hộp", "Chai", "Gói", "kg", "g", "L", "mL",
  ]);
  const quantityRowClass =
    "grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)] items-end gap-2 sm:gap-3";

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4">
      <div className={quantityRowClass}>
        <div className="space-y-2">
          <Label htmlFor="verification-defect-verified">Số lượng kiểm tra</Label>
          <Input
            id="verification-defect-verified"
            name="verified_quantity"
            inputMode="decimal"
            value={verifiedQuantity}
            onChange={(event) => setVerifiedQuantity(event.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="verification-defect-unit">Đơn vị tính</Label>
          <Input
            id="verification-defect-unit"
            name="unit"
            list={unitOptionsId}
            value={unit}
            onChange={(event) => setUnit(event.target.value)}
            placeholder="Chọn hoặc nhập"
            maxLength={191}
            required
          />
          <datalist id={unitOptionsId}>
            {Array.from(unitOptions, (unit) =>
              unit ? <option key={unit} value={unit} /> : null,
            )}
          </datalist>
        </div>
        <div className="space-y-2">
          <Label htmlFor="verification-defect-checked-rate">Tỷ lệ lỗi</Label>
          <Input
            id="verification-defect-checked-rate"
            value={rate}
            className="bg-muted/30 tabular-nums"
            readOnly
            tabIndex={-1}
          />
        </div>
      </div>
      <div className={quantityRowClass}>
        <div className="space-y-2">
          <Label htmlFor="verification-defect-count">Số lượng lỗi</Label>
          <Input
            id="verification-defect-count"
            name="defect_quantity"
            inputMode="decimal"
            value={defectQuantity}
            onChange={(event) => setDefectQuantity(event.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="verification-defect-count-unit">Đơn vị tính</Label>
          <Input
            id="verification-defect-count-unit"
            value={unit.trim() || "—"}
            className="bg-muted/30"
            readOnly
            tabIndex={-1}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="verification-defect-count-rate">Tỷ lệ lỗi</Label>
          <Input
            id="verification-defect-count-rate"
            value={rate}
            className="bg-muted/30 tabular-nums"
            readOnly
            tabIndex={-1}
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="verification-defect-description">Mô tả lỗi</Label>
        <Textarea
          id="verification-defect-description"
          className="resize-y"
          name="defect_description"
          defaultValue={initialValue?.defect_description}
          maxLength={10000}
          required
        />
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-medium">Loại sai lỗi</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {Object.entries(verificationDefectLabels).map(([value, label]) => (
            <label
              key={value}
              className="inline-flex min-h-7 cursor-pointer items-center gap-2 text-sm"
            >
              <input
                type="radio"
                name="defect_type"
                value={value}
                defaultChecked={initialValue?.defect_type === value}
                className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                required
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-2">
        <Label htmlFor="verification-defect-action">Đề nghị xử lý</Label>
        <Textarea
          id="verification-defect-action"
          className="resize-y"
          name="proposed_action"
          defaultValue={initialValue?.proposed_action ?? ""}
          maxLength={10000}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="verification-defect-note">Ghi chú</Label>
        <Textarea
          id="verification-defect-note"
          className="resize-y"
          name="note"
          defaultValue={initialValue?.note ?? ""}
          maxLength={10000}
        />
      </div>
      <ReceiptImagePicker
        label="Hình ảnh"
        files={files}
        images={images}
        disabled={disabled}
        onChange={onFilesChange}
        onRemove={onRemoveImage}
        maxFiles={MAX_VERIFICATION_IMAGES_PER_UPLOAD}
        validationScope=""
      />
    </fieldset>
  );
}
