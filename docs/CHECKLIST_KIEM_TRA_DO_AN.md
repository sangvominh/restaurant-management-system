# ✅ CHECKLIST KIỂM TRA TOÀN BỘ YÊU CẦU ĐỒ ÁN (5 GIAO DIỆN + BACKEND/DB)

> **Cách dùng cho team:** Mở từng giao diện trên trình duyệt, tích `[x]` vào mục nào **đã chạy đúng 100%**. Mục nào chưa đạt hoặc còn `[ ]`, ghi chú lỗi ngay bên cạnh rồi copy đúng mục đó đưa AI vibe-code sửa tiếp.

---

## 🚨 PHẦN 1: DATABASE, KIẾN TRÚC 3 LỚP & VẤN ĐÁP (BẮT BUỘC — SAI LÀ KHÔNG CHẤM)

- [ ] **1.1. Database không bị "lủng" (Chuẩn 3NF, đúng khóa ngoại 1-N / N-N):**
  - [ ] Kiểm tra `backend/prisma/*.prisma`: Bảng `Customer` KHÔNG chứa mã hóa đơn; khóa ngoại đặt đúng chiều ở `Sale.customerId`.
  - [ ] Không còn bảng `ReportSnapshot` lưu JSON thống kê cứng làm lệch số liệu real-time (`backend/src/prisma/report-snapshot.service.ts` đã chuyển sang tính live real-time; nếu cô soi ERD có thể xóa nốt `backend/prisma/reports.prisma` và chạy lại `prisma generate`).
  - [ ] Kiểm tra bảng `RoleTemplate` (`permissions String[]`) và `ProductExport` (bảng cũ) — chuẩn bị giải thích hoặc dọn gọn nếu cô soi ERD.
- [ ] **1.2. Kiến trúc 3 lớp / MVC & Câu hỏi vấn đáp:**
  - [ ] Chỉ ra được ngay **dòng code chạy câu truy vấn DB** (`this.db.$queryRaw` ở `inventory.service.ts`, `this.db.<model>.findMany` có gắn tag `// [QUERY-DB]`, và cẩm nang `docs/SQL_REPORT_CHEATSHEET.md`).
  - [ ] Giải thích được **2 cách thống kê**: (1) Tái sử dụng / tính toán trên RAM tầng BUS vs (2) Truy vấn `SUM / GROUP BY` trực tiếp dưới SQL DB.
  - [ ] Giải thích được **tính tái sử dụng trong tìm kiếm**: gõ keyword lọc trực tiếp trên danh sách đã tải trên RAM (`// [REUSE-LIST-SEARCH]`), **KHÔNG** gọi lại SQL mỗi phím gõ, nhưng **KHÔNG** giữ cache cũ xuyên phiên làm việc (sau mỗi thao tác Thêm/Sửa/Xóa/Thanh toán/Ghi sổ đều gọi API đồng bộ lại DB).
  - [ ] Chuẩn bị sẵn kịch bản **Gói 50%** (giải thích tối thiểu 3 thực thể: Nhân viên, Hóa đơn, Giao diện...), **Gói 70%**, **Gói 100%** (code trực tiếp 1 hàm thống kê bằng `$queryRaw` theo `docs/SQL_REPORT_CHEATSHEET.md`).

---

## 🍽️ PHẦN 2: GIAO DIỆN NHÀ HÀNG (`frontend/web-restaurant` — Port 3002)

### 2.1. Quản lý Hóa đơn (Main-Sub Form)
- [x] **Bố cục Main-Sub Form:** Trái ~2/3 (bảng danh sách hóa đơn) – Phải ~1/3 (chi tiết hóa đơn), khung cứng không che thông tin bảng trái.
- [x] **Bỏ nút "Chi tiết":** Click bất kỳ vào 1 dòng hóa đơn bên trái là hiện ngay chi tiết bên phải.
- [x] **Thứ tự cột bảng trái:** `Mã đơn / mở lúc` → **`Tổng tiền`** → **`Voucher / Giảm giá`** → `Trạng thái` → `Bàn / loại` → `Người lập` → `Thanh toán`.
- [x] **Bố cục bên trong Sub-form phải:**
  - [x] **Danh sách Sản phẩm (Món, SL, Đơn giá, Thành tiền)** nằm ở **TRÊN**.
  - [x] **Thông tin Khách hàng, Nhân viên lập, Loại phục vụ, Thời gian thanh toán** nằm ở **DƯỚI**.
- [x] **Minh bạch 3 mức giá trên Hóa đơn & Bill in:** Hiện rõ (1) Tiền hàng trước giảm, (2) Mã Voucher/CTKM áp dụng & số tiền giảm, (3) Tổng tiền sau giảm.
- [không làm thêm vì không hợp lí] *(Cần kiểm tra/vibe thêm nếu muốn)*: Khi mới mở tab Hóa đơn tự động chọn dòng đầu tiên để khung phải luôn hiện cố định `2fr : 1fr`, không bị nhảy layout.

### 2.2. Tìm kiếm nâng cao & Nút `...` trên Hóa đơn & POS
- [x] **Giao diện lọc nâng cao:** Gọn gàng, không bị đè chữ, không che bảng dữ liệu.
- [x] **Toán tử so sánh:** Lọc Tổng tiền theo `>`, `<`, `>=`, `<=`, `=` (VD: `>= 500.000 ₫`) chạy đúng tức thì trên RAM.
- [bỏ luôn lọc tình/thành] **Câu hỏi bẫy TP.HCM & Hà Nội:** Lọc Tỉnh/TP dùng **Phép HỢP (`OR`)** (`TP.HCM ∪ Hà Nội`), kết hợp với các điều kiện khác theo **Phép GIAO (`AND`)**.
- [x] **Khoảng thời gian:** Lọc `Từ ngày` → `Đến ngày` + tìm chuỗi gần đúng `%keyword%` không dấu.
- [x] **Nút 3 chấm (`...`):** Chọn nhanh Khách hàng thành viên, Khuyến mãi/Voucher trên POS và Món ăn trên Khuyến mãi, tự động điền (auto-fill) vào form.
- [bổ sung lọc tên nhân viên A->Z] *(Cần kiểm tra/vibe thêm)*: Bổ sung toán tử phủ định **`NOT`** và sắp xếp **`Tên A → Z`** trên bộ lọc Hóa đơn.

### 2.3. Chương trình Khuyến mãi & Voucher (3 Tab riêng biệt)
- [x] **Đủ 3 Tab riêng biệt:** (1) Theo mức hóa đơn, (2) Theo sản phẩm, (3) Mã voucher; có đủ Ngày bắt đầu, Ngày kết thúc, Trạng thái, Điều kiện áp dụng.
- [x] **Voucher dùng 1 lần cho từng tài khoản khách hàng:** Test thực tế gắn 1 SĐT khách hàng dùng mã Voucher `X` thanh toán xong → Tạo đơn mới cho đúng SĐT đó áp lại mã `X` → Hệ thống chặn báo *"Khách hàng này đã sử dụng mã voucher này rồi"* và ẩn mã đó khỏi danh sách khả dụng.
- [x] **Phát hành 100 mã Voucher hàng loạt:** Backend đã có sẵn `POST /api/restaurant/promotions/batch-generate` (sinh tối đa 200 mã `PREFIX-001..100`). *(Cần kiểm tra/vibe thêm nút mở popup gọi API này ngay trên UI Tab Voucher nếu chưa có nút)*.
- [x] **Đọc & Ghi Excel Khuyến mãi:** Tải file mẫu `.xlsx`, nhập hàng loạt từ Excel và xuất danh sách ra Excel hoạt động mượt.

### 2.4. Thống kê & Biểu đồ (5 Báo cáo bắt buộc — Phần cô soi kỹ nhất)
- [x] **Bố cục chuẩn:** Mở ra thấy ngay 4 thẻ KPI tổng quan ở trên; phía dưới chia đôi **Bên TRÁI là Bảng số liệu – Bên PHẢI là Biểu đồ**.
- [x] **KHÔNG cuộn ngang khi xem 4 Quý:** Bảng 6 cột (`Đối tượng | Q1 | Q2 | Q3 | Q4 | Tổng cộng`) hiển thị vừa khít khung bên trái trên màn hình desktop, không xuất hiện thanh cuộn ngang.
- [x] **Đủ 5 loại báo cáo:**
  1. [x] **Tổng tiền hóa đơn từ Ngày A → Ngày B** (chọn `Khoảng ngày` và kiểm tra tổng tiền + số đơn).
  2. [x] **Tổng Thu – Tổng Chi – Lợi nhuận** theo ngày/tháng/quý/năm và **so sánh 3 năm gần đây** (Chi = Nhập NVL + Nhập TP + Lương chốt đúng kỳ tháng/năm).
  3. [x] **Doanh thu theo Sản phẩm & 4 Quý / Tháng:** Mặc định hiển thị **Top 10**, cho đổi **Top 5 / Top 10 / Tất cả**, có dòng **Tổng cộng**.
  4. [x] **Tương tác Click Sản phẩm:** Bấm vào tên 1 sản phẩm trong bảng bên trái → Bên phải hiện ngay khung biểu đồ chi tiết doanh thu từng kỳ của riêng sản phẩm đó.
  5. [x] **Tổng tiền hóa đơn theo Nhân viên** (`NV1, NV2...` + Tổng cộng) và **theo Khách hàng** (`KH1, KH2...` + Tổng cộng) theo Tháng/Quý/Năm.
- [x] *(Cần kiểm tra/vibe thêm)*: Biểu đồ cột nhóm **4 khoảng (4 Quý) × 10 cột (Top 10 sản phẩm)** trong `report-charts.tsx` và preset lọc `3 tháng / 6 tháng / 9 tháng`.
- [x] **Kiểm tra Real-time sau khi thanh toán:** Tạo & thanh toán 1 hóa đơn mới ở POS → Qua ngay tab Thống kê → Số liệu doanh thu tăng ngay lập tức (không bị dính snapshot cũ).

### 2.5. Tồn kho POS, Xuất Excel, In PDF & Bàn phím
- [x] **Cập nhật tồn kho Real-time:** Chọn món trên POS thấy ngay số lượng `Còn X`, không cho chọn vượt tồn, chọn trùng món tự cộng dồn không tạo dòng lặp; xác nhận giữ hàng, thanh toán trừ tồn cửa hàng.
- [x] **Xuất Excel:** Xuất được danh sách Hóa đơn, Bảng Thống kê, Danh sách Khuyến mãi ra `.xlsx`.
- [x] **In PDF:** In Hóa đơn thanh toán (Bill 80mm) và In Báo cáo Giám đốc (A4) đẹp, đủ chữ ký.
- [x] **Hỗ trợ bàn phím:** `Ctrl + K` / `/` focus ô tìm kiếm, `ArrowUp/Down` chọn dòng Hóa đơn/Khuyến mãi, `Enter` mở/chọn, `Esc` đóng.

---

## 📦 PHẦN 3: GIAO DIỆN KHO & CHẾ BIẾN (`frontend/web-warehouse` — Port 3001)

- [x] **3.1. Phiếu nhập NVL & Phiếu nhập TP (Main-Sub Form):**
  - [x] Thứ tự cột bảng trái: `Số phiếu` → **`Tổng tiền`** → `Nhà cung cấp` → `Trạng thái`.
  - [x] Click dòng bên trái hiện ngay chi tiết bên phải theo tỷ lệ **Trái 2/3 – Phải 1/3** (`2fr : 1fr`), không có nút "Chi tiết".
  - [x] **Nhập hàng cộng dồn real-time, không lặp dòng:** Trong form lập phiếu, thêm 2 lần cùng 1 mặt hàng + cùng HSD + cùng đơn giá → Tự cộng dồn số lượng vào 1 dòng duy nhất; bấm **Ghi sổ** → Tồn kho tăng ngay lập tức.
  - [x] **Nút 3 chấm (`...`) Auto-fill:** Bấm `...` chọn Nhà cung cấp / Mặt hàng → Tìm không dấu, chọn bằng phím mũi tên/`Enter` → Tự điền ĐVT, giá nhập gần nhất, mã lô.
- [x] **3.2. Tìm kiếm nâng cao Phiếu nhập:**
  - [x] Lọc theo Tổng tiền (`≥`, `>`, `≤`, `<`, `=`), `Từ ngày – Đến ngày`, sắp xếp `Tổng tiền cao/thấp`, `NCC A → Z` mượt trên RAM, không đè giao diện.
- [x] **3.3. Báo cáo Kho (`Thống kê & kế hoạch`):**
  - [x] Bố cục **Bên TRÁI là Bảng số liệu – Bên PHẢI là Biểu đồ** ở tất cả các tab.
  - [x] Xuất Excel `.xlsx` có đủ **5 sheet** (gồm cả `NhapXuatTon`).
- [x] **3.4. Đọc/Ghi Excel & In PDF Kho:**
  - [x] Tải file mẫu Excel 3 sheets & **Nhập phiếu từ Excel (`.xlsx`)** cộng dồn chính xác.
  - [x] Xuất Excel danh sách phiếu nhập, 1 phiếu nhập, tồn kho.
  - [x] In PDF A4 + Mã vạch `CODE128` cho Phiếu nhập, Phiếu xuất, Lệnh chế biến, Tem lô.
- [ ] *(Cần kiểm tra/vibe thêm nếu muốn nâng cấp tiếp)*:
  - [ ] Chuyển trang *Xuất TP sang cửa hàng* (`finished-app.tsx`) từ Card Grid + Modal sang Main-Sub Form.
  - [ ] Hiển thị thêm cột **Tồn kho hiện tại** trên bảng Danh mục NVL/TP và trong popup nút `...`.

---

## 🛡️ PHẦN 4: GIAO DIỆN QUẢN TRỊ (`frontend/web-admin-system` — Port 3004)

- [ ] **4.1. Bảng lương (Main-Sub Form & In PDF A4):**
  - [ ] Click 1 kỳ lương bên trái hiện ngay bảng chi tiết bên phải (tỷ lệ `1.2fr : 1fr`), không có nút "Chi tiết".
  - [ ] Hỗ trợ `Ctrl+K`, `/`, `ArrowUp/Down` duyệt kỳ lương bằng bàn phím.
  - [ ] **Xuất Excel Bảng lương** và **In PDF A4 ngang** (cả Bảng lương tổng & Phiếu lương cá nhân từng nhân viên).
- [ ] **4.2. Khách thành viên (Tìm kiếm nâng cao & Đọc/Ghi Excel):**
  - [ ] Bấm nút **`Khách hàng tại TP.HCM và Hà Nội`** → Lọc đúng **Phép hợp (`OR`)**.
  - [ ] Đổi sang **`Loại trừ Tỉnh/TP (NOT)`** → Chỉ hiện khách ngoài các tỉnh đã chọn.
  - [ ] Lọc theo **Tổng chi tiêu** (`≥`, `>`, `≤`, `<`, `=`) và sắp xếp `Tên A → Z / Z → A`, `Chi tiêu cao/thấp`.
  - [ ] Tải mẫu Excel, **Nhập (Import) Excel khách hàng hàng loạt** và Xuất Excel hoạt động đúng.
- [ ] **4.3. Vai trò & Mẫu vai trò:**
  - [ ] Vào _Mẫu vai trò_ → `Sửa mẫu` → Bấm **`Lưu mẫu`** → Lưu thành công (đã sửa bug `type="submit"`).
- [ ] **4.4. Báo cáo thống kê Admin:**
  - [ ] Tab **Quỹ lương 12 tháng** và **Khách thành viên** hiển thị **Bên TRÁI là Bảng số liệu – Bên PHẢI là Biểu đồ**.
  - [ ] Xuất Excel báo cáo (3 sheets) hoạt động đúng.
- [ ] _(Cần kiểm tra/vibe thêm nếu muốn nâng cấp tiếp)_:
  - [ ] Thêm nút `...` chọn Nhân viên / Vai trò khi tạo Tài khoản.
  - [ ] Chuyển Khách hàng / Nhân viên từ Drawer đè bảng sang Main-Sub Form nếu cô yêu cầu.

---

## 📱 PHẦN 5: GIAO DIỆN KHÁCH HÀNG (`customer-web` :3003 & `customer-mobile` Expo)

- [ ] **5.1. Luồng đặt món cơ bản:**
  - [ ] `customer-web`: Quét QR / chọn bàn → Xem thực đơn → Thêm vào giỏ → Gửi đơn (`/checkout`) → Theo dõi trạng thái đơn (`/orders/[code]`).
  - [xong] `customer-mobile`: Đã nối API gửi đơn, lưu giỏ và lịch sử nhiều đơn bằng AsyncStorage; Theo dõi đơn hàng hiển thị danh sách để chạm xem, không cần nhập mã. Cần kiểm thử trên điện thoại: đặt hai đơn → nhân viên duyệt/từ chối → chạm đơn xem trạng thái; đóng/mở app để kiểm tra giỏ, lịch sử và thứ tự mới nhất trước.
- [ ] **5.2. Tính tiện dụng Giỏ hàng & Xung đột Real-time (Yêu cầu của Phúc & An):**
  - [ xong ] _(Cần vibe thêm cho cả Web & Mobile)_: Khi món trong giỏ vừa hết hàng hoặc bàn đang chọn vừa bị người khác đặt mất → Hiện **thông báo ngay trong giỏ hàng** kèm **nút `"Chọn lại"`** dẫn khách quay về đúng **Danh mục món** hoặc **Khu vực bàn** đã chọn trước đó.
    - Đã thêm đối chiếu món mỗi 5 giây khi giỏ mở trên Web/Mobile, cảnh báo kèm Chọn lại về danh mục của món. Bàn bị xóa/ngừng phục vụ có cảnh báo mở lại chọn bàn. Phần giữ bàn theo khách và quay về danh sách bàn theo khu vực chưa hoàn thành: backend hiện cho phép gộp các lần gọi món vào bàn có hóa đơn mở, giao diện chọn bàn hiện chỉ nhập mã.
- [ ] **5.3. Tài khoản thành viên, Voucher & 3 mức giá phía Khách hàng:**
  - [x] Đã nối Đăng nhập / Đăng ký / Hồ sơ trên Web và Mobile với `CustomerAuthService`; có Tỉnh/TP (TP.HCM, Hà Nội hoặc nhập tỉnh khác), địa chỉ và đăng xuất.
  - [x] Đã nối ưu đãi ORDER / PRODUCT / VOUCHER, chọn một ưu đãi mỗi đơn; backend tính giá, lưu mã giảm và chặn dùng lại voucher theo tài khoản. Giỏ, Checkout và Chi tiết đơn hiển thị giá trước giảm, mã/số tiền giảm và giá sau giảm. Có In/Lưu PDF trên Web, In/Chia sẻ PDF trên Mobile.
  - [ ] Kiểm thử giao diện trên trình duyệt và điện thoại thật theo [hướng dẫn 5.3](TEST_CUSTOMER_MEMBERSHIP.md), nhất là hộp thoại in/chia sẻ PDF. Kiểm thử API thực tế đã đạt, bao gồm hai yêu cầu dùng cùng voucher đồng thời.
