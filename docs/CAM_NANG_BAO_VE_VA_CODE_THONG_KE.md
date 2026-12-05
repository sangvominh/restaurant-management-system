# 🎓 CẨM NANG HỌC TỦ BẢO VỆ ĐỒ ÁN (TÌM CODE NHANH & CODE THỐNG KÊ TỪ A → Z)

> **Mục tiêu tài liệu:** Đơn giản, dễ nhớ, mở ra là dùng được ngay trong phòng chấm:
> 1. Cô hỏi bất kỳ luồng chức năng nào → **Biết mở đúng file nào trong 5 giây & nói được ý tưởng**.
> 2. Cô yêu cầu code 1 hàm thống kê mới (Gói 70% / 100%) → **Thuộc trọn bộ 4 bước: SQL → API → Xử lý Data → Vẽ Bảng & Biểu đồ**.

---

## 🗺️ PHẦN 1: BẢN ĐỒ TÌM NHANH VỊ TRÍ CODE THEO LUỒNG CHỨC NĂNG

> 💡 **Mẹo nhớ kiến trúc 3 lớp của dự án:**
> - **Giao diện (GUI):** `frontend/<tên-web>/app/*.tsx` (gọi API qua file `*-api.ts`).
> - **Điều hướng (Controller):** `backend/src/<module>/*.controller.ts` (nhận HTTP `GET/POST/PUT/DELETE`, kiểm tra quyền).
> - **Nghiệp vụ & Truy vấn DB (Service / DAO):** `backend/src/<module>/*.service.ts` (gọi `this.db.<bảng>...` hoặc `this.db.$queryRaw` — có gắn comment `// [QUERY-DB]`).

| STT | Cô hỏi chức năng nào? | Mở File Giao diện (FE) | Mở File Xử lý & Query DB (BE) | Ý tưởng luồng chạy (Nói ngắn gọn 2–3 câu) |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Đăng nhập & Phân quyền** | `web-admin-system/app/admin-app.tsx` | `backend/src/admin/admin-auth.service.ts` | Đăng nhập tạo phiên lưu token; mỗi API đều đi qua Guard kiểm tra danh sách quyền (`permissions`) gắn với Vai trò (`Role`) của tài khoản. |
| **2** | **Nhập hàng NVL / Thành phẩm** | `web-warehouse/app/receipt-workspace.tsx` + `receipt-editor.tsx` | `backend/src/inventory/inventory.service.ts` (`save`, `post`) | Lập phiếu ở trạng thái Nháp (`DRAFT`), trùng mặt hàng + HSD tự cộng dồn không lặp dòng. Khi bấm **Ghi sổ (`POSTED`)** mới tạo Lô + ghi biến động `MaterialMovement` tăng tồn kho real-time. |
| **3** | **Tồn kho & Hạn sử dụng (FEFO)** | `web-warehouse/app/stock-dashboard.tsx` | `backend/src/inventory/inventory.service.ts` (`stock`, `lots` — dùng `$queryRaw`) | Tồn kho không lưu cứng mà tính động bằng `SUM` từ bảng biến động theo từng lô. Xuất kho/bán hàng luôn ưu tiên lô có HSD gần nhất (FEFO), tự loại trừ lô hết hạn. |
| **4** | **Chế biến (BOM & Lệnh SX)** | `web-warehouse/app/production-app.tsx` + `execution-panel.tsx` | `backend/src/production/execution.service.ts` | Tạo công thức (BOM) cho 1 đơn vị thành phẩm → giao lệnh → kho cấp NVL → bếp ghi sản lượng → nghiệm thu đạt sẽ sinh lô thành phẩm mới vào kho. |
| **5** | **Xuất TP sang Cửa hàng** | `web-warehouse/app/finished-app.tsx` | `backend/src/inventory/store.service.ts` | Kho lập phiếu chuyển sang cửa hàng → quản lý duyệt. Kho trừ, cửa hàng cộng (cùng lô FEFO), **không** ghi nhận doanh thu. |
| **6** | **Bán hàng POS & Thanh toán** | `web-restaurant/app/sale-editor.tsx` + `order-menu.tsx` | `backend/src/sales/sales.service.ts` (`save`, `confirmLines`, `action('pay')`) | Mở bàn/đơn mang đi → lưu nháp (chưa giữ hàng) → **Xác nhận** (giữ tồn `reserved` chống bán lố) → **Thu tiền** (tạo `Payment`, đổi trạng thái `COMPLETED`, trừ tồn cửa hàng thực tế). |
| **7** | **Hóa đơn & Tìm kiếm nâng cao** | `web-restaurant/app/sales-orders.tsx` + `sale-side-peek.tsx` | `backend/src/sales/sales.service.ts` (`list`) | Tải danh sách hóa đơn 1 lần lên RAM, khi gõ từ khóa / lọc nâng cao (`>`, `<`, `>=`, `AND`, `OR`, `NOT`) lọc trực tiếp trên mảng RAM (`// [REUSE-LIST-SEARCH]`). Click dòng bên trái đổ ngay chi tiết bên phải (SP trên, KH/NV dưới). |
| **8** | **Khuyến mãi & Voucher (3 loại)** | `web-restaurant/app/promotions-manager.tsx` + `voucher-batch-form.tsx` | `backend/src/promotions/promotions.service.ts` + `sales.service.ts` (`resolveMemberAndDiscount`) | Chia 3 loại: Theo Sản phẩm (`PRODUCT`), Theo Mức hóa đơn (`ORDER`), và Mã `VOUCHER`. Khi áp mã tính rõ 3 mức giá (Trước giảm – Giảm – Sau giảm), chặn 1 tài khoản dùng lại voucher quá 1 lần, có phát hành hàng loạt N mã. |
| **9** | **Bảng lương & Khách thành viên** | `web-admin-system/app/payroll-manager.tsx` + `customers-manager.tsx` | `backend/src/admin/payroll.service.ts` + `customers-admin.service.ts` | Tính lương tự động theo ngày công + thưởng 2% doanh số, chốt (`FINALIZED`) để đưa vào chi phí báo cáo, in PDF A4. Khách hàng lọc Tỉnh/TP bằng phép hợp `OR` (`TP.HCM ∪ Hà Nội`), hỗ trợ Nhập/Xuất Excel. |
| **10** | **Khách đặt món QR & Tài khoản** | `customer-web/app/checkout/page.tsx` + `customer-mobile/src/app/checkout.tsx` | `backend/src/customer/customer.service.ts` (`createOrder`, `approveOrder`) | Khách đăng nhập, chọn món + voucher vào giỏ (tự kiểm tra hết món mỗi 5s kèm nút "Chọn lại"), gửi đơn `CustomerOrder`. Phục vụ duyệt (`approveOrder`) sẽ đổ món vào hóa đơn `Sale` tại bàn. |

---

## 💻 PHẦN 2: HỌC TỦ CODE THỐNG KÊ TỪ A → Z (SQL → API → XỬ LÝ DATA → BẢNG & BIỂU ĐỒ)

Khi cô yêu cầu code trực tiếp 1 chức năng thống kê mới (ví dụ: *"Thống kê Top 5 món bán chạy nhất từ ngày A đến ngày B, hiện ra bảng có Tổng cộng và vẽ biểu đồ cột"*), bạn chỉ cần làm đúng **4 bước rập khuôn** sau:

```
[Bước 1: SQL trong Service] ──▶ [Bước 2: Mở Route ở Controller] ──▶ [Bước 3: Gọi API & Tính Tổng ở FE] ──▶ [Bước 4: Đổ ra Bảng + Biểu đồ]
```

### Bước 1: Viết câu SQL lấy Data (`backend/src/sales/sales-report.service.ts`)
*(Tham khảo thêm tên bảng/cột và 4 mẫu SQL có sẵn trong `docs/SQL_REPORT_CHEATSHEET.md`).*

```ts
// Đặt hàm này trong class SalesReportService
async demoTopMon(start: string, end: string) {
  const tuNgay = new Date(`${start}T00:00:00+07:00`);
  const denNgay = new Date(`${end}T23:59:59+07:00`);

  // [QUERY-DB]: Chạy trực tiếp câu SQL tổng hợp dưới PostgreSQL
  return this.db.$queryRaw<Array<{ ten_mon: string; so_luong: number; tong_tien: number }>>`
    SELECT
      sl."productName"                        AS ten_mon,
      SUM(sl."quantity")::float               AS so_luong,
      SUM(sl."quantity" * sl."unitPrice")::float AS tong_tien
    FROM "SaleLine" sl
    JOIN "Sale" s ON s."id" = sl."saleId"
    WHERE s."status" = 'COMPLETED'
      AND s."createdAt" >= ${tuNgay}
      AND s."createdAt" <= ${denNgay}
    GROUP BY sl."productName"
    ORDER BY tong_tien DESC
    LIMIT 5
  `;
}
```
> **3 quy tắc nhớ khi viết SQL ở Bước 1:**
> 1. Tên bảng/cột có chữ hoa bọc `"..."` (`"Sale"`, `"createdAt"`).
> 2. Ép kiểu `::float` hoặc `::int` cho `SUM` / `COUNT` để không bị lỗi `BigInt` khi trả JSON.
> 3. Lọc dòng trước khi gom dùng `WHERE`; lọc theo tổng sau khi gom (`SUM(...) > 1000000`) dùng `HAVING`.

---

### Bước 2: Mở API trong Controller (`backend/src/sales/sales.controller.ts`)
Chỉ cần thêm đúng **5 dòng** để nối URL với hàm ở Bước 1:

```ts
@Get('reports/demo-top-mon')
demoTopMon(@Query('start') start: string, @Query('end') end: string) {
  return this.reportService.demoTopMon(start, end);
}
```
👉 Lúc này gọi `GET /api/restaurant/reports/demo-top-mon?start=2026-01-01&end=2026-12-31` là Backend trả thẳng mảng JSON:
```json
[
  { "ten_mon": "Sườn nướng BBQ", "so_luong": 42, "tong_tien": 12600000 },
  { "ten_mon": "Ba chỉ bò Mỹ",   "so_luong": 35, "tong_tien": 8750000 }
]
```

---

### Bước 3: Sau khi có Data ở Frontend → Làm gì tiếp? (3 thao tác tủ!)

Khi Frontend nhận được mảng `rows` từ API, bạn **luôn làm đúng 3 việc đơn giản này**:

```tsx
// 1. Khai báo kiểu dữ liệu khớp y hệt tên cột AS trong SQL
type TopMonRow = { ten_mon: string; so_luong: number; tong_tien: number };

const [rows, setRows] = useState<TopMonRow[]>([]);
const [keyword, setKeyword] = useState('');

// 2. Gọi API khi đổi ngày bắt đầu / kết thúc
useEffect(() => {
  api<TopMonRow[]>(`reports/demo-top-mon?start=${start}&end=${end}`)
    .then(setRows);
}, [start, end]);

// 3. XỬ LÝ DATA TRÊN RAM (Tái sử dụng danh sách đã tải):
// (a) Lọc nhanh theo từ khóa không cần gọi lại SQL
const shown = rows.filter((r) =>
  r.ten_mon.toLowerCase().includes(keyword.trim().toLowerCase()),
);

// (b) Tính dòng TỔNG CỘNG bằng .reduce()
const tongSoLuong = shown.reduce((sum, r) => sum + Number(r.so_luong), 0);
const tongDoanhThu = shown.reduce((sum, r) => sum + Number(r.tong_tien), 0);
```

> 💡 **Nếu cô hỏi thêm:**
> - *"Tính phần trăm đóng góp của từng món?"* → `const pct = tongDoanhThu > 0 ? ((r.tong_tien / tongDoanhThu) * 100).toFixed(1) : '0';`
> - *"Lọc Top 5 / Top 10 / Tất cả?"* → `const sliced = top === 'all' ? shown : shown.slice(0, Number(top));`
> - *"Sắp xếp tăng/giảm?"* → `[...shown].sort((a, b) => b.tong_tien - a.tong_tien)`

---

### Bước 4: Đổ Data ra Giao diện (Trái Bảng – Phải Biểu đồ)

Đây là khung JSX ngắn gọn nhất (dùng đúng `recharts` có sẵn trong dự án), **Bên trái là Bảng (có `<tfoot>` Tổng cộng), Bên phải là Biểu đồ cột**:

```tsx
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const vnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} ₫`;

return (
  <div className="tw:grid tw:grid-cols-1 tw:gap-4 tw:xl:grid-cols-2">
    {/* BÊN TRÁI: BẢNG SỐ LIỆU + DÒNG TỔNG CỘNG */}
    <table className="tw:w-full tw:border-collapse tw:text-sm">
      <thead>
        <tr>
          <th>Tên món</th>
          <th className="tw:text-right">Số lượng</th>
          <th className="tw:text-right">Tổng tiền</th>
        </tr>
      </thead>
      <tbody>
        {shown.map((r) => (
          <tr key={r.ten_mon}>
            <td>{r.ten_mon}</td>
            <td className="tw:text-right">{r.so_luong}</td>
            <td className="tw:text-right">{vnd(r.tong_tien)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="tw:font-semibold">
          <td>Tổng cộng</td>
          <td className="tw:text-right">{tongSoLuong}</td>
          <td className="tw:text-right">{vnd(tongDoanhThu)}</td>
        </tr>
      </tfoot>
    </table>

    {/* BÊN PHẢI: BIỂU ĐỒ CỘT TƯƠNG ỨNG */}
    <div style={{ width: '100%', height: 320 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={shown}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="ten_mon" />
          <YAxis />
          <Tooltip formatter={(v) => vnd(Number(v || 0))} />
          <Bar dataKey="tong_tien" name="Doanh thu" fill="#171717" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  </div>
);
```

> ✨ **Mẹo đổi sang Biểu đồ khác trong 2 giây:**
> - Đổi thành **biểu đồ đường (Xu hướng theo tháng/quý)**: đổi `BarChart` → `LineChart`, `Bar` → `Line`.
> - Vẽ **nhiều cột (VD: Tổng thu & Tổng chi)**: thêm 2 thẻ `<Bar dataKey="tong_thu" ... />` và `<Bar dataKey="tong_chi" ... />` cùng trong 1 `<BarChart>`.

---

## 🗣️ PHẦN 3: BỘ CÂU HỎI TỰ HỎI QUA HỎI LẠI TRONG TEAM (LUYỆN 15 PHÚT TRƯỚC KHI LÊN THỚT)

1. **"Chỉ ra dòng code chạy câu truy vấn DB của chức năng X?"**
   - *Cách trả lời:* Mở `backend/src/<module>/*.service.ts`, bấm `Ctrl + F` tìm `// [QUERY-DB]` hoặc `this.db.` / `this.db.$queryRaw`, chỉ thẳng dòng đó và nói rõ nó đọc/ghi bảng nào.
2. **"Khi gõ tìm kiếm sản phẩm/hóa đơn, em gọi SQL mới hay tái sử dụng danh sách?"**
   - *Cách trả lời:* Em tải danh sách 1 lần lên RAM khi mở màn hình, mỗi lần gõ phím sẽ lọc trực tiếp trên mảng RAM (`useMemo` + `.filter()`, gắn tag `// [REUSE-LIST-SEARCH]`) để mượt và giảm tải DB. Tuy nhiên **không giữ cache xuyên phiên làm việc**: cứ thêm/sửa/xóa/thanh toán/ghi sổ là gọi API tải lại từ DB (`// [REALTIME-SYNC]`) để không bao giờ lệch tồn kho.
3. **"Cho xem khách hàng ở TP.HCM VÀ Hà Nội thì dùng phép gì?"**
   - *Cách trả lời:* Dùng **Phép Hợp (`OR` / `IN`)**, tuyệt đối không dùng `AND` vì 1 khách hàng chỉ có 1 tỉnh/thành, dùng `AND` sẽ ra 0 kết quả.
4. **"Thống kê có mấy cách làm? Em đang dùng cách nào?"**
   - *Cách trả lời:* Có 2 cách: (1) Lấy dữ liệu chi tiết lên tầng Service/BUS rồi dùng vòng lặp gom nhóm cộng dồn (linh hoạt, dễ tách nhiều ma trận cùng lúc như `sales-report.service.ts`), và (2) Chạy trực tiếp câu SQL `SUM / COUNT / GROUP BY` dưới DB (`$queryRaw` như ở `inventory.service.ts` và mẫu học tủ).
5. **"Tại sao nhập hàng xong tồn kho chưa tăng ngay lúc Lưu nháp?"**
   - *Cách trả lời:* Thiết kế 2 bước chuẩn kế toán kho: `DRAFT` (nháp để kiểm tra, cho phép sửa/xóa, cộng dồn dòng trùng) → bấm **Ghi sổ (`POSTED`)** mới sinh lô (`Lot`) và ghi sổ cái biến động (`Movement`) để tồn kho tăng real-time, chống sai lệch sổ sách.
6. **"Khi 2 bàn cùng đặt 1 món chỉ còn 1 phần thì xử lý sao?"**
   - *Cách trả lời:* Khi bàn 1 bấm **Xác nhận**, hệ thống dùng `pg_advisory_xact_lock` + giữ chỗ tồn (`reserved`) theo lô FEFO; bàn 2 hoặc khách đặt QR sẽ thấy số lượng còn lại giảm ngay (hoặc báo hết hàng trong giỏ kèm nút **"Chọn lại"** về đúng danh mục món).
