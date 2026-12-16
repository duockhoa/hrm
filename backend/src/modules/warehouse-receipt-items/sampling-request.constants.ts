export const FINISHED_PRODUCT_SAMPLING_MANUFACTURER = 'Cty CP Dược Khoa';

export const samplingReceiptManufacturer = {
  select: {
    manufacturer_name: true,
    manufacturer: { select: { manufacturer_name: true } },
  },
} as const;

export function samplingManufacturerName(
  requestType: string,
  receipt: {
    manufacturer_name: string | null;
    manufacturer: { manufacturer_name: string } | null;
  } | null,
) {
  if (requestType === 'TP') return FINISHED_PRODUCT_SAMPLING_MANUFACTURER;
  return (
    receipt?.manufacturer?.manufacturer_name ??
    receipt?.manufacturer_name ??
    null
  );
}
