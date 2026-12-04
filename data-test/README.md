# Tùy biến dữ liệu demo BBQ

## Thêm trực tiếp vào Docker đang có dữ liệu

Từ thư mục gốc repo, chạy `node data-test/add-demo.mjs`. Lệnh thêm một đợt đơn khách tại bàn và mang đi, với giỏ, ghi chú và lý do từ chối khác nhau. Lệnh giữ dữ liệu cũ và tài khoản. Có thể thêm `--dry-run` để chạy thử và hoàn tác.

Để có đợt mới, thêm các dòng giỏ vào `add-demo.sql` với mã đơn mới, ví dụ `DM-EX02-01`. Mã đã có được bỏ qua khi chạy lại. Đơn chờ có bàn ngừng hoạt động hoặc lượng món vượt tồn khả dụng cũng được bỏ qua và tính vào cột `skipped`. Các đơn này xuất hiện trong danh sách đơn khách của POS.

### Bổ sung lịch sử cho báo cáo bán hàng

`add-sales-history.sql` thêm đợt hóa đơn `HD-BBQ-LS01` từ 01/01/2024 đến 02/12/2026, giới hạn đến ngày hôm qua nếu chạy trước mốc cuối. Cần có danh mục món BBQ, bàn và nhân viên đang hoạt động.

```powershell
node data-test/add-demo.mjs --sales-history --dry-run
node data-test/add-demo.mjs --sales-history
```

Chạy dòng đầu và xem số đơn, doanh thu theo quý trước khi chạy dòng thứ hai. Báo cáo hiện số liệu của riêng đợt seed. Sau khi nhập, chọn kỳ trong Báo cáo bán hàng và bấm **Cập nhật báo cáo**. Đợt này thêm hóa đơn, dòng món và thanh toán lịch sử phục vụ báo cáo doanh thu, không phát sinh chứng từ hay biến động kho.

## Sửa bộ demo đầy đủ

| File | Vùng chỉnh thường gặp |
| --- | --- |
| `00-config.sql` | Số lượng mẫu và cách chọn ngày, giờ bán |
| `01-danh-muc.sql` | Nhân sự, vai trò, bàn, nhà cung cấp, món, nguyên liệu và giá |
| `02-cong-thuc.sql` | Định mức và phiên bản công thức |
| `03-kich-ban-ban-hang.sql` | Giỏ lịch sử, khẩu phần, mẻ hôm nay và đơn mở |
| `04-kho-va-bep.sql` | Phiếu nhập, lô, sản xuất, nghiệm thu, chuyển quầy |
| `05-don-hang-va-thanh-toan.sql` | Khách, khuyến mãi, thanh toán, hoàn/hủy và đơn gửi từ menu |
| `06-luong-va-kiem-tra.sql` | Lương, kiểm tra số liệu và kết quả tổng hợp |

Mỗi file có quy tắc riêng ở đầu. `data-test.sql` giữ thứ tự ráp và giao dịch bao ngoài. Các file con dùng chung bảng tạm và dữ liệu nguồn trong giao dịch đó.

## Đưa file cho AI chỉnh

Đưa cho AI file mục tiêu và các file chứa mã hoặc số lượng nó cần tham chiếu. Ví dụ, muốn có nhiều nhóm khách gọi sườn cuối tuần, đưa file 00, 01 và 03. Nếu thêm một món mới, đưa thêm file 02 và 04 để kiểm tra công thức và nguồn hàng.

> Sửa vùng dữ liệu liên quan đến yêu cầu. Đọc quy tắc ở đầu file. Giữ kiểu dữ liệu, mã tham chiếu và thứ tự chạy trong data-test.sql. Nếu đổi mã, sửa tất cả nơi dùng mã đó. Giữ kiểm tra ở file 06. Dùng thông tin hư cấu. Trả lại các thay đổi theo từng file và ghi rõ những file phải sửa cùng nhau.

## Ghép, thử và nạp

Chạy các lệnh từ thư mục gốc repo. Dùng database demo trống đã áp dụng migration. Bản ghép chỉ nạp dữ liệu vào database đích.

**pgAdmin Query Tool.** Tạo file SQL UTF-8 rồi mở file đó trong pgAdmin. Tham số `--rollback` chạy qua mọi kiểm tra và hoàn tác cả lượt. Khi đã kiểm tra đạt, tạo lại bản ghép bỏ tham số này để lưu dữ liệu.

```powershell
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
node data-test/assemble.mjs --rollback | Set-Content -Encoding utf8 data-test.combined.sql
```

**Docker Compose.** Trên database demo local trống, dùng lệnh sau để thử. Bỏ `--rollback` để lưu dữ liệu.

```powershell
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
node data-test/assemble.mjs --rollback | docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U restaurant -d restaurant_mrp
```

Nếu máy có `psql` và chạy trực tiếp trên máy giữ các file, có thể dùng `psql -X -v ON_ERROR_STOP=1 -f data-test.sql` với thông tin kết nối database demo. Khi chạy qua Docker, dùng bản ghép vì các file con nằm trên máy host.
