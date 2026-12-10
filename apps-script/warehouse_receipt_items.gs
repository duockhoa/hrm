const WAREHOUSE_RECEIPT_ITEMS_SHEET_NAME = "Kiểm hàng nhập kho";
const WAREHOUSE_RECEIPT_ITEMS_HEADERS = [
  "Thời điểm",
  "Mã hàng",
  "Tên hàng",
  "Số lô",
  "Số lô nà sản xuất",
  "Hạn dùng",
  "Số lượng chứng từ",
  "Số lượng thực tế",
  "Đơn vị tính",
  "Phương pháp kiểm điếm",
  "Kết quả cảm quan",
  "Quy cách",
  "Nhà sản xuất",
  "Nhà cung cấp",
  "Ghi chú",
  "Người thực hiện",
  "Thời điểm gửi PYCLM",
  "Nhập SAP",
  "Người nhập SAP",
  "Thời điểm gửi PYCLM gần nhất",
  "Người gửi PYCLM",
];
const WAREHOUSE_RECEIPT_COUNTING_METHOD_LABELS = new Map([
  ["count", "Đếm"],
  ["document", "Lấy theo chứng từ"],
  ["weigh", "Cân"],
  ["sample_count", "Đếm xác suất"],
]);

function xuatKiemHangNhapKho() {
  const sheet = SpreadsheetApp.openById(
    DATA_EXPORT_ENV.spreadsheetId,
  ).getSheetByName(WAREHOUSE_RECEIPT_ITEMS_SHEET_NAME);
  if (!sheet) {
    throw new Error(`Không tìm thấy tab ${WAREHOUSE_RECEIPT_ITEMS_SHEET_NAME}.`);
  }

  const pageSize = Math.min(DATA_EXPORT_ENV.pageSize, 10000);
  const output = [WAREHOUSE_RECEIPT_ITEMS_HEADERS];
  let page = 1;
  let hasNextPage;

  const formatDateTime = (value) => {
    if (!value) return "";
    const date = new Date(value);
    return isNaN(date.getTime())
      ? value
      : Utilities.formatDate(date, DATA_EXPORT_ENV.timeZone, "dd/MM/yyyy HH:mm");
  };
  const formatDate = (value) => {
    if (!value) return "";
    // expiry_date là ngày lịch, không dịch ngày theo múi giờ.
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : asText(value);
  };
  const asNumber = (value) => {
    if (value === null || value === undefined || value === "") return "";
    const number = Number(value);
    return Number.isFinite(number) ? number : "";
  };
  const asText = (value) => {
    const text = String(value ?? "");
    return /^[=+\-@]/.test(text) ? "'" + text : text;
  };
  const asLotNumber = (value) =>
    value == null || value === "" ? "" : "'" + String(value);

  do {
    const url =
      `${DATA_EXPORT_ENV.apiBaseUrl}/warehouse-receipt-items` +
      `?limit=${pageSize}&page=${page}`;
    const response = UrlFetchApp.fetch(url, {
      method: "get",
      headers: {
        "x-data-export-api-key": DATA_EXPORT_ENV.apiKey,
        Accept: "application/json",
      },
      muteHttpExceptions: true,
    });
    const status = response.getResponseCode();
    const body = response.getContentText();
    if (status !== 200) throw new Error(`Lỗi API ${status}: ${body}`);

    const json = JSON.parse(body);
    if (
      !Array.isArray(json.data) ||
      typeof json.pagination?.has_next_page !== "boolean"
    ) {
      throw new Error("API không trả về dữ liệu hoặc thông tin phân trang hợp lệ.");
    }
    if (json.pagination.has_next_page && json.data.length === 0) {
      throw new Error("API trả về trang rỗng nhưng vẫn còn trang tiếp theo.");
    }

    json.data.forEach((receipt) => {
      const sap = receipt.sapConfirmation || {};
      const sampling = receipt.samplingRequest;
      const samplingSentAt = formatDateTime(sampling?.sent_at);
      const manufacturer = receipt.manufacturer;
      const manufacturerName =
        manufacturer?.manufacturer_name || receipt.manufacturer_name;
      const manufacturerLabel =
        manufacturerName && manufacturer?.manufacturer_code
          ? `${manufacturerName} (${manufacturer.manufacturer_code})`
          : manufacturerName;

      output.push([
        formatDateTime(receipt.received_at),
        asText(receipt.item_code),
        asText(receipt.item?.item_name),
        asLotNumber(receipt.lot_number),
        asLotNumber(receipt.manufacturer_lot_number),
        formatDate(receipt.expiry_date),
        asNumber(receipt.quantity),
        asNumber(receipt.actual_quantity),
        asText(receipt.unit),
        asText(
          WAREHOUSE_RECEIPT_COUNTING_METHOD_LABELS.get(receipt.counting_method) ??
            receipt.counting_method,
        ),
        receipt.sensory_passed === true
          ? "Đạt"
          : receipt.sensory_passed === false
            ? "Không đạt"
            : "",
        asText(receipt.packaging_specification),
        asText(manufacturerLabel),
        asText(receipt.supplier?.card_name || receipt.supplier_name),
        asText(receipt.note),
        asText(receipt.enteredBy?.name?.trim() || receipt.enteredBy?.username),
        samplingSentAt,
        formatDateTime(sap.confirmed_at),
        asText(sap.confirmedBy?.name || sap.confirmedBy?.username),
        samplingSentAt,
        asText(sampling?.sender?.name?.trim() || sampling?.sender?.username),
      ]);
    });
    hasNextPage = json.pagination.has_next_page;
    page += 1;
  } while (hasNextPage);

  // Chỉ cập nhật tab sau khi đã tải thành công tất cả các trang.
  const columnCount = WAREHOUSE_RECEIPT_ITEMS_HEADERS.length;
  const maxColumns = sheet.getMaxColumns();
  if (columnCount > maxColumns) {
    sheet.insertColumnsAfter(maxColumns, columnCount - maxColumns);
  }
  const maxRows = sheet.getMaxRows();
  if (output.length > maxRows) {
    sheet.insertRowsAfter(maxRows, output.length - maxRows);
  }
  const previousLastRow = sheet.getLastRow();
  const dataRowCount = output.length - 1;
  if (dataRowCount > 0) {
    sheet.getRange(2, 1, dataRowCount, 6).setNumberFormat("@");
    sheet.getRange(2, 7, dataRowCount, 2).setNumberFormat("0.###");
    sheet.getRange(2, 17, dataRowCount, 2).setNumberFormat("@");
    sheet.getRange(2, 20, dataRowCount, 2).setNumberFormat("@");
  }
  sheet.getRange(1, 1, output.length, columnCount).setValues(output);
  if (previousLastRow > output.length) {
    sheet
      .getRange(output.length + 1, 1, previousLastRow - output.length, columnCount)
      .clearContent();
  }
}
