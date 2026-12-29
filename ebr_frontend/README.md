# EBR · Hồ sơ lô điện tử

EBR hỗ trợ theo dõi lệnh sản xuất, ghi nhận kết quả cân và trộn, quản lý sai lệch và lập báo cáo lô. Khi cấp quyền trong HRM, chọn khóa ứng dụng `hsl`.

## Chạy cục bộ

Khởi động [backend](../backend/README.md) tại `http://localhost:3012`. Dùng Node.js 24 và npm. Trong thư mục `ebr_frontend/`, tạo hoặc cập nhật `.env.local` với các giá trị sau.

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

Mở [EBR trên localhost](http://localhost:3002/login). Nếu đã chạy EBR bằng Docker, dừng dịch vụ `ebr_frontend` trước khi dùng cùng cổng.

## Tra cứu hồ sơ lô

| Nghiệp vụ | Đường dẫn |
| --- | --- |
| Lệnh sản xuất và hồ sơ chi tiết | `/product-orders`, `/product-orders/[id]` |
| Lệnh sản xuất thành phẩm | `/finished-product-production-orders` |
| Công việc đang chờ cân, trộn | `/pending-weighing-records`, `/pending-mixing-records` |
| Sai lệch và kiểm tra ngày | `/production-order-deviations`, `/production-order-date-checks` |
| Nguyên liệu, bán thành phẩm, thành phẩm | `/raw-materials`, `/semi-finished-products`, `/finished-products` |
| Vận hành thiết bị và vệ sinh | `/equipment-operation-records`, `/cleaning-checklists` |
| Theo dõi chênh áp và yêu cầu bảo trì | `/pressure-differentials`, `/maintenance-requests` |
| Báo cáo | `/reports` |

Thay `[id]` bằng ID của bản ghi. Khi kiểm tra một lệnh, mở lệnh từ danh sách để giữ đúng ngữ cảnh. Đối chiếu các phần bắt buộc và tiêu chuẩn được lưu cho lệnh trước khi kết luận dữ liệu khác với danh mục hiện tại.

- [Phạm vi xem lệnh](../backend/docs/production-order-read-scope.md) giải thích trường hợp hai tài khoản thấy danh sách khác nhau.
- [Các phần bắt buộc](../backend/docs/production-order-required-sections.md) và [tiêu chuẩn theo lệnh](../backend/docs/production-order-specification-snapshot.md) mô tả dữ liệu dùng để đối chiếu hồ sơ.
- [Hồ sơ cân](../backend/docs/production-order-weighing-records.md) và [báo cáo PDF](../backend/docs/production-order-batch-report-pdf.md) mô tả cách backend xử lý dữ liệu.

## Kiểm tra kết nối và tích hợp

Với tài khoản thử nghiệm có quyền, mở cùng hồ sơ trên hai tab. Lưu một thay đổi trên dữ liệu thử rồi kiểm tra tab còn lại. Nếu dữ liệu chỉ cập nhật sau khi tải lại trang, kiểm tra kết nối Socket.IO và cấu hình chuyển tiếp WebSocket của reverse proxy.

`/connection-history` hiển thị lịch sử kết nối EBR cho người có quyền `users.list`. EBR ghi nhận kết nối qua namespace `/ebr-presence`. Xem [cơ chế ghi nhận phiên](../backend/src/modules/app-connection-sessions/README.md).

Khi thử chức năng bảo trì, đặt `NEXT_PUBLIC_QLTB_API_URL` trong `.env.local` để chọn API quản lý thiết bị. Nếu bỏ trống, [dịch vụ bảo trì](src/services/maintenance-requests.service.ts) dùng địa chỉ mặc định của đơn vị.

## Phát triển và kiểm tra bản dựng

- [src/app](src/app) chứa các trang theo Next.js App Router. Tên thư mục trong ngoặc tròn dùng để nhóm layout và không xuất hiện trong URL.
- [src/services](src/services) chứa các hàm gọi API. [Axios client](src/lib/axios-client.ts) xử lý yêu cầu HTTP và [proxy](src/proxy.ts) kiểm tra phiên khi điều hướng.
- Chạy `npm run lint` để kiểm tra mã và `npm run build` để tạo bản dựng. Nếu đổi `NEXT_PUBLIC_*`, khởi động lại tiến trình phát triển hoặc build lại bản triển khai. Xem [hướng dẫn Docker Compose](../README.md).
