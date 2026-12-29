# Backend dùng chung cho HRM, EBR và WMS

API NestJS xử lý đăng nhập, phân quyền, hồ sơ lô sản xuất và nghiệp vụ kho. Prisma kết nối MySQL. Các gateway Socket.IO cập nhật trạng thái kết nối và đồng bộ dữ liệu cân, trộn giữa các màn hình.

## Chạy trên máy phát triển

Dùng Node.js 24, npm và MySQL 8.4. Nếu dùng MySQL của dự án, chạy `docker compose up -d mysql` từ thư mục gốc. Các lệnh bên dưới chạy trong `backend/` bằng PowerShell.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Mở `.env` và kiểm tra các giá trị sau trước khi chạy Prisma.

| Biến | Cách đặt |
| --- | --- |
| `DATABASE_URL` | Dạng `mysql://USER:PASSWORD@127.0.0.1:3306/hrm`. Dùng cổng `MYSQL_PORT` và thông tin MySQL trong `.env` ở gốc nếu chạy MySQL bằng Compose. Mã hóa các ký tự đặc biệt trong phần tên và mật khẩu của URL. |
| `PORT`, `SWAGGER_PORT` | Đặt lần lượt `3012` và `50000` để khớp giao diện và tài liệu. Nếu bỏ `PORT`, API dùng `3000`, trùng cổng HRM. |
| `JWT_SECRET` | Khóa ký riêng cho môi trường, dùng chung giữa các tiến trình backend phục vụ cùng hệ thống. |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Thời hạn access token và refresh token tính bằng giây. |
| `MCP_OAUTH_ISSUER` | Khi chạy production, dùng origin HTTPS công khai của backend, không kèm đường dẫn. Khi phát triển có thể bỏ biến này để dùng localhost. |
| `TRUSTED_PROXY_CIDRS` | Các dải IP của reverse proxy được phép chuyển tiếp IP người dùng. Xem [chính sách mạng](src/modules/network-policies/README.md). |

Kiểm tra `DATABASE_URL` đang trỏ tới cơ sở dữ liệu phát triển. Lệnh `migrate deploy` sẽ áp dụng các migration còn thiếu vào cơ sở dữ liệu đó.

```powershell
npm install
npx prisma generate
npx prisma migrate status
npx prisma migrate deploy
npm run start:dev
```

Lần đầu chạy, `migrate status` có thể báo còn migration đang chờ. Nếu có migration thất bại hoặc lịch sử bị lệch, kiểm tra [thư mục migration](prisma/migrations) trước khi tiếp tục. Sau khi sửa [schema](prisma/schema.prisma), chạy lại `npx prisma generate` để cập nhật Prisma Client.

Kiểm tra [API](http://localhost:3012/) và [Swagger UI](http://localhost:50000/api-docs). Xem [API.md](API.md) để tra cứu định dạng yêu cầu và phản hồi.

## Tài khoản và phiên đăng nhập

1. Tạo tài khoản qua `POST /users` bằng tài khoản có quyền `users.create`. Cấp ứng dụng và vai trò phù hợp với công việc.
2. `POST /auth/login` cấp hai token. Dùng access token trong `Authorization: Bearer <accessToken>`. Khi cần gia hạn, gửi refresh token đến `POST /auth/refresh-token`.
3. `POST /auth/logout` thu hồi phiên tương ứng. Đặt lại mật khẩu bằng OTP thành công sẽ kết thúc các phiên của tài khoản.

Khi gặp HTTP `429`, đọc `Retry-After` để biết số giây cần chờ. Bộ đếm áp dụng theo tài khoản và IP trên từng tiến trình. Hai đường dẫn gửi OTP dùng chung hạn mức. Xác minh OTP và đặt lại mật khẩu cũng dùng chung hạn mức. Xem [giới hạn hiện hành](src/modules/auth/auth-rate.guard.ts).

## Tìm mã nguồn theo công việc

| Công việc | Điểm bắt đầu |
| --- | --- |
| Xác thực và quản lý người dùng | [auth](src/modules/auth), [users](src/modules/users), [guards](src/guards) |
| Kiểm tra dữ liệu mà người dùng được xem | [Phạm vi truy cập](src/access), [quy tắc đọc lệnh sản xuất](docs/production-order-read-scope.md) |
| Theo dõi kết nối và thao tác | [Lịch sử kết nối](src/modules/app-connection-sessions/README.md), [audit](src/audit) |
| Hồ sơ lô | [Các phần bắt buộc](docs/production-order-required-sections.md), [bản chụp tiêu chuẩn](docs/production-order-specification-snapshot.md), [xuất PDF](docs/production-order-batch-report-pdf.md) |
| Kho | [Dòng phiếu nhập](docs/warehouse-receipt-items.md), [tệp đính kèm](docs/warehouse-receipt-attachments.md), [yêu cầu lấy mẫu](docs/warehouse-receipt-item-sampling-requests.md) |
| Tích hợp MCP | [Danh sách công cụ và cấu hình](src/modules/mcp/README.md), [OAuth và PKCE](src/modules/mcp-oauth/README.md) |

## Tích hợp theo nghiệp vụ

### SAP Business One

`SapB1ServiceLayerClient` gọi trực tiếp Service Layer. Đặt `SAP_SERVICE_LAYER_URL` theo dạng `https://sap.example.com:50000/b1s/v2/`, sau đó cấu hình `SAP_COMPANY_DB`, `SAP_USERNAME` và `SAP_PASSWORD`.

Các giá trị tham khảo trong cấu hình kết nối gồm `SAP_SESSION_TIMEOUT_MINUTES=25`, `SAP_REQUEST_TIMEOUT_MS=30000` và `SAP_B1_PAGE_SIZE=10000`. Kiểm tra `SAP_B1_LOT_LIST_SYNC_CRON` trước khi chạy đồng bộ. `SAP_REJECT_UNAUTHORIZED=true` yêu cầu chuỗi chứng chỉ hợp lệ. Giá trị `false` tắt xác minh chứng chỉ, kể cả khi người dùng WMS đăng nhập SAP cá nhân.

### Email và OTP

Kiểm tra `APPS_SCRIPT_EMAIL_API_URL`, `APPS_SCRIPT_EMAIL_TIMEOUT_MS` và `EMAIL_SENDER_NAME` khi thư không đến. `PASSWORD_RESET_OTP_EXPIRES_IN_MINUTES` quy định thời hạn mã theo phút. Xem thêm [cấu hình người nhận email](docs/email-recipient-settings.md).

### Tệp tải lên và ảnh thu nhỏ

`UPLOAD_STORAGE_DRIVER=local` lưu tệp trong `uploads/`. Ảnh mới giữ bản gốc và có bản WebP với cạnh dài tối đa 640 px. API ưu tiên bản thu nhỏ và dùng bản gốc nếu bản thu nhỏ chưa sẵn sàng.

```powershell
npm run thumbnails:generate -- --dry-run
npm run thumbnails:generate
```

Lệnh đầu liệt kê công việc dự kiến, lệnh sau tạo ảnh còn thiếu. Thêm `-- --force` để tạo lại các ảnh đã có. Xem [xử lý ảnh nền](docs/background-image-thumbnails.md) và [kế hoạch chuyển sang R2](docs/cloudflare-r2-uploads-migration-plan.md).

## Kiểm thử và build

| Lệnh | Mục đích |
| --- | --- |
| `npm test -- --runInBand modules/auth/` | Kiểm tra đăng nhập, JWT và đặt lại mật khẩu |
| `npm test` | Chạy bộ kiểm thử Jest trong `src/` |
| `npm run test:e2e` | Chạy theo cấu hình `test/jest-e2e.json` |
| `npm run test:cov` | Tạo báo cáo độ bao phủ |
| `npm run lint` | Chạy ESLint có `--fix`, có thể chỉnh sửa tệp |
| `npm run build` | Biên dịch NestJS vào `dist/` |
| `npm run start:prod` | Chạy bản đã biên dịch |

Để chạy bằng container, xem [hướng dẫn ở thư mục gốc](../README.md).
