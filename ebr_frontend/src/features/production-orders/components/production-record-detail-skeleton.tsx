import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TableSkeletonRows } from "@/components/ui/table-skeleton-rows";

const recordColumns = ["h-3 w-1/2", "h-3 w-4/5", "h-3 w-2/3", "h-3 w-1/2"];

export default function ProductionRecordDetailSkeleton({
  title,
  loadingLabel,
  onClose,
}: {
  title: string;
  loadingLabel: string;
  onClose: () => void;
}) {
  return (
    <section
      aria-label={title}
      className="w-full max-w-4xl overflow-hidden rounded border bg-white shadow-md text-sm"
    >
      <div className="flex items-start gap-2 border-b p-4">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0"
          onClick={onClose}
          aria-label="Quay lại danh sách"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold leading-tight text-blue-500">
            {title}
          </h2>
          <Skeleton aria-hidden="true" className="mt-2 h-4 w-2/3" />
        </div>
      </div>
      <div className="p-4">
        <div aria-hidden="true" className="mb-5 space-y-3">
          <Skeleton className="mx-auto h-6 w-2/3 max-w-64" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </div>
        <table className="w-full table-fixed border-collapse">
          <tbody>
            <TableSkeletonRows
              columns={recordColumns}
              rows={4}
              label={loadingLabel}
              cellClassName="h-10 border p-2"
            />
          </tbody>
        </table>
      </div>
    </section>
  );
}
