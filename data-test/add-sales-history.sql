-- Hóa đơn lịch sử cho báo cáo bán hàng. Chạy bằng add-demo.mjs --sales-history.
-- Mỗi mã HD-BBQ-LS01 chỉ được nhập một lần. Không ghi biến động kho.
BEGIN;
SELECT pg_advisory_xact_lock(8112029);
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
END $$;

CREATE TEMP TABLE sales_demo_menu ON COMMIT DROP AS
SELECT p.id, p.code, p.name, p."sellingPrice" AS price, v.kind, u.symbol
FROM (VALUES
  ('BRISKET', 'main'), ('SUON-HEO', 'main'), ('HEO-XE', 'main'),
  ('GA-TAY', 'main'), ('XUC-XICH', 'main'),
  ('DAU-HAM', 'side'), ('COLESLAW', 'side'), ('SALAD-KHOAI', 'side'),
  ('DUA-CHUA', 'side'), ('BANH-BAP', 'side'), ('KHOAI-GION', 'side'),
  ('COCA', 'drink'), ('COCA-ZERO', 'drink'), ('NUOC-SUOI', 'drink'),
  ('TRA-O-LONG', 'drink'), ('SODA-CHANH', 'drink'), ('TRA-DAO', 'drink'),
  ('PUDDING', 'dessert'), ('MOUSSE', 'dessert'), ('COOKIE', 'dessert')
) AS v(code, kind)
JOIN "Product" p ON p.code = 'DM-TP-' || v.code
JOIN "Unit" u ON u.id = p."unitId"
WHERE p.status = 'ACTIVE' AND p."sellingPrice" > 0;

DO $$
BEGIN
  IF (SELECT count(DISTINCT kind) FROM sales_demo_menu) <> 4
     OR (SELECT count(*) FROM sales_demo_menu WHERE kind = 'main') < 2 THEN
    RAISE EXCEPTION 'Cần danh mục BBQ đang bán, gồm ít nhất hai món chính, món kèm, đồ uống và tráng miệng.';
  END IF;
END $$;

CREATE TEMP TABLE sales_demo_orders ON COMMIT DROP AS
WITH calendar AS (
  SELECT day::date AS day, extract(isodow FROM day)::int AS weekday,
         extract(month FROM day)::int AS month, extract(year FROM day)::int AS year,
         get_byte(decode(md5(day::date::text), 'hex'), 0) AS daily_noise
  FROM generate_series(timestamp '2024-01-01',
       least(date '2026-12-02', current_date - 1), interval '1 day') AS dates(day)
), candidates AS (
  SELECT day, weekday, 'HD-BBQ-LS01-' || to_char(day, 'YYYYMMDD') || '-' || lpad(n::text, 2, '0') AS code
  FROM calendar
  CROSS JOIN LATERAL generate_series(1,
    3 + daily_noise % 6 + (year - 2024)
    + CASE WHEN weekday IN (6, 7) THEN 7 WHEN weekday = 5 THEN 3 ELSE 0 END
    + CASE WHEN month IN (2, 6, 7, 12) THEN 2 ELSE 0 END
  ) AS slots(n)
), rolls AS (
  SELECT *, decode(md5(code), 'hex') AS r FROM candidates
), patrons AS (
  SELECT *, get_byte(r, 0) % 100 < 23 AS takeaway,
         CASE
           WHEN get_byte(r, 1) % 100 < 38 THEN 1 + get_byte(r, 2) % 2
           WHEN get_byte(r, 1) % 100 < 88 THEN 3 + get_byte(r, 2) % 3
           ELSE 6 + get_byte(r, 2) % 5
         END AS guests,
         get_byte(r, 3) % 100 < CASE WHEN weekday IN (6, 7) THEN 40 ELSE 32 END AS lunch
  FROM rolls
), opened AS (
  SELECT *, day::timestamp + make_interval(mins =>
    CASE WHEN lunch THEN 660 + get_byte(r, 4) % 145
         ELSE 1020 + get_byte(r, 4) % 225 END) AS opened_at
  FROM patrons
), staff AS (
  SELECT array_agg(id ORDER BY code) AS ids FROM "Employee" WHERE status = 'ACTIVE'
), tables AS (
  SELECT array_agg(id ORDER BY name) AS ids FROM "DiningTable" WHERE status = 'ACTIVE'
), members AS (
  SELECT array_agg(id ORDER BY id) AS ids FROM "Customer" WHERE status = 'ACTIVE'
)
SELECT gen_random_uuid() AS id, code, r, guests, opened_at,
       opened_at + make_interval(mins => CASE WHEN takeaway THEN 8 + get_byte(r, 5) % 18
                                              ELSE 27 + guests * 4 + get_byte(r, 5) % 35 END) AS paid_at,
       staff.ids[1 + get_byte(r, 6) % cardinality(staff.ids)] AS employee_id,
       CASE WHEN NOT takeaway THEN tables.ids[1 + get_byte(r, 7) % cardinality(tables.ids)] END AS table_id,
       CASE WHEN get_byte(r, 8) % 5 = 0 THEN members.ids[1 + get_byte(r, 9) % cardinality(members.ids)] END AS customer_id,
       CASE WHEN get_byte(r, 10) % 100 < 67 THEN 'TRANSFER' ELSE 'CASH' END AS method
FROM opened CROSS JOIN staff CROSS JOIN tables CROSS JOIN members;

CREATE TEMP TABLE sales_demo_lines ON COMMIT DROP AS
SELECT o.id AS sale_id, picked.id AS product_id, picked.name, picked.price,
       CASE WHEN picked.symbol = 'kg' THEN
              (CASE WHEN picked.rank = 1 AND o.guests <= 3 THEN 0.14 ELSE 0.08 END)
              * o.guests + 0.025 * (get_byte(o.r, 11) % 4)
            WHEN picked.kind = 'drink' AND picked.rank = 1 THEN greatest(1, o.guests - get_byte(o.r, 12) % 3)
            ELSE greatest(1, (o.guests + 1) / (2 + picked.rank))
       END AS quantity
FROM sales_demo_orders o
CROSS JOIN LATERAL (
  SELECT *, row_number() OVER (PARTITION BY kind ORDER BY md5(o.code || ':' || code))::int AS rank
  FROM sales_demo_menu
) picked
WHERE (picked.kind = 'main' AND picked.rank <= CASE WHEN o.guests >= 4 THEN 2 ELSE 1 END)
   OR (picked.kind = 'side' AND picked.rank <= CASE WHEN o.guests >= 5 THEN 2 ELSE 1 END)
   OR (picked.kind = 'drink' AND picked.rank <= CASE WHEN o.guests >= 6 THEN 2 ELSE 1 END
       AND (o.table_id IS NOT NULL OR get_byte(o.r, 13) % 5 <> 0))
   OR (picked.kind = 'dessert' AND picked.rank = 1 AND get_byte(o.r, 14) % 100 < 26);

CREATE TEMP TABLE sales_demo_inserted ON COMMIT DROP AS
WITH totals AS (
  SELECT sale_id, round(sum(price * quantity), 2) AS subtotal
  FROM sales_demo_lines GROUP BY sale_id
), inserted AS (
  INSERT INTO "Sale" (id, code, status, "createdAt", "closedAt", "createdById",
                      "closedById", "tableId", "customerId", "subtotalAmount", "discountAmount")
  SELECT o.id, o.code, 'COMPLETED', o.opened_at, o.paid_at, o.employee_id,
         o.employee_id, o.table_id, o.customer_id, t.subtotal,
         CASE WHEN t.subtotal >= 400000 AND get_byte(o.r, 15) % 9 = 0
              THEN least(80000, round(t.subtotal * 0.10, 2)) ELSE 0 END
  FROM sales_demo_orders o JOIN totals t ON t.sale_id = o.id
  ON CONFLICT (code) DO NOTHING
  RETURNING id, "subtotalAmount" - "discountAmount" AS net
)
SELECT * FROM inserted;

INSERT INTO "SaleLine" (id, "saleId", "productId", "productName", quantity,
                        "unitPrice", "sentAt", "sentById", batch)
SELECT gen_random_uuid(), o.id, l.product_id, l.name, l.quantity, l.price,
       o.opened_at + interval '4 minutes', o.employee_id, 1
FROM sales_demo_inserted i JOIN sales_demo_orders o ON o.id = i.id
JOIN sales_demo_lines l ON l.sale_id = i.id;

INSERT INTO "Payment" (id, "saleId", amount, method, status, "paidAt", "receivedById")
SELECT gen_random_uuid(), i.id, i.net, o.method, 'PAID', o.paid_at, o.employee_id
FROM sales_demo_inserted i JOIN sales_demo_orders o ON o.id = i.id;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM sales_demo_inserted i
    JOIN "Sale" s ON s.id = i.id
    LEFT JOIN "Payment" p ON p."saleId" = i.id
    LEFT JOIN LATERAL (
      SELECT round(sum(quantity * "unitPrice"), 2) AS subtotal
      FROM "SaleLine" WHERE "saleId" = i.id
    ) l ON true
    WHERE p.amount IS DISTINCT FROM i.net OR l.subtotal IS DISTINCT FROM s."subtotalAmount"
  ) THEN
    RAISE EXCEPTION 'Sai đối chiếu tổng tiền hóa đơn, chi tiết hoặc thanh toán.';
  END IF;
END $$;

SELECT to_char(p."paidAt", 'YYYY-"Q"Q') AS quy,
       count(*) AS tong_don_cua_dot, count(i.id) AS don_them_moi,
       count(*) FILTER (WHERE s."tableId" IS NULL) AS mang_di,
       count(*) FILTER (WHERE p.method = 'TRANSFER') AS chuyen_khoan,
       sum(p.amount) AS doanh_thu_vnd
FROM sales_demo_orders o JOIN "Sale" s ON s.code = o.code
JOIN "Payment" p ON p."saleId" = s.id
LEFT JOIN sales_demo_inserted i ON i.id = s.id
WHERE s.status = 'COMPLETED' AND p.status = 'PAID'
GROUP BY 1 ORDER BY 1;

SELECT count(*) AS don_du_kien, count(i.id) AS don_them_moi,
       count(*) - count(i.id) AS ma_da_co
FROM sales_demo_orders o LEFT JOIN sales_demo_inserted i ON i.id = o.id;

\if :dry_run
ROLLBACK;
\else
COMMIT;
\endif
