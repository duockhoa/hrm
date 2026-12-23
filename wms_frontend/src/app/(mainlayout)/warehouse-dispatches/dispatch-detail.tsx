"use client";

import useSWR from "swr";
import { isAxiosError } from "axios";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { WarehouseDetailPanel } from "@/components/warehouse-list/warehouse-list-detail";
import { API_ROUTES } from "@/lib/api-routes";
import axiosClient from "@/lib/axios-client";
import { lotStatus, type ProductionLot } from "./lots";

type LotDetail = ProductionLot & {
  production_order_code: string | null;
  warehouse: string | null;
  start_date: string | null;
  date_manufacture: string | null;
  expire_date: string | null;
};

type OrderLine = {
  LineNumber: number;
  ItemNo: string | null;
  ItemName: string | null;
  LineText: string | null;
  UoMCode: string | null;
  U_SL: string | null;
  U_HSD: string | null;
  Warehouse: string | null;
  PlannedQuantity: number | null;
  IssuedQuantity: number | null;
  ProductionOrdersStage: {
    Name: string | null;
    SequenceNumber: number | null;
  } | null;
  UnitOfMeasurement: { Name: string | null; Code: string | null } | null;
};

const columns = [
  "Giai đoạn",
  "Mã hàng",
  "Tên hàng",
  "Số lô",
  "Hạn dùng",
  "Kho",
  "Yêu cầu",
  "Đã xuất",
  "ĐVT",
];
const quantities = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 6 });
const options = { revalidateOnFocus: false, shouldRetryOnError: false };

function formatDate(value: string | null) {
  if (!value) return "—";
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : value;
}

function quantity(value: number | string | null) {
  return value == null || value === "" ? "—" : quantities.format(Number(value));
}

async function fetchData<T>(url: string) {
  return (await axiosClient.get<T>(url)).data;
}

function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  const response = isAxiosError<{ message?: string }>(error)
    ? error.response
    : undefined;
  const status = response?.status;
  const message =
    status === 403
      ? "Bạn không có quyền xem lệnh sản xuất này."
      : status === 404 || status === 400
        ? response?.data?.message
        : null;
  return (
    <div
      role="alert"
      className="flex items-center gap-3 py-4 text-sm text-red-700"
    >
      {typeof message === "string"
        ? message
        : "Không thể tải dữ liệu lệnh sản xuất."}
      <Button variant="outline" size="sm" onClick={retry}>
        Thử lại
      </Button>
    </div>
  );
}

function LotInfo({ lot }: { lot: LotDetail }) {
  const status = lotStatus(lot.status);
  const fields = [
    ["Mã hàng", lot.item_code],
    ["Số lô", lot.lot_no],
    ["Mã lệnh sản xuất", lot.production_order_code],
    [
      "Số lượng kế hoạch",
      [quantity(lot.planned_quatity), lot.unit || lot.item?.unit].join(" "),
    ],
    ["Kho", lot.warehouse],
    ["Ngày tạo", formatDate(lot.creation_date)],
    ["Ngày bắt đầu", formatDate(lot.start_date)],
    ["Ngày sản xuất", formatDate(lot.date_manufacture)],
    ["Hạn dùng", formatDate(lot.expire_date)],
  ];
  return (
    <section className="border-b pb-4 text-sm">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          {lot.item?.item_name || lot.item_code}
        </h2>
        <span className={`font-semibold ${status.color}`}>{status.label}</span>
      </div>
      <dl className="grid gap-x-6 gap-y-2 @lg:grid-cols-2 @4xl:grid-cols-3">
        {fields.map(([label, value]) => (
          <div
            key={label}
            className="grid grid-cols-[8rem_minmax(0,1fr)] gap-2"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words font-medium">{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function OrderLines({ id }: { id: string }) {
  const { data, error, isLoading, mutate } = useSWR(
    `${API_ROUTES.productionOrders.dispatchLots}/${id}/production-order-lines`,
    fetchData<OrderLine[]>,
    options,
  );
  return (
    <section className="mt-5">
      <h2 className="mb-2 text-sm font-semibold">Chi tiết lệnh sản xuất</h2>
      {error ? (
        <LoadError error={error} retry={() => void mutate()} />
      ) : (
        <Table
          aria-label="Chi tiết lệnh sản xuất"
          aria-busy={isLoading}
          className="border text-[13px]"
        >
          <TableHeader>
            <TableRow className="bg-gray-50">
              {columns.map((label) => (
                <TableHead
                  key={label}
                  className={`border-r font-semibold ${label === "Yêu cầu" || label === "Đã xuất" ? "text-right" : ""}`}
                >
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 6 }, (_, i) => (
                <TableRow key={i}>
                  {columns.map((label) => (
                    <TableCell key={label}>
                      <Skeleton className="h-4 min-w-10" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : data?.length ? (
              data.map((line, index) => (
                <TableRow
                  key={line.LineNumber ?? index}
                  className="[&>td]:border-r"
                >
                  <TableCell className="min-w-28 whitespace-normal">
                    {line.ProductionOrdersStage?.Name ??
                      line.ProductionOrdersStage?.SequenceNumber ??
                      "—"}
                  </TableCell>
                  <TableCell className="font-medium">
                    {line.ItemNo || "—"}
                  </TableCell>
                  <TableCell className="min-w-48 whitespace-normal">
                    {line.ItemName || line.LineText || "—"}
                  </TableCell>
                  <TableCell className="max-w-48 whitespace-normal break-words">
                    {line.U_SL || "—"}
                  </TableCell>
                  <TableCell>{formatDate(line.U_HSD)}</TableCell>
                  <TableCell>{line.Warehouse || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {quantity(line.PlannedQuantity)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {quantity(line.IssuedQuantity)}
                  </TableCell>
                  <TableCell>
                    {line.UnitOfMeasurement?.Name ||
                      line.UnitOfMeasurement?.Code ||
                      line.UoMCode ||
                      "—"}
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="py-8 text-center text-muted-foreground"
                >
                  Lệnh sản xuất chưa có dòng hàng.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

export default function DispatchDetail({
  id,
  listHref,
}: {
  id: string;
  listHref: string;
}) {
  const valid = /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647;
  const { data, error, isLoading, mutate } = useSWR(
    valid ? `${API_ROUTES.productionOrders.base}/${id}` : null,
    fetchData<LotDetail | null>,
    options,
  );
  return (
    <WarehouseDetailPanel
      listHref={listHref}
      listLabel="Phiếu xuất kho sản xuất"
      title={data?.lot_no || `#${id}`}
    >
      {isLoading ? (
        <div
          className="space-y-3"
          role="status"
          aria-label="Đang tải thông tin lô"
        >
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : error ? (
        <LoadError error={error} retry={() => void mutate()} />
      ) : data ? (
        <>
          <LotInfo lot={data} />
          <OrderLines id={id} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Không tìm thấy lô sản xuất.
        </p>
      )}
    </WarehouseDetailPanel>
  );
}
