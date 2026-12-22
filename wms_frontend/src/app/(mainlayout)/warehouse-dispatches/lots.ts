import type { FilterGroup } from "@/features/warehouse-receipt-items/receipt-filters";
const code: FilterGroup = {
  label: "Mã hàng",
  keys: ["item_code"],
  type: "text",
  placeholder: "Nhập chính xác mã hàng",
};
const name: FilterGroup = {
  label: "Tên hàng",
  keys: ["item_name"],
  type: "text",
};
const lot: FilterGroup = { label: "Số lô", keys: ["lot_number"], type: "text" };
const dates: FilterGroup = {
  label: "Ngày tạo",
  keys: ["from_date", "to_date"],
  type: "date",
};
const lotFilters: FilterGroup[] = [code, name, lot, dates];
export const productionLotFilters: FilterGroup[] = [
  ...lotFilters,
  {
    label: "Mã lệnh sản xuất",
    keys: ["production_order_code"],
    type: "text",
  },
  {
    label: "Trạng thái",
    keys: ["status_group"],
    type: "select",
    options: [
      ["planned", "Đã lên kế hoạch"],
      ["released", "Đã phát hành"],
      ["closed", "Đã đóng"],
    ],
  },
  {
    label: "Ngày bắt đầu",
    keys: ["start_from_date", "start_to_date"],
    type: "date",
  },
  {
    label: "Ngày sản xuất",
    keys: ["manufacture_from_date", "manufacture_to_date"],
    type: "date",
  },
];

const CANCELLED_PRODUCTION_ORDER_STATUSES = new Set([
  "boposcancelled",
  "boppcancelled",
  "cancelled",
  "c",
  "đã hủy",
  "đã huỷ",
  "hủy",
  "huỷ",
]);

export const isCancelledProductionOrder = (
  status: string | number | null | undefined,
) =>
  CANCELLED_PRODUCTION_ORDER_STATUSES.has(
    String(status ?? "")
      .trim()
      .toLowerCase(),
  );

export type ProductionLot = {
  id: string | number;
  creation_date: string | null;
  item_code: string;
  lot_no: string | null;
  status: string | null;
  planned_quatity: string | number | null;
  unit: string | null;
  item: { item_name: string; unit: string | null } | null;
  pyclm: { isSent: boolean };
};

export function groupLots(lots: ProductionLot[]) {
  const groups = new Map<string, ProductionLot[]>();
  const formatter = new Intl.DateTimeFormat("vi-VN");
  for (const lot of lots) {
    if (isCancelledProductionOrder(lot.status)) continue;
    const date = lot.creation_date ? Date.parse(lot.creation_date) : NaN;
    const label = Number.isNaN(date)
      ? "Không rõ ngày tạo"
      : formatter.format(date);
    const group = groups.get(label);
    if (group) group.push(lot);
    else groups.set(label, [lot]);
  }
  return Array.from(groups);
}

export function lotStatus(status: string | null) {
  switch (status?.replace(/^(bopos|bopp)/i, "").toLowerCase()) {
    case "planned":
    case "p":
      return { label: "Đã lên kế hoạch", color: "text-amber-600" };
    case "released":
    case "r":
      return { label: "Đã phát hành", color: "text-green-600" };
    case "closed":
    case "l":
      return { label: "Đã đóng", color: "text-gray-600" };
    default:
      return { label: status, color: "text-gray-700" };
  }
}
