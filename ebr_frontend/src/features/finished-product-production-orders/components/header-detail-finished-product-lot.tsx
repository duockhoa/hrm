"use client";

import ProductionOrderDownloadMenu from "@/features/production-orders/components/production-order-download-menu";
import ProductionOrderHistoryButton from "@/features/edit-history/production-order-history-button";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import EditProductionOrderDialog from "@/features/production-orders/components/edit-production-order-dialog";
import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AiOutlineRight } from "react-icons/ai";

const FINISHED_PRODUCT_PRODUCTION_ORDERS_ROUTE =
  "/finished-product-production-orders";

export default function HeaderDetailFinishedProductLot({ lot }: { lot: any }) {
  const router = useRouter();
  const productionCode = lot?.item_code ?? "";
  const title = [productionCode, lot?.lot_no].filter(Boolean).join(" - ");

  return (
    <div className="flex w-full justify-between border-b border-gray-200 pb-2">
      <div className="flex min-w-0 items-center gap-2">
        <Link
          className="shrink-0"
          href={FINISHED_PRODUCT_PRODUCTION_ORDERS_ROUTE}
        >
          Lô thành phẩm
        </Link>
        <AiOutlineRight className="shrink-0" />
        {lot ? <p className="truncate">{title}</p> : (
          <Skeleton aria-hidden="true" className="h-4 w-28 min-w-0 sm:w-40" />
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <ProductionOrderHistoryButton resource="production-order" id={lot?.id} title={`Lệnh sản xuất ${title}`} />
        <EditProductionOrderDialog productionOrder={lot} />
        <ProductionOrderDownloadMenu productionOrder={lot} />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9"
          onClick={() => router.push(FINISHED_PRODUCT_PRODUCTION_ORDERS_ROUTE)}
          aria-label="Thoát detail"
        >
          <X className="size-5" />
        </Button>
      </div>
    </div>
  );
}
