import { Skeleton } from "@/components/ui/skeleton";

export default function ReportChartSkeleton({
  label,
  height,
}: {
  label: string;
  height: number;
}) {
  return (
    <div style={{ height }} className="flex flex-col gap-3 p-3">
      <span role="status" className="sr-only">
        {label}
      </span>
      <div
        aria-hidden="true"
        className="flex flex-1 items-end justify-around gap-3 border-b border-l border-slate-200 px-3"
      >
        {["h-1/3", "h-3/5", "h-2/5", "h-4/5", "h-1/2", "h-2/3"].map(
          (barHeight) => (
            <Skeleton
              key={barHeight}
              className={`w-full max-w-12 rounded-b-none ${barHeight}`}
            />
          ),
        )}
      </div>
      <Skeleton aria-hidden="true" className="mx-auto h-3 w-1/3" />
    </div>
  );
}
