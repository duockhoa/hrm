import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

export function OptionListSkeleton({
  label,
  variant = "options",
}: {
  label: string;
  variant?: "options" | "participants" | "cards";
}) {
  return (
    <div className="min-h-0 space-y-1 overflow-y-auto p-1">
      <span role="status" className="sr-only">
        {label}
      </span>
      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className={cn(
            "flex items-center gap-2 px-2 py-1.5",
            variant === "cards" && "items-start gap-3 rounded-md border p-3",
          )}
        >
          {variant === "cards" && (
            <Skeleton className="mt-1 size-4 shrink-0 rounded-full" />
          )}
          {variant === "participants" && (
            <Skeleton className="size-5 shrink-0 rounded-full" />
          )}
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className={cn("h-4", index === 1 ? "w-2/3" : "w-1/2")} />
            {variant !== "participants" && <Skeleton className="h-3 w-4/5" />}
          </div>
        </div>
      ))}
    </div>
  );
}
