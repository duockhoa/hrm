export const receiptDefectLabels = {
  QUALITY: 'Sai lỗi chất lượng',
  QUANTITY: 'Sai lỗi số lượng',
  DOCUMENTATION: 'Sai lỗi chứng từ',
  DELIVERY: 'Giao sai hàng',
  OTHER: 'Khác',
} as const;

const rate = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export function formatReceiptDefectRate(value: number) {
  return value > 0 && value < 0.01 ? '<0,01%' : `${rate.format(value)}%`;
}
