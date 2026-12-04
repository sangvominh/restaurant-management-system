-- Thêm tình huống vào bộ BBQ đang chạy. Đổi mã đợt DM-EX01 khi tạo một bộ bổ sung khác.
-- Giữ mỗi mã đơn duy nhất, mỗi món một lần trong giỏ, giá lấy từ danh mục hiện tại.
-- Đơn chờ được xét theo tồn còn hạn và lượng đang giữ, chưa trừ kho hay thu tiền.
BEGIN;
SELECT pg_advisory_xact_lock(8112028);

CREATE TEMP TABLE extra_orders ON COMMIT DROP AS
SELECT * FROM (VALUES
 ('DM-EX01-01','Đỗ Mai Chi','BBQ-B02', 4,'Cho riêng xốt BBQ và thêm hai ly.','', '{"BRISKET":0.35,"COLESLAW":2,"SODA-CHANH":2}'::jsonb),
 ('DM-EX01-02','Phan Hoàng Sơn',NULL, 8,'Hai túi riêng, túi nước để ngoài.','', '{"HEO-XE":0.25,"DUA-CHUA":1,"TRA-DAO":1}'::jsonb),
 ('DM-EX01-03','Hà Thu Uyên','BBQ-C01',11,'Nhóm bốn người, món ăn kèm lên trước.','', '{"SUON-HEO":0.35,"XUC-XICH":2,"SALAD-KHOAI":2,"NUOC-SUOI":4}'::jsonb),
 ('DM-EX01-04','Vũ Thanh Hải',NULL, 2,'Đóng gói để khách ghé lấy.','', '{"XUC-XICH":3,"KHOAI-GION":1,"COCA-ZERO":2}'::jsonb),
 ('DM-EX01-05','Ngô Tú Anh','BBQ-A04',15,'Bổ sung món tráng miệng cho hai người.','', '{"MOUSSE":2,"TAO-EP":1}'::jsonb),
 ('DM-EX01-06','Huỳnh Minh Khang','BBQ-A06', 6,'Cho thêm đĩa để chia món.','', '{"GA-TAY":0.20,"DAU-HAM":2,"TRA-O-LONG":2}'::jsonb),
 ('DM-EX01-07','Lâm Bảo Trân',NULL, 840,'Lấy tại quầy sau giờ làm.','Khách gọi báo đổi giờ và hủy phiếu này.', '{"HEO-XE":0.30,"COLESLAW":2,"COCA":2}'::jsonb),
 ('DM-EX01-08','Tạ Đức Minh','BBQ-B03',1460,'Để riêng phần ăn kèm.','Khách đổi món và đã gửi lại yêu cầu.', '{"BRISKET":0.20,"DAU-HAM":1,"NUOC-KHOANG":1}'::jsonb)
) v(code,guest,table_name,minutes_ago,note,reject_reason,basket);

DO $$
BEGIN
 IF current_database() <> 'restaurant_mrp' OR current_user <> 'restaurant'
    OR NOT EXISTS (SELECT 1 FROM "Employee" e JOIN "Account" a ON a.id=e."accountId"
                   WHERE a.username='demo.bbq.phucvu2' AND e.status='ACTIVE' AND a.status='ACTIVE')
 THEN RAISE EXCEPTION 'Cần database Docker local đã nạp bộ demo BBQ và có nhân viên phục vụ hoạt động.'; END IF;
 IF EXISTS (
  SELECT 1 FROM extra_orders o CROSS JOIN LATERAL jsonb_each_text(o.basket) line
  LEFT JOIN "Product" p ON p.code='DM-TP-'||line.key AND p.status='ACTIVE'
  WHERE p.id IS NULL OR line.value::numeric<=0 OR line.value::numeric<>round(line.value::numeric,3)
 ) THEN RAISE EXCEPTION 'Kiểm tra mã món đang bán và số lượng của các giỏ bổ sung.'; END IF;
END $$;

WITH available AS (
 SELECT p.id,
        coalesce(stock.qty,0)-coalesce(held.qty,0)-coalesce(adjustments.qty,0) AS qty
 FROM "Product" p
 LEFT JOIN LATERAL (
  SELECT sum(m.quantity) AS qty FROM "ProductLot" l JOIN "ProductLotMovement" m ON m."lotId"=l.id
  WHERE l."productId"=p.id AND m.location='STORE' AND m."postedAt"<=CURRENT_TIMESTAMP
    AND l."expiryDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
 ) stock ON true
 LEFT JOIN LATERAL (
  SELECT sum(l.quantity) AS qty FROM "SaleLine" l JOIN "Sale" s ON s.id=l."saleId"
  WHERE l."productId"=p.id AND l."sentAt" IS NOT NULL AND s.status='CONFIRMED'
 ) held ON true
 LEFT JOIN LATERAL (
  SELECT sum(a.quantity) AS qty FROM "StoreAdjustment" a WHERE a."productId"=p.id AND a.status='PENDING'
 ) adjustments ON true
), inserted AS (
 INSERT INTO "CustomerOrder" (id,code,status,"customerName",note,"rejectReason","createdAt","reviewedAt","tableId","reviewedById")
 SELECT gen_random_uuid(),o.code,CASE WHEN o.reject_reason='' THEN 'PENDING' ELSE 'REJECTED' END,o.guest,o.note,
        nullif(o.reject_reason,''),CURRENT_TIMESTAMP-o.minutes_ago*INTERVAL '1 minute',
        CASE WHEN o.reject_reason<>'' THEN CURRENT_TIMESTAMP-(o.minutes_ago-4)*INTERVAL '1 minute' END,
        t.id,CASE WHEN o.reject_reason<>'' THEN reviewer.id END
 FROM extra_orders o
 LEFT JOIN "DiningTable" t ON t.name=o.table_name AND t.status='ACTIVE'
 CROSS JOIN (
  SELECT e.id FROM "Employee" e JOIN "Account" a ON a.id=e."accountId" WHERE a.username='demo.bbq.phucvu2'
 ) reviewer
 WHERE (o.table_name IS NULL OR t.id IS NOT NULL)
   AND (o.reject_reason<>'' OR NOT EXISTS (
    SELECT 1 FROM jsonb_each_text(o.basket) line
    JOIN "Product" p ON p.code='DM-TP-'||line.key
    JOIN available a ON a.id=p.id
    WHERE a.qty<line.value::numeric
   ))
 ON CONFLICT (code) DO NOTHING
 RETURNING id,code
), lines AS (
 INSERT INTO "CustomerOrderLine" (id,"orderId","productId","productName",quantity,"unitPrice")
 SELECT gen_random_uuid(),i.id,p.id,p.name,line.value::numeric,p."sellingPrice"
 FROM inserted i JOIN extra_orders o USING (code)
 CROSS JOIN LATERAL jsonb_each_text(o.basket) line
 JOIN "Product" p ON p.code='DM-TP-'||line.key
 RETURNING id
)
SELECT (SELECT count(*) FROM inserted) AS added_orders,
       (SELECT count(*) FROM lines) AS added_lines,
       (SELECT count(*) FROM extra_orders o JOIN "CustomerOrder" c USING (code)) AS already_present,
       (SELECT count(*) FROM extra_orders)
       -(SELECT count(*) FROM inserted)
       -(SELECT count(*) FROM extra_orders o JOIN "CustomerOrder" c USING (code)) AS skipped;

\if :dry_run
ROLLBACK;
\else
COMMIT;
\endif
