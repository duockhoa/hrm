import axiosClient from "@/lib/axios-client";

const draftsUrl = "/purchase-goods-receipts/drafts";
export const purchaseGoodsReceiptsPath = "/purchase-goods-receipts";

type DraftLineSummary = {
  lineNumber: number;
  itemCode: string | null;
  description: string | null;
  quantity: number | null;
};

type DraftHeader = {
  sapState?: "patching" | "posting" | "posted";
  sapDocEntry?: number;
  sapDocNum?: number;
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

export type PurchaseGoodsReceiptDraft = DraftHeader & {
  lines: DraftLineSummary[];
};

export type PurchaseGoodsReceiptDraftDetail = DraftHeader & {
  warehouseOptions?: string[];
  etag?: string;
  documentDate: string | null;
  note: string | null;
  journalMemo: string | null;
  vat: number | null;
  foreignVat: number | null;
  receiptSelection: PurchaseGoodsReceiptSelection;
  lines: Array<
    DraftLineSummary & {
      unit: string | null;
      warehouse: string | null;
      registrationCode: string | null;
      lotDescription: string | null;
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
    }
  >;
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

export type PurchaseLineEdit = {
  lineNumber: number;
  warehouse?: string;
  lots: {
    receiptId: number;
    quantity: number;
    lotNumber: string;
    expiryDate: string | null;
  }[];
  lotDescription: string;
  note: string;
  lotNote: string;
  productionDateNote: string;
};

export type PurchasePreview = {
  token: string;
  revision: number;
  docNum: number;
  supplierCode: string;
  postingDate: string | null;
  lines: {
    lineNumber: number;
    itemCode: string;
    baseEntry: number | null;
    warehouse: string;
    unit: string;
    tracked: boolean;
    batches: {
      number: string;
      allocated: number;
      quantity: number;
      existing: boolean;
      expiryDate: string | null;
    }[];
  }[];
};

type SapSession = { active: boolean; username?: string };
const credentials = { withCredentials: true };
const sessionUrl = `${draftsUrl}/sap-session`;

export const purchaseSap = {
  session: async () =>
    (await axiosClient.get<SapSession>(sessionUrl, credentials)).data,
  login: async (username: string, password: string) =>
    (
      await axiosClient.post<SapSession>(
        sessionUrl,
        { username, password },
        credentials,
      )
    ).data,
  preview: async (entry: number, lines: PurchaseLineEdit[], etag?: string) =>
    (
      await axiosClient.post<PurchasePreview>(
        `${draftsUrl}/${entry}/sap-preview`,
        { lines, etag },
        credentials,
      )
    ).data,
  submit: async (
    entry: number,
    token?: string,
    lines?: PurchaseLineEdit[],
    postingDate?: string,
  ) =>
    (
      await axiosClient.post<{
        state: "patching" | "posting" | "posted" | "reset";
        reference?: string;
        docNum?: number;
        docEntry?: number;
      }>(
        `${draftsUrl}/${entry}/sap-${token ? "post" : "reconcile"}`,
        token ? { token, lines, postingDate } : {},
        credentials,
      )
    ).data,
};

export const purchaseGoodsReceiptsService = {
  list: async () =>
    (await axiosClient.get<PurchaseGoodsReceiptDraft[]>(draftsUrl)).data,
  listByItemCode: async (itemCode: string) =>
    (
      await axiosClient.get<PurchaseGoodsReceiptDraft[]>(draftsUrl, {
        params: { itemCode },
      })
    ).data,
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
    targetLineNumber?: number,
  ) =>
    (
      await axiosClient.put<PurchaseGoodsReceiptSelection>(
        `${draftsUrl}/${docEntry}/receipt-selection`,
        { revision, items, targetLineNumber },
      )
    ).data,
};
