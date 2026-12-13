import axiosClient from "@/lib/axios-client";

const draftsUrl = "/purchase-goods-receipts/drafts";
export const purchaseGoodsReceiptsPath = "/purchase-goods-receipts";

export type PurchaseGoodsReceiptDraft = {
  docEntry: number;
  docNum: number;
  supplierCode: string | null;
  supplierName: string | null;
  supplierReference: string | null;
  postingDate: string | null;
  dueDate: string | null;
  purchaseRequestCode: string | null;
  purchaseOrderCode: string | null;
  lineCount: number;
  documentStatus: string | null;
  currency: string | null;
  total: number | null;
  foreignTotal: number | null;
};

export type PurchaseGoodsReceiptDraftDetail = PurchaseGoodsReceiptDraft & {
  documentDate: string | null;
  note: string | null;
  journalMemo: string | null;
  vat: number | null;
  foreignVat: number | null;
  receiptSelection: PurchaseGoodsReceiptSelection;
  lines: Array<{
    lineNumber: number;
    itemCode: string | null;
    description: string | null;
    quantity: number | null;
    unit: string | null;
    warehouse: string | null;
    registrationCode: string | null;
    lotNumber: string | null;
    expiryDate: string | null;
    note: string | null;
    lotNote: string | null;
    productionDateNote: string | null;
    issueValue: number | null;
    batches: Array<{
      number: string | null;
      expiryDate: string | null;
      note: string | null;
    }>;
  }>;
};

export type PurchaseGoodsReceiptItem = {
  receiptId: number;
  itemCode: string;
  description: string | null;
  quantity: number | null;
  unit: string | null;
  lotNumber: string;
  manufacturerLot: string | null;
  supplierCode: string | null;
  supplierName: string | null;
  expiryDate: string | null;
  receivedAt: string;
  note: string | null;
};

export type PurchaseGoodsReceiptSelection = {
  revision: number;
  items: (PurchaseGoodsReceiptItem & {
    lineNumber: number;
    allocatedQuantity: number | null;
  })[];
};

export const purchaseGoodsReceiptItemsUrl = (docEntry: number) =>
  `${draftsUrl}/${docEntry}/receipt-items`;

export const purchaseGoodsReceiptsService = {
  list: async () =>
    (await axiosClient.get<PurchaseGoodsReceiptDraft[]>(draftsUrl)).data,
  detail: async (docEntry: number) =>
    (
      await axiosClient.get<PurchaseGoodsReceiptDraftDetail>(
        `${draftsUrl}/${docEntry}`,
      )
    ).data,
  saveSelection: async (
    docEntry: number,
    revision: number,
    items: { receiptId: number; lineNumber: number }[],
  ) =>
    (
      await axiosClient.put<PurchaseGoodsReceiptSelection>(
        `${draftsUrl}/${docEntry}/receipt-selection`,
        { revision, items },
      )
    ).data,
};
