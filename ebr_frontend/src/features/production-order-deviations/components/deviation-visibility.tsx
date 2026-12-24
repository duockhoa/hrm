import { LockKeyhole } from "lucide-react";

export function DeviationVisibility({ isPrivate }: { isPrivate?: boolean }) {
  return isPrivate ? (
    <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">
      <LockKeyhole className="size-3.5" aria-hidden="true" />
      Riêng tư
    </span>
  ) : (
    <span className="text-gray-600">Thông thường</span>
  );
}

export function DeviationVisibilitySelect({
  value,
  onChange,
  disabled,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  disabled: boolean;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium">
      Chế độ hiển thị
      <select
        value={String(value)}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value === "true")}
        className="h-9 w-full rounded-md border bg-white px-3 font-normal shadow-xs"
      >
        <option value="false">Thông thường</option>
        <option value="true">Riêng tư</option>
      </select>
    </label>
  );
}
