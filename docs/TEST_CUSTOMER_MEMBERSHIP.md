# Kiểm thử tài khoản và ưu đãi phía khách hàng

## Chuẩn bị

- Backend: các trường `promotionId`, `voucherCode`, `discountAmount` của CustomerOrder nằm trong migration `20261205180000_customer_order_discounts`. Database local đã được bổ sung ba cột này. Database hiện có chưa ghi nhận các migration cũ: không chạy toàn bộ `migrate deploy` lên database này trước khi baseline lịch sử migration. Với database mới, chạy chuỗi migration theo quy trình của dự án.
- Sau khi lấy code: chạy `npx prisma generate --config prisma7.config.ts` trong backend. Mobile chạy `npm install` rồi khởi động lại Expo do có thêm SecureStore, Print và Sharing. Backend phải truy cập được từ điện thoại.
- Tạo ưu đãi đang hiệu lực từ màn quản lý khuyến mãi: một ORDER, một PRODUCT gắn đúng món trong giỏ, một VOUCHER. Thiết lập mức giảm, đơn tối thiểu và giới hạn lượt dùng phù hợp.

## Quy tắc hiện tại

- Mỗi đơn chọn một ưu đãi. Ba loại dùng chung bộ tính khuyến mãi có sẵn của backend.
- VOUCHER yêu cầu đăng nhập, mỗi tài khoản dùng một lần. Đơn PENDING giữ quyền dùng; voucher ẩn sau khi gửi thành công. Đơn bị từ chối hoặc hóa đơn bị hủy trả lại quyền dùng nếu voucher còn hiệu lực và còn lượt.
- Đơn khách lưu giá món và số tiền giảm tại lúc gửi; khi duyệt chuyển thông tin giảm giá sang hóa đơn. Đơn có ưu đãi được tạo hóa đơn riêng để tránh gộp sai ưu đãi của các lần gọi món.
- Backend kiểm tra lại giá, điều kiện và lượt sử dụng khi gửi. Nếu tổng tiền khác giá vừa hiển thị, yêu cầu khách xem lại giá; không tin tổng tiền do client gửi.
- Phiên đăng nhập backend lưu trong RAM; khởi động lại backend cần đăng nhập lại. Mobile lưu token bằng SecureStore; Web lưu token trong localStorage.
- Phiếu PDF thể hiện thông tin đơn và trạng thái, không phải hóa đơn thuế.

## Các bước kiểm thử Web và Mobile

1. Vào Tài khoản, đăng ký bằng số điện thoại mới, chọn TP.HCM và nhập địa chỉ. Đăng xuất, đăng nhập lại, đổi sang Hà Nội và lưu; mở lại màn hình để kiểm tra.
2. Thêm món vào giỏ. Chọn lần lượt ưu đãi theo hóa đơn, theo món và voucher; kiểm tra giá trước giảm – mã/số tiền giảm – giá sau giảm. Đổi số lượng để kiểm tra tính lại giá.
3. Thử mã hết hạn, chưa đạt đơn tối thiểu hoặc ưu đãi theo món không có trong giỏ: phải báo lỗi, không tự gửi đơn với ưu đãi không hợp lệ.
4. Gửi đơn có voucher. Chi tiết đơn phải khớp giá đã xác nhận. Quay lại giỏ mới: voucher đã dùng không còn trong lựa chọn. Một tài khoản khác vẫn dùng được nếu chương trình còn lượt.
5. Duyệt đơn trên web nhà hàng; kiểm tra hóa đơn có mã và mức giảm. Không thay đổi món trong hóa đơn khi kiểm tra sự khớp giá ban đầu.
6. Web: Chi tiết đơn → In/Lưu PDF → chọn máy in hoặc Save as PDF. Mobile: Theo dõi đơn → mở đơn → In hóa đơn hoặc Lưu/Chia sẻ PDF. Kiểm tra dấu tiếng Việt, tên món và ba mức tiền.

## Kiểm tra tự động

- Backend: `npm test -- src/customer/` (13 tests).
- Backend đang chạy + database local: `node scripts/check-customer-membership.mjs`. Script tạo tài khoản/ưu đãi/đơn thử riêng rồi xóa chính dữ liệu thử trong `finally`; không chạy khi nhân viên có thể duyệt đơn thử.
- Mobile: `node --test tests/*.test.mjs`, `npx tsc --noEmit`, `npm run lint`.
- Web: `npx tsc --noEmit` và ESLint các file sửa.

Build production Web và export bundle iOS đã chạy thành công. Chưa kiểm thử trực tiếp giao diện trên điện thoại thật hoặc hộp thoại in của thiết bị.

API integration đã kiểm tra đăng ký, đăng nhập, cập nhật hồ sơ, ba loại ưu đãi, giá từ server, tổng tiền thay đổi, chống dùng trùng voucher đồng thời, danh sách voucher sau khi dùng, lịch sử thành viên và đăng xuất.
Toàn bộ suite backend còn bốn test lỗi trong `src/inventory/operations.spec.ts` (lô/tồn kho và thanh toán); nhóm 13 test customer đạt. Cần xử lý riêng trước khi kết luận toàn bộ dự án đạt test.
