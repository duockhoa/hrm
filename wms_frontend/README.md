# WMS · Quản lý kho

WMS hỗ trợ theo dõi hàng nhập theo lô, yêu cầu lấy mẫu, xuất kho, kiểm kê và điều kiện bảo quản. Tài khoản cần được cấp ứng dụng `wms` trong HRM.

## Chạy cục bộ

Khởi động [backend](../backend/README.md) tại `http://localhost:3012`. Dùng Node.js 24 và npm. Trong thư mục `wms_frontend/`, tạo hoặc cập nhật `.env.local` với các giá trị sau.

```dotenv
NEXT_PUBLIC_BACKEND_API_URL=http://localhost:3012
NEXT_PUBLIC_ALL_APPLICATIONS_URL=http://localhost:3000
NEXT_PUBLIC_COOKIE_DOMAIN=
COOKIE_HTTP_ONLY=true
```

`NEXT_PUBLIC_ALL_APPLICATIONS_URL` trỏ tới trang chọn ứng dụng của HRM. Khi chạy trên localhost, để trống miền cookie và dùng cùng tên máy cho các giao diện.

```powershell
npm install
npm run dev
```

Mở [WMS trên localhost](http://localhost:3007/login). Nếu đã chạy WMS bằng Docker, dừng dịch vụ `wms_frontend` trước khi dùng cùng cổng.

## Tra cứu theo nghiệp vụ

| Nghiệp vụ | Đường dẫn |
| --- | --- |
| Danh sách hàng nhập và chi tiết | `/home`, `/home/[id]` |
| Phiếu nhập mua hàng | `/purchase-goods-receipts`, `/purchase-goods-receipts/[id]` |
| Danh mục hàng | `/items`, `/items/[id]` |
| Bản nháp và yêu cầu lấy mẫu | `/sampling-request-drafts`, `/sampling-requests` |
| Xuất kho và kiểm kê | `/warehouse-dispatches`, `/stocktakes` |
| Kiểm tra nhiệt độ, độ ẩm | `/warehouse-temperature-humidity-checks` |
| Biên bản kiểm tra | `/verification-records` |
| In nhãn nguyên liệu | `/label/raw-material-label` |

### Đối chiếu hàng nhập và yêu cầu lấy mẫu

Một dòng hàng đại diện cho một mặt hàng theo lô trong một lần nhập. Cùng mã hàng và số lô có thể xuất hiện ở nhiều lần nhập. Khi đối chiếu, kiểm tra thêm ID dòng hàng, phiếu nhập, số lượng và đơn vị tính.

1. Chọn một dòng hàng thử nghiệm từ `/home` và mở chi tiết. Thay `[id]` trong đường dẫn bằng ID tương ứng.
2. Đối chiếu thông tin lô và tài liệu đính kèm với phiếu nhập.
3. Kiểm tra bản nháp lấy mẫu, sau đó tra cứu yêu cầu đã lập trong `/sampling-requests`. Đối chiếu liên kết tới dòng hàng ban đầu.

Xem [dữ liệu hàng nhập](../backend/docs/warehouse-receipt-items.md), [tệp đính kèm](../backend/docs/warehouse-receipt-attachments.md), [yêu cầu lấy mẫu](../backend/docs/warehouse-receipt-item-sampling-requests.md) và [nhật ký nhiệt độ, độ ẩm](../backend/docs/warehouse-temperature-humidity-checks.md).

## Kiểm tra tích hợp

- **SAP Business One** — Nếu thao tác trên phiếu nhập mua hàng thất bại, kiểm tra phiên SAP cá nhân, cấu hình Service Layer và `WMS_SAP_ALLOWED_ORIGINS` ở [backend](../backend/README.md). Origin phải khớp giao thức, tên máy và cổng của WMS.
- **Kết nối và thông báo** — Mở hai tab bằng cùng tài khoản thử, kiểm tra kết nối Socket.IO qua `/wms-presence`. Tài khoản có quyền `users.list` có thể xem `/connection-history`. Xem [lịch sử kết nối](../backend/src/modules/app-connection-sessions/README.md).

## Phát triển và kiểm tra bản dựng

- [src/app](src/app) chứa các trang theo Next.js App Router. Tên thư mục trong ngoặc tròn dùng để nhóm layout và không xuất hiện trong URL.
- [src/services](src/services) chứa các hàm gọi API. [Axios client](src/lib/axios-client.ts) xử lý yêu cầu HTTP và [proxy](src/proxy.ts) kiểm tra phiên khi điều hướng.
- Chạy `npm run lint` để kiểm tra mã và `npm run build` để tạo bản dựng. Nếu đổi `NEXT_PUBLIC_*`, khởi động lại tiến trình phát triển hoặc build lại bản triển khai. Xem [hướng dẫn Docker Compose](../README.md).
