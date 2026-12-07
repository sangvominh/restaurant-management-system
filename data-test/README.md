# Bộ dữ liệu demo BBQ (`data-test`)

Tất cả lệnh chạy từ **thư mục gốc repo**, khi Docker Compose (`db` — PostgreSQL `restaurant_mrp`, user `restaurant`) đang chạy và đã áp dụng migration.

## 1. Lệnh nhanh (Khuyên dùng)

### Xóa sạch và nạp lại toàn bộ dữ liệu demo chuẩn (1 lệnh duy nhất)
```powershell
node data-test/seed.mjs --reset
```
Lệnh tự động:
1. Xóa sạch dữ liệu cũ (`TRUNCATE`, giữ nguyên bảng & `_prisma_migrations`).
2. Tạo lại tài khoản `admin` từ `backend/.env` (nếu backend đã build).
3. Nạp bộ nền BBQ (`00`..`06`: phân quyền, nhân sự, bàn, kho, bếp, công thức, đơn mở, tồn cửa hàng).
4. Nạp đủ 3 gói mở rộng cho **Web Bán Hàng & Báo cáo 2024–2026** (`sales-history`, `sales-web`, `realism`).

> Sau khi chạy xong, vào **Báo cáo bán hàng** và bấm **Cập nhật báo cáo** để làm mới số liệu.

### Nạp bổ sung vào DB đang có (không xóa dữ liệu cũ)
Thêm `--dry-run` vào bất kỳ lệnh nào bên dưới để chạy thử và tự `ROLLBACK` trước khi nạp thật:

```powershell
# Nạp toàn bộ gói mở rộng cho Web Bán Hàng & Báo cáo 12 quý (2024–2026)
node data-test/seed.mjs --all --dry-run
node data-test/seed.mjs --all

# Hoặc chạy lẻ từng gói:
node data-test/seed.mjs --base --dry-run           # Bộ nền BBQ (00..06)
node data-test/seed.mjs --sales-history --dry-run  # Lịch sử hóa đơn 2024–2026
node data-test/seed.mjs --sales-web --dry-run      # 36 KH, 14 KM/voucher, 20 đơn khách, đơn 30 ngày
node data-test/seed.mjs --realism --dry-run        # Cân đối Thu–Chi–Lợi nhuận đủ 12 quý (2024–2026)
node data-test/seed.mjs --orders --dry-run         # Thêm 8 đơn khách mẫu (add-demo.sql)
```

---

## 2. Cấu trúc thư mục `data-test/`

| File | Vai trò |
| --- | --- |
| `seed.mjs` | **CLI chính** — gom toàn bộ luồng reset / nạp nền / nạp mở rộng / dry-run |
| `00-config.sql` | Quy mô mẫu và lịch sử ca trưa/tối |
| `01-danh-muc.sql` | Quyền, vai trò, nhân sự, bàn, NCC, nguyên liệu, món & giá |
| `02-cong-thuc.sql` | Định mức và phiên bản công thức (BOM) |
| `03-kich-ban-ban-hang.sql` | Giỏ lịch sử, mẻ bếp hôm nay và các đơn POS đang mở |
| `04-kho-va-bep.sql` | Phiếu nhập kho, lô, lệnh chế biến, nghiệm thu, chuyển quầy |
| `05-don-hang-va-thanh-toan.sql` | Khách thành viên, khuyến mãi, hóa đơn, thanh toán, đơn khách |
| `06-luong-va-kiem-tra.sql` | Bảng lương gần đây và bộ kiểm tra cân đối dữ liệu |
| `add-sales-history.sql` | Lịch sử hóa đơn `HD-BBQ-LS01-*` (2024–2026), không trừ kho |
| `add-sales-web-demo.sql` | Đợt `WB01`: 36 KH, 14 KM/voucher, 20 đơn khách, đơn 30 ngày |
| `add-sales-realism.sql` | Đợt `RL01`: Lương, phiếu nhập NVL/TP & đơn tiệc nhóm đủ 12 quý (2024–2026) |
| `add-demo.sql` | Đợt `DM-EX01`: 8 đơn khách mẫu bổ sung vào hàng chờ POS |
| `assemble.mjs` | Ghép `00`..`06` ra 1 file SQL UTF-8 cho pgAdmin |
| `QUY-TAC-BO-SUNG-DU-LIEU.md` | Quy tắc chuẩn khi tạo thêm dữ liệu bổ sung |

---

## 3. Tài khoản demo

- **System Admin**: theo `INITIAL_ADMIN_USERNAME` / `INITIAL_ADMIN_PASSWORD` trong `backend/.env`.
- **Tài khoản demo BBQ** (mật khẩu chung: `BbqDemo2026!`):
  - `demo.bbq.admin` (Admin), `demo.bbq.quanly` (Quản lý nhà hàng), `demo.bbq.thungan` (Thu ngân), `demo.bbq.phucvu1` / `phucvu2` (Phục vụ)
  - `demo.bbq.kho` (Quản lý kho), `demo.bbq.nvkho` (NV kho), `demo.bbq.beptruong` (Trưởng bếp), `demo.bbq.bep1` / `bep2` (NV chế biến)

## 4. Xuất 1 file SQL cho pgAdmin (nếu không dùng Docker CLI)
```powershell
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
node data-test/assemble.mjs --rollback | Set-Content -Encoding utf8 data-test.combined.sql
```
Bỏ `--rollback` khi muốn tạo bản lưu thật.
