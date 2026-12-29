# HRM · Quản lý nhân sự và quyền truy cập

HRM là nơi quản lý tài khoản, cơ cấu tổ chức và danh sách ứng dụng mà từng người dùng có thể mở. EBR và WMS dùng chung tài khoản với HRM.

## Chạy cục bộ

Khởi động [backend](../backend/README.md) tại `http://localhost:3012`. Dùng Node.js 24 và npm. Trong thư mục `hrm_frontend/`, tạo hoặc cập nhật `.env.local` với các giá trị sau.

```dotenv
NEXT_PUBLIC_BACKEND_API_URL=http://localhost:3012
NEXT_PUBLIC_REQUIRED_APP_KEY=hrm
NEXT_PUBLIC_APP_UNAUTHORIZED_REDIRECT_URL=
NEXT_PUBLIC_COOKIE_DOMAIN=
COOKIE_HTTP_ONLY=true
```

Đặt URL chuyển hướng tới trang mà tài khoản thiếu quyền vẫn có thể mở. Khi giá trị trống, ứng dụng dùng URL mặc định trong mã nguồn. Khi chạy trên localhost, để trống miền cookie và dùng cùng tên máy cho các giao diện.

```powershell
npm install
npm run dev
```

Mở [HRM trên localhost](http://localhost:3000/login). Nếu đã chạy HRM bằng Docker, dừng dịch vụ `frontend` trước khi dùng cùng cổng.

## Cấp quyền cho một người dùng

1. Đăng nhập bằng tài khoản quản trị. Mở `/home` và tìm hồ sơ người dùng. Khi tạo mới, backend yêu cầu quyền `users.create`.
2. Kiểm tra công ty và phòng ban tại `/company` và `/department`. Đối chiếu thông tin tổ chức trên hồ sơ.
3. Tại `/applications`, kiểm tra ứng dụng đích và URL. Gán ứng dụng cho người dùng theo đúng khóa trong bảng dưới đây.
4. Tại `/roles`, kiểm tra quyền của vai trò được gán. Dùng tài khoản thử nghiệm để mở ứng dụng và kiểm tra một thao tác thuộc vai trò đó.

| Ứng dụng | Khóa | URL khi phát triển |
| --- | --- | --- |
| HRM | `hrm` | `http://localhost:3000` |
| EBR | `hsl` | `http://localhost:3002` |
| WMS | `wms` | `http://localhost:3007` |

Nếu người dùng mở được ứng dụng nhưng thiếu chức năng, kiểm tra quyền của vai trò. Nếu bị chuyển hướng khi mở HRM, đối chiếu `NEXT_PUBLIC_REQUIRED_APP_KEY` với danh sách ứng dụng đã cấp. [ApplicationAccessGuard](src/components/applications/application-access-guard.tsx) sử dụng `NEXT_PUBLIC_APP_UNAUTHORIZED_REDIRECT_URL` làm đích chuyển hướng khi người dùng thiếu quyền.

## Các màn hình quản trị

| Đường dẫn | Khi cần sử dụng |
| --- | --- |
| `/login-history` | Đối chiếu thời điểm đăng nhập và trạng thái phiên |
| `/audit-logs` | Tra cứu lịch sử thao tác |
| `/network-access` | Xem chính sách truy cập theo mạng |
| `/email-settings` | Quản lý cấu hình nhận email |
| `/profile` | Kiểm tra hồ sơ cá nhân |

## Kiểm tra sau khi thay đổi luồng đăng nhập

Mở `/login`, đăng nhập, tải lại trang rồi mở ứng dụng được cấp. Đăng xuất và thử truy cập lại một trang cần đăng nhập. Với luồng `/forgot-password`, dùng hộp thư thử nghiệm để nhận mã và xác nhận rằng phiên cũ kết thúc sau khi đặt lại mật khẩu.

Xem [chính sách mạng](../backend/src/modules/network-policies/README.md) và [cấu hình email](../backend/docs/email-recipient-settings.md).

## Phát triển và kiểm tra bản dựng

- [src/app](src/app) chứa các trang theo Next.js App Router. Tên thư mục trong ngoặc tròn dùng để nhóm layout và không xuất hiện trong URL.
- [src/services](src/services) chứa các hàm gọi API. [Axios client](src/lib/axios-client.ts) xử lý yêu cầu HTTP và [proxy](src/proxy.ts) kiểm tra phiên khi điều hướng.
- Chạy `npm run lint` để kiểm tra mã và `npm run build` để tạo bản dựng. Nếu đổi `NEXT_PUBLIC_*`, khởi động lại tiến trình phát triển hoặc build lại bản triển khai. Xem [hướng dẫn Docker Compose](../README.md).
