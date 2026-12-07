-- Bổ sung dữ liệu Thu - Chi - Lợi nhuận tự nhiên, đủ 4 quý các năm 2024, 2025, 2026.
-- Đợt: RL01. Chạy bằng: node data-test/add-demo.mjs --realism [--dry-run]
-- Giữ nguyên dữ liệu và tài khoản hiện có; chạy lại sẽ bỏ qua mã đã tồn tại.
-- Không ghi biến động kho (MaterialMovement / ProductMovement / ProductLotMovement)
-- để không làm lệch tồn kho hiện tại.
BEGIN;
SELECT pg_advisory_xact_lock(8112031);
SET LOCAL TIME ZONE 'Asia/Ho_Chi_Minh';

DO $$
BEGIN
  IF current_database() <> 'restaurant_mrp' OR current_user <> 'restaurant' THEN
    RAISE EXCEPTION 'Hãy chạy trên database demo restaurant_mrp với user restaurant.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "Employee" WHERE status = 'ACTIVE') THEN
    RAISE EXCEPTION 'Cần ít nhất một nhân viên đang hoạt động.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "DiningTable" WHERE status = 'ACTIVE') THEN
    RAISE EXCEPTION 'Cần ít nhất một bàn đang hoạt động.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "Supplier" WHERE status = 'ACTIVE') THEN
    RAISE EXCEPTION 'Cần ít nhất một nhà cung cấp đang hoạt động.';
  END IF;
END $$;

-- =====================================================================
-- 1. BẢNG LƯƠNG CÁC THÁNG CÒN THIẾU (01/2024 -> 11/2026)
--    Tháng đã có PayrollSheet (vd: 07-11/2026) sẽ tự động giữ nguyên.
-- =====================================================================
CREATE TEMP TABLE rl01_months ON COMMIT DROP AS
SELECT extract(year FROM m)::int AS year,
       extract(month FROM m)::int AS month,
       m::date AS first_day,
       (m + INTERVAL '1 month' - INTERVAL '1 day')::date AS last_day,
       CASE extract(year FROM m)::int
         WHEN 2024 THEN 15
         WHEN 2025 THEN 20
         ELSE 26
       END AS headcount_cap,
       CASE extract(year FROM m)::int
         WHEN 2024 THEN 0.88::numeric
         WHEN 2025 THEN 0.94::numeric
         ELSE 1.00::numeric
       END AS salary_factor
FROM generate_series(date '2024-01-01', date_trunc('month', current_date - 1)::date, interval '1 month') AS g(m)
WHERE m < date_trunc('month', current_date);

CREATE TEMP TABLE rl01_inserted_payrolls ON COMMIT DROP AS
WITH creator AS (
  SELECT e.id FROM "Employee" e
  LEFT JOIN "Account" a ON a.id = e."accountId"
  WHERE e.status = 'ACTIVE'
  ORDER BY CASE WHEN a.username = 'demo.bbq.admin' THEN 0 ELSE 1 END, e.code
  LIMIT 1
), inserted AS (
  INSERT INTO "PayrollSheet" (id, code, month, year, status, note, "createdAt", "finalizedAt", "createdById")
  SELECT gen_random_uuid(),
         'RL-LUONG-' || m.year || '-' || lpad(m.month::text, 2, '0'),
         m.month, m.year, 'FINALIZED',
         'Bảng lương lịch sử đợt RL01 tháng ' || lpad(m.month::text, 2, '0') || '/' || m.year || '.',
         (m.first_day + INTERVAL '15 days') AT TIME ZONE 'Asia/Ho_Chi_Minh',
         (m.last_day + TIME '18:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
         c.id
  FROM rl01_months m CROSS JOIN creator c
  ON CONFLICT (year, month) DO NOTHING
  RETURNING id, year, month
)
SELECT * FROM inserted;

CREATE TEMP TABLE rl01_inserted_payroll_lines ON COMMIT DROP AS
WITH staff AS (
  SELECT e.id, row_number() OVER (ORDER BY e.code)::int AS seq,
         coalesce(r.name, '') AS role_name
  FROM "Employee" e
  LEFT JOIN "Account" a ON a.id = e."accountId"
  LEFT JOIN "Role" r ON r.id = a."roleId"
  WHERE e.status = 'ACTIVE'
), calc AS (
  SELECT p.id AS sheet_id, s.id AS employee_id,
         22 + ((s.seq + p.month * 3 + p.year) % 9) / 2.0 AS work_days,
         round((CASE
           WHEN s.role_name LIKE '%Quản lý%' THEN 12500000
           WHEN s.role_name LIKE '%Trưởng bếp%' THEN 14500000
           WHEN s.role_name LIKE '%chế biến%' THEN 9600000
           WHEN s.role_name LIKE '%Thu ngân%' THEN 8500000
           WHEN s.role_name LIKE '%Admin%' THEN 11200000
           ELSE 7500000
         END * m.salary_factor)::numeric, -4) AS base_salary,
         ((s.seq + p.month) % 4) * 250000::numeric AS allowance,
         CASE WHEN (s.seq + p.month) % 3 = 0 THEN (300000 + (s.seq % 4) * 150000)::numeric ELSE 0 END AS bonus,
         CASE WHEN (s.seq + p.month) % 11 = 0 THEN 150000::numeric ELSE 0 END AS deduction
  FROM rl01_inserted_payrolls p
  JOIN rl01_months m ON m.year = p.year AND m.month = p.month
  JOIN staff s ON s.seq <= m.headcount_cap
), inserted AS (
  INSERT INTO "PayrollLine" (
    id, "sheetId", "employeeId", "workDays", "baseSalary",
    allowance, "salesBonus", deduction, "netSalary", note
  )
  SELECT gen_random_uuid(), sheet_id, employee_id, work_days, base_salary,
         allowance, bonus, deduction,
         round(base_salary * work_days / 26.0 + allowance + bonus - deduction, 2),
         CASE WHEN deduction > 0 THEN 'Khấu trừ đi trễ / nghỉ phép' ELSE '' END
  FROM calc
  ON CONFLICT ("sheetId", "employeeId") DO NOTHING
  RETURNING id, "netSalary"
)
SELECT * FROM inserted;

-- =====================================================================
-- 2. PHIẾU NHẬP NGUYÊN VẬT LIỆU LỊCH SỬ (01/2024 -> 11/2026)
--    Mỗi tháng 4 phiếu nhập (ngày 4, 11, 18, 25), tăng dần theo năm & mùa vụ.
-- =====================================================================
CREATE TEMP TABLE rl01_mat_catalog ON COMMIT DROP AS
SELECT m.id, m.code, v.unit_price, v.base_qty, v.supplier_code
FROM (VALUES
  ('UC-BO',    265000::numeric, 18::numeric, 'THIT-BO'),
  ('SUON-HEO', 155000,          22,          'THIT-HEO'),
  ('VAI-HEO',  125000,          16,          'THIT-HEO'),
  ('GA-TAY',   165000,          12,          'GIA-CAM'),
  ('XUC-XICH',  19000,          90,          'THIT-HEO'),
  ('KHOAI-TAY', 28000,          30,          'RAU-CU'),
  ('BAP-CAI',   22000,          25,          'RAU-CU'),
  ('SOT-BBQ',   95000,          12,          'GIA-VI')
) AS v(code, unit_price, base_qty, supplier_code)
JOIN "Material" m ON m.code = 'DM-NVL-' || v.code AND m.status = 'ACTIVE';

CREATE TEMP TABLE rl01_mat_receipts_plan ON COMMIT DROP AS
WITH all_months AS (
  SELECT year, month, first_day FROM rl01_months
  UNION ALL
  SELECT extract(year FROM current_date)::int, extract(month FROM current_date)::int, date_trunc('month', current_date)::date
), slots AS (
  SELECT m.year, m.month,
         (m.first_day + (w.day_num - 1) * INTERVAL '1 day')::date AS rdate,
         w.seq,
         'PN-NVL-RL01-' || m.year || lpad(m.month::text, 2, '0') || '-' || lpad(w.seq::text, 2, '0') AS code,
         -- Hệ số quy mô theo năm & mùa vụ (Q1 thấp hơn, Q3-Q4 cao hơn)
         (CASE m.year WHEN 2024 THEN 0.78 WHEN 2025 THEN 0.92 ELSE 1.06 END)
         * (CASE WHEN m.month IN (1, 2, 3) THEN 0.90
                 WHEN m.month IN (4, 5, 6) THEN 0.98
                 WHEN m.month IN (7, 8, 9) THEN 1.06
                 ELSE 1.12 END)
         -- Giảm nhẹ ở Q4/2026 vì đã có sẵn 53tr phiếu nhập NVL gốc
         * (CASE WHEN m.year = 2026 AND m.month >= 10 THEN 0.72 ELSE 1.00 END)
         * (0.92 + (get_byte(decode(md5('mat:' || m.year || ':' || m.month || ':' || w.seq), 'hex'), 0) % 17) / 100.0) AS scale
  FROM all_months m
  CROSS JOIN (VALUES (1, 4), (2, 11), (3, 18), (4, 25)) AS w(seq, day_num)
  WHERE (m.first_day + (w.day_num - 1) * INTERVAL '1 day')::date <= current_date
), creator AS (
  SELECT e.id FROM "Employee" e
  LEFT JOIN "Account" a ON a.id = e."accountId"
  WHERE e.status = 'ACTIVE'
  ORDER BY CASE WHEN a.username = 'demo.bbq.kho' THEN 0 ELSE 1 END, e.code
  LIMIT 1
), sup AS (
  SELECT id FROM "Supplier" WHERE status = 'ACTIVE' ORDER BY code LIMIT 1
)
SELECT gen_random_uuid() AS id, s.code, s.rdate, s.scale,
       coalesce((SELECT id FROM "Supplier" WHERE code = 'DM-NCC-THIT-BO' LIMIT 1), sup.id) AS supplier_id,
       c.id AS created_by_id
FROM slots s CROSS JOIN creator c CROSS JOIN sup;

CREATE TEMP TABLE rl01_inserted_mat_receipts ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "MaterialReceipt" (id, code, "receivedAt", status, note, "supplierId", "createdById")
  SELECT id, code, (rdate + TIME '08:30') AT TIME ZONE 'Asia/Ho_Chi_Minh',
         'POSTED', 'Nhập nguyên liệu định kỳ lịch sử đợt RL01.', supplier_id, created_by_id
  FROM rl01_mat_receipts_plan
  ON CONFLICT (code) DO NOTHING
  RETURNING id, code
)
SELECT * FROM inserted;

CREATE TEMP TABLE rl01_inserted_mat_lots ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "MaterialLot" (id, code, "materialId", "expiryDate")
  SELECT gen_random_uuid(),
         'LO-RL01-' || right(r.code, 9) || '-' || replace(c.code, 'DM-NVL-', ''),
         c.id, (p.rdate + INTERVAL '10 days')::date
  FROM rl01_inserted_mat_receipts r
  JOIN rl01_mat_receipts_plan p ON p.id = r.id
  CROSS JOIN rl01_mat_catalog c
  ON CONFLICT ("materialId", code) DO NOTHING
  RETURNING id, code, "materialId"
)
SELECT * FROM inserted;

CREATE TEMP TABLE rl01_inserted_mat_lines ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "MaterialReceiptLine" (id, "receiptId", "lotId", quantity, "unitPrice")
  SELECT gen_random_uuid(), r.id, l.id,
         round((c.base_qty * p.scale)::numeric, 1),
         c.unit_price
  FROM rl01_inserted_mat_receipts r
  JOIN rl01_mat_receipts_plan p ON p.id = r.id
  CROSS JOIN rl01_mat_catalog c
  JOIN rl01_inserted_mat_lots l
    ON l.code = 'LO-RL01-' || right(r.code, 9) || '-' || replace(c.code, 'DM-NVL-', '')
  RETURNING id, quantity, "unitPrice"
)
SELECT * FROM inserted;

-- =====================================================================
-- 3. PHIẾU NHẬP THÀNH PHẨM MUA NGOÀI LỊCH SỬ (01/2024 -> 11/2026)
--    Mỗi tháng 2 phiếu nhập đồ uống & bánh đóng gói (ngày 6 và 20).
-- =====================================================================
CREATE TEMP TABLE rl01_prod_catalog ON COMMIT DROP AS
SELECT p.id, p.code, v.cost_price, v.base_qty
FROM (VALUES
  ('COCA',       11000::numeric, 120::numeric),
  ('COCA-ZERO',  11500,           90),
  ('NUOC-SUOI',   6000,          140),
  ('TRA-O-LONG', 12000,          100),
  ('SODA-CHANH', 15000,           90),
  ('TRA-DAO',    14000,           95),
  ('MOUSSE',     36000,           40),
  ('KHOAI-GION', 19000,           65)
) AS v(code, cost_price, base_qty)
JOIN "Product" p ON p.code = 'DM-TP-' || v.code AND p.status = 'ACTIVE';

CREATE TEMP TABLE rl01_prod_receipts_plan ON COMMIT DROP AS
WITH all_months AS (
  SELECT year, month, first_day FROM rl01_months
  UNION ALL
  SELECT extract(year FROM current_date)::int, extract(month FROM current_date)::int, date_trunc('month', current_date)::date
), slots AS (
  SELECT m.year, m.month,
         (m.first_day + (w.day_num - 1) * INTERVAL '1 day')::date AS rdate,
         w.seq,
         'PN-TP-RL01-' || m.year || lpad(m.month::text, 2, '0') || '-' || lpad(w.seq::text, 2, '0') AS code,
         (CASE m.year WHEN 2024 THEN 0.76 WHEN 2025 THEN 0.90 ELSE 1.05 END)
         * (CASE WHEN m.month IN (1, 2, 3) THEN 0.90
                 WHEN m.month IN (4, 5, 6) THEN 1.00
                 WHEN m.month IN (7, 8, 9) THEN 1.08
                 ELSE 1.12 END)
         * (0.90 + (get_byte(decode(md5('prod:' || m.year || ':' || m.month || ':' || w.seq), 'hex'), 0) % 21) / 100.0) AS scale
  FROM all_months m
  CROSS JOIN (VALUES (1, 6), (2, 20)) AS w(seq, day_num)
  WHERE (m.first_day + (w.day_num - 1) * INTERVAL '1 day')::date <= current_date
), creator AS (
  SELECT e.id FROM "Employee" e
  LEFT JOIN "Account" a ON a.id = e."accountId"
  WHERE e.status = 'ACTIVE'
  ORDER BY CASE WHEN a.username = 'demo.bbq.kho' THEN 0 ELSE 1 END, e.code
  LIMIT 1
), sup AS (
  SELECT id FROM "Supplier" WHERE status = 'ACTIVE' ORDER BY code LIMIT 1
)
SELECT gen_random_uuid() AS id, s.code, s.rdate, s.scale,
       coalesce((SELECT id FROM "Supplier" WHERE code = 'DM-NCC-DO-UONG' LIMIT 1), sup.id) AS supplier_id,
       c.id AS created_by_id
FROM slots s CROSS JOIN creator c CROSS JOIN sup;

CREATE TEMP TABLE rl01_inserted_prod_receipts ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "ProductReceipt" (id, code, "receivedAt", status, note, "supplierId", "createdById", "postedById", "postedAt")
  SELECT id, code, (rdate + TIME '09:15') AT TIME ZONE 'Asia/Ho_Chi_Minh',
         'POSTED', 'Nhập đồ uống và thành phẩm đóng gói lịch sử đợt RL01.',
         supplier_id, created_by_id, created_by_id,
         (rdate + TIME '09:30') AT TIME ZONE 'Asia/Ho_Chi_Minh'
  FROM rl01_prod_receipts_plan
  ON CONFLICT (code) DO NOTHING
  RETURNING id, code
)
SELECT * FROM inserted;

CREATE TEMP TABLE rl01_inserted_prod_lines ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "ProductReceiptLine" (id, "receiptId", "productId", "lotCode", "manufacturedAt", "expiryDate", quantity, "unitPrice")
  SELECT gen_random_uuid(), r.id, c.id,
         'LTP-RL01-' || right(r.code, 9) || '-' || replace(c.code, 'DM-TP-', ''),
         p.rdate - INTERVAL '15 days',
         p.rdate + INTERVAL '180 days',
         greatest(10, round((c.base_qty * p.scale)::numeric, 0)),
         c.cost_price
  FROM rl01_inserted_prod_receipts r
  JOIN rl01_prod_receipts_plan p ON p.id = r.id
  CROSS JOIN rl01_prod_catalog c
  ON CONFLICT ("receiptId", "productId", "lotCode") DO NOTHING
  RETURNING id, quantity, "unitPrice"
)
SELECT * FROM inserted;

-- =====================================================================
-- 4. BỔ SUNG HÓA ĐƠN TIỆC NHÓM & CUỐI TUẦN (2024 - 2026)
--    Nâng doanh thu thực tế để biên lợi nhuận cả 12 quý đạt ~14% - 24% tự nhiên.
-- =====================================================================
CREATE TEMP TABLE rl01_menu ON COMMIT DROP AS
SELECT p.id, p.code, p.name, p."sellingPrice" AS price, v.kind, u.symbol
FROM (VALUES
  ('BRISKET', 'main'), ('SUON-HEO', 'main'), ('HEO-XE', 'main'),
  ('GA-TAY', 'main'), ('XUC-XICH', 'main'),
  ('DAU-HAM', 'side'), ('COLESLAW', 'side'), ('SALAD-KHOAI', 'side'),
  ('DUA-CHUA', 'side'), ('BANH-BAP', 'side'), ('KHOAI-GION', 'side'), ('HAT-RANG', 'side'),
  ('COCA', 'drink'), ('COCA-ZERO', 'drink'), ('NUOC-SUOI', 'drink'),
  ('TRA-O-LONG', 'drink'), ('SODA-CHANH', 'drink'), ('SODA-GUNG', 'drink'),
  ('TRA-DAO', 'drink'), ('TRA-CHANH', 'drink'), ('TAO-EP', 'drink'),
  ('CAM-EP', 'drink'), ('NUOC-KHOANG', 'drink'), ('TONIC', 'drink'),
  ('PUDDING', 'dessert'), ('MOUSSE', 'dessert'), ('COOKIE', 'dessert')
) AS v(code, kind)
JOIN "Product" p ON p.code = 'DM-TP-' || v.code
JOIN "Unit" u ON u.id = p."unitId"
WHERE p.status = 'ACTIVE' AND p."sellingPrice" > 0;

CREATE TEMP TABLE rl01_sales_plan ON COMMIT DROP AS
WITH calendar AS (
  SELECT d::date AS day, extract(isodow FROM d)::int AS weekday,
         extract(month FROM d)::int AS month, extract(year FROM d)::int AS year,
         get_byte(decode(md5('rl01-day:' || d::date::text), 'hex'), 0) AS noise
  FROM generate_series(date '2024-01-01', current_date - 1, interval '1 day') AS g(d)
), slots AS (
  SELECT day, weekday, month, year,
         'HD-RL01-' || to_char(day, 'YYYYMMDD') || '-' || lpad(n::text, 2, '0') AS code
  FROM calendar
  CROSS JOIN LATERAL generate_series(1,
    -- Số đơn tiệc nhóm bổ sung mỗi ngày: tăng dần 2024 -> 2025 -> 2026 & theo mùa vụ
    (CASE year WHEN 2024 THEN 2 WHEN 2025 THEN 3 ELSE 4 END)
    + CASE WHEN weekday IN (6, 7) THEN 3 WHEN weekday = 5 THEN 2 ELSE (noise % 2) END
    + CASE WHEN month IN (7, 8, 11, 12) THEN 1 ELSE 0 END
  ) AS s(n)
), rolls AS (
  SELECT *, decode(md5(code), 'hex') AS r FROM slots
), patrons AS (
  SELECT *,
         (get_byte(r, 0) % 100) < 18 AS takeaway,
         -- Nhóm bạn / gia đình / tiệc công ty (4 đến 10 khách)
         CASE
           WHEN (get_byte(r, 1) % 100) < 45 THEN 4 + (get_byte(r, 2) % 2)
           WHEN (get_byte(r, 1) % 100) < 82 THEN 6 + (get_byte(r, 2) % 3)
           ELSE 8 + (get_byte(r, 2) % 3)
         END AS guests,
         (get_byte(r, 3) % 100) < CASE WHEN weekday IN (6, 7) THEN 38 ELSE 28 END AS lunch
  FROM rolls
), timed AS (
  SELECT *,
         (day::timestamp + make_interval(mins =>
           CASE WHEN lunch THEN 680 + (get_byte(r, 4) % 135)
                ELSE 1040 + (get_byte(r, 4) % 210) END)) AT TIME ZONE 'Asia/Ho_Chi_Minh' AS opened_at
  FROM patrons
), staff AS (
  -- Ưu tiên nhân viên bán hàng để phân bổ doanh thu nhân viên tự nhiên
  SELECT array_agg(e.id ORDER BY e.code) AS ids
  FROM "Employee" e
  LEFT JOIN "Account" a ON a.id = e."accountId"
  LEFT JOIN "Role" r ON r.id = a."roleId"
  WHERE e.status = 'ACTIVE'
    AND (r.name LIKE '%phục vụ%' OR r.name LIKE '%Thu ngân%' OR r.name LIKE '%Quản lý nhà hàng%' OR r.name IS NULL)
), all_staff AS (
  SELECT array_agg(id ORDER BY code) AS ids FROM "Employee" WHERE status = 'ACTIVE'
), tables AS (
  SELECT array_agg(id ORDER BY name) AS ids FROM "DiningTable" WHERE status = 'ACTIVE'
), members AS (
  SELECT array_agg(id ORDER BY phone) AS ids FROM "Customer" WHERE status = 'ACTIVE'
)
SELECT gen_random_uuid() AS id, code, r, guests, opened_at,
       opened_at + make_interval(mins =>
         CASE WHEN takeaway THEN 12 + (get_byte(r, 5) % 18)
              ELSE 38 + guests * 4 + (get_byte(r, 5) % 35) END) AS paid_at,
       coalesce(
         staff.ids[1 + (get_byte(r, 6) % greatest(1, coalesce(cardinality(staff.ids), 1)))],
         all_staff.ids[1 + (get_byte(r, 6) % cardinality(all_staff.ids))]
       ) AS employee_id,
       CASE WHEN NOT takeaway THEN tables.ids[1 + (get_byte(r, 7) % cardinality(tables.ids))] END AS table_id,
       CASE WHEN (get_byte(r, 8) % 100) < 42 THEN members.ids[1 + (get_byte(r, 9) % cardinality(members.ids))] END AS customer_id,
       CASE WHEN (get_byte(r, 10) % 100) < 68 THEN 'TRANSFER' ELSE 'CASH' END AS method
FROM timed CROSS JOIN staff CROSS JOIN all_staff CROSS JOIN tables CROSS JOIN members;

CREATE TEMP TABLE rl01_sales_lines_plan ON COMMIT DROP AS
SELECT o.id AS sale_id, picked.id AS product_id, picked.name, picked.price,
       CASE
         WHEN picked.symbol = 'kg' THEN
           round(((CASE WHEN picked.rank = 1 THEN 0.14 ELSE 0.09 END) * o.guests
                  + 0.025 * (get_byte(o.r, 11) % 4))::numeric, 3)
         WHEN picked.kind = 'drink' AND picked.rank = 1 THEN greatest(2, o.guests - (get_byte(o.r, 12) % 2))
         ELSE greatest(1, (o.guests + 1) / (2 + picked.rank))
       END AS quantity
FROM rl01_sales_plan o
CROSS JOIN LATERAL (
  SELECT *, row_number() OVER (PARTITION BY kind ORDER BY md5(o.code || ':' || code))::int AS rank
  FROM rl01_menu
) picked
WHERE (picked.kind = 'main'    AND picked.rank <= CASE WHEN o.guests >= 7 THEN 3 ELSE 2 END)
   OR (picked.kind = 'side'    AND picked.rank <= CASE WHEN o.guests >= 6 THEN 2 ELSE 1 END)
   OR (picked.kind = 'drink'   AND picked.rank <= CASE WHEN o.guests >= 6 THEN 2 ELSE 1 END)
   OR (picked.kind = 'dessert' AND picked.rank = 1 AND (get_byte(o.r, 14) % 100) < 38);

CREATE TEMP TABLE rl01_inserted_sales ON COMMIT DROP AS
WITH totals AS (
  SELECT sale_id, round(sum(price * quantity), 2) AS subtotal
  FROM rl01_sales_lines_plan
  GROUP BY sale_id
), inserted AS (
  INSERT INTO "Sale" (
    id, code, status, "createdAt", "closedAt", "createdById", "closedById",
    "tableId", "customerId", "subtotalAmount", "discountAmount", version
  )
  SELECT o.id, o.code, 'COMPLETED', o.opened_at, o.paid_at, o.employee_id, o.employee_id,
         o.table_id, o.customer_id, t.subtotal,
         CASE WHEN t.subtotal >= 800000 AND (get_byte(o.r, 15) % 6) = 0
              THEN least(120000, round(t.subtotal * 0.10, 2)) ELSE 0 END,
         2
  FROM rl01_sales_plan o
  JOIN totals t ON t.sale_id = o.id
  ON CONFLICT (code) DO NOTHING
  RETURNING id, "subtotalAmount", "discountAmount", "closedAt", "closedById"
)
SELECT * FROM inserted;

CREATE TEMP TABLE rl01_inserted_sale_lines ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "SaleLine" (id, "saleId", "productId", "productName", quantity, "unitPrice", "sentAt", "sentById", batch, note)
  SELECT gen_random_uuid(), s.id, l.product_id, l.name, l.quantity, l.price,
         o.opened_at + INTERVAL '4 minutes', o.employee_id, 1, ''
  FROM rl01_inserted_sales s
  JOIN rl01_sales_plan o ON o.id = s.id
  JOIN rl01_sales_lines_plan l ON l.sale_id = s.id
  RETURNING id
)
SELECT * FROM inserted;

CREATE TEMP TABLE rl01_inserted_payments ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "Payment" (id, "saleId", amount, method, status, "paidAt", "receivedById")
  SELECT gen_random_uuid(), s.id, s."subtotalAmount" - s."discountAmount",
         o.method, 'PAID', s."closedAt", s."closedById"
  FROM rl01_inserted_sales s
  JOIN rl01_sales_plan o ON o.id = s.id
  RETURNING id, amount
)
SELECT * FROM inserted;

-- =====================================================================
-- 5. KIỂM TRA & BÁO CÁO TỔNG HỢP THEO QUÝ (2024 - 2026)
-- =====================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Sale" s LEFT JOIN "Payment" p ON p."saleId" = s.id
    WHERE s.code LIKE 'HD-RL01-%'
      AND (p.id IS NULL OR p.amount <> s."subtotalAmount" - s."discountAmount"
           OR p."paidAt" > CURRENT_TIMESTAMP OR s."createdAt" > s."closedAt")
  ) THEN
    RAISE EXCEPTION 'Thanh toán HD-RL01-* không khớp hóa đơn.';
  END IF;
END $$;

SELECT
  (SELECT count(*) FROM rl01_inserted_payrolls) AS added_payroll_months,
  (SELECT count(*) FROM rl01_inserted_mat_receipts) AS added_material_receipts,
  (SELECT count(*) FROM rl01_inserted_prod_receipts) AS added_product_receipts,
  (SELECT count(*) FROM rl01_inserted_sales) AS added_sales,
  coalesce((SELECT sum(amount) FROM rl01_inserted_payments), 0) AS added_revenue_vnd;

-- Xem trước Thu - Chi - Lợi nhuận toàn bộ DB theo từng Quý (2024 - 2026)
WITH rev AS (
  SELECT extract(year FROM "paidAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS yr,
         extract(quarter FROM "paidAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS qtr,
         sum(amount) AS revenue
  FROM "Payment" WHERE status = 'PAID' AND "paidAt" >= '2024-01-01'
  GROUP BY 1, 2
), mat AS (
  SELECT extract(year FROM r."receivedAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS yr,
         extract(quarter FROM r."receivedAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS qtr,
         sum(l.quantity * l."unitPrice") AS mat_exp
  FROM "MaterialReceiptLine" l JOIN "MaterialReceipt" r ON r.id = l."receiptId"
  WHERE r.status IN ('POSTED', 'APPROVED', 'RECEIVED') AND r."receivedAt" >= '2024-01-01'
  GROUP BY 1, 2
), prod AS (
  SELECT extract(year FROM coalesce(r."postedAt", r."receivedAt") AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS yr,
         extract(quarter FROM coalesce(r."postedAt", r."receivedAt") AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS qtr,
         sum(l.quantity * l."unitPrice") AS prod_exp
  FROM "ProductReceiptLine" l JOIN "ProductReceipt" r ON r.id = l."receiptId"
  WHERE r.status = 'POSTED' AND coalesce(r."postedAt", r."receivedAt") >= '2024-01-01'
  GROUP BY 1, 2
), pay AS (
  SELECT s.year AS yr, ceil(s.month / 3.0)::int AS qtr,
         sum(l."netSalary") AS pay_exp
  FROM "PayrollLine" l JOIN "PayrollSheet" s ON s.id = l."sheetId"
  WHERE s.status = 'FINALIZED' AND s.year >= 2024
  GROUP BY 1, 2
)
SELECT r.yr AS year, 'Q' || r.qtr AS quarter,
       round(r.revenue / 1000000.0, 1) AS rev_tr,
       round(coalesce(m.mat_exp, 0) / 1000000.0, 1) AS nvl_tr,
       round(coalesce(p.prod_exp, 0) / 1000000.0, 1) AS tp_tr,
       round(coalesce(y.pay_exp, 0) / 1000000.0, 1) AS luong_tr,
       round((r.revenue - coalesce(m.mat_exp, 0) - coalesce(p.prod_exp, 0) - coalesce(y.pay_exp, 0)) / 1000000.0, 1) AS profit_tr,
       round(100.0 * (r.revenue - coalesce(m.mat_exp, 0) - coalesce(p.prod_exp, 0) - coalesce(y.pay_exp, 0)) / nullif(r.revenue, 0), 1) AS margin_pct
FROM rev r
LEFT JOIN mat m USING (yr, qtr)
LEFT JOIN prod p USING (yr, qtr)
LEFT JOIN pay y USING (yr, qtr)
ORDER BY r.yr, r.qtr;

\if :dry_run
ROLLBACK;
\else
COMMIT;
\endif
