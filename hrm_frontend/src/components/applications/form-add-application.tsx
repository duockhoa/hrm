"use client";

import { FormEvent, useId, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  APPLICATION_COLOR_NAMES,
  APPLICATION_COLOR_PRESETS,
  APPLICATION_ICON_NAMES,
  DEFAULT_APPLICATION_COLOR,
  DEFAULT_APPLICATION_ICON,
  getApplicationColorClass,
  renderApplicationIcon,
} from "@/lib/application-visuals";
import { cn } from "@/lib/utils";
import type { Application } from "@/types/application";

export type ApplicationFormData = {
  key: string;
  name: string;
  description: string;
  default_order: string;
  url: string;
  icon: string;
  color: string;
  requires_access: boolean;
};

type AddApplicationFormData = ApplicationFormData;

/** Chuyển dữ liệu form thành payload gửi API (url rỗng -> null). */
export function toApplicationPayload(data: ApplicationFormData) {
  return {
    key: data.key.trim(),
    name: data.name.trim(),
    description: data.description.trim(),
    default_order: Number(data.default_order || 0),
    url: data.url.trim() || null,
    icon: data.icon || null,
    color: data.color || null,
    requires_access: data.requires_access,
  };
}

/** Chuyển Application từ API thành dữ liệu ban đầu của form. */
export function toApplicationFormData(
  application: Application,
): ApplicationFormData {
  return {
    key: application.key,
    name: application.name,
    description: application.description ?? "",
    default_order: String(application.default_order),
    url: application.url ?? "",
    icon: application.icon ?? DEFAULT_APPLICATION_ICON,
    color: application.color ?? DEFAULT_APPLICATION_COLOR,
    requires_access: application.requires_access ?? true,
  };
}

type AddApplicationFormProps = {
  onSubmit: (data: AddApplicationFormData) => Promise<boolean | void>;
  onClose?: () => void;
  initialData?: Partial<AddApplicationFormData>;
  submitLabel?: string;
};

const initialFormData: AddApplicationFormData = {
  key: "",
  name: "",
  description: "",
  default_order: "0",
  url: "",
  icon: DEFAULT_APPLICATION_ICON,
  color: DEFAULT_APPLICATION_COLOR,
  requires_access: true,
};

const LABEL_CLASS = "mb-2 block text-sm font-medium text-gray-700";
const FIELD_CLASS = "mb-4";

export default function AddApplicationForm({
  onSubmit,
  onClose,
  initialData,
  submitLabel = "Lưu",
}: AddApplicationFormProps) {
  const getInitialFormData = (): AddApplicationFormData => ({
    ...initialFormData,
    ...initialData,
  });
  const [formData, setFormData] =
    useState<AddApplicationFormData>(getInitialFormData);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const baseId = useId();
  const ids = {
    key: `${baseId}-key`,
    name: `${baseId}-name`,
    order: `${baseId}-order`,
    description: `${baseId}-description`,
    url: `${baseId}-url`,
    urlHint: `${baseId}-url-hint`,
    icon: `${baseId}-icon`,
    color: `${baseId}-color`,
  };

  const updateField = <K extends keyof AddApplicationFormData>(
    field: K,
    value: AddApplicationFormData[K],
  ) => {
    setFormData((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const resetForm = () => {
    setFormData(getInitialFormData());
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      const shouldClose = await onSubmit(formData);
      if (shouldClose === false) {
        return;
      }
      resetForm();
      onClose?.();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-h-[75vh] overflow-y-auto p-4">
      <form onSubmit={handleSubmit}>
        <div className={FIELD_CLASS}>
          <label htmlFor={ids.key} className={LABEL_CLASS}>
            Key ứng dụng
          </label>
          <Input
            id={ids.key}
            value={formData.key}
            onChange={(event) => updateField("key", event.target.value)}
            placeholder="Ví dụ: hrm"
            disabled={isSubmitting}
          />
        </div>

        <div className={FIELD_CLASS}>
          <label htmlFor={ids.name} className={LABEL_CLASS}>
            Tên ứng dụng
          </label>
          <Input
            id={ids.name}
            value={formData.name}
            onChange={(event) => updateField("name", event.target.value)}
            placeholder="Nhập tên ứng dụng"
            disabled={isSubmitting}
          />
        </div>

        <div className={FIELD_CLASS}>
          <label htmlFor={ids.order} className={LABEL_CLASS}>
            Thứ tự
          </label>
          <Input
            id={ids.order}
            value={formData.default_order}
            onChange={(event) =>
              updateField("default_order", event.target.value)
            }
            placeholder="0"
            inputMode="numeric"
            disabled={isSubmitting}
          />
        </div>

        <div className={FIELD_CLASS}>
          <label htmlFor={ids.description} className={LABEL_CLASS}>
            Mô tả
          </label>
          <Input
            id={ids.description}
            value={formData.description}
            onChange={(event) => updateField("description", event.target.value)}
            placeholder="Nhập mô tả ứng dụng"
            disabled={isSubmitting}
          />
        </div>

        <div className={FIELD_CLASS}>
          <label htmlFor={ids.url} className={LABEL_CLASS}>
            Đường dẫn (URL)
          </label>
          <Input
            id={ids.url}
            type="text"
            inputMode="url"
            autoComplete="off"
            value={formData.url}
            onChange={(event) => updateField("url", event.target.value)}
            placeholder="https://app.example.com hoặc /home"
            aria-describedby={ids.urlHint}
            disabled={isSubmitting}
          />
          <p id={ids.urlHint} className="mt-1 text-xs text-gray-500">
            Chỉ chấp nhận đường dẫn nội bộ (bắt đầu bằng /) hoặc http(s).
          </p>
        </div>

        <div className={FIELD_CLASS} role="radiogroup" aria-labelledby={ids.icon}>
          <span id={ids.icon} className={LABEL_CLASS}>
            Biểu tượng
          </span>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
            {APPLICATION_ICON_NAMES.map((iconName) => {
              const selected = formData.icon === iconName;

              return (
                <button
                  key={iconName}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={iconName}
                  title={iconName}
                  disabled={isSubmitting}
                  onClick={() => updateField("icon", iconName)}
                  className={cn(
                    "flex size-10 cursor-pointer items-center justify-center rounded-lg border text-gray-700 outline-none transition",
                    "focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1",
                    "motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60",
                    selected
                      ? "border-blue-600 bg-blue-50 text-blue-700 ring-1 ring-blue-600"
                      : "border-gray-300 bg-white hover:bg-gray-50",
                  )}
                >
                  {renderApplicationIcon(iconName, "size-5")}
                </button>
              );
            })}
          </div>
        </div>

        <div className={FIELD_CLASS} role="radiogroup" aria-labelledby={ids.color}>
          <span id={ids.color} className={LABEL_CLASS}>
            Màu
          </span>
          <div className="flex flex-wrap gap-2">
            {APPLICATION_COLOR_NAMES.map((colorName) => {
              const selected = formData.color === colorName;
              const { label, className } = APPLICATION_COLOR_PRESETS[colorName];

              return (
                <button
                  key={colorName}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={label}
                  title={label}
                  disabled={isSubmitting}
                  onClick={() => updateField("color", colorName)}
                  className={cn(
                    "flex size-9 cursor-pointer items-center justify-center rounded-full border-2 border-white text-white shadow outline-none transition",
                    "focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2",
                    "motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60",
                    className,
                    selected
                      ? "ring-2 ring-gray-800 ring-offset-1"
                      : "ring-1 ring-gray-200 hover:scale-105 motion-reduce:hover:scale-100",
                  )}
                >
                  {/* Dấu tích để không chỉ dựa vào màu sắc */}
                  {selected ? (
                    <Check
                      className="size-4 drop-shadow"
                      strokeWidth={3}
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="mb-4 flex items-center gap-3 rounded-md bg-gray-50 p-3"
          aria-hidden="true"
        >
          <div
            className={cn(
              "flex size-14 shrink-0 items-center justify-center rounded-2xl",
              getApplicationColorClass(formData.color),
            )}
          >
            {renderApplicationIcon(formData.icon, "size-7 text-white")}
          </div>
          <span className="min-w-0 truncate text-sm font-semibold text-gray-800">
            {formData.name || "Xem trước"}
          </span>
        </div>

        <label className="mb-4 flex cursor-pointer items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            className="size-4"
            checked={formData.requires_access}
            onChange={(event) =>
              updateField("requires_access", event.target.checked)
            }
            disabled={isSubmitting}
          />
          Cần cấp quyền mới được truy cập
        </label>

        <div className="mt-4 flex justify-end">
          <Button type="submit" disabled={isSubmitting}>
            {submitLabel}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="ml-2"
            onClick={resetForm}
            disabled={isSubmitting}
          >
            Đặt lại
          </Button>
        </div>
      </form>
    </div>
  );
}
