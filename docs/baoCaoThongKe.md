# CẨM NANG CODE THỐNG KÊ NHANH (3 KHỐI LIỀN MẠCH — KHÔNG CẦN SQL)

Mọi bài thống kê bán hàng đều chỉ gồm **3 khối code dính liền nhau**. Đổi đề chỉ cần thay đúng các vị trí đánh dấu `[CHỖ THAY]`.

---

## KHỐI 1: Lấy danh sách hóa đơn
Luôn luôn lấy hóa đơn ra để làm
```ts
const sales = await this.db.sale.findMany({
  where: {
    status: 'COMPLETED',
    createdAt: { gte: tuNgay, lte: denNgay },
    // [CHỖ THAY 0]
  },
  include: { createdBy: true, customer: true, lines: true, payment: true },
});
```

**Giải thích:**
- `status: 'COMPLETED'` và `createdAt`: chỉ lấy các hóa đơn đã thu tiền trong khoảng `tuNgay` → `denNgay`.
- `include: { ...: true }`: tương đương `JOIN` trong SQL, bật lấy kèm bảng liên quan để chấm được `.name`, `.lines`, `.method` (không ghi thì bị `undefined` gây lỗi).

**Bảng `[CHỖ THAY 0]` — Gắn thêm vào `where` khi đề yêu cầu lọc trước:**
| Đề cô yêu cầu thêm... | Thêm dòng này vào `where: { ... }` |
| :--- | :--- |
| Chỉ tính Tiền mặt / Chuyển khoản | `payment: { method: 'CASH' }` *(hoặc `'TRANSFER'`)* |
| Khách ở TP.HCM **hoặc** Hà Nội (`OR`) | `customer: { city: { in: ['TP.HCM', 'Hà Nội'] } }` |
| Chỉ đơn có dùng Voucher / KM | `voucherCode: { not: null }` |
| Chỉ đơn Tại bàn / Mang đi | `tableId: { not: null }` *(Mang đi: `tableId: null`)* |
| Chỉ tính của 1 nhân viên theo tên | `createdBy: { name: { contains: 'An' } }` |

**Ví dụ Khối 1 — Đề:** *"Lấy các hóa đơn đã thanh toán từ ngày A → B của khách hàng ở **TP.HCM hoặc Hà Nội**."*
```ts
const sales = await this.db.sale.findMany({
  where: {
    status: 'COMPLETED',
    createdAt: { gte: tuNgay, lte: denNgay },
    customer: { city: { in: ['TP.HCM', 'Hà Nội'] } },
  },
  include: { createdBy: true, customer: true, lines: true, payment: true },
});
```

---

## KHỐI 2: Duyệt & Gom nhóm cộng dồn vào `Map`
Tùy vào đề, tự xác định thuộc kiểu nào
### Kiểu A — Gom theo Hóa đơn *(Nhân viên, Khách hàng, Tháng, Quý, Thanh toán)*
```ts
const map = new Map<string, number>();

for (const s of sales) {
  const key = s.createdBy.name;                                       // [CHỖ THAY 1]
  const giaTri = Number(s.subtotalAmount) - Number(s.discountAmount); // [CHỖ THAY 2]
  map.set(key, (map.get(key) || 0) + giaTri);
}
```

### Kiểu B — Gom theo Món ăn *(Sản phẩm)*
```ts
const map = new Map<string, number>();

for (const s of sales) {
  for (const l of s.lines) {
    const key = l.productName;                                        // [CHỖ THAY 1]
    const giaTri = Number(l.quantity) * Number(l.unitPrice);          // [CHỖ THAY 2]
    map.set(key, (map.get(key) || 0) + giaTri);
  }
}
```

**Giải thích:**
- `map`: giỏ chứa kết quả dạng `[Tên nhóm] -> [Con số cộng dồn]`.
- `for (const s of sales)`: đi qua từng hóa đơn `s` (Kiểu B lồng thêm `for (const l of s.lines)` để đi qua từng món `l` trong đơn).
- `map.set(key, (map.get(key) || 0) + giaTri)`: lấy giá trị cũ trong ngăn `key` (chưa có thì lấy `0`), cộng thêm `giaTri`, rồi lưu lại.

**Bảng `[CHỖ THAY 1]` — Gom theo CÁI GÌ (`const key = ...`):**
| Thống kê theo... | Viết `const key = ...` |
| :--- | :--- |
| Nhân viên | `s.createdBy.name` |
| Khách hàng | `s.customer?.name \|\| 'Khách lẻ'` |
| Tỉnh/TP khách | `s.customer?.city \|\| 'Khác'` |
| Phương thức thanh toán | `s.payment?.method \|\| 'Khác'` |
| Tháng (1..12) | `'Tháng ' + (s.createdAt.getMonth() + 1)` |
| Quý (1..4) | `'Quý ' + (Math.floor(s.createdAt.getMonth() / 3) + 1)` |
| Sản phẩm *(dùng Kiểu B)* | `l.productName` |

**Bảng `[CHỖ THAY 2]` — Cộng dồn CON SỐ NÀO (`const giaTri = ...`):**
| Đề cô hỏi tính... | Dùng kiểu | Viết `const giaTri = ...` |
| :--- | :---: | :--- |
| **Tổng tiền thực thu** *(mặc định)* | Kiểu A | `Number(s.subtotalAmount) - Number(s.discountAmount)` |
| **Tổng tiền trước giảm** | Kiểu A | `Number(s.subtotalAmount)` |
| **Tổng tiền giảm giá / Voucher** | Kiểu A | `Number(s.discountAmount)` |
| **Đếm số lượng hóa đơn** | Kiểu A | `1` *(mỗi hóa đơn cộng thêm 1)* |
| **Tổng tiền bán của món** *(mặc định)* | Kiểu B | `Number(l.quantity) * Number(l.unitPrice)` |
| **Tổng số lượng bán ra của món** | Kiểu B | `Number(l.quantity)` |

**Ví dụ Khối 1 + Khối 2 — Đề:** *"Từ ngày A → B, tính **tổng tiền thực thu theo từng khách hàng** ở **TP.HCM hoặc Hà Nội**."*
```ts
const sales = await this.db.sale.findMany({
  where: {
    status: 'COMPLETED',
    createdAt: { gte: tuNgay, lte: denNgay },
    customer: { city: { in: ['TP.HCM', 'Hà Nội'] } },
  },
  include: { createdBy: true, customer: true, lines: true, payment: true },
});

const map = new Map<string, number>();

for (const s of sales) {
  const key = s.customer?.name || 'Khách lẻ';
  const giaTri = Number(s.subtotalAmount) - Number(s.discountAmount);
  map.set(key, (map.get(key) || 0) + giaTri);
}
```

---

## KHỐI 3: Xuất bảng kết quả, Lọc / Sắp xếp / Top & Tính Tổng cộng

```ts
const rows = Array.from(map.entries())
  .map(([ten, giaTri]) => ({ ten, giaTri }))
  .filter((x) => x.giaTri > 1_000_000)         // [CHỖ THAY 3 - Tùy chọn]
  .sort((a, b) => b.giaTri - a.giaTri)         // [CHỖ THAY 4]
  .slice(0, 5);                                // [CHỖ THAY 5 - Tùy chọn]

const tongCong = rows.reduce((sum, r) => sum + r.giaTri, 0);

return { rows, tongCong };
```

**Giải thích:**
- `Array.from(map.entries()).map(...)`: chuyển `Map` thành mảng object `{ ten, giaTri }` để sắp xếp và trả JSON.
- `rows.reduce(...)`: cộng dồn cột `giaTri` của tất cả các dòng thành dòng `tongCong`.

**Bảng `[CHỖ THAY 3, 4, 5]` — Xử lý danh sách kết quả:**
| Vị trí | Đề yêu cầu... | Viết trong code |
| :--- | :--- | :--- |
| **`[CHỖ THAY 3]`** | Lọc tổng `> 1 triệu` / `>= 500k` | `.filter((x) => x.giaTri > 1_000_000)` *(không lọc thì xóa dòng này)* |
| **`[CHỖ THAY 4]`** | Xếp **Cao → Thấp** (bán chạy nhất) | `.sort((a, b) => b.giaTri - a.giaTri)` |
| **`[CHỖ THAY 4]`** | Xếp **Thấp → Cao** (bán ít nhất) | `.sort((a, b) => a.giaTri - b.giaTri)` |
| **`[CHỖ THAY 4]`** | Xếp theo **Tên A → Z** | `.sort((a, b) => a.ten.localeCompare(b.ten, 'vi'))` |
| **`[CHỖ THAY 5]`** | Lấy **Top 5** / **Top 10** | `.slice(0, 5)` hoặc `.slice(0, 10)` *(lấy hết thì xóa dòng này)* |

**Ví dụ hoàn chỉnh (Khối 1 + Khối 2 + Khối 3) — Đề:** *"Thống kê **Top 5 khách hàng** ở **TP.HCM hoặc Hà Nội** có tổng chi tiêu **> 1.000.000 ₫** từ ngày A → B, sắp xếp **giảm dần**, kèm dòng **Tổng cộng**."*
```ts
async thongKeDemo(start: string, end: string) {
  const tuNgay = new Date(`${start}T00:00:00+07:00`);
  const denNgay = new Date(`${end}T23:59:59+07:00`);

  const sales = await this.db.sale.findMany({
    where: {
      status: 'COMPLETED',
      createdAt: { gte: tuNgay, lte: denNgay },
      customer: { city: { in: ['TP.HCM', 'Hà Nội'] } },
    },
    include: { createdBy: true, customer: true, lines: true, payment: true },
  });

  const map = new Map<string, number>();

  for (const s of sales) {
    const key = s.customer?.name || 'Khách lẻ';
    const giaTri = Number(s.subtotalAmount) - Number(s.discountAmount);
    map.set(key, (map.get(key) || 0) + giaTri);
  }

  const rows = Array.from(map.entries())
    .map(([ten, giaTri]) => ({ ten, giaTri }))
    .filter((x) => x.giaTri > 1_000_000)
    .sort((a, b) => b.giaTri - a.giaTri)
    .slice(0, 5);

  const tongCong = rows.reduce((sum, r) => sum + r.giaTri, 0);

  return { rows, tongCong };
}
```

---

Nếu cô hỏi làm sao gắn vào chương trình để vào được dùng được, vì code ở trên chỉ là 1 hàm thôi mà một hàm thì kh tự chạy nó chỉ chạy khi được gọi, thì controller này sẽ là cái cửa để gọi nó ra
## GẮN RA API TRONG CONTROLLER (`sales.controller.ts`)

```ts
@Get('reports/demo')
thongKeDemo(@Query('start') start: string, @Query('end') end: string) {
  return this.reportService.thongKeDemo(start, end);
}
```

## nếu cô hỏi sao code nhìn phức tạp và kh giống cái đang viết thì sao ?

1. **Bản chất là GIỐNG HỆT NHAU:**
   > *"Dạ bản chất 2 chỗ y hệt nhau ạ — đều dùng `this.db.sale.findMany(...)` lấy các hóa đơn `COMPLETED` lên, rồi dùng `Map` với vòng lặp `for` để gom nhóm cộng dồn và tính tổng."*

2. **Tại sao code chính trong `sales-report.service.ts` nhìn dài và phức tạp hơn?**
   > *"Vì hàm `getSalesReport` chính trong hệ thống phải tính **gộp cùng lúc 4 báo cáo** (Thu – Chi – Lợi nhuận nối 4 nguồn dữ liệu: Hóa đơn, Nhập NVL, Nhập thành phẩm, Bảng lương; kèm 3 ma trận Sản phẩm, Nhân viên, Khách hàng), đồng thời phải tự chia cột linh hoạt theo ngày / tuần / tháng / 4 quý / 3 năm và phân bổ tiền giảm giá hóa đơn về từng món cho khớp số liệu."*

3. **Tại sao hàm em vừa viết gọn hơn?**
   > *"Còn hàm em vừa viết chỉ giải quyết **đúng 1 bài toán cụ thể cô vừa yêu cầu**, nên em tách riêng đúng 3 bước cốt lõi (Lọc → Gom `Map` → Sắp xếp & Tổng cộng) cho gọn, rõ ràng và dễ kiểm tra."*


ĐỌC ĐẾN ĐÂY, CHÚNG NHÓM MÌNH ĐẠT ĐƯỢC KẾT QUẢ TỐT