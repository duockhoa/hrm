import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ProductionOrderSemiFinishedProductSummary } from "../../types";
import {
  formatDateTime,
  formatQuantityWithUnit,
  formatText,
  getInputLotLabel,
  getUserLabel,
} from "../../utils";

type SummaryData =
  | ProductionOrderSemiFinishedProductSummary[]
  | ProductionOrderSemiFinishedProductSummary
  | null
  | undefined;

const normalizeSummaries = (data: SummaryData) => {
  if (!data) {
    return [];
  }

  return Array.isArray(data) ? data : [data];
};

function SemiFinishedProductSummariesSkeleton() {
  return (
    <div className="w-full max-w-4xl min-w-0 overflow-hidden rounded border bg-white p-4 shadow-md">
      <div className="mb-4 flex items-center gap-3">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-7 w-10 rounded-full" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}

export default function InlineProductionOrderSemiFinishedProductSummaries({
  data,
  selectedSummaryId,
  onSelectSummary,
}: {
  data: SummaryData;
  selectedSummaryId?: string | number | null;
  onSelectSummary?: (summaryId: string | number) => void;
}) {
  if (data === undefined) {
    return <SemiFinishedProductSummariesSkeleton />;
  }

  const summaries = normalizeSummaries(data);
  const groups = new Map<string, ProductionOrderSemiFinishedProductSummary[]>();
  const sorted = [...summaries].sort(
    (a, b) =>
      (a.stage ?? "").localeCompare(b.stage ?? "", "vi", { numeric: true }) ||
      (Date.parse(b.created_at ?? "") || 0) - (Date.parse(a.created_at ?? "") || 0),
  );
  for (const summary of sorted) {
    const stage = summary.stage ?? "";
    const group = groups.get(stage);
    if (group) group.push(summary);
    else groups.set(stage, [summary]);
  }

  return (
    <div className="w-full max-w-4xl min-w-0 overflow-hidden rounded border bg-white p-4 shadow-md">
      <div className="mb-4 flex items-center gap-3">
        <h2 className="text-sm font-semibold">Tổng kết sản lượng bán thành phẩm</h2>
        <span className="rounded-full bg-gray-200 px-3 py-1 text-sm font-semibold text-gray-700">
          {summaries.length}
        </span>
      </div>

      {summaries.length === 0 ? (
        <div className="rounded border border-dashed p-6 text-center text-sm text-gray-500">
          Chưa có dữ liệu
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="border-r">Thời điểm</TableHead>
              <TableHead className="border-r">Giai đoạn</TableHead>
              <TableHead className="border-r">Đầu vào lấy từ</TableHead>
              <TableHead className="border-r text-right">Đầu vào</TableHead>
              <TableHead className="border-r text-right">Đã đóng</TableHead>
              <TableHead className="border-r text-right">Tổng SL</TableHead>
              <TableHead className="border-r text-right">Còn lại</TableHead>
              <TableHead className="border-r text-right">Hao hụt</TableHead>
              <TableHead>Người nhập</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from(groups, ([stage, group]) => {
              const totals = new Map<string, number>();
              for (const { packed_quantity, packed_unit } of group) {
                if (packed_quantity == null || packed_quantity === "") continue;
                const unit = packed_unit ?? "";
                totals.set(unit, (totals.get(unit) ?? 0) + Math.round(Number(packed_quantity) * 1000));
              }
              const total = Array.from(totals, ([unit, quantity]) =>
                formatQuantityWithUnit(quantity / 1000, unit),
              ).join(" / ");

              return group.map((summary, index) => {
                const summaryId = summary.id;
                const hasSummaryId =
                  summaryId !== null && summaryId !== undefined;
                const isSelectable = Boolean(hasSummaryId && onSelectSummary);
                const isSelected =
                  selectedSummaryId !== null &&
                  selectedSummaryId !== undefined &&
                  hasSummaryId &&
                  String(selectedSummaryId) === String(summaryId);
                return (
                  <TableRow
                    key={summary.id ?? `${stage}-${index}`}
                    tabIndex={isSelectable ? 0 : undefined}
                    aria-selected={isSelected}
                    data-state={isSelected ? "selected" : undefined}
                    className={isSelectable ? "cursor-pointer" : undefined}
                    onClick={() => {
                      if (summaryId !== null && summaryId !== undefined) {
                        onSelectSummary?.(summaryId);
                      }
                    }}
                  >
                    <TableCell className="whitespace-nowrap border-r">
                      {formatDateTime(summary.created_at)}
                    </TableCell>
                    <TableCell className="max-w-36 border-r whitespace-normal break-words">
                      {formatText(summary.stage)}
                    </TableCell>
                    <TableCell className="max-w-36 border-r whitespace-normal break-words">
                      {getInputLotLabel(summary)}
                    </TableCell>
                    <TableCell className="border-r text-right">
                      {formatQuantityWithUnit(summary.input_quantity, summary.input_unit)}
                    </TableCell>
                    <TableCell className="border-r text-right">
                      {formatQuantityWithUnit(summary.packed_quantity, summary.packed_unit)}
                    </TableCell>
                    {index === 0 && (
                      <TableCell rowSpan={group.length} className="border-r text-right">
                        {total || "—"}
                      </TableCell>
                    )}
                    <TableCell className="border-r text-right">
                      {formatQuantityWithUnit(summary.leftover_quantity, summary.leftover_unit)}
                    </TableCell>
                    <TableCell className="border-r text-right">
                      {formatQuantityWithUnit(summary.waste_quantity, summary.waste_unit)}
                    </TableCell>
                    <TableCell className="max-w-44 whitespace-normal break-words">
                      {getUserLabel(summary.createdBy)}
                    </TableCell>
                  </TableRow>
                );
              });
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
