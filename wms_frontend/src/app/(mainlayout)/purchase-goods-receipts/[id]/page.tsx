import PurchaseGoodsReceiptDraftDetail from "@/features/purchase-goods-receipts/draft-detail";
import { notFound } from "next/navigation";

export default async function PurchaseGoodsReceiptDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const docEntry = Number(id);
  if (!/^\d+$/.test(id) || docEntry <= 0 || docEntry > 2147483647) notFound();

  return <PurchaseGoodsReceiptDraftDetail docEntry={docEntry} />;
}
