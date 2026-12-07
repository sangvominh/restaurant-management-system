-- Mở rộng sơ đồ khu vực và bàn đồng bộ với mô hình tòa nhà 3 tầng (6 khu vực, 68 bàn).
-- Đợt: FP01. Chạy bằng: node data-test/seed.mjs --floor-plan [--dry-run]
-- Giữ nguyên các bàn cũ; chỉ mở rộng kích thước lưới khu vực và thêm bàn mới.
BEGIN;
SELECT pg_advisory_xact_lock(8112033);

DO $$
BEGIN
  IF current_database() <> 'restaurant_mrp' OR current_user <> 'restaurant' THEN
    RAISE EXCEPTION 'Hãy chạy trên database demo restaurant_mrp với user restaurant.';
  END IF;
END $$;

-- 1. Đồng bộ 6 khu vực theo đúng 3 tầng tòa nhà bbqHouse
INSERT INTO "DiningArea" (name, columns, rows, color) VALUES
  ('BBQ - Sảnh chính',          7, 4, '#3b6998'),
  ('BBQ - Hiên ngoài',          6, 3, '#4d7c5b'),
  ('BBQ - Phòng nhóm',          5, 3, '#a6743d'),
  ('BBQ - Tầng 2 (Sảnh VIP)',   6, 3, '#6b4c9a'),
  ('BBQ - Quầy Bar & Bếp mở',   8, 2, '#b45309'),
  ('BBQ - Sân thượng',          6, 3, '#0f766e')
ON CONFLICT (name) DO UPDATE
SET columns = GREATEST("DiningArea".columns, EXCLUDED.columns),
    rows    = GREATEST("DiningArea".rows, EXCLUDED.rows);

-- 2. Bổ sung bàn đồng bộ quy mô nhà hàng lớn (tránh trùng tọa độ với bàn cũ)
CREATE TEMP TABLE fp01_tables ON COMMIT DROP AS
SELECT * FROM (VALUES
  -- Sảnh chính (7x4, tổng 18 bàn: A01..A06 cũ + A07..A18 mới, chia 2 dãy có lối đi giữa)
  ('BBQ-A07',   'BBQ - Sảnh chính',        4, 0, 'ACTIVE'),
  ('BBQ-A08',   'BBQ - Sảnh chính',        5, 0, 'ACTIVE'),
  ('BBQ-A09',   'BBQ - Sảnh chính',        6, 0, 'ACTIVE'),
  ('BBQ-A10',   'BBQ - Sảnh chính',        4, 1, 'ACTIVE'),
  ('BBQ-A11',   'BBQ - Sảnh chính',        5, 1, 'ACTIVE'),
  ('BBQ-A12',   'BBQ - Sảnh chính',        6, 1, 'ACTIVE'),
  ('BBQ-A13',   'BBQ - Sảnh chính',        0, 3, 'ACTIVE'),
  ('BBQ-A14',   'BBQ - Sảnh chính',        1, 3, 'ACTIVE'),
  ('BBQ-A15',   'BBQ - Sảnh chính',        2, 3, 'ACTIVE'),
  ('BBQ-A16',   'BBQ - Sảnh chính',        4, 3, 'ACTIVE'),
  ('BBQ-A17',   'BBQ - Sảnh chính',        5, 3, 'ACTIVE'),
  ('BBQ-A18',   'BBQ - Sảnh chính',        6, 3, 'ACTIVE'),

  -- Hiên ngoài (6x3, tổng 12 bàn: B01..B04 cũ + B05..B12 mới)
  ('BBQ-B05',   'BBQ - Hiên ngoài',        4, 0, 'ACTIVE'),
  ('BBQ-B06',   'BBQ - Hiên ngoài',        5, 0, 'ACTIVE'),
  ('BBQ-B07',   'BBQ - Hiên ngoài',        4, 1, 'ACTIVE'),
  ('BBQ-B08',   'BBQ - Hiên ngoài',        5, 1, 'ACTIVE'),
  ('BBQ-B09',   'BBQ - Hiên ngoài',        0, 2, 'ACTIVE'),
  ('BBQ-B10',   'BBQ - Hiên ngoài',        2, 2, 'ACTIVE'),
  ('BBQ-B11',   'BBQ - Hiên ngoài',        4, 2, 'ACTIVE'),
  ('BBQ-B12',   'BBQ - Hiên ngoài',        5, 2, 'ACTIVE'),

  -- Phòng nhóm Tầng 2 (5x3, tổng 10 phòng/bàn dài: C01..C03 cũ + C04..C10 mới)
  ('BBQ-C04',   'BBQ - Phòng nhóm',        2, 0, 'ACTIVE'),
  ('BBQ-C05',   'BBQ - Phòng nhóm',        3, 0, 'ACTIVE'),
  ('BBQ-C06',   'BBQ - Phòng nhóm',        4, 0, 'ACTIVE'),
  ('BBQ-C07',   'BBQ - Phòng nhóm',        2, 1, 'ACTIVE'),
  ('BBQ-C08',   'BBQ - Phòng nhóm',        4, 1, 'ACTIVE'),
  ('BBQ-C09',   'BBQ - Phòng nhóm',        0, 2, 'ACTIVE'),
  ('BBQ-C10',   'BBQ - Phòng nhóm',        2, 2, 'ACTIVE'),

  -- Tầng 2 (Sảnh VIP) (6x3, tổng 10 bàn VIP)
  ('BBQ-V01',   'BBQ - Tầng 2 (Sảnh VIP)', 0, 0, 'ACTIVE'),
  ('BBQ-V02',   'BBQ - Tầng 2 (Sảnh VIP)', 1, 0, 'ACTIVE'),
  ('BBQ-V03',   'BBQ - Tầng 2 (Sảnh VIP)', 3, 0, 'ACTIVE'),
  ('BBQ-V04',   'BBQ - Tầng 2 (Sảnh VIP)', 4, 0, 'ACTIVE'),
  ('BBQ-V05',   'BBQ - Tầng 2 (Sảnh VIP)', 5, 0, 'ACTIVE'),
  ('BBQ-V06',   'BBQ - Tầng 2 (Sảnh VIP)', 0, 2, 'ACTIVE'),
  ('BBQ-V07',   'BBQ - Tầng 2 (Sảnh VIP)', 1, 2, 'ACTIVE'),
  ('BBQ-V08',   'BBQ - Tầng 2 (Sảnh VIP)', 3, 2, 'ACTIVE'),
  ('BBQ-V09',   'BBQ - Tầng 2 (Sảnh VIP)', 4, 2, 'ACTIVE'),
  ('BBQ-V10',   'BBQ - Tầng 2 (Sảnh VIP)', 5, 2, 'ACTIVE'),

  -- Quầy Bar & Bếp mở (8x2, tổng 10 vị trí: 8 ghế bar + 2 bàn cao)
  ('BBQ-BAR01', 'BBQ - Quầy Bar & Bếp mở', 0, 0, 'ACTIVE'),
  ('BBQ-BAR02', 'BBQ - Quầy Bar & Bếp mở', 1, 0, 'ACTIVE'),
  ('BBQ-BAR03', 'BBQ - Quầy Bar & Bếp mở', 2, 0, 'ACTIVE'),
  ('BBQ-BAR04', 'BBQ - Quầy Bar & Bếp mở', 3, 0, 'ACTIVE'),
  ('BBQ-BAR05', 'BBQ - Quầy Bar & Bếp mở', 4, 0, 'ACTIVE'),
  ('BBQ-BAR06', 'BBQ - Quầy Bar & Bếp mở', 5, 0, 'ACTIVE'),
  ('BBQ-BAR07', 'BBQ - Quầy Bar & Bếp mở', 6, 0, 'ACTIVE'),
  ('BBQ-BAR08', 'BBQ - Quầy Bar & Bếp mở', 7, 0, 'ACTIVE'),
  ('BBQ-BAR09', 'BBQ - Quầy Bar & Bếp mở', 1, 1, 'ACTIVE'),
  ('BBQ-BAR10', 'BBQ - Quầy Bar & Bếp mở', 5, 1, 'ACTIVE'),

  -- Sân thượng / Rooftop (6x3, tổng 8 bàn: 7 ACTIVE + 1 INACTIVE bảo trì)
  ('BBQ-R01',   'BBQ - Sân thượng',        0, 0, 'ACTIVE'),
  ('BBQ-R02',   'BBQ - Sân thượng',        2, 0, 'ACTIVE'),
  ('BBQ-R03',   'BBQ - Sân thượng',        4, 0, 'ACTIVE'),
  ('BBQ-R04',   'BBQ - Sân thượng',        5, 0, 'ACTIVE'),
  ('BBQ-R05',   'BBQ - Sân thượng',        0, 2, 'ACTIVE'),
  ('BBQ-R06',   'BBQ - Sân thượng',        2, 2, 'INACTIVE'),
  ('BBQ-R07',   'BBQ - Sân thượng',        4, 2, 'ACTIVE'),
  ('BBQ-R08',   'BBQ - Sân thượng',        5, 2, 'ACTIVE')
) AS v(name, area, x, y, status);

CREATE TEMP TABLE fp01_inserted_tables ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "DiningTable" (id, name, area, x, y, status)
  SELECT gen_random_uuid(), v.name, v.area, v.x, v.y, v.status
  FROM fp01_tables v
  ON CONFLICT (name) DO NOTHING
  RETURNING id, name, area
)
SELECT * FROM inserted;

SELECT
  (SELECT count(*) FROM "DiningArea") AS total_areas,
  (SELECT count(*) FROM "DiningTable") AS total_tables,
  (SELECT count(*) FROM fp01_inserted_tables) AS added_tables;

\if :dry_run
ROLLBACK;
\else
COMMIT;
\endif
