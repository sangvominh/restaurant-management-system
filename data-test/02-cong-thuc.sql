-- 02-cong-thuc.sql
-- Hướng dẫn khi sửa hoặc đưa file cho AI
-- Mỗi BOM tính cho đúng 1 đơn vị thành phẩm. Dùng mã nguyên liệu và món từ 01-danh-muc.sql.
-- Giữ đúng phiên bản ACTIVE để sinh mẻ lịch sử và có effectiveAt trước mẻ sớm nhất; bản thử sửa dùng DRAFT. Không thêm BOM cho món PURCHASED.
-- Nếu BOM dùng nguyên liệu mới, bổ sung nguồn nhập tương ứng trong 04-kho-va-bep.sql để lịch sử có thể lập phiếu.
-- Giữ cấu trúc bảng tạm và khóa tham chiếu. BEGIN/COMMIT ở file đầu mối.

-- #####################################################################
-- NHÓM 2 / 4
-- #####################################################################
-- NHÓM 02: BOM BBQ — CHẠY SAU NHÓM 01.
-- Đúng logic hiện tại: mọi công thức tính cho 1 đơn vị thành phẩm.
-- 11 công thức ACTIVE v1 và 1 BRISKET v2 DRAFT để thử sửa/áp dụng.
-- Không tạo BOM cho đồ uống PURCHASED hoặc sườn bò đang INACTIVE.
-- Định mức là số liệu demo, không phải công thức vận hành đã kiểm chứng.
-- Mức hao hụt do sơ chế/nấu đã nằm trong định mức nguyên liệu đầu vào.
-- Không nhập tồn, không tạo lệnh sản xuất hoặc giao dịch ở nhóm này.

CREATE TEMP TABLE demo_bbq_boms ON COMMIT DROP AS
SELECT * FROM (VALUES
 ('DM-TP-BRISKET', 1, 'ACTIVE'),
 ('DM-TP-SUON-HEO', 1, 'ACTIVE'),
 ('DM-TP-HEO-XE', 1, 'ACTIVE'),
 ('DM-TP-GA-TAY', 1, 'ACTIVE'),
 ('DM-TP-XUC-XICH', 1, 'ACTIVE'),
 ('DM-TP-DAU-HAM', 1, 'ACTIVE'),
 ('DM-TP-COLESLAW', 1, 'ACTIVE'),
 ('DM-TP-SALAD-KHOAI', 1, 'ACTIVE'),
 ('DM-TP-DUA-CHUA', 1, 'ACTIVE'),
 ('DM-TP-BANH-BAP', 1, 'ACTIVE'),
 ('DM-TP-PUDDING', 1, 'ACTIVE'),
 ('DM-TP-BRISKET', 2, 'DRAFT')
) AS v(product_code,version,status);

CREATE TEMP TABLE demo_bbq_bom_lines ON COMMIT DROP AS
SELECT * FROM (VALUES
 ('DM-TP-BRISKET', 1, 'DM-NVL-UC-BO', 1.800),
 ('DM-TP-BRISKET', 1, 'DM-NVL-MUOI', 0.022),
 ('DM-TP-BRISKET', 1, 'DM-NVL-TIEU', 0.018),
 ('DM-TP-BRISKET', 1, 'DM-NVL-PAPRIKA', 0.008),
 ('DM-TP-SUON-HEO', 1, 'DM-NVL-SUON-HEO', 1.500),
 ('DM-TP-SUON-HEO', 1, 'DM-NVL-MUOI', 0.018),
 ('DM-TP-SUON-HEO', 1, 'DM-NVL-TIEU', 0.010),
 ('DM-TP-SUON-HEO', 1, 'DM-NVL-PAPRIKA', 0.012),
 ('DM-TP-SUON-HEO', 1, 'DM-NVL-DUONG-NAU', 0.025),
 ('DM-TP-SUON-HEO', 1, 'DM-NVL-SOT-BBQ', 0.080),
 ('DM-TP-HEO-XE', 1, 'DM-NVL-VAI-HEO', 1.600),
 ('DM-TP-HEO-XE', 1, 'DM-NVL-MUOI', 0.018),
 ('DM-TP-HEO-XE', 1, 'DM-NVL-TIEU', 0.010),
 ('DM-TP-HEO-XE', 1, 'DM-NVL-PAPRIKA', 0.010),
 ('DM-TP-HEO-XE', 1, 'DM-NVL-DUONG-NAU', 0.020),
 ('DM-TP-HEO-XE', 1, 'DM-NVL-SOT-BBQ', 0.100),
 ('DM-TP-GA-TAY', 1, 'DM-NVL-GA-TAY', 1.350),
 ('DM-TP-GA-TAY', 1, 'DM-NVL-MUOI', 0.018),
 ('DM-TP-GA-TAY', 1, 'DM-NVL-TIEU', 0.008),
 ('DM-TP-GA-TAY', 1, 'DM-NVL-PAPRIKA', 0.006),
 ('DM-TP-GA-TAY', 1, 'DM-NVL-BO', 0.030),
 ('DM-TP-XUC-XICH', 1, 'DM-NVL-XUC-XICH', 1.000),
 ('DM-TP-XUC-XICH', 1, 'DM-NVL-SOT-BBQ', 0.010),
 ('DM-TP-DAU-HAM', 1, 'DM-NVL-DAU-TRANG', 0.055),
 ('DM-TP-DAU-HAM', 1, 'DM-NVL-HANH-TAY', 0.020),
 ('DM-TP-DAU-HAM', 1, 'DM-NVL-SOT-BBQ', 0.030),
 ('DM-TP-DAU-HAM', 1, 'DM-NVL-DUONG-NAU', 0.005),
 ('DM-TP-DAU-HAM', 1, 'DM-NVL-MUOI', 0.001),
 ('DM-TP-COLESLAW', 1, 'DM-NVL-BAP-CAI', 0.090),
 ('DM-TP-COLESLAW', 1, 'DM-NVL-CA-ROT', 0.020),
 ('DM-TP-COLESLAW', 1, 'DM-NVL-MAYONNAISE', 0.025),
 ('DM-TP-COLESLAW', 1, 'DM-NVL-GIAM-TAO', 0.005),
 ('DM-TP-COLESLAW', 1, 'DM-NVL-DUONG', 0.003),
 ('DM-TP-COLESLAW', 1, 'DM-NVL-MUOI', 0.001),
 ('DM-TP-SALAD-KHOAI', 1, 'DM-NVL-KHOAI-TAY', 0.150),
 ('DM-TP-SALAD-KHOAI', 1, 'DM-NVL-MAYONNAISE', 0.025),
 ('DM-TP-SALAD-KHOAI', 1, 'DM-NVL-MU-TAT', 0.005),
 ('DM-TP-SALAD-KHOAI', 1, 'DM-NVL-HANH-TAY', 0.010),
 ('DM-TP-SALAD-KHOAI', 1, 'DM-NVL-MUOI', 0.001),
 ('DM-TP-SALAD-KHOAI', 1, 'DM-NVL-TIEU', 0.001),
 ('DM-TP-DUA-CHUA', 1, 'DM-NVL-DUA-LEO', 0.080),
 ('DM-TP-DUA-CHUA', 1, 'DM-NVL-GIAM-TAO', 0.025),
 ('DM-TP-DUA-CHUA', 1, 'DM-NVL-DUONG', 0.008),
 ('DM-TP-DUA-CHUA', 1, 'DM-NVL-MUOI', 0.002),
 ('DM-TP-BANH-BAP', 1, 'DM-NVL-BOT-BAP', 0.035),
 ('DM-TP-BANH-BAP', 1, 'DM-NVL-BOT-MI', 0.020),
 ('DM-TP-BANH-BAP', 1, 'DM-NVL-SUA', 0.030),
 ('DM-TP-BANH-BAP', 1, 'DM-NVL-BO', 0.010),
 ('DM-TP-BANH-BAP', 1, 'DM-NVL-TRUNG', 0.100),
 ('DM-TP-BANH-BAP', 1, 'DM-NVL-DUONG', 0.008),
 ('DM-TP-BANH-BAP', 1, 'DM-NVL-MUOI', 0.001),
 ('DM-TP-PUDDING', 1, 'DM-NVL-CHUOI', 0.050),
 ('DM-TP-PUDDING', 1, 'DM-NVL-SUA', 0.090),
 ('DM-TP-PUDDING', 1, 'DM-NVL-TRUNG', 0.100),
 ('DM-TP-PUDDING', 1, 'DM-NVL-DUONG', 0.015),
 ('DM-TP-PUDDING', 1, 'DM-NVL-BOT-MI', 0.006),
 ('DM-TP-PUDDING', 1, 'DM-NVL-VANI', 0.001),
 ('DM-TP-BRISKET', 2, 'DM-NVL-UC-BO', 1.800),
 ('DM-TP-BRISKET', 2, 'DM-NVL-MUOI', 0.020),
 ('DM-TP-BRISKET', 2, 'DM-NVL-TIEU', 0.020),
 ('DM-TP-BRISKET', 2, 'DM-NVL-PAPRIKA', 0.010)
) AS v(product_code,version,material_code,quantity);

-- Dừng nếu nhóm 01 còn thiếu, không âm thầm tạo công thức mất nguyên liệu.
DO $$
BEGIN
 IF EXISTS (
  SELECT 1 FROM demo_bbq_boms v LEFT JOIN "Product" p ON p.code=v.product_code
  WHERE p.id IS NULL OR p."supplyType"<>'PRODUCED' OR p.status<>'ACTIVE'
 ) THEN RAISE EXCEPTION 'Thiếu thành phẩm nhóm 01 hoặc thành phẩm không còn hoạt động/tự chế biến.'; END IF;
 IF EXISTS (
  SELECT 1 FROM demo_bbq_bom_lines v LEFT JOIN "Material" m ON m.code=v.material_code
  WHERE m.id IS NULL OR m.status<>'ACTIVE'
 ) THEN RAISE EXCEPTION 'Thiếu NVL nhóm 01 hoặc NVL đã ngừng sử dụng.'; END IF;
 IF NOT EXISTS (
  SELECT 1 FROM "Employee" e JOIN "Account" a ON a.id=e."accountId"
  WHERE a.username='demo.bbq.beptruong' AND a.status='ACTIVE' AND e.status='ACTIVE'
 ) THEN RAISE EXCEPTION 'Chưa có hồ sơ hoạt động cho demo.bbq.beptruong; chạy nhóm 01 trước.'; END IF;
 IF EXISTS (
  SELECT 1 FROM demo_bbq_boms v JOIN "Product" p ON p.code=v.product_code
  JOIN "Bom" b ON b."productId"=p.id AND b.version=v.version
  WHERE b.id<>(substr(md5('demo-bbq-bom:'||v.product_code||':'||v.version::text),1,12)||'4'||substr(md5('demo-bbq-bom:'||v.product_code||':'||v.version::text),14,3)||'a'||substr(md5('demo-bbq-bom:'||v.product_code||':'||v.version::text),18,15))::uuid
 ) THEN RAISE EXCEPTION 'Số phiên bản BOM đã được sử dụng bởi công thức khác. Không ghi đè công thức đang có.'; END IF;
END $$;

INSERT INTO "Bom" (id,"productId",version,"outputQuantity","effectiveAt",status,"createdById")
SELECT (substr(md5('demo-bbq-bom:'||v.product_code||':'||v.version::text),1,12)||'4'||substr(md5('demo-bbq-bom:'||v.product_code||':'||v.version::text),14,3)||'a'||substr(md5('demo-bbq-bom:'||v.product_code||':'||v.version::text),18,15))::uuid,
 p.id,v.version,1,TIMESTAMPTZ '2026-01-01 00:00:00+07',v.status,e.id
FROM demo_bbq_boms v JOIN "Product" p ON p.code=v.product_code
JOIN "Account" a ON a.username='demo.bbq.beptruong'
JOIN "Employee" e ON e."accountId"=a.id
ON CONFLICT (id) DO NOTHING;

INSERT INTO "BomLine" (id,"bomId","materialId",quantity)
SELECT (substr(md5('demo-bbq-bom-line:'||v.product_code||':'||v.version::text||':'||v.material_code),1,12)||'4'||substr(md5('demo-bbq-bom-line:'||v.product_code||':'||v.version::text||':'||v.material_code),14,3)||'a'||substr(md5('demo-bbq-bom-line:'||v.product_code||':'||v.version::text||':'||v.material_code),18,15))::uuid,
 b.id,m.id,v.quantity
FROM demo_bbq_bom_lines v
JOIN "Product" p ON p.code=v.product_code
JOIN "Bom" b ON b."productId"=p.id AND b.version=v.version
JOIN "Material" m ON m.code=v.material_code
ON CONFLICT (id) DO NOTHING;


-- Xem danh sách công thức vừa nhập; đơn vị lấy đúng từ danh mục.
SELECT p.code,p.name,b.version,b.status,b."outputQuantity",u.symbol AS output_unit,
       b."effectiveAt",COUNT(l.id) AS material_count
FROM "Bom" b JOIN "Product" p ON p.id=b."productId"
JOIN "Unit" u ON u.id=p."unitId" LEFT JOIN "BomLine" l ON l."bomId"=b.id
WHERE p.code IN (
 'DM-TP-BRISKET','DM-TP-SUON-HEO','DM-TP-HEO-XE','DM-TP-GA-TAY','DM-TP-XUC-XICH',
 'DM-TP-DAU-HAM','DM-TP-COLESLAW','DM-TP-SALAD-KHOAI','DM-TP-DUA-CHUA',
 'DM-TP-BANH-BAP','DM-TP-PUDDING'
)
GROUP BY p.id,p.code,p.name,b.id,b.version,b.status,b."outputQuantity",u.symbol,b."effectiveAt"
ORDER BY p.code,b.version;

-- Ví dụ: 1 kg brisket dùng 1,800 kg ức bò sống và gia vị.
-- Giao lệnh 5 kg brisket sẽ tính 9 kg ức bò sống theo tỉ lệ.
-- Bánh bắp/pudding: 0,100 quả trứng cho 1 đơn vị là định mức phân bổ;
-- chọn mẻ 10,20,... phần/ly để lượng trứng cho mẻ là số nguyên.
-- Chạy lại giữ trạng thái/nội dung BOM đã tồn tại, không đặt lại ACTIVE/DRAFT.


