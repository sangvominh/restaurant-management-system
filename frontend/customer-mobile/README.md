# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **src/app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **example** directory and create a blank **src/app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Kiểm thử đặt món và theo dõi đơn

1. Chạy backend và cấu hình địa chỉ API để điện thoại truy cập được (cùng Wi-Fi; không dùng `localhost` của điện thoại). Cài dependencies bằng `npm install`, sau đó chạy `npx expo start` trong thư mục mobile.
2. Thêm món, ghi chú và chọn bàn nếu ăn tại bàn. Đóng/mở lại app: giỏ, ghi chú và bàn phải được khôi phục bằng AsyncStorage.
3. Vào giỏ → Đặt hàng → Xác nhận đặt món → Gửi đơn hàng. Đơn mang đi cần tên hoặc số điện thoại. App kiểm tra lại thực đơn trước khi POST `/api/public/orders`; khi thành công xóa giỏ, giữ bàn và chuyển sang màn hình theo dõi.
4. Duyệt hoặc từ chối đơn trên web nhà hàng. Màn hình theo dõi lấy GET `/api/public/orders/:code` mỗi 8 giây khi đang mở, dừng khi đơn kết thúc; có nút cập nhật thủ công.
5. Đặt ít nhất hai đơn rồi vào tab tài khoản → Theo dõi đơn hàng: các đơn tự xuất hiện trong lịch sử, mới nhất trước. Chạm một đơn để xem chi tiết và cập nhật trạng thái, không cần nhập lại mã. Đóng/mở app để kiểm tra lịch sử vẫn còn. Mã đơn gần nhất của phiên bản cũ được giữ lại; các đơn cũ khác chưa từng lưu cần tra cứu một lần bằng mã. Lịch sử lưu trên thiết bị, chưa đồng bộ theo tài khoản và sẽ mất khi xóa dữ liệu ứng dụng.
6. Thử tắt backend trước khi gửi: giỏ phải còn nguyên. Nếu mất kết nối sau khi đã gửi POST, hỏi nhân viên trước khi gửi lại vì máy chủ có thể đã nhận đơn.

Kiểm tra tự động: `npx tsc --noEmit`, `npm run lint`, `node --test tests/*.test.mjs`.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
