# Customer Mobile — đặt món tại bàn

Ứng dụng Expo SDK 58 / React Native. Backend dùng chung với web nhà hàng.

## Chạy trên điện thoại

Bật PostgreSQL và backend theo [hướng dẫn gốc](../../README.md). Trong thư mục này:

```powershell
npm install
npx expo login
npx expo start --clear
```

Expo Go trên iPhone phải đăng nhập cùng tài khoản Expo CLI. Máy tính và điện thoại dùng cùng Wi-Fi.
Tạo `.env` với IP LAN của máy chạy backend (không dùng localhost trên điện thoại):

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.10:3000
EXPO_PUBLIC_ENABLE_MOCK_FALLBACK=false
```

Camera và SecureStore đã được thêm bằng Expo CLI. Khi dùng development build riêng, cần build lại binary sau khi thêm module native.

## QR / mã bàn

Trong thực đơn, mở chọn bàn → **Quét QR trên bàn**; hoặc mở tab **Đơn & Tài khoản** → **Quét QR / nhập mã bàn**.
Cho phép camera, quét QR đã in trên bàn. App gọi API xác thực bàn, lưu bàn vào giỏ và chuyển về thực đơn.
Có thể nhập mã bàn thủ công nếu không cấp quyền camera.

Nội dung QR hỗ trợ:

- Mã bàn thực tế: `BBQ-A01`.
- Link menu: `https://dia-chi-web-khach/?table=BBQ-A01`.
- Deep link cho app đã cài riêng: `customermobile:///?table=BBQ-A01`.

Mã phải khớp tên bàn đang hoạt động trong web nhà hàng. App chỉ đọc tham số bàn, không mở website bất kỳ từ QR.
Quét QR bên trong app hoạt động với Expo Go. Quét bằng Camera hệ thống để mở thẳng app cần development/production build có scheme; link HTTPS mở web nếu chưa cấu hình universal links.

## Luồng đặt món

1. Đăng ký/đăng nhập trong **Đơn & Tài khoản** nếu muốn lưu lịch sử theo tài khoản.
2. Quét QR hoặc nhập bàn → chọn món → mở giỏ hàng.
3. Xem món, ghi chú và tổng tạm tính → **Tiếp tục đặt món**.
4. Xác nhận thông tin → **Gửi đơn hàng**. App kiểm tra lại tồn và giá trước khi gửi.
5. Thành công: giỏ được xóa (giữ bàn để gọi thêm), mở mã đơn và trạng thái.
6. Nhân viên duyệt/từ chối đơn khách trên web nhà hàng. Duyệt mới giữ hàng; hoàn tất thanh toán cập nhật trạng thái hoàn tất.

Trạng thái lấy từ backend: chờ xác nhận, đã xác nhận/đang phục vụ, từ chối, đã hủy, hoàn tất. App kiểm tra mỗi 8 giây khi đang xem đơn, dừng khi rời màn hình hoặc đơn kết thúc.
Khách vãng lai có thể tra mã đơn và mở lại đơn gần nhất trên thiết bị. Lịch sử tài khoản chỉ gồm đơn gửi khi đã đăng nhập, không tự gắn đơn khách vãng lai vào tài khoản sau đó.
Token lưu bằng SecureStore trên native; web dùng sessionStorage. Backend khởi động lại sẽ làm phiên hết hạn; đăng xuất/đăng nhập lại khi gặp thông báo này.
Nếu gửi đơn bị mất mạng hoặc lỗi máy chủ không rõ kết quả, kiểm tra lịch sử/nhờ nhân viên kiểm tra trước khi đặt lại. Backend hiện chưa có khóa idempotency để bảo đảm chống trùng khi retry qua nhiều phiên.

## Kiểm tra

```powershell
npx tsc --noEmit
npm run lint
node --test tests/table-code.test.mjs
```

Checklist trên điện thoại:

- Cấp/từ chối quyền camera; QR hợp lệ, QR sai, bàn ngừng phục vụ; nhập mã thủ công.
- Quét thành công mở thực đơn và hiển thị đúng bàn; đặt món giữ đúng bàn đến checkout.
- Giỏ trống, hết hàng, đổi giá, mất mạng; bấm gửi nhiều lần không tạo nhiều yêu cầu đồng thời.
- Đăng ký, sai mật khẩu, đăng nhập, đóng/mở app, hết phiên, đăng xuất.
- Gửi đơn đã đăng nhập → thấy trong lịch sử; tài khoản khác không thấy lịch sử đó.
- Nhân viên duyệt/từ chối và thanh toán → theo dõi tự cập nhật, hiển thị lý do từ chối.
- Đóng app → mở lại đơn gần nhất bằng mã; thử tra mã không tồn tại.

Giỏ native hiện vẫn lưu trong RAM; đóng app có thể mất giỏ chưa gửi. Đơn đã gửi được lưu ở backend.
