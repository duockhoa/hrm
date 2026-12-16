/** Dùng cùng file configs.gs chứa DATA_EXPORT_ENV. */
function xuatBienBanXacMinh() {
  if (typeof DATA_EXPORT_ENV === "undefined") {
    throw new Error("Thêm file configs.gs chứa DATA_EXPORT_ENV.");
  }
  const config = DATA_EXPORT_ENV;
  const spreadsheetId = config.spreadsheetId?.trim();
  const apiBaseUrl = config.apiBaseUrl?.trim().replace(/\/+$/, "");
  const apiKey = config.apiKey?.trim();
  const pageSize = Math.min(config.pageSize ?? 500, 500);
  if (!spreadsheetId || !/^https:\/\//i.test(apiBaseUrl || "") || !apiKey ||
      !Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error("Kiểm tra spreadsheetId, apiBaseUrl (HTTPS), apiKey và pageSize trong DATA_EXPORT_ENV.");
  }

  const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName("Biên bản xác minh");
  if (!sheet || !/^Mã phiếu xác minh$/i.test(
    sheet.getRange("C1").getDisplayValue().replace(/\s+/g, " ").trim(),
  )) {
    throw new Error("Không tìm thấy tab Biên bản xác minh theo mẫu (cột C là Mã phiếu xác minh).");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const rows = [];
    const timeZone = config.timeZone || "Asia/Ho_Chi_Minh";
    let rowNumber = 0;
    let lastId = 0;
    for (let page = 1; ; page++) {
      const url = `${apiBaseUrl}/warehouse-verification-records?page=${page}&limit=${pageSize}`;
      const response = UrlFetchApp.fetch(url, {
        headers: { Accept: "application/json", "x-data-export-api-key": apiKey },
        followRedirects: false,
        muteHttpExceptions: true,
      });
      const status = response.getResponseCode();
      if (status !== 200) throw new Error(`Xuất biên bản xác minh gặp lỗi API ${status} ở trang ${page}.`);

      const { data, pagination } = JSON.parse(response.getContentText());
      if (!Array.isArray(data) || pagination?.page !== page ||
          typeof pagination.has_next_page !== "boolean" ||
          (pagination.has_next_page && data.length === 0)) {
        throw new Error(`Phân trang biên bản xác minh không hợp lệ ở trang ${page}.`);
      }

      for (const record of data) {
        if (!Number.isSafeInteger(record.id) || record.id <= lastId || !Array.isArray(record.details)) {
          throw new Error(`Dữ liệu biên bản xác minh không hợp lệ ở trang ${page}.`);
        }
        lastId = record.id;
        rowNumber++;
        const sentAt = record.email_sent_at
          ? Utilities.formatDate(new Date(record.email_sent_at), timeZone, "dd/MM/yyyy HH:mm")
          : "";
        const recordCells = [
          rowNumber,
          sentAt,
          warehouseVerificationSheetText_(record.record_code),
          warehouseVerificationSheetText_(record.location),
          warehouseVerificationSheetText_(record.item_code),
          warehouseVerificationSheetText_(record.item_name),
          warehouseVerificationSheetText_(record.item_unit),
          warehouseVerificationSheetText_(record.lot_number),
          warehouseVerificationSheetText_(record.supplier_name),
        ];
        for (const detailCells of warehouseVerificationDetailRows_(record.details)) {
          rows.push([...recordCells, ...detailCells, warehouseVerificationSheetText_(record.sender_name)]);
        }
      }
      if (!pagination.has_next_page) break;
    }

    // Chỉ cập nhật A2:R khi đã tải đầy đủ; giữ tiêu đề và bộ lọc của tab.
    const previousLastRow = sheet.getLastRow();
    const newLastRow = rows.length + 1;
    const maxRows = sheet.getMaxRows();
    if (newLastRow > maxRows) sheet.insertRowsAfter(maxRows, newLastRow - maxRows);
    if (rows.length > 0) {
      sheet.getRangeList([`B2:C${newLastRow}`, `E2:E${newLastRow}`, `H2:H${newLastRow}`]).setNumberFormat("@");
      sheet.getRange(2, 12, rows.length, 2).setNumberFormat("0.###");
      sheet.getRange(2, 15, rows.length, 1).setNumberFormat("0.00###########%");
      sheet.getRange(2, 1, rows.length, 18)
        .setValues(rows)
        .setBackground("#ffffff")
        .setFontWeight("normal");
      sheet.getRange(2, 10, rows.length, 8).setWrap(true);
      sheet.autoResizeRows(2, rows.length);
    }
    if (previousLastRow > newLastRow) {
      sheet.getRange(newLastRow + 1, 1, previousLastRow - newLastRow, 18).clearContent();
    }
    SpreadsheetApp.flush();
    return { records: rowNumber, rows: rows.length };
  } finally {
    lock.releaseLock();
  }
}

function warehouseVerificationSheetText_(value) {
  const text = String(value ?? "");
  // Giữ nội dung nhập từ biên bản ở dạng văn bản khi ghi vào Sheets.
  return /^\s*[=+\-@]/.test(text) ? "'" + text : text;
}

function warehouseVerificationDetailRows_(details) {
  const valuesForDetail = (detail) => [
    detail.defect_description ?? "",
    detail.defect_type_label ?? "",
    detail.defect_quantity ?? "",
    detail.verified_quantity ?? "",
    detail.unit ?? "",
    detail.defect_rate == null ? "" : detail.defect_rate / 100,
    detail.proposed_action ?? "",
    detail.note ?? "",
  ];
  if (details.length === 0) return [Array(8).fill("")];
  if (details.length === 1) {
    return [valuesForDetail(details[0]).map((value) =>
      typeof value === "number" ? value : warehouseVerificationSheetText_(value),
    )];
  }

  const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 13 });
  const quantity = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 });
  const rows = [];
  let cells = Array(8).fill("");
  details.forEach((detail, index) => {
    const entries = valuesForDetail(detail).map((value, column) => {
      if (value === "") return `${index + 1}. —`;
      const formatted = typeof value === "number"
        ? (column === 5 ? percent : quantity).format(value)
        : value.replace(/\r\n?|\n/g, " / ");
      return `${index + 1}. ${formatted}`;
    });
    // Biên bản rất dài dùng thêm dòng trước khi một ô chạm giới hạn của Sheets.
    if (cells.some((cell, column) => cell.length + 1 + entries[column].length > 49000)) {
      rows.push(cells);
      cells = Array(8).fill("");
    }
    cells = cells.map((cell, column) => cell ? `${cell}\n${entries[column]}` : entries[column]);
  });
  rows.push(cells);
  return rows;
}
