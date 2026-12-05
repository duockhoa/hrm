# Kế hoạch chuyển uploads sang Cloudflare R2

## 1. Mục tiêu và phạm vi

- Chuyển toàn bộ tệp nghiệp vụ cũ và mới trong vùng lưu trữ `uploads` sang Cloudflare R2. Bao gồm ảnh gốc, thumbnail, tệp đính kèm, tài liệu và các nhóm tệp phát sinh trong production.
- Avatar tiếp tục đi qua `POST /users/me/avatar` và Cloudinary. Loại avatar khỏi danh sách chuyển dữ liệu và giữ cấu hình Cloudinary đang dùng.
- Giữ hợp đồng API, đường dẫn tương đối và tham chiếu tệp trong MySQL để các bản ghi cũ vẫn đọc được. Kiểm tra định dạng đường dẫn thực tế trước khi quyết định có cần chuyển đổi dữ liệu hay không.
- Đề xuất giữ trạng thái hàng đợi `.thumbnail-jobs` và tệp tạm trên đĩa của backend. Lưu ảnh đầu vào và ảnh thu nhỏ đã tạo lên R2.

## 2. Hiện trạng và nguồn dữ liệu

| Vị trí | Vai trò |
| --- | --- |
| `backend/uploads` | Thư mục đang dùng trong môi trường phát triển. |
| Docker volume `backend_uploads` gắn vào `/app/uploads` | Cấu hình trong [Docker Compose](../../docker-compose.yml). Xác nhận volume và mount thực tế trên máy production trước khi chọn nguồn. |

Lập danh mục từ volume uploads đang chạy và các tham chiếu trong MySQL. Với mỗi tệp ghi đường dẫn tương đối, kích thước và SHA-256. Báo cáo riêng tệp được tham chiếu nhưng thiếu, tệp chưa xác định được tham chiếu và đường dẫn trùng có nội dung khác nhau. Xác nhận cách giải quyết sai lệch trước khi chuyển chính thức.

## 3. Cấu hình Cloudflare R2

1. Tạo bucket riêng tư cho staging và production, ví dụ `dkpharma-uploads-staging` và `dkpharma-uploads-prod`. Chọn R2 Standard và giữ truy cập công khai ở trạng thái tắt. [Quyền truy cập bucket R2](https://developers.cloudflare.com/r2/buckets/public-buckets/)
2. Cấp thông tin xác thực S3 có quyền đọc/ghi object trong đúng bucket. Đưa bí mật vào hệ thống cấu hình triển khai. File mẫu của dự án chỉ chứa tên biến và giá trị minh họa. [Thông tin xác thực R2](https://developers.cloudflare.com/r2/api/tokens/)
3. Đề xuất các biến `UPLOAD_STORAGE_DRIVER=local|r2`, `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` và `R2_SECRET_ACCESS_KEY`. Dùng AWS SDK for JavaScript v3 với S3 endpoint của R2 và region `auto`. Kiểm tra quyền ghi, đọc và xóa bằng một object thử nghiệm. [Kết nối S3 với R2](https://developers.cloudflare.com/r2/get-started/s3/)
4. Dùng đường dẫn tương đối dưới `uploads` làm object key, ví dụ `date-print-templates/images/abc.jpg`. Giữ nguyên chữ hoa/thường và dấu Unicode. Chuẩn hóa dấu phân cách thành `/`, từ chối đường dẫn tuyệt đối và thành phần `..`. Các thư mục trống vẫn tồn tại cục bộ nếu cần, R2 hình thành cấu trúc thư mục từ key của object.

## 4. Thay đổi backend

| Hạng mục | Thiết kế và kiểm tra |
| --- | --- |
| Lớp lưu trữ | Cung cấp các thao tác ghi, mở luồng đọc, lấy metadata và xóa. Dùng chung hợp đồng cho ổ đĩa và R2. Kiểm kê toàn bộ điểm dùng Multer hoặc đọc/ghi trực tiếp qua filesystem, gồm cả nhóm kiểm tra trước đóng gói cấp hai và tổng hợp công đoạn nguyên liệu. |
| Upload mới | Giữ API multipart, giới hạn kích thước và kiểm tra loại tệp. Truyền theo luồng hoặc dùng tệp tạm để tránh nạp toàn bộ tệp lớn vào RAM. Chỉ ghi tham chiếu vào DB sau khi upload thành công. Nếu DB ghi thất bại, dọn object vừa tạo hoặc đưa vào tác vụ dọn có thể chạy lại. |
| Xem và tải xuống | Giữ endpoint hiện tại, kiểm tra quyền theo hồ sơ rồi stream từ R2. Kiểm tra quyền cả ở endpoint nhận tên tệp. Giữ `Content-Type`, tên tải xuống và hành vi HTTP Range nếu client đang sử dụng. Phân biệt tệp thực sự thiếu với lỗi kết nối R2. |
| Thay thế và xóa | Lưu tệp mới thành công trước khi cập nhật tham chiếu. Xóa tệp cũ sau khi DB cập nhật thành công và đã xác nhận hết tham chiếu. Ghi nhận các lần xóa lỗi để thử lại. |
| Thumbnail | Worker đọc ảnh gốc từ lớp lưu trữ và ghi ảnh thu nhỏ lên R2. Giữ quy tắc tên và cách ứng dụng hiển thị trong lúc chờ xử lý. Kiểm tra khởi động lại worker, xử lý lặp và trường hợp tệp gốc bị xóa trong lúc tạo ảnh. |
| Email và tác vụ nền | Cập nhật luồng email sai lệch sản xuất, các script tạo thumbnail và các luồng xuất tài liệu phụ thuộc vào tệp cục bộ nếu tìm thấy khi rà soát. |
| Avatar | Kiểm thử riêng endpoint avatar, URL ảnh cũ và thao tác đổi ảnh mới qua Cloudinary. |

Điểm bắt đầu rà soát gồm [hàng đợi thumbnail](../src/common/thumbnails/thumbnail-queue.ts), [đọc tệp đính kèm email sai lệch](../src/modules/production-order-deviations/production-order-deviation-notification.service.ts), [controller tệp đính kèm nhập kho](../src/modules/warehouse-receipt-items/warehouse-receipt-attachments.controller.ts) và [controller avatar](../src/modules/users/users.controller.ts).

## 5. Kiểm thử staging

1. Nạp bộ tệp thử nghiệm từ môi trường phát triển vào bucket staging đã được phép dùng dữ liệu đó. Nếu chưa có quyền dùng dữ liệu nghiệp vụ ở staging, tạo tệp mẫu tương ứng cho các luồng cần kiểm thử.
2. Kiểm tra tệp cũ theo từng luồng HRM, EBR và WMS bằng bản ghi khớp với đường dẫn tệp. Bổ sung các nhóm tệp chưa có trong bộ mẫu. Test tên có dấu, ảnh gốc và thumbnail, tệp đính kèm email, PDF hoặc tài liệu và tệp gần giới hạn upload.
3. Kiểm tra vòng đời upload, xem, tải xuống, thay và xóa. Kiểm tra hai người dùng có quyền khác nhau, truy cập trực tiếp endpoint theo tên tệp và tệp đã xóa.
4. Mô phỏng R2 mất kết nối, DB cập nhật thất bại, worker khởi động lại và yêu cầu bị gửi lại. Xác minh DB không trỏ tới tệp ghi thất bại, job có thể thử lại và thao tác dọn không xóa tệp vẫn còn người dùng.
5. Chạy thử quy trình đồng bộ tiếp sau gián đoạn và quy trình quay lại local. Ghi lại thời gian, lỗi và kết quả để chốt cửa sổ bảo trì.

## 6. Chuyển dữ liệu production

Chạy `npm run uploads:migrate:r2 -- --dry-run` từ thư mục làm việc của backend sau khi build. Lệnh kiểm kê các thư mục upload nghiệp vụ trong `./uploads`. Trong Docker Compose, chạy `docker compose exec backend npm run uploads:migrate:r2 -- --dry-run` để dùng đúng volume `/app/uploads`. Bỏ `--dry-run` để sao chép và đối chiếu SHA-256. Có thể chạy lại lệnh khi kết nối gián đoạn. Nếu trùng key và nội dung khác nhau, lệnh báo lỗi để xử lý từng trường hợp.

Lệnh chỉ dùng volume hoặc thư mục uploads đang gắn với backend. Avatar, hàng đợi thumbnail và tệp tạm nằm ngoài phạm vi sao chép.

1. **Đồng bộ ban đầu.** Chọn nguồn đã đối chiếu, tạo bản kiểm kê và chạy thử danh sách tệp sẽ chuyển. Sao chép theo key, lưu trạng thái từng tệp để tiếp tục sau gián đoạn. Giữ metadata cần cho xem và tải xuống. Xác minh mỗi object theo key và kích thước, rồi đối chiếu SHA-256 qua phép kiểm tra checksum được hỗ trợ hoặc tải về đọc lại.
2. **Chốt dữ liệu trong cửa sổ bảo trì.** Tạm dừng các luồng ghi, thay và xóa tệp. Cho hàng đợi thumbnail hoàn thành hoặc lưu lại các job cần chạy tiếp, rồi dừng worker. Sao lưu volume và MySQL ở cùng mốc. Đồng bộ phần chênh lệch, gồm cả tệp mới, tệp thay đổi và các key bị xóa sau lần sao chép đầu. Chỉ xử lý xóa trên R2 theo danh sách đã đối chiếu.
3. **Đổi cấu hình.** Sau khi khớp danh mục, chuyển backend sang `UPLOAD_STORAGE_DRIVER=r2`. Khi vẫn khóa truy cập ghi thông thường, chạy thử các luồng đọc và một vòng ghi/xóa bằng dữ liệu kiểm thử được phép. Mở lại thao tác ghi và khởi động worker sau khi các phép kiểm tra đạt.
4. **Theo dõi.** Theo dõi tỷ lệ lỗi đọc/ghi, độ trễ tải tệp, tệp có tham chiếu nhưng thiếu, backlog thumbnail và tình trạng gửi email. Ghi lại tệp phát sinh, thay đổi và xóa sau khi chuyển để phục vụ phương án quay lại.

## 7. Tiêu chí nghiệm thu và quay lại

- Toàn bộ tệp trong danh mục chuyển có key và nội dung khớp. Mọi sai lệch đã được xử lý hoặc có quyết định được ghi nhận.
- Các luồng đọc tệp cũ, upload mới, thumbnail, tải xuống, thay/xóa, email đính kèm và avatar đều vượt qua kiểm thử. Người dùng thiếu quyền bị từ chối. Bucket production vẫn riêng tư.
- Nếu lỗi chặn sử dụng hoặc có sai lệch dữ liệu chưa giải quyết, dừng ghi và quay lại local. Nếu đã mở ghi trên R2, đồng bộ ngược tệp mới, tệp thay đổi và các thao tác xóa về volume cũ. Đối chiếu lại với DB hiện tại trước khi đổi cấu hình về `local`. Nếu chưa mở ghi, xác nhận volume cũ còn khớp với DB rồi đổi cấu hình. Kiểm tra lại các luồng chính trước khi mở ghi.
- Chốt người phụ trách backend, Cloudflare, production và nghiệm thu. Thống nhất thời gian theo dõi và giữ bản sao lưu trước khi dọn dữ liệu cũ.

## 8. Ước tính chi phí

Đo dung lượng của volume uploads đang chạy và ước tính số thao tác đọc/ghi. Tính chi phí R2 Standard theo dung lượng production, số thao tác và hạn mức miễn phí còn lại của tài khoản. [Bảng giá Cloudflare R2](https://developers.cloudflare.com/r2/pricing/)
