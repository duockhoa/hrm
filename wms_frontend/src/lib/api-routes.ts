const AUTH = {
  login: "/auth/login",
  refreshToken: "/auth/refresh-token",
  logout: "/auth/logout",
};

const USERS = {
  base: "/users",
  me: "/users/me",
  myPermissions: "/users/me/permissions",
  addUser: "/users",
  applications: (userId: string | number) => `/users/${userId}/applications`,
  uploadAvatar: "/users/me/avatar",
  changePassword: "/users/me/change-password",
};

const INTERNAL = {
  auth: "/api/auth",
};

const DEPARTMENT = {
  base: "/departments",
};

const COMPANY = {
  base: "/companies",
};

const ITEMS = {
  base: "/items",
  finishedProducts: "/items/finished-products",
  semiFinishedProducts: "/items/semi-finished-products",
  rawMaterials: "/items/raw-materials",
  syncFromSap: "/sap-b1-connector/items/sync",
  equipment: (itemCode: string) =>
    `/items/${encodeURIComponent(itemCode)}/equipment`,
  equipmentDetail: (itemEquipmentId: string | number) =>
    `/items/equipment/${itemEquipmentId}`,
};

const REGISTRATION_NUMBERS = {
  base: "/registration-numbers",
};

const PRODUCTION_SPECIFICATIONS = {
  base: "/production-specifications",
};

const PRODUCTION_ORDERS = {
  base: "/production-orders",
  dispatchLots: "/production-orders/dispatch-lots",
  finishedProductSummaries: "/production-orders/finished-product-summaries",
  finishedProductSummarySapSession: "/production-orders/finished-product-summaries/sap-session",
  finishedProductSummary: (id: string | number) =>
    `/production-orders/${id}/finished-product-summaries`,
  finishedProductSummaryDetail: (summaryId: string | number) =>
    `/production-orders/finished-product-summaries/${summaryId}`,
  finishedProductSummarySapReceipts: (summaryId: string | number) =>
    `/production-orders/finished-product-summaries/${summaryId}/sap-production-receipts`,
};

const FEATURES = {
  base: "/features",
  byKey: (key: string) => `/features/key/${encodeURIComponent(key)}`,
  item: (itemCode: string) => `/features/items/${encodeURIComponent(itemCode)}`,
  itemConfig: (itemCode: string) =>
    `/features/items/${encodeURIComponent(itemCode)}/config`,
};

const PRODUCT_LINES = {
  base: "/product-lines",
  byCode: (code: string) => `/product-lines/code/${encodeURIComponent(code)}`,
};

const EQUIPMENT = {
  base: "/equipment",
  detail: (id: string | number) => `/equipment/${id}`,
  parameters: (id: string | number) => `/equipment/${id}/parameters`,
  parameterDetail: (parameterId: string | number) =>
    `/equipment/parameters/${parameterId}`,
};

const CLEANING_OBJECTS = {
  base: "/cleaning-objects",
  detail: (id: string | number) => `/cleaning-objects/${id}`,
  byQrCode: (qrCode: string) =>
    `/cleaning-objects/qr/${encodeURIComponent(qrCode)}`,
};

const CLEANING_REQUIREMENTS = {
  base: "/cleaning-requirements",
  detail: (id: string | number) => `/cleaning-requirements/${id}`,
};

const DOSAGE_FORMS = {
  base: "/dosage-forms",
  detail: (id: string | number) => `/dosage-forms/${id}`,
};

export const API_ROUTES = {
  emailSettings: {
    types: "/email-settings/types",
    me: "/email-settings/me",
    personal: (emailTypeId: string | number) =>
      `/email-settings/types/${emailTypeId}/me`,
  },
  manufacturers: {
    base: "/manufacturers",
    detail: (id: number) => `/manufacturers/${id}`,
  },
  warehouseTemperatureHumidityChecks: {
    base: "/warehouse-temperature-humidity-checks",
    detail: (id: number) => `/warehouse-temperature-humidity-checks/${id}`,
  },
  warehouseVerificationRecords: {
    base: "/warehouse-verification-records",
    detail: (id: number) => `/warehouse-verification-records/${id}`,
    history: (id: number) => `/warehouse-verification-records/${id}/history`,
    pdf: (id: number) => `/warehouse-verification-records/${id}/pdf`,
    email: (id: number) => `/warehouse-verification-records/${id}/email`,
    approveParticipant: (id: number) =>
      `/warehouse-verification-records/${id}/participants/me/approve`,
    approveWarehouse: (id: number) => `/warehouse-verification-records/${id}/warehouse-approval`,
    defectDetails: (id: number) => `/warehouse-verification-records/${id}/details`,
    defectDetail: (id: number, detailId: number) =>
      `/warehouse-verification-records/${id}/details/${detailId}`,
    defectImage: (id: number, detailId: number, imageId: number) =>
      `/warehouse-verification-records/${id}/details/${detailId}/images/${imageId}`,
    subjects: "/warehouse-verification-records/subjects",
    participantOptions: "/warehouse-verification-records/participant-options",
  },
  auth: AUTH,
  users: USERS,
  internal: INTERNAL,
  departments: DEPARTMENT,
  companies: COMPANY,
  items: ITEMS,
  productionSpecifications: PRODUCTION_SPECIFICATIONS,
  productionOrders: PRODUCTION_ORDERS,
  features: FEATURES,
  productLines: PRODUCT_LINES,
  registrationNumbers: REGISTRATION_NUMBERS,
  equipment: EQUIPMENT,
  cleaningObjects: CLEANING_OBJECTS,
  cleaningRequirements: CLEANING_REQUIREMENTS,
  dosageForms: DOSAGE_FORMS,
};
