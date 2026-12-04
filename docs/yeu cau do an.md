# 📋 TỔNG HỢP TOÀN BỘ YÊU CẦU & LƯU Ý CHẤM ĐỒ ÁN (100% KHÔNG BỎ SÓT)

> [!IMPORTANT]
> Tài liệu này tổng hợp **mọi chi tiết, từ khóa, ví dụ và lưu ý** từ 5 nguồn ghi chép (**P.Sang, Hiểu, An, Phúc, Bảo**). Những chỗ các bạn ghi hơi khác nhau (ví dụ vị trí trái/phải của biểu đồ hay khái niệm nút `...`) đều được đặt cạnh nhau và phân tích rõ để bạn chủ động xử lý an toàn nhất khi bảo vệ.

---

## 🚨 PHẦN 1: ĐIỀU KIỆN TIÊN QUYẾT ("SỐNG CÒN" — SAI LÀ KHÔNG CHẤM)

1. **Cơ sở dữ liệu KHÔNG ĐƯỢC "LỦNG" (`DB lủng = không chấm`):**
   - Thiết kế chuẩn hóa, đúng quan hệ khóa chính - khóa ngoại.
   - **Ví dụ lỗi chết người cô đã nêu (An):** Bảng `Khách hàng` lại chứa cột `Mã hóa đơn` (ngược quan hệ 1-N; đúng ra bảng `Hóa đơn` mới chứa `Mã khách hàng`).
   - **Nghiệp vụ hợp lệ:** Luồng dữ liệu giữa các bảng phải đúng thực tế.
2. **Kiến trúc phần mềm bắt buộc:**
   - Phải tuân thủ **Mô hình 3 lớp (3-Layer: GUI - BUS/BLL - DAO/DAL)** hoặc **MVC**.

---

## 🎯 PHẦN 2: HÌNH THỨC CHẤM VẤN ĐÁP & CÁC GÓI ĐIỂM (Theo P.Sang)

Khi lên chấm, cô sẽ hỏi sâu vào code và chia theo các gói năng lực:

| Gói / Câu hỏi | Yêu cầu cụ thể khi vấn đáp |
| :--- | :--- |
| **Gói 100%** | **Code trực tiếp hàm ngay tại chỗ** theo yêu cầu của cô (Ví dụ điển hình: viết/sửa **hàm Thống kê**). |
| **Gói 70%** | Code hàm nhưng mức độ / khối lượng **ít hơn gói 100%**. |
| **Gói 50%** | **Giải thích code & luồng chạy tối thiểu 3 thực thể** (Ví dụ: thực thể Nhân viên, phần Giao diện, DAO/BUS...). |
| **Gói Challenge** | Gói thử thách nâng cao dành cho nhóm muốn điểm tối đa / điểm thưởng. |
| **Gói 1đ** | Gói vớt điểm cơ bản. |

### 🔍 Các câu hỏi lý thuyết thực chiến trong code (Bắt buộc nắm vững):
1. **"Chỉ ra dòng code run câu truy vấn":** Phải mở đúng lớp DAO/Repository chỉ ngay dòng `executeQuery` / `executeUpdate` (hoặc tương đương trong ngôn ngữ bạn dùng).
2. **Tính tái sử dụng hiệu quả & tối ưu bộ nhớ:**
   - **Trong Tìm kiếm:** Cô sẽ hỏi *"Mỗi lần gõ keyword tìm kiếm sản phẩm là tái sử dụng danh sách trên RAM (`ArrayList`/`List`) hay run câu truy vấn SQL mới xuống DB?"*
   - **Lưu ý cực quan trọng (P.Sang):** *"Tái sử dụng chỉ trong tìm kiếm, KHÔNG trong phiên làm việc"* — Tức là khi mở form/tìm kiếm lọc nhanh thì lọc trên danh sách đã load để mượt, nhưng **không được giữ cache cũ suốt phiên làm việc** gây sai lệch dữ liệu khi có thay đổi (nhập hàng, trừ tồn kho...).
   - **Trong Thống kê (P.Sang):** *"Thống kê có 2 cách: 1. Tái sử dụng (tính toán từ list/hàm có sẵn trên tầng BUS) và 2. Truy vấn trực tiếp bằng câu lệnh SQL (`SUM`, `GROUP BY`...) dưới DB"* → Phải hiểu ưu/nhược điểm cả 2 cách và biết code của mình đang dùng cách nào!

---

## 🖥️ PHẦN 3: GIAO DIỆN & TÍNH TIỆN DỤNG (UI/UX & MAIN-SUB FORM)

### 1. Thiết kế Main - Sub Form (Bắt buộc tối thiểu 1 cái, khuyến khích áp dụng đồng bộ)
```mermaid
flowchart LR
    subgraph MainForm ["BÊN TRÁI (2/3 màn hình) - MAIN FORM"]
        direction TB
        M1["Bảng danh sách chính (Hóa đơn / Phiếu nhập / KM)"]
        M2["Cột ưu tiên: Mã -> Ngày -> TỔNG TIỀN (đưa lên đầu) -> Voucher/Giảm giá -> Trạng thái"]
        M3["👉 Click bất kỳ vào 1 dòng (KHÔNG dùng nút 'Xem chi tiết')"]
    end

    subgraph SubForm ["BÊN PHẢI (1/3 màn hình) - SUB FORM (Khung cứng)"]
        direction TB
        S1["Phần TRÊN: Danh sách chi tiết Sản phẩm (SL, đơn giá, thành tiền)"]
        S2["Phần DƯỚI: Thông tin Khách hàng, Nhân viên lập..."]
    end

    M3 ==>|"Hiển thị ngay lập tức"| SubForm
```

* **Các trang cần làm Main-Sub Form (Trái Main - Phải Sub):**
  - Hóa đơn / Quản lý hóa đơn (Bill)
  - Phiếu nhập hàng (Nhập - Xuất)
  - Khuyến mãi / Chương trình giảm giá
  - *(Lưu ý từ An: Những trang danh mục đơn giản khác không cần Main-Sub Form).*
* **Quy tắc bố cục & tương tác (P.Sang, Phúc, Bảo):**
  - **Tỷ lệ khung (Bảo):** Bên trái **2/3**, bên phải **1/3**. Làm **khung cứng cố định**, **không thông tin nào bị che**, hiển thị gọn gàng để người quản lý nhìn thấy đầy đủ mà **không cần kéo/cuộn xuống** hoặc lướt ngang nhiều.
  - **Loại bỏ nút "Chi tiết" (P.Sang, Phúc):** Xóa bỏ hoàn toàn nút bấm *"Xem chi tiết"* hay ô chi tiết riêng. Người quản lý chỉ cần **click bất kỳ vào dòng hóa đơn đó** bên trái là bên phải lập tức đổ dữ liệu chi tiết ra.
  - **Thứ tự cột ưu tiên trên Hóa đơn (P.Sang, Bảo):** Các thông tin quan trọng đặt lên đầu: `Mã đơn` → `Tổng tiền` (đưa Tổng tiền lên đầu ngay sau các mã/ngày) → `Voucher / Giảm giá` → `Trạng thái`...
  - **Bố cục bên trong Sub-form Hóa đơn (Bảo):**
    - Danh sách **Sản phẩm chi tiết đặt ở TRÊN**.
    - Thông tin **Khách hàng, Nhân viên... đặt ở DƯỚI**.

### 2. Tính tiện dụng (Usability) cho Người dùng & Khách hàng
* **Hỗ trợ gõ bàn phím (P.Sang):** Hỗ trợ thao tác phím tắt / gõ bàn phím mượt mà khi nhập liệu, tìm kiếm, chọn dòng (`Enter`, `Tab`, phím mũi tên...).
* **Nút 3 chấm `...` (Hiểu, An, Phúc):**
  - *Theo Hiểu & An:* Nút `...` đặt cạnh các ô nhập mã/tên (VD: chọn Khách hàng, Sản phẩm, Nhà cung cấp, Nhân viên) → Bấm vào mở popup hỗ trợ tìm kiếm nhanh và **tự động điền dữ liệu (auto-fill)** vào form chính.
  - *Theo Phúc:* Trong tìm kiếm nâng cao có chức năng `...` hỗ trợ tìm kiếm gần đúng theo ký tự kiểu `LIKE '%N%'` như SQL.
  - 💡 **Lời khuyên cho đồ án của bạn:** Làm **cả hai**! Có nút `...` để mở bảng chọn & điền tự động dữ liệu liên kết, và trong popup/tìm kiếm đó hỗ trợ gõ tìm gần đúng `%keyword%`.
* **Tính tiện dụng phía Khách hàng — Giỏ hàng & Đặt chỗ/món Real-time (An, Phúc):**
  - Có **Giỏ hàng** thuận tiện để lưu sản phẩm / bàn / sân đang chọn.
  - **Xử lý xung đột Real-time trong giỏ hàng (Ví dụ từ đồ án đặt sân của Phúc — áp dụng tương tự cho Đặt bàn / Món giới hạn số lượng trong Nhà hàng):** Nếu khách lưu bàn/món vào giỏ nhưng chưa chốt, mà người khác đã đặt mất hoặc hết hàng → Hiện **thông báo ngay trong giỏ hàng** là đã bị đặt/hết, kèm **nút "Chọn lại"** dẫn khách quay về đúng khu vực/danh mục bàn hoặc món đã từng chọn trước đó.

---

## 📦 PHẦN 4: NGHIỆP VỤ CỐT LÕI (KHO, HÓA ĐƠN, KHUYẾN MÃI & VOUCHER)

### 1. Nhập hàng & Cập nhật số lượng tồn kho Real-time (P.Sang, Hiểu, An)
* Luôn phải quản lý **Số lượng tồn kho** của sản phẩm/nguyên liệu.
* **Nhập hàng cập nhật Real-time, cộng dồn chính xác (P.Sang):**
  - Khi nhập hàng nhiều lần cho cùng mặt hàng: phải **cộng dồn số lượng** theo những lần nhập, **không bị lặp dòng sản phẩm trùng**, **không tính dư**.
  - Khi bán hàng (tạo hóa đơn): tự động trừ tồn kho tương ứng ngay lập tức.

### 2. Hóa đơn & Áp dụng Voucher minh bạch (P.Sang, Phúc)
* Hóa đơn phải thể hiện rõ chi tiết từng thành phần.
* Khi áp dụng khuyến mãi/voucher trên Hóa đơn (App/Web/Form) phải **ghi rõ 3 con số & thông tin**:
  1. **Tổng tiền trước giảm** (Tạm tính)
  2. **Áp dụng mã Voucher / CTKM nào** (Số tiền giảm / % giảm)
  3. **Tổng tiền sau giảm** (Thành tiền thanh toán)

### 3. Chương trình Khuyến mãi & Voucher — Thiết kế 3 Tab / 3 Loại riêng biệt (P.Sang, Hiểu, Phúc, Bảo)
> [!TIP]
> Cô nhấn mạnh rất kỹ phần Khuyến mãi! Phải tách rõ **3 Tab riêng biệt** (hoặc 3 phân loại rõ ràng trong Main-Sub Form) và trả lời được các câu hỏi nghiệp vụ.

* **Thông tin chung của Chương trình khuyến mãi (Bảo):** Tên chương trình, Ngày bắt đầu, Ngày kết thúc, Trạng thái (Đang diễn ra / Hết hạn / Chưa tới...), Xuất form/danh sách đầy đủ.
* **3 Tab / 3 Loại Khuyến mãi chi tiết:**
  1. **Tab 1 — Khuyến mãi theo Sản phẩm / Dịch vụ (hoặc Bàn/Sân):** Chỉ rõ áp dụng cho sản phẩm nào? Giảm bao nhiêu (% hay tiền mặt)?
  2. **Tab 2 — Khuyến mãi theo Mức Hóa đơn:** Điều kiện hóa đơn như thế nào mới được giảm? (VD: Hóa đơn từ `500.000đ` giảm `10%`, tối đa `100.000đ`).
  3. **Tab 3 — Quản lý các Voucher riêng biệt:**
     - Voucher áp dụng như thế nào?
     - **Voucher dùng 1 lần cho từng tài khoản/khách hàng (Phúc):** Khi khách hàng xài xong là tài khoản đó mất/vô hiệu hóa voucher đó ngay.
     - **Bài toán số lượng lớn (Bảo):** *"Nếu phát hành 100 cái voucher thì quản lý sao?"* → Phải có cơ chế sinh mã hàng loạt hoặc quản lý `Số lượng phát hành` / `Số lượng đã dùng` / danh sách mã voucher kèm trạng thái sử dụng chi tiết ở Sub-form!

---

## 🔎 PHẦN 5: TÌM KIẾM NÂNG CAO (ADVANCED SEARCH)

*(Hiểu ghi: Làm thật chuẩn tính năng này ở ít nhất 1-2 form trọng tâm như Hóa đơn, Khách hàng, Sản phẩm — nhưng làm càng đồng bộ càng tốt).*

1. **Giao diện (P.Sang):** Sửa lại giao diện tìm kiếm nâng cao gọn gàng, **tuyệt đối không bị đè chữ / tràn khung / che khuất bảng dữ liệu**.
2. **Đầy đủ các Toán tử so sánh & Logic (P.Sang, An, Phúc):**
   - **Toán tử so sánh số/tiền:** `>`, `<`, `>=`, `<=`, `=` (Ví dụ P.Sang: *Tìm các hóa đơn có Tổng tiền `>= 500.000`*).
   - **Khoảng giá trị (`From ... To ...`):** Khoảng thời gian (Từ ngày A đến ngày B), khoảng giá tiền, tên sắp xếp/lọc từ `A -> Z`.
   - **Tìm kiếm chuỗi ký tự (`LIKE '%keyword%'`):** Hỗ trợ qua ô nhập hoặc nút `...`.
   - **Toán tử kết hợp Logic (`AND`, `OR`, `NOT`):**
     > [!WARNING]
     > **Câu hỏi bẫy kinh điển của cô (P.Sang & An):**
     > Cô nói bằng lời: *"Hãy cho tôi xem danh sách khách hàng của **TP.HCM VÀ Hà Nội**"* → Hỏi: **Dùng phép HỢP (`OR` / `UNION`) hay phép GIAO (`AND`)?**
     > - **Đáp án ĐÚNG:** Phải dùng phép **HỢP (`OR` / `IN ('TP.HCM', 'Hà Nội')`)**! Vì một khách hàng tại một thời điểm chỉ có 1 địa chỉ tỉnh/thành, nếu dùng `AND` (`Địa chỉ = HCM AND Địa chỉ = HN`) kết quả sẽ rỗng (`0` dòng). Cô cố tình dùng chữ *"và"* trong tiếng Việt đời thường để kiểm tra tư duy logic toán học của sinh viên!

---

## 📊 PHẦN 6: THỐNG KÊ & BIỂU ĐỒ (PHẦN CÔ SOI KỸ NHẤT)

### 1. Quy chuẩn Giao diện màn hình Thống kê (P.Sang, Hiểu, An, Phúc, Bảo)
* **Đặt thông tin/sơ đồ quan trọng lên đầu (Bảo):** Mở tab Thống kê ra là phải thấy ngay tổng quan quan trọng nhất trước, sau đó người dùng mới bấm lọc chi tiết những tháng/ngày muốn xem.
* **Bố cục Chia đôi màn hình (Bảng số liệu + Biểu đồ nằm cạnh nhau):**
  - *Theo An, Phúc, Bảo (3/4 nguồn):* **Bên TRÁI là Bảng số liệu (Table)** — **Bên PHẢI là Biểu đồ (Chart)** tương ứng của bảng đó. *(Hiểu ghi ngược lại Trái biểu đồ - Phải bảng, nhưng 3 bạn còn lại đều thống nhất Trái Bảng - Phải Biểu đồ giống hệt chuẩn Main-Sub Form).*
* **KHÔNG ĐƯỢC LƯỚT THANH CUỘN NGANG (P.Sang):**
  - Khi thống kê theo **4 Quý** trong năm, bảng phải thiết kế vừa khít **1 màn hình** (gồm các cột: `Đối tượng` | `Quý 1` | `Quý 2` | `Quý 3` | `Quý 4` | `Tổng cộng`), **tuyệt đối không để xuất hiện thanh cuộn ngang (horizontal scrollbar)**.

### 2. Bộ lọc Thời gian & Top hiển thị linh hoạt
* **Bộ lọc thời gian:**
  - Từ **Ngày A tới Ngày B**
  - Theo **Tháng** / **Quý** (Quý 1, 2, 3, 4) / **3 tháng, 6 tháng, 9 tháng** / **Năm hiện hành** / **Tất cả - So sánh các năm (3 năm gần đây)**.
* **Bộ lọc Top (Hiểu, An, Phúc, Bảo):**
  - Mặc định hiển thị **Top 10** (ví dụ Top 10 sản phẩm bán chạy nhất).
  - Cho phép chọn **Top 5 / Top 10 / Xem thêm (All - Tất cả)**.

### 3. Năm (5) Báo cáo Thống kê bắt buộc phải có (Tổng hợp đầy đủ từ P.Sang, Hiểu, An, Phúc, Bảo)

| STT | Loại thống kê | Chi tiết cột & Biểu đồ yêu cầu |
| :-: | :--- | :--- |
| **1** | **Tổng tiền Hóa đơn từ Ngày A → Ngày B** | Lọc nhanh doanh thu hóa đơn trong khoảng ngày bất kỳ. |
| **2** | **Tổng Thu - Tổng Chi - Lợi Nhuận** | Theo ngày, tháng, quý, năm và **so sánh 3 năm gần đây** (`Lợi nhuận = Tổng thu hóa đơn - Tổng chi nhập hàng/lương`). |
| **3** | **Doanh thu theo Sản phẩm & Quý/Tháng (Dành cho Giám đốc)** | - **Bảng Pivot:** Hàng là `SP1, SP2...` (Top 10 / Xem thêm) + dòng **Tổng cộng** cuối bảng; Cột là `Quý 1 | Quý 2 | Quý 3 | Quý 4 | Tổng cộng`.<br>- **Biểu đồ cột nhóm (Bảo):** Chia **4 khoảng cho 4 Quý**, mỗi khoảng có **10 cột** ứng với Top 10 sản phẩm.<br>- **Tương tác (Bảo):** Khi **click vào tên 1 sản phẩm** trong bảng → Hiển thị biểu đồ xu hướng riêng của sản phẩm đó (hoặc sản phẩm liên quan) qua các quý/tháng! |
| **4** | **Tổng tiền Hóa đơn theo Nhân viên & Thời gian (Tháng/Quý/Năm)** | Gồm danh sách `NV1, NV2, NV3...` theo các cột Quý/Năm và phải có dòng/cột **Tổng cộng** cuối cùng. |
| **5** | **Tổng tiền Hóa đơn theo Khách hàng & Thời gian (Tháng/Quý/Năm)** | Tương tự Nhân viên: gồm `KH1, KH2...` theo Quý/Năm và có **Tổng cộng**. |

---

## 📄 PHẦN 7: ĐỌC/GHI EXCEL & XUẤT PDF IN ẤN

1. **Đọc & Ghi File Excel (`.xlsx`) — (Tất cả 5 bạn đều nhắc):**
   - **Xuất (Ghi) Excel:** Xuất danh sách (Sản phẩm, Hóa đơn, Nhân viên...) và đặc biệt là **xuất bảng dữ liệu Thống kê ra Excel**.
   - **Nhập (Đọc) Excel:** Cho phép import dữ liệu từ file Excel vào ít nhất 1 bảng/chức năng thực tế (VD: Nhập danh sách sản phẩm, nguyên liệu, phiếu nhập hàng hoặc khách hàng từ Excel).
2. **Xuất File PDF & Tạo Report hỗ trợ In ấn — (Tất cả 5 bạn đều nhắc):**
   - Xuất PDF chuẩn bố cục in ấn cho:
     - **Hóa đơn thanh toán (Bill)**
     - **Phiếu nhập hàng / Phiếu xuất**
     - **Bảng lương** *(Hiểu lưu ý thêm nếu hệ thống có quản lý lương nhân viên)* / **Báo cáo thống kê**.

---

## ✅ CHECKLIST RÀ SOÁT NHANH CHO ĐỒ ÁN NHÀ HÀNG CỦA BẠN

Bạn có thể dùng checklist này để tích dần khi sửa project `restaurant-management-system`:

- [ ] **Kiểm tra ERD / Database:** Không có khóa ngoại ngược (như `KhachHang` chứa `MaHD`), chuẩn 3NF, không lủng nghiệp vụ.
- [ ] **Kiểm tra Kiến trúc:** Tách bạch 3 lớp (`GUI` / `BUS` / `DAO`) hoặc `MVC` rõ ràng; nắm chắc dòng code chạy query SQL và cơ chế lọc RAM vs SQL.
- [ ] **Main-Sub Form (Trái 2/3 - Phải 1/3, khung cứng, không che):** Đã áp dụng cho `Hóa đơn`, `Nhập hàng`, `Khuyến mãi`. Xóa nút "Chi tiết", click dòng là hiện ngay (SP ở trên, KH/NV ở dưới). Đưa cột `Tổng tiền` lên đầu sau Mã/Ngày.
- [ ] **Khuyến mãi 3 Tab:** Tab Theo Món/SP, Tab Theo Mức Hóa Đơn, Tab Voucher (hỗ trợ phát hành số lượng lớn như 100 mã, voucher dùng 1 lần/tài khoản, hiển thị rõ Giá gốc - Voucher áp dụng - Giá sau giảm trên Bill).
- [ ] **Nhập kho & Tồn kho:** Nhập hàng cộng dồn real-time, không trùng dòng, không dư; đặt món/bàn có kiểm tra tồn/trạng thái real-time trong giỏ.
- [ ] **Tìm kiếm nâng cao + Nút `...`:** Có `>`, `<`, `>=`, `<=`, `AND`, `OR` (nhớ bẫy *HCM và HN = OR*), `NOT`, `A-Z`, khoảng ngày, `%keyword%`, nút `...` chọn & tự điền dữ liệu, không lỗi đè giao diện.
- [ ] **Thống kê (Trái Bảng - Phải Biểu đồ, KHÔNG cuộn ngang 4 Quý):** Đủ 5 loại (Từ ngày A-B; Thu-Chi-Lợi nhuận 3 năm; SP theo 4 Quý + Top 5/10/All + click SP xem chart riêng; Nhân viên theo Quý/Năm + Tổng cộng; Khách hàng theo Quý/Năm + Tổng cộng).
- [ ] **Excel & PDF:** Đọc + Ghi `.xlsx` mượt mà; Xuất `.pdf` in Hóa đơn, Phiếu nhập, Báo cáo/Bảng lương đẹp mắt.
- [ ] **Thao tác bàn phím:** Hỗ trợ phím tắt / Enter / điều hướng bàn phím tiện lợi.
