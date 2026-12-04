# Cẩm Nang Viết SQL Báo Cáo & Thống Kê

Tài liệu tra cứu nhanh cho team khi giảng viên yêu cầu **chỉ dòng code truy vấn DB** hoặc **viết lại câu SQL báo cáo thống kê** bằng `this.db.$queryRaw`.

---

## 1. Tra Cứu Nhanh: Cần Dữ Liệu Gì → Lấy Từ Bảng Nào?

> **Lưu ý PostgreSQL:** Tên bảng và tên cột có chữ hoa **bắt buộc bọc trong dấu ngoặc kép `"..."`**.

| Cần thống kê / tra cứu | Bảng trong DB | Các cột quan trọng hay dùng |
|---|---|---|
| **Hóa đơn / Đơn bán** | `"Sale"` | `"id"`, `"code"`, `"status"` (`COMPLETED`), `"createdAt"`, `"subtotalAmount"`, `"discountAmount"`, `"createdById"`, `"customerId"`, `"tableId"` |
| **Chi tiết món trong đơn** | `"SaleLine"` | `"saleId"`, `"productId"`, `"productName"`, `"quantity"`, `"unitPrice"` |
| **Thanh toán (Tiền mặt / CK)** | `"Payment"` | `"saleId"`, `"amount"`, `"method"` (`CASH`, `TRANSFER`), `"status"` (`PAID`), `"paidAt"` |
| **Món ăn / Sản phẩm** | `"Product"` | `"id"`, `"code"`, `"name"`, `"sellingPrice"`, `"status"`, `"categoryId"`, `"unitId"` |
| **Danh mục món** | `"Category"` | `"id"`, `"name"` |
| **Nhân viên** | `"Employee"` | `"id"`, `"name"`, `"accountId"` |
| **Khách hàng thành viên** | `"Customer"` | `"id"`, `"name"`, `"phone"`, `"status"` |
| **Bàn / Khu vực** | `"DiningTable"`, `"DiningArea"` | `"id"`, `"name"`, `"area"`, `"status"` |
| **Khuyến mãi / Voucher** | `"Promotion"` | `"id"`, `"code"`, `"name"`, `"discountType"`, `"discountValue"`, `"usedCount"` |
| **Nhập nguyên liệu (Chi phí)** | `"MaterialReceipt"`, `"MaterialReceiptLine"` | `"receivedAt"`, `"materialId"`, `"quantity"`, `"unitCost"` |
| **Xuất nguyên liệu / Hao hụt** | `"MaterialIssue"`, `"Waste"` | `"issuedAt"`, `"createdAt"`, `"reason"` |
| **Tồn kho / Lô thành phẩm** | `"ProductLot"`, `"StoreMovement"` | `"productId"`, `"code"`, `"expiryDate"`, `"movementType"`, `"quantity"` |
| **Bảng lương (Chi phí lương)** | `"PayrollSheet"`, `"PayrollLine"` | `"month"`, `"year"`, `"employeeId"`, `"netPay"` |

---

## 2. Khung Sườn Chuẩn Của Mọi Câu SQL Báo Cáo

Thuộc đúng thứ tự **6 dòng** này là viết được mọi câu thống kê:

```sql
SELECT    <cột_nhóm>, COUNT(*) AS so_luong, SUM(...) AS tong_tien
FROM      <bảng_chính>
JOIN      <bảng_liên_quan> ON <khóa_ngoại> = <khóa_chính>
WHERE     <điều_kiện_lọc_dòng>          -- lọc status, ngày tháng
GROUP BY  <cột_nhóm>                    -- bắt buộc có mọi cột thường ở SELECT
HAVING    <điều_kiện_lọc_sau_khi_gom>   -- lọc theo SUM / COUNT (nếu đề yêu cầu)
ORDER BY  <cột_sắp_xếp> DESC
LIMIT     <N>;                          -- lấy Top N (nếu đề yêu cầu)
```

---

## 3. 4 Mẫu Code Học Tủ Với `this.db.$queryRaw`

Khi cần viết trong NestJS Service (ví dụ `backend/src/sales/sales-report.service.ts`), chỉ cần bọc câu SQL vào `this.db.$queryRaw\`...\``:

### Mẫu 1: Top N món bán chạy nhất (`JOIN` + `SUM` + `LIMIT`)
```ts
async topMonBanChay(tuNgay: Date, denNgay: Date) {
  return this.db.$queryRaw`
    SELECT
      sl."productName" AS ten_mon,
      SUM(sl."quantity")::float AS tong_so_luong,
      SUM(sl."quantity" * sl."unitPrice")::float AS tong_tien
    FROM "SaleLine" sl
    JOIN "Sale" s ON s."id" = sl."saleId"
    WHERE s."status" = 'COMPLETED'
      AND s."createdAt" >= ${tuNgay}
      AND s."createdAt" <= ${denNgay}
    GROUP BY sl."productName"
    ORDER BY tong_so_luong DESC
    LIMIT 5
  `;
}
```

### Mẫu 2: Doanh thu & số đơn theo Ngày (hoặc Tháng)
```ts
async doanhThuTheoNgay(tuNgay: Date, denNgay: Date) {
  return this.db.$queryRaw`
    SELECT
      DATE("createdAt") AS ngay,           -- Theo tháng: EXTRACT(MONTH FROM "createdAt")::int
      COUNT(*)::int AS so_don,
      SUM("subtotalAmount" - "discountAmount")::float AS doanh_thu
    FROM "Sale"
    WHERE "status" = 'COMPLETED'
      AND "createdAt" >= ${tuNgay}
      AND "createdAt" <= ${denNgay}
    GROUP BY ngay
    ORDER BY ngay DESC
  `;
}
```

### Mẫu 3: Doanh thu theo Nhân viên (hoặc Khách hàng) có `HAVING`
```ts
async doanhThuTheoNhanVien(tuNgay: Date, denNgay: Date) {
  return this.db.$queryRaw`
    SELECT
      e."name" AS nhan_vien,               -- Đổi sang "Customer" c ON c."id" = s."customerId" nếu hỏi theo khách
      COUNT(s."id")::int AS so_don,
      SUM(s."subtotalAmount" - s."discountAmount")::float AS tong_ban
    FROM "Sale" s
    JOIN "Employee" e ON e."id" = s."createdById"
    WHERE s."status" = 'COMPLETED'
      AND s."createdAt" >= ${tuNgay}
      AND s."createdAt" <= ${denNgay}
    GROUP BY e."id", e."name"
    HAVING SUM(s."subtotalAmount" - s."discountAmount") > 1000000
    ORDER BY tong_ban DESC
  `;
}
```

### Mẫu 4: Thống kê theo Phương thức thanh toán (`CASH` vs `TRANSFER`)
```ts
async thongKeThanhToan(tuNgay: Date, denNgay: Date) {
  return this.db.$queryRaw`
    SELECT
      p."method" AS phuong_thuc,
      COUNT(*)::int AS so_giao_dich,
      SUM(p."amount")::float AS tong_tien
    FROM "Payment" p
    WHERE p."status" = 'PAID'
      AND p."paidAt" >= ${tuNgay}
      AND p."paidAt" <= ${denNgay}
    GROUP BY p."method"
  `;
}
```

---

## 4. 3 Quy Tắc Vàng Chống Lỗi Khi Viết Tay
1. **Dấu ngoặc kép `"..."`:** Luôn bọc tên bảng/cột có chữ hoa (`"Sale"`, `"createdAt"`).
2. **Ép kiểu `::int` / `::float`:** Dùng cho `COUNT(*)::int` và `SUM(...)::float` để PostgreSQL không trả về `BigInt` gây lỗi JSON.
3. **Phân biệt `WHERE` và `HAVING`:**
   - Lọc trước khi gom nhóm (ngày, trạng thái) → **`WHERE`**.
   - Lọc kết quả sau khi gom nhóm (`SUM(...) > ...`, `COUNT(*) >= ...`) → **`HAVING`**.
4. **Truyền biến an toàn:** Dùng `${tuNgay}`, `${denNgay}` trong template string của `$queryRaw` → Prisma tự chuyển thành tham số `$1, $2` (chống SQL Injection).
