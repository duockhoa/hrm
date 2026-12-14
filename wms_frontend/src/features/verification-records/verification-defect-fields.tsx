"use client";

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import ReceiptImagePicker from "@/features/warehouse-receipt-items/receipt-image-picker";
import {
  MAX_VERIFICATION_IMAGES_PER_UPLOAD,
  type VerificationDefectInput,
  verificationDefectLabels,
} from "@/services/warehouse-verification-records.service";

const verifiedQuantityPattern = /^\d{1,9}(?:\.\d{1,3})?$/;

export type VerificationQuantityDefaults = {
  unit?: string | null;
  suggestedQuantity?: string | number | null;
};

export function readVerificationDefect(form: FormData): VerificationDefectInput {
  const readText = (name: string) => String(form.get(name) ?? "").trim();
  return {
    verified_quantity: readText("verified_quantity").replace(",", "."),
    defect_rate: readText("defect_rate").replace(",", "."),
    defect_description: readText("defect_description"),
    defect_type: readText("defect_type") as VerificationDefectInput["defect_type"],
    proposed_action: readText("proposed_action") || null,
    note: readText("note") || null,
  };
}

export function validateVerificationDefect(payload: VerificationDefectInput) {
  const validRate = /^(?:100(?:\.0{1,13})?|\d{1,2}(?:\.\d{1,13})?)$/;
  if (
    !verifiedQuantityPattern.test(payload.verified_quantity) ||
    Number(payload.verified_quantity) <= 0
  ) {
    return "Số lượng xác minh phải lớn hơn 0 và có tối đa 3 chữ số thập phân.";
  }
  if (!validRate.test(payload.defect_rate)) {
    return "Tỉ lệ lỗi phải từ 0 đến 100% và có tối đa 13 chữ số thập phân.";
  }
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
  initialValue?: VerificationDefectInput;
  quantityDefaults?: VerificationQuantityDefaults;
  files: File[];
  images?: ComponentProps<typeof ReceiptImagePicker>["images"];
  disabled: boolean;
  onFilesChange: (files: File[]) => void;
  onRemoveImage?: (id: number) => void;
}) {
  const suggestion = String(quantityDefaults?.suggestedQuantity ?? "");
  const initialQuantity =
    initialValue?.verified_quantity ??
    (verifiedQuantityPattern.test(suggestion) && Number(suggestion) > 0
      ? suggestion
      : "");
  const savedRate = initialValue?.defect_rate;
  // Prisma may serialize very small decimal percentages in scientific notation.
  const initialRate =
    savedRate && /e/i.test(savedRate)
      ? Number(savedRate).toFixed(13).replace(/\.?0+$/, "")
      : savedRate;
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4">
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
        <div className="space-y-2">
          <Label htmlFor="verification-defect-verified">Số lượng xác minh</Label>
          <Input
            id="verification-defect-verified"
            name="verified_quantity"
            inputMode="decimal"
            defaultValue={initialQuantity}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="verification-defect-unit">Đơn vị</Label>
          <Input
            id="verification-defect-unit"
            value={quantityDefaults?.unit?.trim() || "—"}
            className="bg-muted/30"
            readOnly
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="verification-defect-rate">Tỉ lệ lỗi (%)</Label>
        <Input
          id="verification-defect-rate"
          name="defect_rate"
          inputMode="decimal"
          defaultValue={initialRate}
          onChange={({ currentTarget }) => {
            const rate = currentTarget.value.replace(/%/g, "");
            if (rate !== currentTarget.value) currentTarget.value = rate;
          }}
          required
        />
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
