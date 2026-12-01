export const RECEIPT_ATTACHMENT_GROUPS = [
  { type: "dispatch_note", label: "Ảnh phiếu xuất kho" },
  { type: "coa", label: "Ảnh COA" },
  { type: "invoice", label: "Ảnh hoá đơn" },
  { type: "original_label", label: "Ảnh nhãn gốc" },
] as const;

export type ReceiptAttachmentType =
  (typeof RECEIPT_ATTACHMENT_GROUPS)[number]["type"];

export type ReceiptAttachment = {
  id: number;
  warehouse_receipt_item_id: number;
  attachment_type: ReceiptAttachmentType;
  file_path: string;
  original_name: string;
  mime_type: string;
  file_size: number;
  uploaded_by_id: number;
  created_at: string;
  uploadedBy: { id: number; username: string; name: string | null };
};

export type PendingReceiptImages = Record<ReceiptAttachmentType, File[]>;

export const emptyReceiptImages = (): PendingReceiptImages => ({
  dispatch_note: [],
  coa: [],
  invoice: [],
  original_label: [],
});

export const MAX_RECEIPT_IMAGES_PER_UPLOAD = 10;
export const MAX_RECEIPT_IMAGE_SIZE_MB = 20;
export const RECEIPT_IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

// Each effect setup owns a fresh URL; a cancelled setup must not publish it.
export function createReceiptImagePreview(
  file: File,
  onReady: (src: string) => void,
) {
  const src = URL.createObjectURL(file);
  let active = true;
  queueMicrotask(() => {
    if (active) onReady(src);
  });
  return () => {
    active = false;
    URL.revokeObjectURL(src);
  };
}

export function validateReceiptImages(
  files: File[],
  scope = "cho mỗi loại chứng từ",
  maxFiles = MAX_RECEIPT_IMAGES_PER_UPLOAD,
) {
  if (files.length > maxFiles)
    return `Chỉ được chọn tối đa ${maxFiles} ảnh mới${scope ? ` ${scope}` : ""} trong một lần lưu.`;
  for (const file of files) {
    if (!file.name || [...file.name].length > 255)
      return "Tên file ảnh phải có từ 1 đến 255 ký tự.";
    if (!RECEIPT_IMAGE_ACCEPT.split(",").includes(file.type))
      return `Ảnh "${file.name}" phải là JPG, PNG, WEBP hoặc GIF.`;
    if (file.size === 0) return `Ảnh "${file.name}" không có dữ liệu.`;
    if (file.size > MAX_RECEIPT_IMAGE_SIZE_MB * 1024 * 1024)
      return `Ảnh "${file.name}" vượt quá giới hạn ${MAX_RECEIPT_IMAGE_SIZE_MB} MB.`;
  }
  return null;
}

// Report each completed operation so a retry only submits the remaining work.
export async function saveReceiptImages({
  receiptId,
  pending,
  removedIds,
  api,
  onUploaded,
  onDeleted,
}: {
  receiptId: number;
  pending: PendingReceiptImages;
  removedIds: number[];
  api: {
    upload: (
      receiptId: number,
      type: ReceiptAttachmentType,
      files: File[],
    ) => Promise<ReceiptAttachment[]>;
    delete: (receiptId: number, attachmentId: number) => Promise<unknown>;
  };
  onUploaded: (
    type: ReceiptAttachmentType,
    images: ReceiptAttachment[],
  ) => void;
  onDeleted: (id: number) => void;
}) {
  for (const { type } of RECEIPT_ATTACHMENT_GROUPS) {
    if (!pending[type].length) continue;
    const images = await api.upload(receiptId, type, pending[type]);
    onUploaded(type, images);
  }
  // Upload replacements first, keeping existing images if an upload fails.
  for (const id of removedIds) {
    await api.delete(receiptId, id);
    onDeleted(id);
  }
}
