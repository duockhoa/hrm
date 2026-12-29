# HRM, EBR và WMS

Kho mã gồm ba ứng dụng Next.js dùng chung API NestJS và cơ sở dữ liệu MySQL. HRM quản lý tài khoản và quyền truy cập. EBR phục vụ hồ sơ lô sản xuất. WMS phục vụ các nghiệp vụ kho.

| Thành phần | Địa chỉ mặc định khi chạy Compose | Tài liệu |
| --- | --- | --- |
| HRM | [localhost:3000](http://localhost:3000) | [Tài khoản, vai trò và ứng dụng](hrm_frontend/README.md) |
| EBR | [localhost:3002](http://localhost:3002) | [Lệnh sản xuất và hồ sơ lô](ebr_frontend/README.md) |
| WMS | [localhost:3007](http://localhost:3007) | [Nhập kho, lấy mẫu và kiểm kê](wms_frontend/README.md) |
| Backend | [localhost:3012](http://localhost:3012) | [Cấu hình, migration và kiểm thử](backend/README.md) |
| Swagger UI | [localhost:50000/api-docs](http://localhost:50000/api-docs) | [Hướng dẫn API](backend/API.md) |
| MySQL 8.4 | `localhost:3306` | [Schema Prisma](backend/prisma/schema.prisma) |

## Chạy lần đầu với Docker Compose

Cần Docker Compose có hỗ trợ `env_file.required`. Dùng Node.js 24 và npm cho các bước chuẩn bị trên máy, cùng phiên bản Node với Dockerfile. Chạy các lệnh dưới đây bằng PowerShell tại thư mục gốc.

### 1. Tạo cấu hình cục bộ

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

- Trong [.env.example](.env.example) ở thư mục gốc, xem các biến mà Compose sử dụng. Đặt tên cơ sở dữ liệu, tài khoản MySQL, mật khẩu và các cổng trong `.env` trước lần khởi động đầu tiên.
- Trong `backend/.env`, đặt `JWT_SECRET` riêng cho môi trường và kiểm tra các địa chỉ tích hợp trước khi chạy. Các tác vụ đồng bộ có thể liên lạc với dịch vụ bên ngoài. Dùng cấu hình thử nghiệm khi phát triển.
- Compose đọc [cấu hình backend mẫu](backend/.env.example) trước, sau đó nạp `backend/.env` nếu có. Hai dịch vụ `migrate` và `backend` nhận `DATABASE_URL` do Compose tạo, với máy chủ `mysql:3306`.

### 2. Chuẩn bị tệp khóa phụ thuộc

Git bỏ qua `package-lock.json`. Dockerfile của backend và HRM dùng `npm ci` nên cần tạo hai tệp này sau khi clone mới. Nếu đã có tệp khóa phù hợp với `package.json`, có thể bỏ qua bước này.

```powershell
npm --prefix backend install --package-lock-only --ignore-scripts
npm --prefix hrm_frontend install --package-lock-only --ignore-scripts
```

### 3. Khởi động và kiểm tra

```powershell
docker compose up --build -d
docker compose ps -a
docker compose logs --tail 80 migrate backend
```

MySQL khởi động trước. Khi MySQL sẵn sàng, `migrate` chạy `prisma migrate deploy` một lần rồi thoát. Trạng thái `Exited (0)` của dịch vụ này nghĩa là migration đã hoàn tất. Backend tiếp tục khởi động và ba giao diện chờ API vượt qua kiểm tra tại `GET /`.

Mở Swagger UI để kiểm tra API, sau đó mở HRM và đăng nhập bằng tài khoản đã được cấp. Quyền vào từng ứng dụng được quản lý theo khóa `hrm`, `hsl` (EBR) và `wms`. Với cơ sở dữ liệu mới, cần chuẩn bị tài khoản quản trị ban đầu theo quy trình của đơn vị. Compose chỉ khai báo bước migration.

## Phát triển từng phần

| Nhu cầu | Lệnh từ thư mục gốc |
| --- | --- |
| Chạy MySQL để phát triển backend trên máy | `docker compose up -d mysql` |
| Chạy MySQL, migration và API để phát triển giao diện | `docker compose up --build -d backend` |
| Chạy riêng WMS cùng các dịch vụ phụ thuộc | `docker compose up --build -d wms_frontend` |
| Theo dõi API | `docker compose logs -f backend` |
| Dừng các dịch vụ, giữ dữ liệu | `docker compose down` |

Chạy `npm install` trong từng thư mục cần phát triển. Backend dùng `npm run start:dev`, các giao diện dùng `npm run dev`. Mở mỗi tiến trình trong một terminal riêng. Nếu cổng đã được container sử dụng, dừng dịch vụ tương ứng trước khi chạy bản local.

## Cấu hình mạng và dữ liệu

- `NEXT_PUBLIC_BACKEND_API_URL` phải truy cập được từ trình duyệt và từ máy chủ Next.js khi làm mới phiên. Trong container frontend, `localhost` trỏ về chính container đó. Khi chạy toàn bộ bằng Docker, dùng một địa chỉ API mà cả hai phía truy cập được.
- `NEXT_PUBLIC_ALL_APPLICATIONS_URL` trỏ EBR và WMS về HRM. Khi đổi cổng HRM hoặc API, cập nhật cả URL tương ứng. Các biến `NEXT_PUBLIC_*` được nhúng khi build. Chạy lại `docker compose up --build -d` sau khi đổi.
- `mysql_data` lưu dữ liệu MySQL. `backend_uploads` gắn vào `/app/uploads` cho tệp lưu cục bộ. **Lệnh `docker compose down -v` xóa cả hai volume.** Sao lưu trước khi đặt lại môi trường.
- Nếu backend chưa chạy, xem log `migrate` trước. Nếu API hoạt động nhưng đăng nhập bị lặp, kiểm tra URL API, miền cookie và giao thức HTTP/HTTPS ở cả trình duyệt lẫn máy chủ Next.js.

Xem [docker-compose.yml](docker-compose.yml) để đối chiếu tên dịch vụ, ánh xạ cổng và thứ tự khởi động.
