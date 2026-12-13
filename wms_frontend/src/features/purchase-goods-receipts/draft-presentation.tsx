import { Button } from "@/components/ui/button";

export function DraftStatus({ status }: { status: string | null }) {
  const closed = status === "bost_Close";
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${closed ? "bg-slate-100 text-slate-700" : "bg-amber-50 text-amber-800"}`}
    >
      {closed ? "Đã đóng" : "Nháp"}
    </span>
  );
}

export function DraftLoadError({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 px-4 py-5 text-sm text-red-700"
    >
      <p>{message}</p>
      {retry && (
        <Button variant="outline" size="sm" onClick={retry}>
          Thử lại
        </Button>
      )}
    </div>
  );
}

const moneyFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 2,
});

export function formatDraftMoney(
  amount: number | null,
  foreignAmount: number | null,
  currency: string | null,
) {
  const value =
    currency && currency !== "VND" ? (foreignAmount ?? amount) : amount;
  return value == null
    ? "—"
    : [moneyFormatter.format(value), currency].filter(Boolean).join(" ");
}
