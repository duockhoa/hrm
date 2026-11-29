"use client";

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { validateReceiptImages } from "@/features/warehouse-receipt-items/receipt-attachments";
import ReceiptImagePicker from "@/features/warehouse-receipt-items/receipt-image-picker";
import {
  type VerificationDefectInput,
  verificationDefectLabels,
} from "@/services/warehouse-verification-records.service";

export function readVerificationDefect(
  form: FormData,
  namePrefix = "",
): VerificationDefectInput {
  const readText = (name: string) =>
    String(form.get(namePrefix + name) ?? "").trim();
  return {
    verified_quantity: readText("verified_quantity").replace(",", "."),
    defect_quantity: readText("defect_quantity").replace(",", "."),
    defect_description: readText("defect_description"),
    defect_type: readText("defect_type") as VerificationDefectInput["defect_type"],
    proposed_action: readText("proposed_action") || null,
    note: readText("note") || null,
  };
}

export function validateVerificationDefect(payload: VerificationDefectInput) {
  const validQuantity = /^\d{1,9}(?:\.\d{1,3})?$/;
  if (
    !validQuantity.test(payload.verified_quantity) ||
    !validQuantity.test(payload.defect_quantity) ||
    Number(payload.verified_quantity) <= 0 ||
    Number(payload.defect_quantity) > Number(payload.verified_quantity)
  ) {
    return "Số lượng xác minh phải lớn hơn 0 và số lượng lỗi không được vượt số lượng xác minh. Mỗi số được nhập tối đa 3 chữ số thập phân.";
  }
  if (!payload.defect_description) return "Nhập lỗi phát hiện.";
  if (!Object.hasOwn(verificationDefectLabels, payload.defect_type)) {
    return "Chọn loại sai lỗi.";
  }
  return null;
}

export default function VerificationDefectFields({
  idPrefix = "verification-defect",
  namePrefix = "",
  initialValue,
  files,
  images = [],
  disabled,
  required = true,
  onFilesChange,
  onRemoveImage,
}: {
  idPrefix?: string;
  namePrefix?: string;
  initialValue?: VerificationDefectInput;
  files: File[];
  images?: ComponentProps<typeof ReceiptImagePicker>["images"];
  disabled: boolean;
  required?: boolean;
  onFilesChange: (files: File[]) => void;
  onRemoveImage?: (id: number) => void;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-verified`}>Số lượng xác minh</Label>
        <Input
          id={`${idPrefix}-verified`}
          name={namePrefix + "verified_quantity"}
          inputMode="decimal"
          defaultValue={initialValue?.verified_quantity}
          required={required}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-description`}>Lỗi phát hiện</Label>
        <Textarea
          id={`${idPrefix}-description`}
          className="resize-y"
          name={namePrefix + "defect_description"}
          defaultValue={initialValue?.defect_description}
          maxLength={10000}
          required={required}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-quantity`}>Số lượng lỗi</Label>
        <Input
          id={`${idPrefix}-quantity`}
          name={namePrefix + "defect_quantity"}
          inputMode="decimal"
          defaultValue={initialValue?.defect_quantity}
          required={required}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-type`}>Loại sai lỗi</Label>
        <select
          id={`${idPrefix}-type`}
          name={namePrefix + "defect_type"}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          defaultValue={initialValue?.defect_type || ""}
          required={required}
        >
          <option value="" disabled={required}>
            Chọn loại sai lỗi
          </option>
          {Object.entries(verificationDefectLabels).map(
            ([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ),
          )}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-action`}>Đề nghị xử lý</Label>
        <Textarea
          id={`${idPrefix}-action`}
          className="resize-y"
          name={namePrefix + "proposed_action"}
          defaultValue={initialValue?.proposed_action ?? ""}
          maxLength={10000}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-note`}>Ghi chú</Label>
        <Textarea
          id={`${idPrefix}-note`}
          className="resize-y"
          name={namePrefix + "note"}
          defaultValue={initialValue?.note ?? ""}
          maxLength={10000}
        />
      </div>
      <ReceiptImagePicker
        label="Ảnh minh chứng"
        files={files}
        images={images}
        disabled={disabled}
        onChange={onFilesChange}
        onRemove={onRemoveImage}
        validateImages={(selected) => validateReceiptImages(selected, "")}
      />
    </fieldset>
  );
}
