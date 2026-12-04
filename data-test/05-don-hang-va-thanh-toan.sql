-- 05-don-hang-va-thanh-toan.sql
-- Hướng dẫn khi sửa hoặc đưa file cho AI
-- Giá dòng là ảnh chụp tại thời điểm bán. Tổng thanh toán phải bằng tổng dòng trừ giảm giá; chỉ đơn hoàn thành mới ghi thanh toán và trừ tồn bán.
-- Giữ lượt dùng khuyến mãi khớp số hóa đơn dùng, theo thời gian hiệu lực, giá trị tối thiểu và trần giảm.
-- Đơn khách APPROVED trỏ về đơn POS đúng món, giá, lượng; PENDING chưa ghi thanh toán hoặc xuất kho. Giữ thời điểm vào đơn, gửi món, thu tiền theo thứ tự.
-- Giữ cấu trúc bảng tạm và khóa tham chiếu. BEGIN/COMMIT ở file đầu mối.

-- Thành viên và khuyến mãi cho cả ca vận hành lẫn lịch sử.
CREATE TEMP TABLE demo_bbq_members ON COMMIT DROP AS
SELECT i AS seq,pg_temp.dm04_id('customer:'||i) AS id,
       '089900'||lpad(i::text,4,'0') AS phone,
       (ARRAY['Nguyễn','Trần','Lê','Phạm','Võ','Đặng','Bùi'])[1+mod(i-1,7)]
       || ' ' || (ARRAY['Thanh An','Bảo Châu','Minh Khôi','Thu Trang','Gia Hân',
                        'Thảo Nguyên','Đức Mạnh','Anh Thư','Quốc Việt','Khánh Linh','Hoàng Ân'])[1+mod(i-1,11)] AS name,
       CASE WHEN mod(i*7,20)<12 THEN 'TP. Hồ Chí Minh'
            ELSE (ARRAY['Hà Nội','Đà Nẵng','Cần Thơ','Hải Phòng'])[1+mod(i,4)] END AS city,
       CASE WHEN mod(i,11)=0 THEN 'INACTIVE' ELSE 'ACTIVE' END AS status
FROM demo_bbq_scale CROSS JOIN LATERAL generate_series(1,members) i;

INSERT INTO "Customer" (id,phone,name,city,address,"passwordHash",status,"createdAt")
SELECT id,phone,name,city,CASE WHEN mod(seq,6)=0 THEN '' ELSE
       (12+mod(seq*37,268))||' '||(CASE city
        WHEN 'TP. Hồ Chí Minh' THEN ARRAY['Nguyễn Huệ, Quận 1','Lê Văn Sỹ, Quận 3','Phan Xích Long, Phú Nhuận','Võ Văn Ngân, Thủ Đức']
        WHEN 'Hà Nội' THEN ARRAY['Phố Huế, Hai Bà Trưng','Chùa Láng, Đống Đa','Duy Tân, Cầu Giấy']
        WHEN 'Đà Nẵng' THEN ARRAY['Bạch Đằng, Hải Châu','Nguyễn Văn Thoại, Sơn Trà','Trần Phú, Hải Châu']
        WHEN 'Cần Thơ' THEN ARRAY['Đại lộ Hòa Bình, Ninh Kiều','Nguyễn Văn Cừ, Ninh Kiều','Cách Mạng Tháng Tám, Bình Thủy']
        ELSE ARRAY['Lạch Tray, Ngô Quyền','Tô Hiệu, Lê Chân','Điện Biên Phủ, Hồng Bàng']
       END)[1+mod(seq/4,3)] END,
       'scrypt$a59c663119b3a51c28a1bd3a9daec114$04bd9f603c66645815e49d85b6182ddb7fee8b9fa61c49e59291aad95ee807c915a7e530a5bc45a834a8ed0a8332e5687ee85981ec109cc1f181084387760360',status,CURRENT_TIMESTAMP-INTERVAL '100 days'
FROM demo_bbq_members;

INSERT INTO "RolePermission" ("roleId","permissionId")
SELECT r.id,p.id FROM "Role" r CROSS JOIN "Permission" p
WHERE r.name='DEMO BBQ - Quản lý nhà hàng' AND p.code='promotion:manage'
ON CONFLICT DO NOTHING;

INSERT INTO "Promotion" (id,code,name,category,"discountType","discountValue","minOrderAmount",
 "maxDiscountAmount","usageLimit","usedCount","startAt","endAt",status,"productId",description,"createdAt")
SELECT pg_temp.dm04_id('promo:'||v.code),v.code,v.name,v.category,v.kind,v.value,v.minimum,
 v.cap,v.lim,v.used,CURRENT_TIMESTAMP+v.start_day*INTERVAL '1 day',
 CURRENT_TIMESTAMP+v.end_day*INTERVAL '1 day',v.status,p.id,v.description,CURRENT_TIMESTAMP-INTERVAL '105 days'
FROM (VALUES
 ('DM-HIST-10','Giảm 10% hóa đơn','ORDER','PERCENT',10,0,NULL,NULL,0,-100,20,'ACTIVE',NULL,'Áp dụng trên một phần lịch sử bán.'),
 ('DM-ORDER-40K','Giảm 40.000 cho hóa đơn từ 400.000','ORDER','FIXED',40000,400000,NULL,NULL,0,-5,20,'ACTIVE',NULL,'Kiểm tra ngưỡng tối thiểu.'),
 ('DM-PRODUCT-15','Giảm 15% brisket','PRODUCT','PERCENT',15,0,60000,NULL,0,-5,20,'ACTIVE','BRISKET','Giảm theo món, tối đa 60.000.'),
 ('DM-PRODUCT-SODA','Giảm 5.000 soda chanh','PRODUCT','FIXED',5000,0,NULL,NULL,0,-3,15,'ACTIVE','SODA-CHANH','Giảm tiền cố định theo món.'),
 ('DM-VOUCHER-25K','Voucher giảm 25.000','VOUCHER','FIXED',25000,150000,NULL,30,0,-5,20,'ACTIVE',NULL,'Yêu cầu hóa đơn đủ 150.000.'),
 ('DM-VOUCHER-FULL','Ưu đãi khách đặt trước','VOUCHER','PERCENT',10,0,50000,5,0,-100,14,'ACTIVE',NULL,'Ưu đãi giới hạn 5 hóa đơn.'),
 ('DM-VOUCHER-OLD','Voucher hết hạn','VOUCHER','FIXED',20000,100000,NULL,20,0,-25,-2,'ACTIVE',NULL,'Kiểm tra ngày kết thúc.'),
 ('DM-VOUCHER-SOON','Voucher sắp mở','VOUCHER','PERCENT',20,200000,80000,10,0,3,30,'ACTIVE',NULL,'Kiểm tra ngày bắt đầu.'),
 ('DM-VOUCHER-OFF','Voucher tạm dừng','VOUCHER','FIXED',15000,100000,NULL,10,0,-4,14,'INACTIVE',NULL,'Kiểm tra trạng thái tạm dừng.')
) v(code,name,category,kind,value,minimum,cap,lim,used,start_day,end_day,status,product_code,description)
LEFT JOIN "Product" p ON p.code='DM-TP-'||v.product_code;

-- G. ĐƠN ĐÃ TRẢ TIỀN, giá dòng được lưu độc lập với giá hiện tại.
CREATE TEMP TABLE dm04_sale_lines (
 sale_id uuid, line_id uuid, product_id uuid, qty numeric(18,3), price numeric(18,2)
) ON COMMIT DROP;
DO $$
DECLARE i integer; n integer; v record; p record; s uuid; ln uuid;
 made date; today date; paid_time timestamptz; opened_at timestamptz; price numeric; amount numeric;
 history_count integer; history_index integer; worker uuid; member uuid; promo uuid;
 discount numeric; voucher text; table_id uuid;
 alloc record; left_qty numeric; take_qty numeric;
BEGIN
 SELECT count INTO n FROM dm04_paid_count;
 IF n<1 OR n>200 THEN RAISE EXCEPTION 'Số đơn mẫu phải từ 1 đến 200; thay số lượng thì phải cân đối lại tồn.'; END IF;
 SELECT x.made_day,x.today INTO made,today FROM dm04_context x;
 SELECT historical_sales INTO history_count FROM demo_bbq_scale;
 FOR i IN 1..(n+history_count) LOOP
  history_index:=i-n;
  IF i>n THEN
   SELECT paid_at INTO STRICT paid_time FROM demo_bbq_history WHERE seq=history_index;
  ELSIF i<=n/2 OR CURRENT_TIMESTAMP<(today+TIME '12:00') AT TIME ZONE 'Asia/Ho_Chi_Minh' THEN
   paid_time:=((made+TIME '21:24')+i*INTERVAL '4 minutes') AT TIME ZONE 'Asia/Ho_Chi_Minh';
  ELSE paid_time:=LEAST(
   ((today+CASE WHEN i<=n*3/4 THEN TIME '12:00' ELSE TIME '18:00' END)
      +(i-CASE WHEN i<=n*3/4 THEN n/2 ELSE n*3/4 END)*INTERVAL '12 minutes') AT TIME ZONE 'Asia/Ho_Chi_Minh',
   CURRENT_TIMESTAMP-(n-i+1)*INTERVAL '2 minutes'); END IF;
  opened_at:=paid_time-(14+mod(i*11,24))*INTERVAL '1 minute';
  IF i<=n THEN
   opened_at:=GREATEST(opened_at,(made+TIME '21:00') AT TIME ZONE 'Asia/Ho_Chi_Minh');
  ELSE
   opened_at:=GREATEST(opened_at,((paid_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::date+TIME '11:20') AT TIME ZONE 'Asia/Ho_Chi_Minh');
  END IF;
  s:=pg_temp.dm04_id('paid-sale:'||i);
  worker:=pg_temp.dm04_person(CASE WHEN mod(i,3)=0 THEN 'phucvu2' ELSE 'phucvu1' END);
  member:=NULL;
  IF mod(i*7,13)<7 THEN
   SELECT id INTO member FROM demo_bbq_members
   WHERE seq=1+mod(i*17,(SELECT members FROM demo_bbq_scale)) AND status='ACTIVE';
  END IF;
  table_id:=NULL;
  IF mod(i,5)<>0 THEN
   SELECT id INTO table_id FROM "DiningTable" t WHERE t.name NOT IN ('BBQ-A01','BBQ-A02','BBQ-A03')
    AND t.status='ACTIVE' AND NOT EXISTS (
      SELECT 1 FROM "Sale" prior WHERE prior."tableId"=t.id
       AND prior."createdAt"<paid_time AND prior."closedAt">opened_at
    )
   ORDER BY md5(t.name||':'||i) LIMIT 1;
  END IF;
  INSERT INTO "Sale" (id,code,status,"createdAt","closedAt","createdById","closedById","customerId","tableId",version)
  VALUES(s,'DM04-PAID-'||lpad(i::text,3,'0'),'COMPLETED',opened_at,paid_time,
   worker,pg_temp.dm04_person('thungan'),member,table_id,2);
  FOR v IN
   SELECT code,CASE WHEN qty<1 THEN qty+(mod(i/3,3)-1)*0.05
                    WHEN i IN (4,11,18,28) THEN 2 ELSE qty END
   FROM dm04_paid_menu WHERE i<=n AND pattern=mod(i,3)
   UNION ALL SELECT code,qty FROM dm03_history_baskets WHERE seq=history_index
   UNION ALL SELECT 'GA-TAY',0.15 WHERE i<=n AND mod(i,5)=0
   UNION ALL SELECT 'XUC-XICH',1 WHERE i<=n AND mod(i,4)=0
   UNION ALL SELECT 'BANH-BAP',1 WHERE i<=n AND mod(i,6)=0
   UNION ALL SELECT 'PUDDING',1 WHERE i<=n AND mod(i,7)=0
   UNION ALL SELECT 'DUA-CHUA',1 WHERE i<=n AND mod(i,8)=0
  LOOP
   SELECT * INTO STRICT p FROM "Product" WHERE code='DM-TP-'||v.code;
   ln:=pg_temp.dm04_id('paid-line:'||i||':'||v.code);
   price:=CASE WHEN v.code='BRISKET' AND i<=n/2 THEN 920000 ELSE p."sellingPrice" END;
   INSERT INTO "SaleLine" (id,"saleId","productId","productName",quantity,"unitPrice","sentAt","sentById",batch,note)
   VALUES(ln,s,p.id,p.name,v.qty,price,opened_at+INTERVAL '4 minutes',worker,1,'');
   INSERT INTO dm04_sale_lines VALUES(s,ln,p.id,v.qty,price);
   -- Phân bổ FEFO tại quầy; chỉ trừ lúc thanh toán.
   left_qty:=v.qty;
   FOR alloc IN SELECT l.id,SUM(m.quantity) AS available FROM "ProductLot" l
    JOIN "ProductLotMovement" m ON m."lotId"=l.id AND m.location='STORE' AND m."postedAt"<=paid_time
    WHERE l."productId"=p.id AND l."expiryDate">=(paid_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
    GROUP BY l.id ORDER BY l."expiryDate",l.code
   LOOP
    take_qty:=LEAST(left_qty,GREATEST(0,alloc.available));IF take_qty<=0 THEN CONTINUE; END IF;
    INSERT INTO "ProductLotMovement" (id,"lotId",location,quantity,"postedAt","saleLineId")
    VALUES(pg_temp.dm04_id('sold-lot:'||ln||':'||alloc.id),alloc.id,'STORE',-take_qty,paid_time,ln);
    left_qty:=left_qty-take_qty;EXIT WHEN left_qty=0;
   END LOOP;
   IF left_qty>0 THEN RAISE EXCEPTION 'Thiếu tồn quầy cho đơn %, món %. Giảm số đơn/khẩu phần hoặc tăng lượng chuyển ở khối A.',i,v.code; END IF;
   INSERT INTO "StoreMovement" (id,"productId",quantity,"movementType","postedAt","saleLineId")
   VALUES(pg_temp.dm04_id('sold:'||ln),p.id,v.qty,'SALE',paid_time,ln);
  END LOOP;
  SELECT round(SUM(l.qty*l.price),2) INTO amount FROM dm04_sale_lines l WHERE l.sale_id=s;
  promo:=NULL; discount:=0; voucher:=NULL;
  IF history_index BETWEEN history_count-4 AND history_count THEN
   SELECT id INTO STRICT promo FROM "Promotion" WHERE code='DM-VOUCHER-FULL';
   discount:=LEAST(50000,round(amount*0.10,2)); voucher:='DM-VOUCHER-FULL';
  ELSIF mod(i,7)=0 THEN
   SELECT id INTO STRICT promo FROM "Promotion" WHERE code='DM-HIST-10';
   discount:=round(amount*0.10,2);
  ELSIF i<=n AND mod(i,5)=0 AND amount>=150000 THEN
   SELECT id INTO STRICT promo FROM "Promotion" WHERE code='DM-VOUCHER-25K';
   discount:=25000; voucher:='DM-VOUCHER-25K';
  END IF;
  UPDATE "Sale" SET "subtotalAmount"=amount,"discountAmount"=discount,"promotionId"=promo,"voucherCode"=voucher
  WHERE id=s;
  UPDATE "Promotion" SET "usedCount"="usedCount"+1 WHERE id=promo;
  INSERT INTO "Payment" (id,"saleId",amount,method,status,"paidAt","receivedById")
  VALUES(pg_temp.dm04_id('payment:'||i),s,amount-discount,
   CASE WHEN mod(i*13,19)<12 THEN 'TRANSFER' ELSE 'CASH' END,'PAID',paid_time,pg_temp.dm04_person('thungan'));
 END LOOP;
END $$;

-- H. ĐƠN MỞ + LỊCH SỬ BỎ MÓN. Không tạo thanh toán/biến động cho đơn mở.
DO $$
DECLARE v record; item record; s uuid; t uuid; p record; at0 timestamptz; ln uuid;
BEGIN
 at0:=CURRENT_TIMESTAMP-INTERVAL '30 minutes';
 FOR v IN SELECT sale_key,table_name,bool_or(confirmed) AS confirmed FROM dm04_open_lines GROUP BY sale_key,table_name LOOP
  t:=NULL;IF v.table_name IS NOT NULL THEN SELECT id INTO STRICT t FROM "DiningTable" WHERE name=v.table_name;END IF;
  s:=pg_temp.dm04_id('open-sale:'||v.sale_key);
  INSERT INTO "Sale" (id,code,status,"tableId","createdAt","createdById",version)
  VALUES(s,'DM04-'||v.sale_key,CASE WHEN v.confirmed THEN 'CONFIRMED' ELSE 'DRAFT' END,t,at0,pg_temp.dm04_person('phucvu1'),1);
  FOR item IN SELECT * FROM dm04_open_lines WHERE sale_key=v.sale_key LOOP
   SELECT * INTO STRICT p FROM "Product" WHERE code='DM-TP-'||item.code;
   INSERT INTO "SaleLine" (id,"saleId","productId","productName",quantity,"unitPrice","sentAt","sentById",batch,note)
   VALUES(pg_temp.dm04_id('open-line:'||v.sale_key||':'||item.code),s,p.id,p.name,item.qty,p."sellingPrice",
    CASE WHEN item.confirmed THEN at0+INTERVAL '2 minutes' ELSE NULL END,
    CASE WHEN item.confirmed THEN pg_temp.dm04_person('phucvu1') ELSE NULL END,
    CASE WHEN item.confirmed THEN 1 ELSE NULL END,
    CASE WHEN v.sale_key='THIEU-HANG' THEN 'Khách muốn 10 kg; nháp chưa giữ hàng, cần giảm theo lượng có sẵn.' ELSE '' END);
  END LOOP;
 END LOOP;
 -- Một dòng đã bỏ hoàn toàn trong đơn CHO-THU, còn audit để xem.
 SELECT * INTO STRICT p FROM "Product" WHERE code='DM-TP-GA-TAY';
 ln:=pg_temp.dm04_id('cancelled-line-on-open');s:=pg_temp.dm04_id('open-sale:CHO-THU');
 INSERT INTO "SaleLine" (id,"saleId","productId","productName",quantity,"unitPrice","sentAt","sentById",batch,note)
 VALUES(ln,s,p.id,p.name,0,p."sellingPrice",at0,pg_temp.dm04_person('phucvu1'),1,'Khách bỏ món trước khi sử dụng.');
 INSERT INTO "SaleLineChange" (id,"saleLineId","previousQuantity",quantity,reason,"changedAt","changedById")
 VALUES(pg_temp.dm04_id('cancelled-line-audit'),ln,0.25,0.25,'Khách đổi ý, chưa dùng món.',at0+INTERVAL '5 minutes',pg_temp.dm04_person('phucvu1'));
 -- Một đơn hủy toàn bộ, không có payment hoặc xuất kho.
 s:=pg_temp.dm04_id('cancelled-sale');
 INSERT INTO "Sale" (id,code,status,"createdAt","closedAt","createdById","closedById",version)
 VALUES(s,'DM04-HUY-KHACH-DOI-Y','CANCELLED',at0,at0+INTERVAL '10 minutes',pg_temp.dm04_person('phucvu1'),pg_temp.dm04_person('quanly'),2);
 ln:=pg_temp.dm04_id('cancelled-sale-line');
 INSERT INTO "SaleLine" (id,"saleId","productId","productName",quantity,"unitPrice",note) VALUES(ln,s,p.id,p.name,0,p."sellingPrice",'');
 INSERT INTO "SaleLineChange" (id,"saleLineId","previousQuantity",quantity,reason,"changedAt","changedById")
 VALUES(pg_temp.dm04_id('cancelled-sale-audit'),ln,0.5,0.5,'Khách rời cửa hàng trước khi xác nhận món.',at0+INTERVAL '10 minutes',pg_temp.dm04_person('quanly'));
END $$;

-- I. HOÀN/HỦY CỬA HÀNG: có PENDING / APPROVED / REJECTED.
DO $$
DECLARE v record; p uuid; l uuid; a uuid; avail numeric; t timestamptz;
BEGIN
 t:=CURRENT_TIMESTAMP;
 FOR v IN SELECT * FROM (VALUES
  ('HOAN-NUOC','COCA',2::numeric,'RETURN','APPROVED','Lon còn nguyên, đã nhận hoàn về kho.'),
  ('HUY-COLESLAW','COLESLAW',1::numeric,'WASTE','APPROVED','Món bị đổ tại quầy, không sử dụng lại.'),
  ('HOAN-CHO','NUOC-SUOI',2::numeric,'RETURN','PENDING','Nước đóng chai chưa mở, chờ kho nhận hoàn.'),
  ('HUY-CHO','DAU-HAM',1::numeric,'WASTE','PENDING','Một phần bị đổ, tách riêng chờ duyệt.'),
  ('HOAN-TU-CHOI','SUON-HEO',0.1::numeric,'RETURN','REJECTED','Không nhận hoàn; tiếp tục bảo quản phục vụ tại quầy.')
 ) z(k,code,qty,kind,status,reason) LOOP
  SELECT id INTO STRICT p FROM "Product" WHERE code='DM-TP-'||v.code;
  SELECT lot.id INTO l FROM "ProductLot" lot JOIN "ProductLotMovement" m ON m."lotId"=lot.id AND m.location='STORE'
  WHERE lot."productId"=p AND lot."expiryDate">=(SELECT today FROM dm04_context)
  GROUP BY lot.id HAVING SUM(m.quantity)>=v.qty ORDER BY lot."expiryDate",lot.code LIMIT 1;
  IF l IS NULL THEN RAISE EXCEPTION 'Không đủ lô cửa hàng để mô phỏng %.',v.k;END IF;
  a:=pg_temp.dm04_id('adjust:'||v.k);
  INSERT INTO "StoreAdjustment" (id,"productId","lotId",quantity,kind,status,reason,"requestedAt","approvedAt","requestedById","reviewedById")
  VALUES(a,p,l,v.qty,v.kind,v.status,v.reason,t,
   CASE WHEN v.status='PENDING' THEN NULL ELSE t END,pg_temp.dm04_person('quanly'),
   CASE WHEN v.status='PENDING' THEN NULL ELSE pg_temp.dm04_person('kho') END);
  IF v.status='APPROVED' THEN
   INSERT INTO "StoreMovement" (id,"productId",quantity,"movementType","postedAt","adjustmentId") VALUES(pg_temp.dm04_id('adjust-store:'||a),p,v.qty,v.kind,t,a);
   INSERT INTO "ProductLotMovement" (id,"lotId",location,quantity,"postedAt","adjustmentId") VALUES(pg_temp.dm04_id('adjust-ledger-store:'||a),l,'STORE',-v.qty,t,a);
   IF v.kind='RETURN' THEN
    INSERT INTO "ProductMovement" (id,"productId",quantity,"movementType","postedAt","storeAdjustmentId") VALUES(pg_temp.dm04_id('adjust-warehouse:'||a),p,v.qty,'HOAN_CUA_HANG',t,a);
    INSERT INTO "ProductLotMovement" (id,"lotId",location,quantity,"postedAt","adjustmentId") VALUES(pg_temp.dm04_id('adjust-ledger-warehouse:'||a),l,'WAREHOUSE',v.qty,t,a);
   END IF;
  END IF;
 END LOOP;
END $$;

-- J. HỦY LÔ HẾT HẠN TẠI KHO: giữ lô và chứng từ, không xóa lịch sử.
DO $$
DECLARE l record; w uuid; wl uuid; qty numeric; d uuid;
BEGIN
 SELECT lot.* INTO l FROM "MaterialLot" lot WHERE code='DM03-LO-SUA-HET-HAN';
 IF l.id IS NOT NULL THEN
  SELECT COALESCE(SUM(CASE WHEN m."toSource"='TRONG_KHO' THEN m.quantity ELSE 0 END-CASE WHEN m."fromSource"='TRONG_KHO' THEN m.quantity ELSE 0 END),0) INTO qty FROM "MaterialMovement" m WHERE m."lotId"=l.id;
  IF qty>0 THEN
   w:=pg_temp.dm04_id('expired-milk');wl:=pg_temp.dm04_id('expired-milk-line');
   INSERT INTO "Waste" (id,reason,status,"reportedById","reviewedById","approvedAt") VALUES(w,'Sữa hết hạn; hủy toàn bộ số dư của lô.','APPROVED',pg_temp.dm04_person('nvkho'),pg_temp.dm04_person('kho'),CURRENT_TIMESTAMP);
   INSERT INTO "WasteLine" (id,"wasteId","sourceType","lotId",quantity) VALUES(wl,w,'TRONG_KHO',l.id,qty);
   INSERT INTO "MaterialMovement" (id,"lotId","wasteLineId",quantity,"fromSource","toSource") VALUES(pg_temp.dm04_id('expired-milk-move'),l.id,wl,qty,'TRONG_KHO','DA_HUY');
  END IF;
 END IF;
 SELECT lot.* INTO l FROM "ProductLot" lot WHERE code='DM03-LO-TP-COCA-HET-HAN';
 IF l.id IS NOT NULL THEN
  SELECT COALESCE(SUM(quantity),0) INTO qty FROM "ProductLotMovement" WHERE "lotId"=l.id AND location='WAREHOUSE';
  IF qty>0 THEN
   d:=pg_temp.dm04_id('expired-coke');
   INSERT INTO "ProductLotDisposal" (id,"lotId",quantity,reason,"createdById") VALUES(d,l.id,qty,'Nước đóng lon hết hạn, hủy tại kho.',pg_temp.dm04_person('kho'));
   INSERT INTO "ProductMovement" (id,"productId",quantity,"movementType","lotDisposalId") VALUES(pg_temp.dm04_id('expired-coke-move'),l."productId",qty,'HUY_LO',d);
   INSERT INTO "ProductLotMovement" (id,"lotId",location,quantity,"disposalId") VALUES(pg_temp.dm04_id('expired-coke-ledger'),l.id,'WAREHOUSE',-qty,d);
  END IF;
 END IF;
END $$;

-- J2. Đơn khách mới, từ chối và đã duyệt vào POS.
CREATE TEMP TABLE demo_bbq_customer_queue ON COMMIT DROP AS
SELECT i AS seq,pg_temp.dm04_id('customer-queue:'||i) AS id,m.id AS member_id,
       m.name,m.phone,t.id AS table_id,
       CASE WHEN i>pending_customer_orders THEN 'REJECTED' ELSE 'PENDING' END AS status,
       CASE WHEN i<=pending_customer_orders THEN CURRENT_TIMESTAMP-(2+mod(i*7,36))*INTERVAL '1 minute'
            ELSE CURRENT_TIMESTAMP-(1+mod(i,3))*INTERVAL '1 day'-mod(i*11,70)*INTERVAL '1 minute'
       END AS created_at
FROM demo_bbq_scale CROSS JOIN LATERAL generate_series(1,pending_customer_orders+8) i
LEFT JOIN demo_bbq_members m ON m.seq=1+mod(i-1,members) AND m.status='ACTIVE' AND mod(i,3)<>0
LEFT JOIN "DiningTable" t ON t.name=(ARRAY['BBQ-A02','BBQ-A04','BBQ-A05','BBQ-B01','BBQ-C01'])[1+mod(i,5)]
 AND t.status='ACTIVE' AND mod(i,4)<>0;

INSERT INTO "CustomerOrder" (id,code,status,"customerName","customerPhone",note,"rejectReason",
 "createdAt","reviewedAt","tableId","customerId","reviewedById")
SELECT id,'DM04-KH-'||status||'-'||lpad(seq::text,3,'0'),status,coalesce(name,'Khách vãng lai'),phone,
       CASE WHEN table_id IS NULL THEN 'Nhờ đóng gói mang đi.'
            WHEN mod(seq,5)=0 THEN 'Vui lòng để sốt riêng.'
            WHEN mod(seq,7)=0 THEN 'Cho xin thêm ly.'
            ELSE '' END,
       CASE WHEN status='REJECTED' THEN (ARRAY['Khách báo đã đổi món.',
         'Món khách chọn đã hết trong ca.','Khách gửi trùng và đã xác nhận giữ đơn trước.'])[1+mod(seq,3)] END,
       created_at,CASE WHEN status='REJECTED' THEN created_at+(2+mod(seq,6))*INTERVAL '1 minute' END,table_id,member_id,
       CASE WHEN status='REJECTED' THEN pg_temp.dm04_person('phucvu2') END
FROM demo_bbq_customer_queue;

INSERT INTO "CustomerOrderLine" (id,"orderId","productId","productName",quantity,"unitPrice")
SELECT pg_temp.dm04_id('queue-line:'||q.seq||':'||v.code),q.id,p.id,p.name,v.qty,p."sellingPrice"
FROM demo_bbq_customer_queue q
CROSS JOIN LATERAL (VALUES
 (1,(ARRAY['SODA-CHANH','TRA-DAO','COCA','NUOC-SUOI','TRA-O-LONG','SODA-GUNG'])[1+mod(q.seq,6)],
    (1+mod(q.seq*7,3))::numeric),
 (2,(ARRAY['BRISKET','SUON-HEO','HEO-XE','XUC-XICH','GA-TAY'])[1+mod(q.seq,5)],
    CASE WHEN mod(q.seq,5)=3 THEN 2 ELSE 0.20+0.05*mod(q.seq,5) END),
 (3,(ARRAY['COOKIE','MOUSSE','HAT-RANG','KHOAI-GION','COLESLAW','DAU-HAM','DUA-CHUA'])[1+mod(q.seq,7)],1),
 (4,'SALAD-KHOAI',2)
) v(position,code,qty)
JOIN "Product" p ON p.code='DM-TP-'||v.code
WHERE v.position=1 OR (v.position=2 AND mod(q.seq,4)<>0)
   OR (v.position=3 AND mod(q.seq,3)<>1) OR (v.position=4 AND mod(q.seq,11)=0);

-- Dòng đơn đã duyệt giữ món, giá và số lượng của lần gửi món ở POS.
INSERT INTO "CustomerOrder" (id,code,status,"customerName","customerPhone","createdAt","reviewedAt",
 "tableId","customerId","saleId","reviewedById")
SELECT pg_temp.dm04_id('customer-approved:'||s.code),'DM04-KH-DUYET-'||s.code,'APPROVED',
       coalesce(c.name,'Khách vãng lai'),c.phone,s."createdAt"-INTERVAL '2 minutes',s."createdAt",
       s."tableId",s."customerId",s.id,s."createdById"
FROM "Sale" s LEFT JOIN "Customer" c ON c.id=s."customerId"
WHERE mod(substring(s.code FROM '^DM04-PAID-([0-9]{3})$')::int,6)=0
   OR s.id=pg_temp.dm04_id('open-sale:CHO-THU');

INSERT INTO "CustomerOrderLine" (id,"orderId","productId","productName",quantity,"unitPrice",note)
SELECT pg_temp.dm04_id('approved-line:'||l.id),o.id,l."productId",l."productName",l.quantity,l."unitPrice",l.note
FROM "CustomerOrder" o JOIN "SaleLine" l ON l."saleId"=o."saleId"
WHERE o.code LIKE 'DM04-KH-DUYET-DM04-%' AND l.quantity>0 AND l.batch=1;

