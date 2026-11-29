const POST_SECONDARY_PACKAGING_SUMMARIES_SHEET_NAME =
  "TỔNG KẾT BTP HOÀN THIỆN";

function xuatTongKetBtpHoanThien() {
  const apiUrl =
    `${DATA_EXPORT_ENV.apiBaseUrl}/post-secondary-packaging-summaries` +
    `?limit=${DATA_EXPORT_ENV.pageSize}&page=1`;

  const response = UrlFetchApp.fetch(apiUrl, {
    method: "get",
    headers: {
      "x-data-export-api-key": DATA_EXPORT_ENV.apiKey,
      Accept: "application/json",
    },
    muteHttpExceptions: true,
  });

  if (response.getResponseCode() !== 200) {
    throw new Error(
      `Lỗi API ${response.getResponseCode()}: ${response.getContentText()}`,
    );
  }

  const data = JSON.parse(response.getContentText()).data;

  if (!Array.isArray(data)) {
    throw new Error("API không trả về dữ liệu dạng mảng tại json.data.");
  }

  const sheet = SpreadsheetApp.openById(
    DATA_EXPORT_ENV.spreadsheetId,
  ).getSheetByName(POST_SECONDARY_PACKAGING_SUMMARIES_SHEET_NAME);

  if (!sheet) {
    throw new Error(
      `Không tìm thấy tab ${POST_SECONDARY_PACKAGING_SUMMARIES_SHEET_NAME}.`,
    );
  }

  const formatDateTime = (value) => {
    if (!value) return "";

    const date = new Date(value);
    return isNaN(date.getTime())
      ? value
      : Utilities.formatDate(
          date,
          DATA_EXPORT_ENV.timeZone,
          "dd/MM/yyyy HH:mm",
        );
  };

  const asLotText = (value) => {
    if (value === null || value === undefined || value === "") return "";
    return "'" + String(value);
  };

  const asNumber = (value) => {
    if (value === null || value === undefined || value === "") return "";
    const number = Number(value);
    return Number.isFinite(number) ? number : "";
  };

  const quantitiesByUnit = (records, fieldName) => {
    const totals = new Map();
    for (const record of records) {
      const unit = String(record.unit || "").trim() || "chưa rõ đơn vị";
      const quantity = Number(String(record[fieldName] ?? 0).replace(",", "."));
      totals.set(unit, (totals.get(unit) || 0) + (Number.isFinite(quantity) ? quantity : 0));
    }
    const quantities = Array.from(totals.values());
    return {
      quantity: quantities.length === 1 ? quantities[0] : quantities.join("\n"),
      unit: Array.from(totals.keys()).join("\n"),
    };
  };

  const joinField = (records, fieldName) => {
    if (!Array.isArray(records)) return "";

    return records
      .map((record) => record[fieldName])
      .filter(Boolean)
      .join(", ");
  };

  const output = data.map((item) => {
    const productionOrder = item.productionOrder || {};
    const thanhPham = productionOrder.item || {};

    const semiFinishedOrder = item.semiFinishedProductOrder || {};
    const banThanhPham = semiFinishedOrder.item || {};

    const pendingProcessItems = item.pendingProcessItems || [];
    const pendingCancellationItems = item.pendingCancellationItems || [];
    const pendingProcess = quantitiesByUnit(pendingProcessItems, "pending_quantity");
    const pendingCancellation = quantitiesByUnit(pendingCancellationItems, "cancellation_quantity");

    const maThanhPham = thanhPham.item_code || productionOrder.item_code || "";
    const lotNoThanhPham = productionOrder.lot_no || "";

    const maBanThanhPham =
      banThanhPham.item_code || semiFinishedOrder.item_code || "";
    const lotNoBanThanhPham = semiFinishedOrder.lot_no || "";

    return [
      formatDateTime(item.created_at), // A: Thời điểm
      [maThanhPham, lotNoThanhPham].filter(Boolean).join("-"), // B: Mã TP - Số lô
      maThanhPham, // C: Mã thành phẩm
      thanhPham.item_name || productionOrder.description || "", // D: Tên thành phẩm
      asLotText(lotNoThanhPham), // E: Số lô TP
      maBanThanhPham, // F: Mã BTP
      banThanhPham.item_name || semiFinishedOrder.description || "", // G: Tên BTP
      asLotText(lotNoBanThanhPham), // H: Số lô BTP
      semiFinishedOrder.production_order_code || "", // I: Mã lệnh BTP
      item.received_bag_count ?? "", // J: Số tải nhận
      asNumber(item.received_quantity), // K: Số lượng nhận
      item.remaining_quantity ?? "", // L: Số lượng tồn
      item.unit || "", // M: Đơn vị số lượng tồn
      item.remaining_reason || "", // N: Lý do tồn
      pendingProcess.quantity, // O: Số lượng xử lý (mỗi đơn vị một dòng)
      pendingProcess.unit, // P: Đơn vị số lượng xử lý
      joinField(pendingProcessItems, "pending_reason"), // Q: Lý do chờ xử lý
      joinField(pendingProcessItems, "processing_plan"), // R: Phương án xử lý
      pendingCancellation.quantity, // S: Số lượng hủy (mỗi đơn vị một dòng)
      pendingCancellation.unit, // T: Đơn vị số lượng hủy
      joinField(pendingCancellationItems, "cancellation_reason"), // U: Lý do hủy
      item.createdBy?.name || item.createdBy?.username || "", // V: Người tổng kết
    ];
  });

  // Giữ tiêu đề ở dòng 1, ghi dữ liệu từ dòng 2.
  const startRow = 2;
  const columnCount = 22;
  const oldRowCount = sheet.getLastRow() - startRow + 1;

  if (oldRowCount > 0) {
    sheet.getRange(startRow, 1, oldRowCount, columnCount).clearContent();
  }

  if (output.length > 0) {
    // E và H là text để giữ số 0 đầu số lô.
    sheet.getRange(startRow, 5, output.length, 1).setNumberFormat("@");
    sheet.getRange(startRow, 8, output.length, 1).setNumberFormat("@");

    // Ghi dữ liệu từ A đến V.
    sheet.getRange(startRow, 1, output.length, columnCount).setValues(output);
  }
}
