import useSWR from "swr";
import { API_ROUTES } from "@/lib/api-routes";
import equipmentService from "@/services/equipment.service";

export function useOrderEquipmentMonitoringRecords(
  productionOrderId?: string | number | null,
) {
  const id = Number(productionOrderId);
  return useSWR(
    Number.isSafeInteger(id) && id > 0
      ? ([
          API_ROUTES.equipment.monitoringRecords,
          "production_order_id",
          id,
        ] as const)
      : null,
    ([, , orderId]) =>
      equipmentService.fetchEquipmentMonitoringRecords({
        production_order_id: orderId,
      }),
  );
}
