const FINISHED_PRODUCT_SUMMARIES_SHEET_NAME = "DANH MỤC THÀNH PHẨM";

function xuatThanhPham() {
  const apiUrl =
    `${DATA_EXPORT_ENV.apiBaseUrl}/finished-product-summaries` +
    `?limit=${DATA_EXPORT_ENV.pageSize}&page=1`;

  const response = UrlFetchApp.fetch(apiUrl, {
    method: "get",
    headers: {
      "x-data-export-api-key": DATA_EXPORT_ENV.apiKey,
      Accept: "application/json",
    },
    muteHttpExceptions: true,
  });

  const status = response.getResponseCode();
  const body = response.getContentText();

  if (status !== 200) {
    throw new Error(`Lỗi API ${status}: ${body}`);
  }

  const data = JSON.parse(body).data;

  if (!Array.isArray(data)) {
    throw new Error("API không trả về mảng dữ liệu tại json.data.");
  }

  const sheet = SpreadsheetApp.openById(
    DATA_EXPORT_ENV.spreadsheetId,
  ).getSheetByName(FINISHED_PRODUCT_SUMMARIES_SHEET_NAME);

  if (!sheet) {
    throw new Error(
      `Không tìm thấy tab ${FINISHED_PRODUCT_SUMMARIES_SHEET_NAME}.`,
    );
  }

  const formatDate = (value) => {
    if (!value) return "";

    const date = new Date(value);
    return isNaN(date.getTime())
      ? value
      : Utilities.formatDate(date, DATA_EXPORT_ENV.timeZone, "dd/MM/yyyy");
  };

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

  const calculateFinishedQuantity = (
    packageCount,
    boxesPerPackage,
    looseBoxCount,
  ) => {
    if (!packageCount && !boxesPerPackage && !looseBoxCount) return "";

    return (
      Number(packageCount || 0) * Number(boxesPerPackage || 0) +
      Number(looseBoxCount || 0)
    );
  };

  const totalSampleQuantity = (samplingRecords) => {
    if (!Array.isArray(samplingRecords) || samplingRecords.length === 0) {
      return "";
    }

    return samplingRecords.reduce(
      (total, record) => total + (Number(record.quantity) || 0),
      0,
    );
  };

  const output = data.map((item) => {
    const po = item.productionOrder || {};
    const hangHoa = po.item || {};
    const registrationNumber = po.registration_number ?? "";
    const productLine = hangHoa.productionSpecification?.productLine || {};
    const documentControl = po.documentControl || {};

    const maHang = hangHoa.item_code || po.item_code || "";
    const soLo = po.lot_no || "";

    const noiDungSaiLech = (po.deviations || [])
      .map((deviation) => deviation.deviation_content)
      .filter(Boolean)
      .join(", ");
    const ghiChu = (item.note ?? "").trim();
    const ghiChuTongKet = ghiChu
      ? [formatDate(item.created_at), ghiChu].filter(Boolean).join(": ")
      : "";

    return [
      formatDateTime(item.created_at), // A: Thời điểm nhập thành phẩm
      [maHang, soLo].filter(Boolean).join("-"), // B: Mã hàng và số lô
      maHang, // C: Mã hàng
      hangHoa.item_name || po.description || "", // D: Tên hàng
      asLotText(soLo), // E: Số lô TP
      po.planned_quatity ?? "", // F: Cỡ lô TP
      hangHoa.unit || po.unit || "", // G: Đơn vị tính
      formatDate(po.date_manufacture), // H: NSX
      formatDate(po.expire_date), // I: HSD
      registrationNumber, // J: Số đăng ký
      formatDate(po.start_date), // K: Ngày bắt đầu sản xuất
      po.remarks || "", // L: Ghi chú
      productLine.name || productLine.code || "", // M: Dòng sản phẩm
      calculateFinishedQuantity(
        item.package_count,
        item.boxes_per_package,
        item.loose_box_count,
      ), // N: Số lượng TP
      hangHoa.unit || po.unit || "", // O: Đơn vị tính
      item.package_count ?? "", // P: Số kiện
      item.boxes_per_package ?? "", // Q: Số hộp trên kiện
      item.loose_box_count ?? "", // R: Số hộp lẻ
      ghiChuTongKet, // S: Ghi chú tổng kết thành phẩm
      item.createdBy?.name || item.createdBy?.username || "", // T: Người nhập TP
      formatDateTime(documentControl.batch_record_issued_at), // U: Cấp HSL giấy
      formatDateTime(documentControl.batch_record_received_at), // V: Nhận HSL giấy
      formatDateTime(documentControl.test_certificate_received_at), // W: Nhận PKN
      formatDateTime(po.samplingRequests?.[0]?.sent_at), // X: Gửi PYC lấy mẫu
      po.production_order_code || "", // Y: Mã lệnh sản xuất
      noiDungSaiLech, // Z: Sai lệch
      po.change_content || "", // AA: Thay đổi
      formatDateTime(po.productionGuide?.created_at), // AB: Tải hướng dẫn hoàn thiện
      totalSampleQuantity(po.samplingRecords), // AC: Số lượng lấy mẫu
      formatDateTime(po.lineClearanceChecks?.[0]?.created_at), // AD: Ngày dọn quang dây chuyền
      formatDateTime(po.factoryReleaseReviews?.[0]?.created_at), // AE: Ngày duyệt xuất xưởng
      po.packing_specification ?? "", // AF: Quy cách đóng gói
    ];
  });

  // Giữ tiêu đề dòng 1. Chỉ xóa và ghi dữ liệu từ dòng 2, cột A:AF.
  const columnCount = 32;
  const oldRowCount = sheet.getLastRow() - 1;

  if (oldRowCount > 0) {
    sheet.getRange(2, 1, oldRowCount, columnCount).clearContent();
  }

  if (output.length > 0) {
    // Cột E giữ định dạng text để không mất số 0 đầu số lô.
    sheet.getRange(2, 5, output.length, 1).setNumberFormat("@");

    sheet.getRange(2, 1, output.length, columnCount).setValues(output);
  }
}
