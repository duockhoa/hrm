"use client";

import { WarehouseListDetailLayout } from "@/components/warehouse-list/warehouse-list-detail";
import PurchaseGoodsReceiptDraftList from "@/features/purchase-goods-receipts/draft-list";
import useMobile from "@/hooks/use-mobile";
import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";

export default function PurchaseGoodsReceiptsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const segment = useSelectedLayoutSegment();
  const selectedId = segment === null ? null : Number(segment);
  const isMobile = useMobile();

  return (
    <WarehouseListDetailLayout
      list={<PurchaseGoodsReceiptDraftList selectedId={selectedId} />}
      detail={selectedId !== null ? children : null}
      isMobile={isMobile}
      defaultDetailPercent={60}
    />
  );
}
