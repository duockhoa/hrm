export const EMAIL_TYPE_CODES = {
  SAMPLING_REQUEST: 'sampling_request',
  WAREHOUSE_VERIFICATION_RECORD: 'warehouse_verification_record',
  PRODUCTION_ORDER_DEVIATION_CREATED: 'production_order_deviation_created',
} as const;

export const EMAIL_SETTINGS_PERMISSIONS = {
  MANAGE: 'email-settings.manage',
} as const;
