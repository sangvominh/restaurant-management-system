-- Bổ sung tồn thành phẩm dồi dào tại quầy cửa hàng (STORE).
-- Đợt: ST01. Chạy bằng: node data-test/seed.mjs --store-stock [--dry-run]
-- Giữ nguyên dữ liệu hiện có; chạy lại sẽ bỏ qua lô đã tồn tại.
BEGIN;
SELECT pg_advisory_xact_lock(8112032);
SET LOCAL TIME ZONE 'Asia/Ho_Chi_Minh';

DO $$
BEGIN
  IF current_database() <> 'restaurant_mrp' OR current_user <> 'restaurant' THEN
    RAISE EXCEPTION 'Hãy chạy trên database demo restaurant_mrp với user restaurant.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "Employee" WHERE status = 'ACTIVE') THEN
    RAISE EXCEPTION 'Cần ít nhất một nhân viên đang hoạt động.';
  END IF;
END $$;

CREATE TEMP TABLE st01_items ON COMMIT DROP AS
SELECT p.id AS product_id, p.code, p.name, v.qty, v.shelf_days,
       'LO-ST01-' || replace(p.code, 'DM-TP-', '') AS lot_code
FROM (VALUES
  ('BRISKET',     12::numeric,   4),
  ('SUON-HEO',    12,            4),
  ('HEO-XE',      10,            4),
  ('GA-TAY',       8,            4),
  ('XUC-XICH',    40,            5),
  ('DAU-HAM',     35,            3),
  ('COLESLAW',    35,            3),
  ('SALAD-KHOAI', 35,            3),
  ('DUA-CHUA',    35,            4),
  ('BANH-BAP',    35,            3),
  ('HAT-RANG',    40,           60),
  ('KHOAI-GION',  40,           60),
  ('PUDDING',     30,            3),
  ('MOUSSE',      30,            4),
  ('COOKIE',      35,           45),
  ('COCA',        60,          120),
  ('COCA-ZERO',   50,          120),
  ('NUOC-SUOI',   60,          150),
  ('TRA-O-LONG',  50,          120),
  ('SODA-CHANH',  48,          120),
  ('SODA-GUNG',   48,          120),
  ('TRA-DAO',     48,          120),
  ('TRA-CHANH',   48,          120),
  ('TAO-EP',      40,           90),
  ('CAM-EP',      40,           90),
  ('NUOC-KHOANG', 48,          150),
  ('TONIC',       40,          120),
  ('TRA-VAI',     36,           90)
) AS v(short_code, qty, shelf_days)
JOIN "Product" p ON p.code = 'DM-TP-' || v.short_code AND p.status = 'ACTIVE';

CREATE TEMP TABLE st01_inserted_lots ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "ProductLot" (id, "productId", code, "manufacturedAt", "expiryDate", "createdAt")
  SELECT gen_random_uuid(), i.product_id, i.lot_code,
         current_date, (current_date + i.shelf_days * INTERVAL '1 day')::date,
         CURRENT_TIMESTAMP - INTERVAL '15 minutes'
  FROM st01_items i
  ON CONFLICT ("productId", code) DO NOTHING
  RETURNING id, "productId", code
)
SELECT * FROM inserted;

CREATE TEMP TABLE st01_dispatch ON COMMIT DROP AS
WITH staff AS (
  SELECT
    coalesce(
      (SELECT e.id FROM "Employee" e JOIN "Account" a ON a.id = e."accountId" WHERE a.username = 'demo.bbq.nvkho' AND e.status = 'ACTIVE' LIMIT 1),
      (SELECT id FROM "Employee" WHERE status = 'ACTIVE' ORDER BY code LIMIT 1)
    ) AS requester_id,
    coalesce(
      (SELECT e.id FROM "Employee" e JOIN "Account" a ON a.id = e."accountId" WHERE a.username = 'demo.bbq.kho' AND e.status = 'ACTIVE' LIMIT 1),
      (SELECT id FROM "Employee" WHERE status = 'ACTIVE' ORDER BY code LIMIT 1)
    ) AS reviewer_id
), inserted AS (
  INSERT INTO "StoreDispatch" (id, "requestedAt", "approvedAt", status, reason, "requestedById", "reviewedById")
  SELECT gen_random_uuid(),
         CURRENT_TIMESTAMP - INTERVAL '12 minutes',
         CURRENT_TIMESTAMP - INTERVAL '10 minutes',
         'APPROVED',
         'Bổ sung tồn thành phẩm dồi dào tại quầy bán hàng (đợt ST01).',
         s.requester_id, s.reviewer_id
  FROM staff s
  WHERE EXISTS (SELECT 1 FROM st01_inserted_lots)
  RETURNING id
)
SELECT * FROM inserted;

CREATE TEMP TABLE st01_dispatch_lines ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "StoreDispatchLine" (id, "dispatchId", "productId", quantity)
  SELECT gen_random_uuid(), d.id, l."productId", i.qty
  FROM st01_dispatch d
  CROSS JOIN st01_inserted_lots l
  JOIN st01_items i ON i.product_id = l."productId"
  RETURNING id, "productId", quantity
)
SELECT * FROM inserted;

INSERT INTO "StoreDispatchLot" (id, "dispatchLineId", "lotId", quantity)
SELECT gen_random_uuid(), dl.id, l.id, dl.quantity
FROM st01_dispatch_lines dl
JOIN st01_inserted_lots l ON l."productId" = dl."productId";

INSERT INTO "StoreMovement" (id, "productId", quantity, "movementType", "postedAt", "dispatchLineId")
SELECT gen_random_uuid(), dl."productId", dl.quantity, 'NHAN_CHUYEN',
       CURRENT_TIMESTAMP - INTERVAL '10 minutes', dl.id
FROM st01_dispatch_lines dl;

INSERT INTO "ProductLotMovement" (id, "lotId", location, quantity, "postedAt", "dispatchLineId")
SELECT gen_random_uuid(), l.id, 'STORE', dl.quantity,
       CURRENT_TIMESTAMP - INTERVAL '10 minutes', dl.id
FROM st01_dispatch_lines dl
JOIN st01_inserted_lots l ON l."productId" = dl."productId";

SELECT
  (SELECT count(*) FROM st01_inserted_lots) AS added_products_to_store,
  coalesce((SELECT sum(quantity) FROM st01_dispatch_lines), 0) AS total_added_units;

\if :dry_run
ROLLBACK;
\else
COMMIT;
\endif
