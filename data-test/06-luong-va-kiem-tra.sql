-- 06-luong-va-kiem-tra.sql
-- Hướng dẫn khi sửa hoặc đưa file cho AI
-- Mỗi tháng/năm chỉ có một bảng lương. Kỳ đang mở dùng ngày công đã qua; kỳ chốt không vượt 26 ngày công. Giữ công thức lương theo ứng dụng.
-- Giữ các kiểm tra tồn, thanh toán và lượt dùng khuyến mãi. Nếu kiểm tra báo lỗi, sửa dữ liệu nguồn hoặc quan hệ thay vì bỏ kiểm tra.
-- Giữ cấu trúc bảng tạm và khóa tham chiếu. BEGIN/COMMIT ở file đầu mối.

-- J3. Bảng lương tháng hiện tại và 5 tháng trước. Giữ kỳ có sẵn nếu trùng tháng.
INSERT INTO "PayrollSheet" (id,code,month,year,status,note,"createdAt","finalizedAt","createdById")
SELECT pg_temp.dm04_id('payroll:'||to_char(period,'YYYY-MM')),
       'DM-LUONG-'||to_char(period,'YYYY-MM'),extract(month FROM period),extract(year FROM period),
       CASE WHEN i=0 THEN 'DRAFT' ELSE 'FINALIZED' END,'Bảng lương mẫu BBQ.',
       LEAST(CURRENT_TIMESTAMP,(period+INTERVAL '14 days') AT TIME ZONE 'Asia/Ho_Chi_Minh'),
       CASE WHEN i>0 THEN (period+INTERVAL '1 month'-INTERVAL '1 day') AT TIME ZONE 'Asia/Ho_Chi_Minh' END,
       pg_temp.dm04_person('admin')
FROM dm04_context CROSS JOIN generate_series(0,5) i
CROSS JOIN LATERAL (SELECT date_trunc('month',today::timestamp)-i*INTERVAL '1 month' AS period) d
ON CONFLICT (year,month) DO NOTHING;

WITH employee_pay AS (
 SELECT e.id, row_number() OVER (ORDER BY e.code) AS seq, r.name AS role
 FROM "Employee" e JOIN "Account" a ON a.id=e."accountId"
 JOIN "Role" r ON r.id=a."roleId" JOIN demo_bbq_people v ON v.username=a.username
 WHERE e.status='ACTIVE'
), amounts AS (
 SELECT s.id AS sheet_id,e.id AS employee_id,
        CASE WHEN s.status='DRAFT' THEN GREATEST(0,LEAST(26,extract(day FROM x.today)-mod(e.seq,3)))
             ELSE 21+mod(e.seq+s.month,11)/2.0 END AS days,
        CASE WHEN e.role LIKE '%Quản lý%' THEN 12500000
             WHEN e.role LIKE '%Trưởng bếp%' THEN 14500000
             WHEN e.role LIKE '%chế biến%' THEN 9600000
             WHEN e.role LIKE '%Thu ngân%' THEN 8500000
             WHEN e.role LIKE '%Admin%' THEN 11200000 ELSE 7500000 END AS salary,
        CASE WHEN s.status='DRAFT' THEN 0 ELSE mod(e.seq,4)*250000 END AS allowance,
        CASE WHEN s.status='FINALIZED' AND mod(e.seq+s.month,3)=0 THEN 300000+mod(e.seq,4)*150000 ELSE 0 END AS bonus,
        CASE WHEN s.status='FINALIZED' AND mod(e.seq+s.month,9)=0 THEN 150000 ELSE 0 END AS deduction
 FROM "PayrollSheet" s CROSS JOIN employee_pay e
 CROSS JOIN dm04_context x
 WHERE s.id=pg_temp.dm04_id('payroll:'||s.year||'-'||lpad(s.month::text,2,'0'))
)
INSERT INTO "PayrollLine" (id,"sheetId","employeeId","workDays","baseSalary",allowance,"salesBonus",deduction,"netSalary",note)
SELECT pg_temp.dm04_id('payroll-line:'||sheet_id||':'||employee_id),sheet_id,employee_id,days,
       salary,allowance,bonus,deduction,round(salary*days/26+allowance+bonus-deduction,2),
       CASE WHEN deduction>0 THEN 'Có khoản khấu trừ mẫu' ELSE '' END
FROM amounts;

-- K. RÀNG BUỘC CÂN ĐỐI TRƯỚC COMMIT (không sửa/che tồn âm).
DO $$
BEGIN
 IF EXISTS (
  SELECT 1 FROM "Promotion" p
  WHERE p.code LIKE 'DM-%' AND p."usedCount"<>(SELECT count(*) FROM "Sale" s WHERE s."promotionId"=p.id)
 ) THEN RAISE EXCEPTION 'Số lượt khuyến mãi lệch với hóa đơn.'; END IF;
 IF EXISTS (
  SELECT 1 FROM "Sale" s LEFT JOIN "Payment" p ON p."saleId"=s.id
  WHERE s.code LIKE 'DM04-PAID-%' AND (p.id IS NULL OR p.amount<>s."subtotalAmount"-s."discountAmount"
    OR p."paidAt"<>s."closedAt" OR s."createdAt">s."closedAt" OR p."paidAt">CURRENT_TIMESTAMP)
 ) THEN RAISE EXCEPTION 'Số tiền hoặc thời điểm thanh toán mâu thuẫn với hóa đơn.'; END IF;
 IF EXISTS(SELECT 1 FROM "MaterialLot" l JOIN "MaterialMovement" m ON m."lotId"=l.id
 GROUP BY l.id HAVING SUM(CASE WHEN m."toSource"='TRONG_KHO' THEN m.quantity ELSE 0 END-CASE WHEN m."fromSource"='TRONG_KHO' THEN m.quantity ELSE 0 END)<0)
 THEN RAISE EXCEPTION 'NVL âm: điều chỉnh lượng mẻ ở A hoặc nhập thêm NVL.';END IF;
 IF EXISTS(SELECT 1 FROM "ProductLotMovement" GROUP BY "lotId",location HAVING SUM(quantity)<0)
 THEN RAISE EXCEPTION 'Tồn thành phẩm theo lô âm; cân đối lại chuyển/bán/hoàn-hủy.';END IF;
 IF EXISTS (
  SELECT 1
  FROM (
   SELECT sum(sum(quantity)) OVER (PARTITION BY "lotId",location ORDER BY "postedAt") AS available
   FROM "ProductLotMovement" GROUP BY "lotId",location,"postedAt"
  ) ledger WHERE ledger.available<0
 ) THEN RAISE EXCEPTION 'Tồn lô âm tại thời điểm ghi sổ.'; END IF;
 IF EXISTS (
  SELECT 1 FROM "ProductLotMovement" m JOIN "ProductLot" l ON l.id=m."lotId"
  WHERE m."saleLineId" IS NOT NULL AND (
   m."postedAt"<l."createdAt" OR (m."postedAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date>l."expiryDate"
  )
 ) THEN RAISE EXCEPTION 'Hóa đơn dùng lô chưa nhập hoặc đã hết hạn.'; END IF;
 IF EXISTS(
  SELECT 1 FROM "Product" p
  LEFT JOIN LATERAL (SELECT COALESCE(SUM(quantity),0) q FROM "ProductLotMovement" m JOIN "ProductLot" l ON l.id=m."lotId" WHERE l."productId"=p.id AND m.location='STORE' AND l."expiryDate">=(SELECT today FROM dm04_context)) st ON true
  LEFT JOIN LATERAL (SELECT COALESCE(SUM(sl.quantity),0) q FROM "SaleLine" sl JOIN "Sale" s ON s.id=sl."saleId" WHERE sl."productId"=p.id AND sl."sentAt" IS NOT NULL AND s.status='CONFIRMED') held ON true
  LEFT JOIN LATERAL (SELECT COALESCE(SUM(quantity),0) q FROM "StoreAdjustment" WHERE "productId"=p.id AND status='PENDING') adj ON true
  WHERE p.code LIKE 'DM-TP-%' AND st.q<held.q+adj.q
 ) THEN RAISE EXCEPTION 'Đơn xác nhận/phiếu chờ giữ quá lượng tại quầy. Giảm lượng khối C hoặc tăng lượng chuyển khối A.';END IF;
END $$;

-- =====================================================================
-- KẾT QUẢ: xem tại pgAdmin; đây là truy vấn đọc, có thể chạy lại riêng.
-- =====================================================================
SELECT status,count(*) FROM "Sale" WHERE code LIKE 'DM04-%' GROUP BY status ORDER BY status;
SELECT status,count(*) FROM "CustomerOrder" WHERE code LIKE 'DM04-KH-%' GROUP BY status ORDER BY status;
SELECT status,count(*) FROM "PayrollSheet" WHERE code LIKE 'DM-LUONG-%' GROUP BY status ORDER BY status;
SELECT p.code,p.name,o.status,o.quantity,e.name AS worker
FROM "ProductionOrder" o JOIN "Bom" b ON b.id=o."bomId" JOIN "Product" p ON p.id=b."productId"
JOIN "Employee" e ON e.id=o."assignedToId"
WHERE o.id IN (SELECT pg_temp.dm04_id('order:'||s) FROM unnest(ARRAY['BRISKET','SUON-HEO','HEO-XE','GA-TAY','XUC-XICH','DAU-HAM','COLESLAW','SALAD-KHOAI','DUA-CHUA','BANH-BAP','PUDDING']) s)
OR o.id IN (pg_temp.dm04_id('open-order:PLAN'),pg_temp.dm04_id('open-order:RECEIVED'),pg_temp.dm04_id('open-order:WORKING'))
ORDER BY p.code,o.status;
SELECT COUNT(*) AS paid_orders,SUM(p.amount) AS total_paid
FROM "Payment" p JOIN "Sale" s ON s.id=p."saleId" WHERE s.code LIKE 'DM04-PAID-%';

-- CÁCH XEM TRÊN WEB:
-- demo.bbq.bep1/bep2: Lệnh chế biến -> Làm việc / Chờ xử lý / Lịch sử.
-- demo.bbq.kho: phiếu cấp chờ/từ chối, hoàn/hao hụt, nghiệm thu xúc xích,
--              phiếu chuyển brisket đang chờ; hủy lô chuối hết hạn còn lại.
-- demo.bbq.quanly: Tồn cửa hàng -> hết bánh bắp/pudding tại quầy,
--                 xem hoàn/hủy đang chờ và lịch sử đã xử lý.
-- demo.bbq.phucvu1: A01 chờ thu, A02 gọi thêm, A03 nháp thiếu hàng.
-- demo.bbq.thungan: thu tiền A01, không cần ghi số đã phục vụ.
-- Báo cáo: chọn 12 tuần gần nhất để xem các ca trưa/tối, đơn tại bàn và mang đi.
--          Hóa đơn BBQ lịch sử có lô nhập NVL tối hôm trước và mẻ chuyển quầy trước giờ bán.
-- Toàn bộ tài khoản mới nhóm 01 dùng mật khẩu BbqDemo2026!.
-- Ghi chú sửa tay: muốn thêm món, thêm dòng A và bảo đảm có Product + BOM;
-- muốn thêm món vào đơn thì thêm B/C. Tồn và tổng tiền được tính theo dữ liệu.
-- Để thử bản chỉnh sửa, chạy bản ghép --rollback theo README.md.
