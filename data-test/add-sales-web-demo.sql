-- Bổ sung dữ liệu đa dạng cho Web Bán Hàng (POS & Menu khách).
-- Đợt: WB01. Chạy bằng: node data-test/add-demo.mjs --sales-web [--dry-run]
-- Giữ nguyên dữ liệu và tài khoản hiện có; chạy lại sẽ bỏ qua mã đã tồn tại.
-- Hóa đơn lịch sử HD-WB01-* phục vụ danh sách đơn, khuyến mãi và báo cáo bán hàng,
-- không phát sinh biến động kho. Đơn khách chờ DM-WB01-* kiểm tra tồn khả dụng tại quầy.
BEGIN;
SELECT pg_advisory_xact_lock(8112030);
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
  IF (SELECT count(*) FROM "Product" WHERE code LIKE 'DM-TP-%' AND status = 'ACTIVE' AND "sellingPrice" > 0) < 10 THEN
    RAISE EXCEPTION 'Cần danh mục món BBQ (DM-TP-*) đang hoạt động trước khi nạp đợt WB01.';
  END IF;
END $$;

-- =====================================================================
-- 1. KHÁCH HÀNG THÀNH VIÊN (36 khách hàng đa dạng tỉnh thành)
-- =====================================================================
CREATE TEMP TABLE wb01_customers_src ON COMMIT DROP AS
SELECT * FROM (VALUES
  ( 1, '0899880101', 'Nguyễn Hải Đăng',   'TP. Hồ Chí Minh', '42 Thảo Điền, TP. Thủ Đức',            'ACTIVE',   165),
  ( 2, '0899880102', 'Trần Minh Thư',     'TP. Hồ Chí Minh', '118 Pasteur, Quận 1',                  'ACTIVE',   158),
  ( 3, '0899880103', 'Lê Quang Vinh',     'TP. Hồ Chí Minh', '255 Nguyễn Đình Chiểu, Quận 3',        'ACTIVE',   151),
  ( 4, '0899880104', 'Phạm Ngọc Diệp',    'TP. Hồ Chí Minh', '84 Phan Xích Long, Phú Nhuận',         'ACTIVE',   144),
  ( 5, '0899880105', 'Võ Hoàng Phúc',     'TP. Hồ Chí Minh', '19 Nguyễn Hữu Cảnh, Bình Thạnh',       'ACTIVE',   137),
  ( 6, '0899880106', 'Đặng Phương Linh',  'TP. Hồ Chí Minh', '310 Hoàng Văn Thụ, Tân Bình',          'ACTIVE',   130),
  ( 7, '0899880107', 'Bùi Đức Anh',       'TP. Hồ Chí Minh', '67 Tôn Dật Tiên, Quận 7',              'ACTIVE',   124),
  ( 8, '0899880108', 'Đỗ Khánh Vy',       'TP. Hồ Chí Minh', '145 Lê Đại Hành, Quận 11',             'ACTIVE',   119),
  ( 9, '0899880109', 'Huỳnh Tấn Phát',    'TP. Hồ Chí Minh', '28 Võ Văn Tần, Quận 3',                'ACTIVE',   112),
  (10, '0899880110', 'Phan Thảo Nhi',     'TP. Hồ Chí Minh', '92 Sư Vạn Hạnh, Quận 10',              'ACTIVE',   106),
  (11, '0899880111', 'Ngô Quốc Khánh',    'TP. Hồ Chí Minh', '512 Cộng Hòa, Tân Bình',               'ACTIVE',   101),
  (12, '0899880112', 'Dương Mỹ Hạnh',     'TP. Hồ Chí Minh', '73 Nguyễn Thị Minh Khai, Quận 1',      'ACTIVE',    95),
  (13, '0899880113', 'Lý Gia Huy',        'TP. Hồ Chí Minh', '188 Điện Biên Phủ, Bình Thạnh',        'ACTIVE',    89),
  (14, '0899880114', 'Trương Yến Nhi',    'TP. Hồ Chí Minh', '34 Song Hành, TP. Thủ Đức',            'ACTIVE',    84),
  (15, '0899880115', 'Vũ Trọng Nghĩa',    'Hà Nội',          '56 Lý Thường Kiệt, Hoàn Kiếm',         'ACTIVE',    79),
  (16, '0899880116', 'Hoàng Lan Anh',     'Hà Nội',          '120 Kim Mã, Ba Đình',                  'ACTIVE',    74),
  (17, '0899880117', 'Tạ Minh Đức',       'Hà Nội',          '88 Xuân Thủy, Cầu Giấy',               'ACTIVE',    69),
  (18, '0899880118', 'Đinh Thu Hương',    'Hà Nội',          '215 Xã Đàn, Đống Đa',                  'ACTIVE',    63),
  (19, '0899880119', 'Lâm Nhật Minh',     'Đà Nẵng',         '104 Bạch Đằng, Hải Châu',              'ACTIVE',    58),
  (20, '0899880120', 'Mai Quỳnh Anh',     'Đà Nẵng',         '62 Võ Nguyên Giáp, Sơn Trà',           'ACTIVE',    54),
  (21, '0899880121', 'Cao Thanh Sơn',     'Đà Nẵng',         '17 Nguyễn Văn Linh, Hải Châu',         'ACTIVE',    49),
  (22, '0899880122', 'Châu Ngọc Ánh',     'Cần Thơ',         '95 Đường 30 Tháng 4, Ninh Kiều',       'ACTIVE',    45),
  (23, '0899880123', 'Tô Hữu Phước',      'Cần Thơ',         '48 Mậu Thân, Ninh Kiều',               'ACTIVE',    41),
  (24, '0899880124', 'Lương Bảo Ngọc',    'Hải Phòng',       '132 Lạch Tray, Ngô Quyền',             'ACTIVE',    37),
  (25, '0899880125', 'Hà Tuấn Anh',       'Nha Trang',       '76 Trần Phú, Lộc Thọ',                 'ACTIVE',    33),
  (26, '0899880126', 'Trịnh Thanh Thảo',  'TP. Hồ Chí Minh', '205 Hai Bà Trưng, Quận 3',             'ACTIVE',    29),
  (27, '0899880127', 'Kiều Văn Phong',    'TP. Hồ Chí Minh', '14 Nguyễn Văn Trỗi, Phú Nhuận',        'ACTIVE',    25),
  (28, '0899880128', 'Đoàn Bích Trâm',    'TP. Hồ Chí Minh', '330 Trường Chinh, Tân Bình',           'ACTIVE',    21),
  (29, '0899880129', 'Quách Thành Trung', 'TP. Hồ Chí Minh', '89 Nguyễn Xiển, TP. Thủ Đức',          'ACTIVE',    18),
  (30, '0899880130', 'Thái Minh Châu',    'TP. Hồ Chí Minh', '412 Phạm Văn Đồng, Bình Thạnh',        'ACTIVE',    15),
  (31, '0899880131', 'Nguyễn Nhật Hào',   'TP. Hồ Chí Minh', '55 Lý Tự Trọng, Quận 1',               'ACTIVE',    12),
  (32, '0899880132', 'Trần Ngọc Bích',    'TP. Hồ Chí Minh', '177 Cách Mạng Tháng 8, Quận 10',       'ACTIVE',     9),
  (33, '0899880133', 'Lê Bảo Long',       'TP. Hồ Chí Minh', '60 Nguyễn Thị Thập, Quận 7',           'ACTIVE',     5),
  (34, '0899880134', 'Phạm Quốc Bảo',     'Hà Nội',          '19 Hoàng Cầu, Đống Đa',                'INACTIVE', 140),
  (35, '0899880135', 'Võ Thị Kim Ngân',   'TP. Hồ Chí Minh', '240 Lê Văn Việt, TP. Thủ Đức',         'INACTIVE',  98),
  (36, '0899880136', 'Đặng Hữu Tài',      'Đà Nẵng',         '39 Lê Duẩn, Hải Châu',                 'INACTIVE',  62)
) AS v(seq, phone, name, city, address, status, days_ago);

CREATE TEMP TABLE wb01_inserted_customers ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "Customer" (id, phone, name, city, address, "passwordHash", status, "createdAt")
  SELECT gen_random_uuid(), v.phone, v.name, v.city, v.address,
         'scrypt$a59c663119b3a51c28a1bd3a9daec114$04bd9f603c66645815e49d85b6182ddb7fee8b9fa61c49e59291aad95ee807c915a7e530a5bc45a834a8ed0a8332e5687ee85981ec109cc1f181084387760360',
         v.status, CURRENT_TIMESTAMP - v.days_ago * INTERVAL '1 day'
  FROM wb01_customers_src v
  ON CONFLICT (phone) DO NOTHING
  RETURNING id, phone
)
SELECT * FROM inserted;

-- =====================================================================
-- 2. CHƯƠNG TRÌNH KHUYẾN MÃI & VOUCHER (14 chương trình đa dạng)
-- =====================================================================
CREATE TEMP TABLE wb01_promos_src ON COMMIT DROP AS
SELECT * FROM (VALUES
  ('KM-WB01-WEEKEND12', 'Ưu đãi tiệc BBQ cuối tuần 12%',         'ORDER',   'PERCENT',  12::numeric,  800000::numeric, 150000::numeric, NULL::int, -35, 30, 'ACTIVE',   NULL,        'Giảm 12% tối đa 150.000 cho hóa đơn từ 800.000.'),
  ('KM-WB01-BILL50K',   'Giảm ngay 50.000 đơn từ 500.000',       'ORDER',   'FIXED',    50000,        500000,          NULL,            NULL,      -35, 30, 'ACTIVE',   NULL,        'Áp dụng tự động cho hóa đơn tại bàn và mang đi.'),
  ('KM-WB01-LUNCH8',    'Giờ vàng trưa giảm 8%',                 'ORDER',   'PERCENT',  8,            250000,          60000,           NULL,      -35, 25, 'ACTIVE',   NULL,        'Ưu đãi bữa trưa văn phòng, giảm tối đa 60.000.'),
  ('KM-WB01-PARTY100K', 'Tiệc nhóm lớn giảm 100.000',            'ORDER',   'FIXED',    100000,       1200000,         NULL,            NULL,      -30, 45, 'ACTIVE',   NULL,        'Dành cho nhóm từ 6 khách hoặc hóa đơn từ 1.200.000.'),
  ('KM-WB01-SUON10',    'Giảm 10% Sườn heo hun khói',            'PRODUCT', 'PERCENT',  10,           0,               50000,           NULL,      -25, 25, 'ACTIVE',   'SUON-HEO',  'Ưu đãi riêng cho món Sườn heo hun khói.'),
  ('KM-WB01-HEOXE15',   'Giảm 15% Heo xé hun khói',              'PRODUCT', 'PERCENT',  15,           0,               45000,           NULL,      -25, 20, 'ACTIVE',   'HEO-XE',    'Giảm 15% tối đa 45.000 khi gọi Heo xé hun khói.'),
  ('KM-WB01-XUCXICH10', 'Giảm 10.000 Xúc xích hun khói',         'PRODUCT', 'FIXED',    10000,        0,               NULL,            NULL,      -20, 20, 'ACTIVE',   'XUC-XICH',  'Giảm trực tiếp 10.000 cho món Xúc xích hun khói.'),
  ('KM-WB01-MOUSSE8',   'Ưu đãi tráng miệng Mousse -8.000',      'PRODUCT', 'FIXED',    8000,         0,               NULL,            NULL,      -15, 20, 'ACTIVE',   'MOUSSE',    'Giảm 8.000 khi gọi kèm Mousse chocolate.'),
  ('KM-WB01-WELCOME30', 'Voucher thành viên mới giảm 30.000',    'VOUCHER', 'FIXED',    30000,        180000,          NULL,            60,        -35, 35, 'ACTIVE',   NULL,        'Mã chào mừng khách đăng ký thành viên BBQ.'),
  ('KM-WB01-BBQ15',     'Voucher BBQ15 giảm 15% hóa đơn',        'VOUCHER', 'PERCENT',  15,           450000,          120000,          50,        -35, 30, 'ACTIVE',   NULL,        'Giảm 15% tối đa 120.000 cho đơn từ 450.000.'),
  ('KM-WB01-BIRTHDAY',  'Voucher sinh nhật giảm 80.000',         'VOUCHER', 'FIXED',    80000,        600000,          NULL,            30,        -30, 45, 'ACTIVE',   NULL,        'Quà tặng sinh nhật dành cho khách thành viên.'),
  ('KM-WB01-TEAM100',   'Voucher nhóm bạn giảm 100.000',         'VOUCHER', 'FIXED',    100000,       900000,          NULL,            25,        -20, 30, 'ACTIVE',   NULL,        'Áp dụng cho nhóm bạn đặt bàn trước.'),
  ('KM-WB01-NOEL',      'Voucher Giáng sinh giảm 20% (sắp mở)',  'VOUCHER', 'PERCENT',  20,           500000,          150000,          40,          5, 35, 'ACTIVE',   NULL,        'Chương trình lễ hội cuối năm sắp mở.'),
  ('KM-WB01-OLD50',     'Voucher mùa thu giảm 50.000 (hết hạn)', 'VOUCHER', 'FIXED',    50000,        300000,          NULL,            30,        -45, -5, 'ACTIVE',   NULL,        'Chương trình đã kết thúc.')
) AS v(code, name, category, discount_type, discount_value, min_order, max_discount, usage_limit, start_day, end_day, status, product_code, description);

CREATE TEMP TABLE wb01_inserted_promos ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "Promotion" (
    id, code, name, category, "discountType", "discountValue", "minOrderAmount",
    "maxDiscountAmount", "usageLimit", "usedCount", "startAt", "endAt", status,
    "productId", description, "createdAt"
  )
  SELECT gen_random_uuid(), v.code, v.name, v.category, v.discount_type, v.discount_value, v.min_order,
         v.max_discount, v.usage_limit, 0,
         CURRENT_TIMESTAMP + v.start_day * INTERVAL '1 day',
         CURRENT_TIMESTAMP + v.end_day * INTERVAL '1 day',
         v.status, p.id, v.description, CURRENT_TIMESTAMP - INTERVAL '46 days'
  FROM wb01_promos_src v
  LEFT JOIN "Product" p ON p.code = 'DM-TP-' || v.product_code
  ON CONFLICT (code) DO NOTHING
  RETURNING id, code
)
SELECT * FROM inserted;

-- =====================================================================
-- 3. ĐƠN KHÁCH ĐẶT TỪ MENU (20 đơn: 16 PENDING + 4 REJECTED)
-- =====================================================================
CREATE TEMP TABLE wb01_customer_orders_src ON COMMIT DROP AS
SELECT * FROM (VALUES
  ('DM-WB01-01', 'Nguyễn Hải Đăng',   '0899880101', 'BBQ-A02',  3, 'Cắt thịt lát dày vừa, để sốt BBQ riêng.',            '', 'KM-WB01-BBQ15',     '{"BRISKET":0.40,"SUON-HEO":0.35,"COLESLAW":2,"SODA-CHANH":2}'::jsonb),
  ('DM-WB01-02', 'Trần Minh Thư',     '0899880102', 'BBQ-A04',  5, 'Nhóm 4 người, lên món ăn kèm trước giúp mình.',      '', 'KM-WB01-BILL50K',   '{"SUON-HEO":0.45,"XUC-XICH":2,"SALAD-KHOAI":2,"TRA-DAO":3,"NUOC-SUOI":1}'::jsonb),
  ('DM-WB01-03', 'Lê Quang Vinh',     '0899880103', NULL,       7, 'Đóng gói kỹ mang về văn phòng, tách riêng hộp sốt.', '', 'KM-WB01-WELCOME30', '{"HEO-XE":0.35,"DAU-HAM":2,"DUA-CHUA":1,"COCA-ZERO":2}'::jsonb),
  ('DM-WB01-04', 'Phạm Ngọc Diệp',    '0899880104', 'BBQ-B01',  9, 'Ngồi hiên ngoài, cho thêm 3 ly đá.',                 '', NULL,                '{"GA-TAY":0.30,"COLESLAW":2,"TRA-O-LONG":3}'::jsonb),
  ('DM-WB01-05', 'Võ Hoàng Phúc',     '0899880105', 'BBQ-C01', 11, 'Tiệc sinh nhật 6 người, mang bánh tráng miệng sau.', '', 'KM-WB01-BIRTHDAY',  '{"BRISKET":0.50,"SUON-HEO":0.50,"XUC-XICH":3,"SALAD-KHOAI":2,"MOUSSE":2,"SODA-GUNG":3}'::jsonb),
  ('DM-WB01-06', 'Khách vãng lai',    NULL,         'BBQ-A05', 14, 'Ăn nhanh giờ trưa, ít cay.',                         '', NULL,                '{"HEO-XE":0.25,"DAU-HAM":1,"TRA-CHANH":1}'::jsonb),
  ('DM-WB01-07', 'Đặng Phương Linh',  '0899880106', NULL,      16, 'Mang đi, 15 phút nữa ghé lấy tại quầy.',             '', NULL,                '{"XUC-XICH":2,"KHOAI-GION":2,"TAO-EP":2}'::jsonb),
  ('DM-WB01-08', 'Bùi Đức Anh',       '0899880107', 'BBQ-B02', 19, 'Cho thêm chén dưa leo muối và ớt tươi.',             '', 'KM-WB01-LUNCH8',    '{"BRISKET":0.30,"DUA-CHUA":2,"CAM-EP":2}'::jsonb),
  ('DM-WB01-09', 'Đỗ Khánh Vy',       '0899880108', 'BBQ-A06', 22, 'Gọi thêm đồ uống và tráng miệng cho bàn.',           '', NULL,                '{"MOUSSE":2,"COOKIE":2,"NUOC-KHOANG":2,"TONIC":1}'::jsonb),
  ('DM-WB01-10', 'Huỳnh Tấn Phát',    '0899880109', 'BBQ-C02', 25, 'Nhóm công ty 5 người, xuất hóa đơn gộp.',            '', 'KM-WB01-TEAM100',   '{"BRISKET":0.45,"HEO-XE":0.40,"XUC-XICH":3,"COLESLAW":2,"HAT-RANG":2,"COCA":4}'::jsonb),
  ('DM-WB01-11', 'Khách vãng lai',    NULL,         NULL,      28, 'Mang về 2 phần riêng biệt, thêm muỗng nĩa.',         '', NULL,                '{"SUON-HEO":0.30,"SALAD-KHOAI":1,"TRA-DAO":2}'::jsonb),
  ('DM-WB01-12', 'Phan Thảo Nhi',     '0899880110', 'BBQ-B03', 31, 'Có trẻ nhỏ, xúc xích cắt nhỏ giúp.',                 '', NULL,                '{"XUC-XICH":2,"GA-TAY":0.25,"KHOAI-GION":1,"CAM-EP":2}'::jsonb),
  ('DM-WB01-13', 'Ngô Quốc Khánh',    '0899880111', 'BBQ-A01', 35, 'Bổ sung thêm nước uống và đồ nhắm.',                 '', NULL,                '{"HAT-RANG":2,"SODA-CHANH":2,"SODA-GUNG":2}'::jsonb),
  ('DM-WB01-14', 'Dương Mỹ Hạnh',     '0899880112', NULL,      38, 'Khách đặt trước lấy lúc tan làm.',                   '', 'KM-WB01-WELCOME30', '{"BRISKET":0.25,"COLESLAW":1,"TRA-O-LONG":1}'::jsonb),
  ('DM-WB01-15', 'Lý Gia Huy',        '0899880113', 'BBQ-B04', 41, 'Để nước uống mang ra ngay khi xác nhận.',            '', NULL,                '{"HEO-XE":0.30,"DAU-HAM":1,"COCA":2,"COOKIE":1}'::jsonb),
  ('DM-WB01-16', 'Trương Yến Nhi',    '0899880114', 'BBQ-A03', 44, 'Thịt chín mềm, thêm giấy ăn.',                       '', NULL,                '{"SUON-HEO":0.35,"DUA-CHUA":1,"NUOC-SUOI":2}'::jsonb),
  ('DM-WB01-17', 'Vũ Trọng Nghĩa',    '0899880115', 'BBQ-A04', 210, 'Đặt trước bàn sảnh chính.',       'Khách đổi sang phòng nhóm BBQ-C01 và đã gửi lại phiếu mới.', NULL, '{"BRISKET":0.30,"COLESLAW":1,"COCA":2}'::jsonb),
  ('DM-WB01-18', 'Hoàng Lan Anh',     '0899880116', NULL,      480, 'Ghé lấy sau 30 phút.',            'Khách gọi báo kẹt xe nên hủy đơn mang đi.',                  NULL, '{"HEO-XE":0.30,"DAU-HAM":1,"TRA-DAO":1}'::jsonb),
  ('DM-WB01-19', 'Khách vãng lai',    NULL,         'BBQ-B02', 920, 'Gửi món cho bàn hiên ngoài.',     'Khách bấm gửi trùng hai lần liên tiếp.',                     NULL, '{"SUON-HEO":0.25,"SODA-CHANH":2}'::jsonb),
  ('DM-WB01-20', 'Lâm Nhật Minh',     '0899880119', 'BBQ-C01', 1560,'Nhóm 4 người đặt món chính.',    'Khách đổi ý chọn sang sườn heo và gà tây.',                  NULL, '{"BRISKET":0.40,"SALAD-KHOAI":2,"NUOC-SUOI":4}'::jsonb)
) AS v(code, guest, phone, table_name, minutes_ago, note, reject_reason, promo_code, basket);

CREATE TEMP TABLE wb01_inserted_co ON COMMIT DROP AS
WITH available AS (
  SELECT p.id,
         coalesce(stock.qty, 0) - coalesce(held.qty, 0) - coalesce(adjustments.qty, 0) AS qty
  FROM "Product" p
  LEFT JOIN LATERAL (
    SELECT sum(m.quantity) AS qty
    FROM "ProductLot" l JOIN "ProductLotMovement" m ON m."lotId" = l.id
    WHERE l."productId" = p.id AND m.location = 'STORE' AND m."postedAt" <= CURRENT_TIMESTAMP
      AND l."expiryDate" >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
  ) stock ON true
  LEFT JOIN LATERAL (
    SELECT sum(l.quantity) AS qty
    FROM "SaleLine" l JOIN "Sale" s ON s.id = l."saleId"
    WHERE l."productId" = p.id AND l."sentAt" IS NOT NULL AND s.status = 'CONFIRMED'
  ) held ON true
  LEFT JOIN LATERAL (
    SELECT sum(a.quantity) AS qty
    FROM "StoreAdjustment" a
    WHERE a."productId" = p.id AND a.status = 'PENDING'
  ) adjustments ON true
), basket_totals AS (
  SELECT o.code,
         round(sum(line.value::numeric * p."sellingPrice"), 2) AS subtotal
  FROM wb01_customer_orders_src o
  CROSS JOIN LATERAL jsonb_each_text(o.basket) line
  JOIN "Product" p ON p.code = 'DM-TP-' || line.key AND p.status = 'ACTIVE'
  GROUP BY o.code
), reviewer AS (
  SELECT e.id
  FROM "Employee" e
  LEFT JOIN "Account" a ON a.id = e."accountId"
  WHERE e.status = 'ACTIVE'
  ORDER BY CASE WHEN a.username = 'demo.bbq.phucvu2' THEN 0 ELSE 1 END, e.code
  LIMIT 1
), inserted AS (
  INSERT INTO "CustomerOrder" (
    id, code, status, "customerName", "customerPhone", note, "rejectReason",
    "createdAt", "reviewedAt", "tableId", "customerId", "reviewedById",
    "promotionId", "voucherCode", "discountAmount"
  )
  SELECT gen_random_uuid(), o.code,
         CASE WHEN o.reject_reason = '' THEN 'PENDING' ELSE 'REJECTED' END,
         o.guest, o.phone, o.note, nullif(o.reject_reason, ''),
         CURRENT_TIMESTAMP - o.minutes_ago * INTERVAL '1 minute',
         CASE WHEN o.reject_reason <> '' THEN CURRENT_TIMESTAMP - (o.minutes_ago - 3) * INTERVAL '1 minute' END,
         t.id, c.id,
         CASE WHEN o.reject_reason <> '' THEN r.id END,
         CASE WHEN pr.id IS NOT NULL AND bt.subtotal >= pr."minOrderAmount" THEN pr.id END,
         CASE WHEN pr.id IS NOT NULL AND pr.category = 'VOUCHER' AND bt.subtotal >= pr."minOrderAmount" THEN pr.code END,
         CASE
           WHEN pr.id IS NULL OR bt.subtotal < pr."minOrderAmount" THEN 0
           WHEN pr."discountType" = 'FIXED' THEN least(bt.subtotal, pr."discountValue")
           ELSE least(bt.subtotal, coalesce(pr."maxDiscountAmount", bt.subtotal), round(bt.subtotal * pr."discountValue" / 100.0, 2))
         END
  FROM wb01_customer_orders_src o
  JOIN basket_totals bt ON bt.code = o.code
  LEFT JOIN "DiningTable" t ON t.name = o.table_name AND t.status = 'ACTIVE'
  LEFT JOIN "Customer" c ON c.phone = o.phone AND c.status = 'ACTIVE'
  LEFT JOIN "Promotion" pr ON pr.code = o.promo_code AND pr.status = 'ACTIVE'
  CROSS JOIN reviewer r
  WHERE (o.table_name IS NULL OR t.id IS NOT NULL)
    AND (o.reject_reason <> '' OR NOT EXISTS (
      SELECT 1
      FROM jsonb_each_text(o.basket) line
      JOIN "Product" p ON p.code = 'DM-TP-' || line.key
      JOIN available a ON a.id = p.id
      WHERE a.qty < line.value::numeric
    ))
  ON CONFLICT (code) DO NOTHING
  RETURNING id, code
)
SELECT * FROM inserted;

CREATE TEMP TABLE wb01_inserted_co_lines ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "CustomerOrderLine" (id, "orderId", "productId", "productName", quantity, "unitPrice", note)
  SELECT gen_random_uuid(), i.id, p.id, p.name, line.value::numeric, p."sellingPrice",
         CASE
           WHEN line.key IN ('BRISKET', 'SUON-HEO') THEN 'Cắt miếng vừa ăn'
           WHEN line.key IN ('SODA-CHANH', 'TRA-DAO', 'CAM-EP') THEN 'Ít đá'
           ELSE ''
         END
  FROM wb01_inserted_co i
  JOIN wb01_customer_orders_src o USING (code)
  CROSS JOIN LATERAL jsonb_each_text(o.basket) line
  JOIN "Product" p ON p.code = 'DM-TP-' || line.key
  RETURNING id
)
SELECT * FROM inserted;

-- =====================================================================
-- 4. HÓA ĐƠN BÁN HÀNG & THANH TOÁN 30 NGÀY GẦN NHẤT (HD-WB01-*)
--    Phục vụ Danh sách hóa đơn, Chi tiết hóa đơn, Khuyến mãi & Báo cáo
-- =====================================================================
CREATE TEMP TABLE wb01_menu ON COMMIT DROP AS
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

CREATE TEMP TABLE wb01_sales_plan ON COMMIT DROP AS
WITH days AS (
  SELECT d::date AS day, extract(isodow FROM d)::int AS weekday,
         get_byte(decode(md5('wb01-day:' || d::date::text), 'hex'), 0) AS noise
  FROM generate_series(current_date - 30, current_date - 1, interval '1 day') AS g(d)
), slots AS (
  SELECT day, weekday,
         'HD-WB01-' || to_char(day, 'YYYYMMDD') || '-' || lpad(n::text, 2, '0') AS code
  FROM days
  CROSS JOIN LATERAL generate_series(1,
    3 + (noise % 3) + CASE WHEN weekday IN (6, 7) THEN 4 WHEN weekday = 5 THEN 2 ELSE 0 END
  ) AS s(n)
), rolls AS (
  SELECT *, decode(md5(code), 'hex') AS r FROM slots
), patrons AS (
  SELECT *,
         (get_byte(r, 0) % 100) < 25 AS takeaway,
         CASE
           WHEN (get_byte(r, 1) % 100) < 35 THEN 1 + (get_byte(r, 2) % 2)
           WHEN (get_byte(r, 1) % 100) < 82 THEN 3 + (get_byte(r, 2) % 3)
           ELSE 6 + (get_byte(r, 2) % 4)
         END AS guests,
         (get_byte(r, 3) % 100) < CASE WHEN weekday IN (6, 7) THEN 42 ELSE 36 END AS lunch
  FROM rolls
), timed AS (
  SELECT *,
         (day::timestamp + make_interval(mins =>
           CASE WHEN lunch THEN 675 + (get_byte(r, 4) % 140)
                ELSE 1035 + (get_byte(r, 4) % 220) END)) AT TIME ZONE 'Asia/Ho_Chi_Minh' AS opened_at
  FROM patrons
), staff AS (
  SELECT array_agg(id ORDER BY code) AS ids FROM "Employee" WHERE status = 'ACTIVE'
), tables AS (
  SELECT array_agg(id ORDER BY name) AS ids FROM "DiningTable" WHERE status = 'ACTIVE'
), members AS (
  SELECT array_agg(id ORDER BY phone) AS ids FROM "Customer" WHERE status = 'ACTIVE'
)
SELECT gen_random_uuid() AS id, code, r, guests, lunch, opened_at,
       opened_at + make_interval(mins =>
         CASE WHEN takeaway THEN 9 + (get_byte(r, 5) % 16)
              ELSE 26 + guests * 4 + (get_byte(r, 5) % 32) END) AS paid_at,
       staff.ids[1 + (get_byte(r, 6) % cardinality(staff.ids))] AS employee_id,
       CASE WHEN NOT takeaway THEN tables.ids[1 + (get_byte(r, 7) % cardinality(tables.ids))] END AS table_id,
       CASE WHEN (get_byte(r, 8) % 100) < 58 THEN members.ids[1 + (get_byte(r, 9) % cardinality(members.ids))] END AS customer_id,
       CASE WHEN (get_byte(r, 10) % 100) < 66 THEN 'TRANSFER' ELSE 'CASH' END AS method
FROM timed CROSS JOIN staff CROSS JOIN tables CROSS JOIN members;

CREATE TEMP TABLE wb01_sales_lines_plan ON COMMIT DROP AS
SELECT o.id AS sale_id, picked.id AS product_id, picked.name, picked.price,
       CASE
         WHEN picked.symbol = 'kg' THEN
           round(((CASE WHEN picked.rank = 1 AND o.guests <= 3 THEN 0.15 ELSE 0.09 END) * o.guests
                  + 0.025 * (get_byte(o.r, 11) % 4))::numeric, 3)
         WHEN picked.kind = 'drink' AND picked.rank = 1 THEN greatest(1, o.guests - (get_byte(o.r, 12) % 2))
         ELSE greatest(1, (o.guests + 1) / (2 + picked.rank))
       END AS quantity,
       CASE
         WHEN picked.kind = 'main' AND (get_byte(o.r, 13) % 4) = 0 THEN 'Để sốt BBQ riêng'
         WHEN picked.kind = 'drink' AND (get_byte(o.r, 14) % 5) = 0 THEN 'Ít đá'
         ELSE ''
       END AS note
FROM wb01_sales_plan o
CROSS JOIN LATERAL (
  SELECT *, row_number() OVER (PARTITION BY kind ORDER BY md5(o.code || ':' || code))::int AS rank
  FROM wb01_menu
) picked
WHERE (picked.kind = 'main'    AND picked.rank <= CASE WHEN o.guests >= 4 THEN 2 ELSE 1 END)
   OR (picked.kind = 'side'    AND picked.rank <= CASE WHEN o.guests >= 5 THEN 2 ELSE 1 END)
   OR (picked.kind = 'drink'   AND picked.rank <= CASE WHEN o.guests >= 6 THEN 2 ELSE 1 END
       AND (o.table_id IS NOT NULL OR (get_byte(o.r, 15) % 5) <> 0))
   OR (picked.kind = 'dessert' AND picked.rank = 1 AND (get_byte(o.r, 14) % 100) < 34);

CREATE TEMP TABLE wb01_inserted_sales ON COMMIT DROP AS
WITH totals AS (
  SELECT sale_id, round(sum(price * quantity), 2) AS subtotal
  FROM wb01_sales_lines_plan
  GROUP BY sale_id
), promo_pick AS (
  SELECT o.id AS sale_id,
         CASE
           WHEN t.subtotal >= 1200000 AND (get_byte(o.r, 15) % 4) = 0 THEN 'KM-WB01-PARTY100K'
           WHEN t.subtotal >= 800000  AND (get_byte(o.r, 15) % 5) = 1 THEN 'KM-WB01-WEEKEND12'
           WHEN t.subtotal >= 600000  AND o.customer_id IS NOT NULL AND (get_byte(o.r, 15) % 9) = 2 THEN 'KM-WB01-BIRTHDAY'
           WHEN t.subtotal >= 500000  AND (get_byte(o.r, 15) % 6) = 3 THEN 'KM-WB01-BILL50K'
           WHEN t.subtotal >= 450000  AND (get_byte(o.r, 15) % 8) = 4 THEN 'KM-WB01-BBQ15'
           WHEN t.subtotal >= 250000  AND o.lunch AND (get_byte(o.r, 15) % 5) = 0 THEN 'KM-WB01-LUNCH8'
           WHEN t.subtotal >= 180000  AND o.customer_id IS NOT NULL AND (get_byte(o.r, 15) % 10) = 5 THEN 'KM-WB01-WELCOME30'
           ELSE NULL
         END AS promo_code
  FROM wb01_sales_plan o
  JOIN totals t ON t.sale_id = o.id
), promo_ranked AS (
  SELECT pp.sale_id, pr.id AS promo_id, pr.code AS promo_code, pr.category,
         pr."discountType", pr."discountValue", pr."maxDiscountAmount", pr."usageLimit",
         row_number() OVER (PARTITION BY pr.id ORDER BY pp.sale_id) AS use_seq
  FROM promo_pick pp
  JOIN "Promotion" pr ON pr.code = pp.promo_code AND pr.status = 'ACTIVE'
), eligible_promo AS (
  SELECT * FROM promo_ranked
  WHERE "usageLimit" IS NULL OR use_seq <= "usageLimit"
), inserted AS (
  INSERT INTO "Sale" (
    id, code, status, "createdAt", "closedAt", "createdById", "closedById",
    "tableId", "customerId", "promotionId", "voucherCode",
    "subtotalAmount", "discountAmount", version
  )
  SELECT o.id, o.code, 'COMPLETED', o.opened_at, o.paid_at, o.employee_id, o.employee_id,
         o.table_id, o.customer_id, ep.promo_id,
         CASE WHEN ep.category = 'VOUCHER' THEN ep.promo_code END,
         t.subtotal,
         CASE
           WHEN ep.promo_id IS NULL THEN 0
           WHEN ep."discountType" = 'FIXED' THEN least(t.subtotal, ep."discountValue")
           ELSE least(t.subtotal, coalesce(ep."maxDiscountAmount", t.subtotal), round(t.subtotal * ep."discountValue" / 100.0, 2))
         END,
         2
  FROM wb01_sales_plan o
  JOIN totals t ON t.sale_id = o.id
  LEFT JOIN eligible_promo ep ON ep.sale_id = o.id
  ON CONFLICT (code) DO NOTHING
  RETURNING id, "subtotalAmount", "discountAmount", "closedAt", "closedById"
)
SELECT * FROM inserted;

CREATE TEMP TABLE wb01_inserted_sale_lines ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "SaleLine" (id, "saleId", "productId", "productName", quantity, "unitPrice", "sentAt", "sentById", batch, note)
  SELECT gen_random_uuid(), s.id, l.product_id, l.name, l.quantity, l.price,
         o.opened_at + INTERVAL '3 minutes', o.employee_id, 1, l.note
  FROM wb01_inserted_sales s
  JOIN wb01_sales_plan o ON o.id = s.id
  JOIN wb01_sales_lines_plan l ON l.sale_id = s.id
  RETURNING id
)
SELECT * FROM inserted;

CREATE TEMP TABLE wb01_inserted_payments ON COMMIT DROP AS
WITH inserted AS (
  INSERT INTO "Payment" (id, "saleId", amount, method, status, "paidAt", "receivedById")
  SELECT gen_random_uuid(), s.id, s."subtotalAmount" - s."discountAmount",
         o.method, 'PAID', s."closedAt", s."closedById"
  FROM wb01_inserted_sales s
  JOIN wb01_sales_plan o ON o.id = s.id
  RETURNING id, amount
)
SELECT * FROM inserted;

-- Cập nhật chính xác lượt dùng cho các khuyến mãi đợt WB01
UPDATE "Promotion" p
SET "usedCount" = (SELECT count(*) FROM "Sale" s WHERE s."promotionId" = p.id)
WHERE p.code LIKE 'KM-WB01-%';

-- =====================================================================
-- 5. KIỂM TRA RÀNG BUỘC TRƯỚC KHI COMMIT / ROLLBACK
-- =====================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Promotion" p
    WHERE p.code LIKE 'KM-WB01-%'
      AND p."usedCount" <> (SELECT count(*) FROM "Sale" s WHERE s."promotionId" = p.id)
  ) THEN
    RAISE EXCEPTION 'Lượt dùng khuyến mãi KM-WB01-* không khớp số hóa đơn.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "Sale" s
    LEFT JOIN "Payment" p ON p."saleId" = s.id
    WHERE s.code LIKE 'HD-WB01-%'
      AND (p.id IS NULL OR p.amount <> s."subtotalAmount" - s."discountAmount"
           OR p."paidAt" > CURRENT_TIMESTAMP OR s."createdAt" > s."closedAt")
  ) THEN
    RAISE EXCEPTION 'Số tiền hoặc thời điểm thanh toán HD-WB01-* không nhất quán.';
  END IF;
END $$;

SELECT
  (SELECT count(*) FROM wb01_inserted_customers) AS added_customers,
  (SELECT count(*) FROM wb01_inserted_promos) AS added_promotions,
  (SELECT count(*) FROM wb01_inserted_co) AS added_customer_orders,
  (SELECT count(*) FROM wb01_inserted_co_lines) AS added_customer_order_lines,
  (SELECT count(*) FROM wb01_customer_orders_src)
    - (SELECT count(*) FROM wb01_inserted_co)
    - (SELECT count(*) FROM wb01_customer_orders_src o JOIN "CustomerOrder" c USING (code)
       WHERE o.code NOT IN (SELECT code FROM wb01_inserted_co)) AS skipped_customer_orders,
  (SELECT count(*) FROM wb01_inserted_sales) AS added_sales,
  (SELECT count(*) FROM wb01_inserted_sale_lines) AS added_sale_lines,
  (SELECT count(*) FROM wb01_inserted_payments) AS added_payments,
  coalesce((SELECT sum(amount) FROM wb01_inserted_payments), 0) AS added_revenue_vnd;

\if :dry_run
ROLLBACK;
\else
COMMIT;
\endif
