import { Skeleton } from "@/components/ui/skeleton";

export function TableSkeletonRows({
  columns,
  rows = 3,
  label,
  cellClassName,
}: {
  columns: readonly string[];
  rows?: number;
  label: string;
  cellClassName: string;
}) {
  return Array.from({ length: rows }, (_, row) => (
    <tr key={row} aria-hidden={row > 0 ? true : undefined}>
      {columns.map((width, column) => (
        <td key={column} className={cellClassName}>
          {row === 0 && column === 0 && (
            <span role="status" className="sr-only">
              {label}
            </span>
          )}
          <Skeleton aria-hidden="true" className={width} />
        </td>
      ))}
    </tr>
  ));
}
