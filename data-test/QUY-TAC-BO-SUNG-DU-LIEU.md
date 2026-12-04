# Quy tắc bổ sung dữ liệu demo BBQ

Đọc file này trước khi sinh dữ liệu cho hệ thống quản lý nhà hàng. Người dùng sẽ mô tả phần còn thiếu và tự chạy lệnh nhập vào cơ sở dữ liệu demo đang sử dụng.

## Phạm vi

- Chỉ bổ sung phần người dùng yêu cầu. Giữ nguyên bản ghi và tài khoản hiện có. Tránh `DELETE`, `TRUNCATE`, reset database, cập nhật bản ghi cũ hoặc chạy lại bộ seed đầy đủ `data-test.sql`.
- Mặc định lấy PostgreSQL local qua Docker Compose, service `db`, database `restaurant_mrp`, user `restaurant`. Đọc lại cấu hình repo nếu đích được chỉ định khác. Chỉ chuẩn bị file và lệnh, để người dùng quyết định khi nào chạy.

## Kiểm tra nguồn dữ liệu

| Phần cần thêm | File tham khảo trong `data-test/` |
| --- | --- |
| Món, bàn, nhân sự, nhà cung cấp, nguyên liệu | `01-danh-muc.sql` |
| Công thức và định mức | `02-cong-thuc.sql` |
| Kịch bản bán, giỏ món, khẩu phần | `00-config.sql`, `03-kich-ban-ban-hang.sql` |
| Nhập kho, lô, sản xuất, chuyển quầy | `04-kho-va-bep.sql` |
| Đơn khách, hóa đơn, thanh toán, khuyến mãi | `05-don-hang-va-thanh-toan.sql`, `add-demo.sql` |
| Bảng lương và kiểm tra số liệu | `06-luong-va-kiem-tra.sql` |

- Đối chiếu bảng, kiểu cột, enum và ràng buộc với các file `backend/prisma/*.prisma` và migration liên quan. Các file seed là mẫu nghiệp vụ. Một số câu lệnh trong đó phụ thuộc vào bảng tạm của bộ seed đầy đủ.
- Tra khóa ngoại bằng mã nghiệp vụ đã xác minh, chẳng hạn mã món hoặc mã nhân viên. Kiểm tra bàn theo trường mà hệ thống dùng để nhận diện. Nếu không đọc được DB hiện tại, thêm kiểm tra trong SQL để báo rõ mã nào thiếu và hoàn tác giao dịch khi không đạt.

## Tạo dữ liệu sát thực tế

- Dùng thông tin hư cấu. Thay đổi tình huống theo ngữ cảnh, ví dụ khách lẻ, nhóm bạn, gia đình, tại bàn hoặc mang đi. Điều chỉnh số món, khẩu phần, khung giờ, ghi chú và hình thức thanh toán cho phù hợp với từng tình huống.
- Giữ đúng đơn vị bán và độ chính xác số lượng. Lấy tên và giá từ danh mục khi thêm đơn mới. Với dữ liệu lịch sử, giữ nhất quán giá dòng món, tổng tiền, giảm giá và thanh toán.
- Giữ đúng luồng nghiệp vụ. Đơn đang chờ chưa thu tiền. Nếu bổ sung giao dịch đã chốt hoặc nghiệp vụ kho, đối chiếu các bản ghi liên quan mà ứng dụng tạo, kể cả biến động tồn và lô nếu có. Dùng giờ Việt Nam `+07:00` cho mốc cố định và tránh ngày tương lai cho giao dịch đã phát sinh.

## Đóng gói và bàn giao

1. Đặt một mã đợt riêng. Với đơn khách, dùng dạng `DM-EX02-01` nếu đợt `DM-EX02` còn trống. Chạy lại cùng đợt phải bỏ qua bản ghi đã nhập và chỉ tạo dòng chi tiết cho bản ghi cha vừa thêm.
2. Nếu chỉ thêm đơn khách theo mẫu hiện tại, thêm các dòng mới vào vùng `VALUES` của `data-test/add-demo.sql`. Giữ các kiểm tra bàn, món và tồn khả dụng, rồi dùng lệnh có sẵn bên dưới. Nếu cần luồng khác, tạo một file SQL bổ sung riêng và cung cấp lệnh chạy tương ứng.
3. Đặt toàn bộ lượt nhập trong một giao dịch. Lệnh chạy thử phải thực hiện cùng phần ghi và kiểm tra như lượt nhập thật, rồi `ROLLBACK`. Lệnh nhập thật chỉ `COMMIT` khi tất cả kiểm tra đạt. Với `psql`, bật `ON_ERROR_STOP=1`.
4. Trả lại đường dẫn file, mô tả ngắn dữ liệu, điều kiện cần có, lệnh chạy thử và lệnh nhập thật. In số bản ghi thêm mới và số bỏ qua để người dùng đối chiếu.

### Lệnh có sẵn cho đơn khách

Chạy từ thư mục gốc repo khi Docker Compose đang chạy và database đã có bộ demo BBQ.

```powershell
node data-test/add-demo.mjs --dry-run
```

Xem `added_orders`, `added_lines`, `already_present` và `skipped`. Nếu số liệu phù hợp, chạy lệnh nhập thật.

```powershell
node data-test/add-demo.mjs
```

## Mẫu yêu cầu gửi AI

> Đọc `data-test/QUY-TAC-BO-SUNG-DU-LIEU.md` và làm theo. Tôi cần thêm 12 đơn khách cho ca tối cuối tuần, gồm khách tại bàn, mang đi và vài đơn bị từ chối vì khách đổi giờ lấy. Dùng món và bàn trong bộ BBQ hiện tại. Tạo file hoặc chỉnh vùng dữ liệu bổ sung, rồi đưa tôi lệnh chạy thử và lệnh nhập thật để tôi tự chạy.
