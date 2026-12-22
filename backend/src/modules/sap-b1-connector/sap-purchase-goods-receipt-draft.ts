const DRAFT_FIELDS =
  'DocEntry,DocNum,CardCode,CardName,NumAtCard,DocDate,DocDueDate,TaxDate,Comments,JournalMemo,DocCurrency,DocRate,DocTotal,DocTotalFc,VatSum,VatSumFc,UserSign,U_MSYCM,U_MSDHM,DocumentStatus,AuthorizationStatus,DocumentLines';

export const SAP_PURCHASE_GOODS_RECEIPT_DRAFTS_QUERY =
  `Drafts?$select=${DRAFT_FIELDS}` +
  "&$filter=DocObjectCode eq 'oPurchaseDeliveryNotes' and DocumentStatus eq 'bost_Open' and AuthorizationStatus eq 'dasWithout'" +
  '&$orderby=DocEntry asc';

type SapPurchaseGoodsReceiptDraftLine = {
  LineNum: number;
  BaseType: number;
  BaseEntry: number | null;
  BaseLine: number | null;
  InventoryQuantity: number;
  UnitPrice: number;
  VatGroup: string | null;
  U_DGL: string | null;
  DocumentLinesBinAllocations?: unknown[];
  ItemCode: string | null;
  ItemDescription: string | null;
  Quantity: number | null;
  UoMCode: string | null;
  MeasureUnit: string | null;
  WarehouseCode: string | null;
  U_MDK: string | null;
  U_SL: string | null;
  U_HSD: string | null;
  U_GC: string | null;
  U_GC4: string | null;
  U_GC5: string | null;
  U_TGTX: number | null;
  BatchNumbers?: Array<{
    Quantity: number;
    BatchNumber: string | null;
    ExpiryDate: string | null;
    Notes: string | null;
  }>;
};

export type SapPurchaseGoodsReceiptDraft = {
  '@odata.etag'?: string;
  AuthorizationStatus: string;
  Cancelled: string;
  Reference2: string | null;
  DocEntry: number;
  DocNum: number;
  DocObjectCode?: string;
  CardCode: string | null;
  CardName: string | null;
  NumAtCard: string | null;
  DocDate: string | null;
  DocDueDate: string | null;
  TaxDate: string | null;
  Comments: string | null;
  JournalMemo: string | null;
  DocCurrency: string | null;
  DocTotal: number | null;
  DocTotalFc: number | null;
  VatSum: number | null;
  VatSumFc: number | null;
  U_MSYCM: string | null;
  U_MSDHM: string | null;
  DocumentStatus: string | null;
  DocumentLines?: SapPurchaseGoodsReceiptDraftLine[];
};

function draftHeader(draft: SapPurchaseGoodsReceiptDraft) {
  return {
    docEntry: draft.DocEntry,
    docNum: draft.DocNum,
    supplierCode: draft.CardCode,
    supplierName: draft.CardName,
    supplierReference: draft.NumAtCard,
    postingDate: draft.DocDate,
    dueDate: draft.DocDueDate,
    purchaseRequestCode: draft.U_MSYCM,
    purchaseOrderCode: draft.U_MSDHM,
    lineCount: draft.DocumentLines?.length ?? 0,
    documentStatus: draft.DocumentStatus,
    currency: draft.DocCurrency,
    total: draft.DocTotal,
    foreignTotal: draft.DocTotalFc,
  };
}

function lineSummary(line: SapPurchaseGoodsReceiptDraftLine) {
  return {
    lineNumber: line.LineNum,
    itemCode: line.ItemCode,
    description: line.ItemDescription,
    quantity: line.Quantity,
  };
}

export function toPurchaseGoodsReceiptDraftSummary(
  draft: SapPurchaseGoodsReceiptDraft,
) {
  return {
    ...draftHeader(draft),
    lines: (draft.DocumentLines ?? []).map(lineSummary),
  };
}

export function toPurchaseGoodsReceiptDraftDetail(
  draft: SapPurchaseGoodsReceiptDraft,
) {
  return {
    ...draftHeader(draft),
    etag: draft['@odata.etag'],
    authorization: draft.AuthorizationStatus,
    cancelled: draft.Cancelled,
    reference: draft.Reference2,
    documentDate: draft.TaxDate,
    note: draft.Comments,
    journalMemo: draft.JournalMemo,
    vat: draft.VatSum,
    foreignVat: draft.VatSumFc,
    lines: (draft.DocumentLines ?? []).map((line) => ({
      ...lineSummary(line),
      baseType: line.BaseType,
      baseEntry: line.BaseEntry,
      baseLine: line.BaseLine,
      inventoryQuantity: line.InventoryQuantity,
      price: line.UnitPrice,
      vatGroup: line.VatGroup,
      lotDescription: line.U_DGL,
      hasBins: Boolean(line.DocumentLinesBinAllocations?.length),
      unit: line.UoMCode || line.MeasureUnit,
      warehouse: line.WarehouseCode,
      registrationCode: line.U_MDK,
      lotNumber: line.U_SL,
      expiryDate: line.U_HSD,
      note: line.U_GC,
      lotNote: line.U_GC4,
      productionDateNote: line.U_GC5,
      issueValue: line.U_TGTX,
      batches: (line.BatchNumbers ?? []).map((batch) => ({
        number: batch.BatchNumber,
        quantity: batch.Quantity,
        expiryDate: batch.ExpiryDate,
        note: batch.Notes,
      })),
    })),
  };
}
