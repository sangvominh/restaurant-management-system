-- 04-kho-va-bep.sql
-- Hướng dẫn khi sửa hoặc đưa file cho AI
-- Đổi nguồn hàng, giá nhập, mốc nhận và hạn dùng ở các bảng tạm. Mỗi lô phải trỏ đúng mặt hàng và chứng từ nguồn; DRAFT không phát sinh tồn.
-- Thứ tự thời gian là nhập NVL, cấp, chế biến, nghiệm thu, chuyển quầy, bán. Lô bán phải có tồn tại quầy và còn hạn tại ngày bán.
-- Giữ các dòng sổ tổng và sổ theo lô đối ứng khi thay quy trình. Lô lịch sử dùng lượng theo giỏ ở file 03, tránh gõ lại lượng bằng tay.
-- Giữ cấu trúc bảng tạm và khóa tham chiếu. BEGIN/COMMIT ở file đầu mối.

CREATE TEMP TABLE dm03_context ON COMMIT DROP AS
 SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day;
-- Có thể thay biểu thức ngày ở trên bằng DATE 'YYYY-MM-DD' để tự chọn ngày mẫu.
CREATE TEMP TABLE dm03_receipts ON COMMIT DROP AS
SELECT * FROM (VALUES
 ('DM03-NVL-BO', 'DM-NCC-THIT-BO', -1, 'POSTED', 'Nhập nguyên liệu chuẩn bị mẻ BBQ; dữ liệu demo.'),
 ('DM03-NVL-HEO', 'DM-NCC-THIT-HEO', -1, 'POSTED', 'Nhập nguyên liệu chuẩn bị mẻ BBQ; dữ liệu demo.'),
 ('DM03-NVL-GIA-CAM', 'DM-NCC-GIA-CAM', -1, 'POSTED', 'Nhập nguyên liệu chuẩn bị mẻ BBQ; dữ liệu demo.'),
 ('DM03-NVL-RAU', 'DM-NCC-RAU-CU', -1, 'POSTED', 'Nhập nguyên liệu chuẩn bị mẻ BBQ; dữ liệu demo.'),
 ('DM03-NVL-GV', 'DM-NCC-GIA-VI', -1, 'POSTED', 'Nhập nguyên liệu chuẩn bị mẻ BBQ; dữ liệu demo.'),
 ('DM03-NVL-BO-02', 'DM-NCC-THIT-BO', -5, 'POSTED', 'Lô bò nhận trước, hạn gần hơn để thử ưu tiên FEFO.'),
 ('DM03-NVL-RAU-02', 'DM-NCC-RAU-CU', -2, 'POSTED', 'Lô bắp cải hết hạn hôm nay để thử cảnh báo.'),
 ('DM03-NVL-GV-02', 'DM-NCC-GIA-VI', -3, 'POSTED', 'Lô sữa gần hạn để thử FEFO.'),
 ('DM03-NVL-GV-CU', 'DM-NCC-GIA-VI', -10, 'POSTED', 'Lô sữa nhập từ trước, nay hết hạn; giữ nguyên để thử hủy lô.'),
 ('DM03-NVL-RAU-CU', 'DM-NCC-RAU-CU', -6, 'POSTED', 'Lô chuối đã hết hạn; không dùng cho chế biến.'),
 ('DM03-NVL-NHAP', 'DM-NCC-THIT-BO', 0, 'DRAFT', 'Nhân viên kho lập nháp, quản lý chưa ghi sổ; chưa tăng tồn.')
) AS v(code,supplier_code,received_offset,status,note);
CREATE TEMP TABLE dm03_materials ON COMMIT DROP AS
SELECT * FROM (VALUES
 ('DM03-NVL-BO', 'DM-NVL-UC-BO', 40, 320000, 10, 'DM03-LO-UC-BO-01'),
 ('DM03-NVL-BO', 'DM-NVL-SUON-BO', 3, 350000, 10, 'DM03-LO-SUON-BO-01'),
 ('DM03-NVL-HEO', 'DM-NVL-SUON-HEO', 30, 150000, 7, 'DM03-LO-SUON-HEO-01'),
 ('DM03-NVL-HEO', 'DM-NVL-VAI-HEO', 30, 115000, 7, 'DM03-LO-VAI-HEO-01'),
 ('DM03-NVL-HEO', 'DM-NVL-XUC-XICH', 80, 28000, 14, 'DM03-LO-XUC-XICH-01'),
 ('DM03-NVL-GIA-CAM', 'DM-NVL-GA-TAY', 12, 220000, 7, 'DM03-LO-GA-TAY-01'),
 ('DM03-NVL-RAU', 'DM-NVL-BAP-CAI', 12, 25000, 5, 'DM03-LO-BAP-CAI-01'),
 ('DM03-NVL-RAU', 'DM-NVL-CA-ROT', 5, 30000, 7, 'DM03-LO-CA-ROT-01'),
 ('DM03-NVL-RAU', 'DM-NVL-KHOAI-TAY', 15, 35000, 10, 'DM03-LO-KHOAI-TAY-01'),
 ('DM03-NVL-RAU', 'DM-NVL-HANH-TAY', 5, 28000, 10, 'DM03-LO-HANH-TAY-01'),
 ('DM03-NVL-RAU', 'DM-NVL-DUA-LEO', 8, 25000, 5, 'DM03-LO-DUA-LEO-01'),
 ('DM03-NVL-RAU', 'DM-NVL-CHUOI', 5, 22000, 4, 'DM03-LO-CHUOI-01'),
 ('DM03-NVL-RAU', 'DM-NVL-TOI', 2, 60000, 20, 'DM03-LO-TOI-01'),
 ('DM03-NVL-GV', 'DM-NVL-MUOI', 10, 12000, 180, 'DM03-LO-MUOI-01'),
 ('DM03-NVL-GV', 'DM-NVL-TIEU', 3, 180000, 180, 'DM03-LO-TIEU-01'),
 ('DM03-NVL-GV', 'DM-NVL-PAPRIKA', 2, 220000, 180, 'DM03-LO-PAPRIKA-01'),
 ('DM03-NVL-GV', 'DM-NVL-DUONG-NAU', 5, 45000, 180, 'DM03-LO-DUONG-NAU-01'),
 ('DM03-NVL-GV', 'DM-NVL-GIAM-TAO', 5, 65000, 180, 'DM03-LO-GIAM-TAO-01'),
 ('DM03-NVL-GV', 'DM-NVL-SOT-BBQ', 10, 85000, 90, 'DM03-LO-SOT-BBQ-01'),
 ('DM03-NVL-GV', 'DM-NVL-MAYONNAISE', 5, 75000, 90, 'DM03-LO-MAYONNAISE-01'),
 ('DM03-NVL-GV', 'DM-NVL-MU-TAT', 2, 90000, 90, 'DM03-LO-MU-TAT-01'),
 ('DM03-NVL-GV', 'DM-NVL-DAU-TRANG', 10, 65000, 120, 'DM03-LO-DAU-TRANG-01'),
 ('DM03-NVL-GV', 'DM-NVL-BOT-BAP', 8, 45000, 120, 'DM03-LO-BOT-BAP-01'),
 ('DM03-NVL-GV', 'DM-NVL-BOT-MI', 8, 25000, 120, 'DM03-LO-BOT-MI-01'),
 ('DM03-NVL-GV', 'DM-NVL-SUA', 12, 30000, 14, 'DM03-LO-SUA-01'),
 ('DM03-NVL-GV', 'DM-NVL-BO', 4, 180000, 90, 'DM03-LO-BO-01'),
 ('DM03-NVL-GV', 'DM-NVL-TRUNG', 100, 3500, 14, 'DM03-LO-TRUNG-01'),
 ('DM03-NVL-GV', 'DM-NVL-DUONG', 8, 25000, 180, 'DM03-LO-DUONG-01'),
 ('DM03-NVL-GV', 'DM-NVL-VANI', 0.3, 600000, 180, 'DM03-LO-VANI-01'),
 ('DM03-NVL-BO-02', 'DM-NVL-UC-BO', 10, 315000, 2, 'DM03-LO-UC-BO-02'),
 ('DM03-NVL-RAU-02', 'DM-NVL-BAP-CAI', 3, 24000, 0, 'DM03-LO-BAP-CAI-CAN-HAN'),
 ('DM03-NVL-GV-02', 'DM-NVL-SUA', 4, 29000, 1, 'DM03-LO-SUA-CAN-HAN'),
 ('DM03-NVL-GV-CU', 'DM-NVL-SUA', 1, 28000, -1, 'DM03-LO-SUA-HET-HAN'),
 ('DM03-NVL-RAU-CU', 'DM-NVL-CHUOI', 0.5, 20000, -1, 'DM03-LO-CHUOI-HET-HAN'),
 ('DM03-NVL-NHAP', 'DM-NVL-UC-BO', 7.5, 325000, 8, 'DM03-LO-UC-BO-NHAP')
) AS v(receipt_code,material_code,quantity,unit_price,expiry_offset,lot_code);

-- Dùng định mức của từng mẻ để lập phiếu nhập nguyên liệu từ đúng nhà cung cấp.
INSERT INTO dm03_materials
SELECT 'DM03-LS-'||to_char(b.day,'YYYYMMDD')||'-'||substr(src.supplier_code,8),
       l.material_code,sum(round(bl.quantity*b.qty,3)),l.unit_price,b.day-x.day+2,
       'LS-'||to_char(b.day,'YYYYMMDD')||'-'||substr(l.material_code,8)
FROM dm03_history_batches b CROSS JOIN dm03_context x
JOIN "Product" p ON p.code='DM-TP-'||b.code
JOIN "Bom" recipe ON recipe."productId"=p.id AND recipe.status='ACTIVE'
JOIN "BomLine" bl ON bl."bomId"=recipe.id
JOIN "Material" m ON m.id=bl."materialId"
JOIN dm03_materials l ON l.material_code=m.code
JOIN dm03_receipts src ON src.code=l.receipt_code AND src.received_offset=-1 AND src.status='POSTED'
WHERE round(bl.quantity*b.qty,3)>0
GROUP BY b.day,src.supplier_code,l.material_code,l.unit_price,x.day;

INSERT INTO dm03_receipts
SELECT DISTINCT 'DM03-LS-'||to_char(b.day,'YYYYMMDD')||'-'||substr(s.code,8),
       s.code,b.day-x.day,'POSTED','Nguyên liệu cho mẻ BBQ trong ngày.'
FROM dm03_history_batches b CROSS JOIN dm03_context x CROSS JOIN "Supplier" s
WHERE EXISTS (
 SELECT 1 FROM dm03_materials m
 WHERE m.receipt_code='DM03-LS-'||to_char(b.day,'YYYYMMDD')||'-'||substr(s.code,8)
);
CREATE TEMP TABLE dm03_product_receipts ON COMMIT DROP AS
SELECT * FROM (VALUES
 ('DM03-TP-LICH-SU', -85, 'POSTED', 'Nhập thực phẩm đóng gói và đồ uống cho lịch sử bán hàng.'),
 ('DM03-TP-CU', -30, 'POSTED', 'Lô đồ uống nhập trước để kiểm tra FEFO.'),
 ('DM03-TP-MOI', -1, 'POSTED', 'Bổ sung đồ uống đóng chai/lon; nhập mua trực tiếp.'),
 ('DM03-TP-HET-HAN', -180, 'POSTED', 'Lô Coca-Cola nhập trước, nay hết hạn; thử hủy lô tại kho.'),
 ('DM03-TP-NHAP', 0, 'DRAFT', 'Nháp nhập nước suối, chưa tăng tồn và chưa tạo lô thành phẩm.')
) AS v(code,received_offset,status,note);
CREATE TEMP TABLE dm03_products ON COMMIT DROP AS
SELECT * FROM (VALUES
 ('DM03-TP-CU', 'DM-TP-COCA', 'DM03-LO-TP-COCA-CU', 96, 11000, -90, 30),
 ('DM03-TP-MOI', 'DM-TP-COCA', 'DM03-LO-TP-COCA-MOI', 24, 11000, -7, 180),
 ('DM03-TP-CU', 'DM-TP-COCA-ZERO', 'DM03-LO-TP-COCA-ZERO-CU', 48, 11500, -90, 30),
 ('DM03-TP-MOI', 'DM-TP-COCA-ZERO', 'DM03-LO-TP-COCA-ZERO-MOI', 24, 11500, -7, 180),
 ('DM03-TP-CU', 'DM-TP-NUOC-SUOI', 'DM03-LO-TP-NUOC-SUOI-CU', 120, 5000, -90, 30),
 ('DM03-TP-MOI', 'DM-TP-NUOC-SUOI', 'DM03-LO-TP-NUOC-SUOI-MOI', 60, 5000, -7, 180),
 ('DM03-TP-CU', 'DM-TP-TRA-O-LONG', 'DM03-LO-TP-TRA-O-LONG-CU', 48, 10500, -90, 30),
 ('DM03-TP-MOI', 'DM-TP-TRA-O-LONG', 'DM03-LO-TP-TRA-O-LONG-MOI', 24, 10500, -7, 180),
 ('DM03-TP-HET-HAN', 'DM-TP-COCA', 'DM03-LO-TP-COCA-HET-HAN', 6, 10000, -300, -1),
 ('DM03-TP-NHAP', 'DM-TP-NUOC-SUOI', 'DM03-LO-TP-NUOC-SUOI-NHAP', 48, 5000, -7, 180),
 ('DM03-TP-MOI', 'DM-TP-MOUSSE', 'DM03-LO-TP-MOUSSE', 18, 36000, -2, 3)
) AS v(receipt_code,product_code,lot_code,quantity,unit_price,manufactured_offset,expiry_offset);

INSERT INTO dm03_products
SELECT 'DM03-TP-LICH-SU','DM-TP-'||p.code,'DM03-LO-LICH-SU-'||p.code,
       CASE WHEN p.code='TRA-VAI' THEN 4 ELSE coalesce(h.qty,0)+24 END,
       p.cost,-95,CASE WHEN p.code IN ('COOKIE','HAT-RANG','KHOAI-GION') THEN 23 ELSE 120 END
FROM demo_bbq_purchased p
LEFT JOIN (SELECT code,sum(qty) AS qty FROM dm03_history_baskets GROUP BY code) h USING (code)
WHERE p.status='ACTIVE' AND p.code<>'MOUSSE';

-- Không ghi chồng nhóm 03 đã nhập, kể cả khi bạn đã sửa/ghi sổ nháp trên web.
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM "MaterialReceipt" r JOIN dm03_receipts v ON v.code=r.code)
 OR EXISTS(SELECT 1 FROM "ProductReceipt" r JOIN dm03_product_receipts v ON v.code=r.code)
 THEN RAISE EXCEPTION 'Nhóm 03 đã có phiếu trong DB. Không nhập lại để tránh cộng tồn hai lần.'; END IF;
 IF EXISTS(SELECT 1 FROM dm03_materials v LEFT JOIN "Material" m ON m.code=v.material_code WHERE m.id IS NULL OR m.status<>'ACTIVE')
 THEN RAISE EXCEPTION 'Thiếu NVL hoạt động của nhóm 01.'; END IF;
 IF EXISTS(SELECT 1 FROM dm03_products v LEFT JOIN "Product" p ON p.code=v.product_code WHERE p.id IS NULL OR p.status<>'ACTIVE' OR p."supplyType"<>'PURCHASED')
 THEN RAISE EXCEPTION 'Thiếu thành phẩm nhập mua hoạt động của nhóm 01.'; END IF;
 IF EXISTS(SELECT 1 FROM (SELECT supplier_code FROM dm03_receipts UNION SELECT 'DM-NCC-DO-UONG') v LEFT JOIN "Supplier" s ON s.code=v.supplier_code WHERE s.id IS NULL OR s.status<>'ACTIVE')
 THEN RAISE EXCEPTION 'Thiếu nhà cung cấp hoạt động của nhóm 01.'; END IF;
 IF (SELECT COUNT(*) FROM "Employee" e JOIN "Account" a ON a.id=e."accountId" WHERE a.username IN ('demo.bbq.nvkho','demo.bbq.kho') AND a.status='ACTIVE' AND e.status='ACTIVE')<>2
 THEN RAISE EXCEPTION 'Cần tài khoản và hồ sơ hoạt động demo.bbq.nvkho, demo.bbq.kho của nhóm 01.'; END IF;
END $$;

-- A. NVL: nháp có chi tiết/lô nhưng không có biến động tăng tồn.
INSERT INTO "MaterialReceipt" (id,code,"receivedAt",status,note,"supplierId","createdById")
SELECT (substr(md5('dm03-receipt:'||v.code),1,12)||'4'||substr(md5('dm03-receipt:'||v.code),14,3)||'a'||substr(md5('dm03-receipt:'||v.code),18,15))::uuid,v.code,
 CASE WHEN v.status='DRAFT' THEN CURRENT_TIMESTAMP
      WHEN v.code LIKE 'DM03-LS-%' THEN ((x.day+v.received_offset-1)+TIME '17:00') AT TIME ZONE 'Asia/Ho_Chi_Minh'
      ELSE ((x.day+v.received_offset)+TIME '08:00') AT TIME ZONE 'Asia/Ho_Chi_Minh' END,
 v.status,v.note,s.id,e.id
FROM dm03_receipts v CROSS JOIN dm03_context x
JOIN "Supplier" s ON s.code=v.supplier_code
JOIN "Account" a ON a.username='demo.bbq.nvkho'
JOIN "Employee" e ON e."accountId"=a.id;

INSERT INTO "MaterialLot" (id,code,"materialId","expiryDate")
SELECT (substr(md5('dm03-material-lot:'||v.lot_code),1,12)||'4'||substr(md5('dm03-material-lot:'||v.lot_code),14,3)||'a'||substr(md5('dm03-material-lot:'||v.lot_code),18,15))::uuid,v.lot_code,m.id,x.day+v.expiry_offset
FROM dm03_materials v CROSS JOIN dm03_context x JOIN "Material" m ON m.code=v.material_code;

INSERT INTO "MaterialReceiptLine" (id,"receiptId","lotId",quantity,"unitPrice")
SELECT (substr(md5('dm03-material-line:'||v.lot_code),1,12)||'4'||substr(md5('dm03-material-line:'||v.lot_code),14,3)||'a'||substr(md5('dm03-material-line:'||v.lot_code),18,15))::uuid,r.id,l.id,v.quantity,v.unit_price
FROM dm03_materials v JOIN "MaterialReceipt" r ON r.code=v.receipt_code
JOIN "Material" m ON m.code=v.material_code
JOIN "MaterialLot" l ON l."materialId"=m.id AND l.code=v.lot_code;

INSERT INTO "MaterialMovement" (id,"lotId","receiptLineId",quantity,"fromSource","toSource","postedAt")
SELECT (substr(md5('dm03-material-move:'||v.lot_code),1,12)||'4'||substr(md5('dm03-material-move:'||v.lot_code),14,3)||'a'||substr(md5('dm03-material-move:'||v.lot_code),18,15))::uuid,l."lotId",l.id,l.quantity,'BEN_NGOAI','TRONG_KHO',r."receivedAt"
FROM dm03_materials v JOIN "MaterialReceipt" r ON r.code=v.receipt_code
JOIN "MaterialReceiptLine" l ON l."receiptId"=r.id
JOIN "MaterialLot" lot ON lot.id=l."lotId" AND lot.code=v.lot_code
WHERE r.status='POSTED';

-- B. Đồ uống nhập mua: ghi cả sổ tổng và sổ theo lô WAREHOUSE.
INSERT INTO "ProductReceipt" (id,code,"receivedAt",status,note,"supplierId","createdById","postedById","postedAt")
SELECT (substr(md5('dm03-product-receipt:'||v.code),1,12)||'4'||substr(md5('dm03-product-receipt:'||v.code),14,3)||'a'||substr(md5('dm03-product-receipt:'||v.code),18,15))::uuid,v.code,
 CASE WHEN v.status='DRAFT' THEN CURRENT_TIMESTAMP ELSE ((x.day+v.received_offset)+TIME '09:00') AT TIME ZONE 'Asia/Ho_Chi_Minh' END,
 v.status,v.note,s.id,e.id,
 CASE WHEN v.status='POSTED' THEN manager.id ELSE NULL END,
 CASE WHEN v.status='POSTED' THEN ((x.day+v.received_offset)+TIME '09:00') AT TIME ZONE 'Asia/Ho_Chi_Minh' ELSE NULL END
FROM dm03_product_receipts v CROSS JOIN dm03_context x
JOIN "Supplier" s ON s.code='DM-NCC-DO-UONG'
JOIN "Account" a ON a.username='demo.bbq.nvkho'
JOIN "Employee" e ON e."accountId"=a.id
JOIN "Account" ma ON ma.username='demo.bbq.kho'
JOIN "Employee" manager ON manager."accountId"=ma.id;

INSERT INTO "ProductReceiptLine" (id,"receiptId","productId","lotCode","manufacturedAt","expiryDate",quantity,"unitPrice")
SELECT (substr(md5('dm03-product-line:'||v.lot_code),1,12)||'4'||substr(md5('dm03-product-line:'||v.lot_code),14,3)||'a'||substr(md5('dm03-product-line:'||v.lot_code),18,15))::uuid,r.id,p.id,v.lot_code,x.day+v.manufactured_offset,x.day+v.expiry_offset,v.quantity,v.unit_price
FROM dm03_products v CROSS JOIN dm03_context x
JOIN "ProductReceipt" r ON r.code=v.receipt_code JOIN "Product" p ON p.code=v.product_code;

INSERT INTO "ProductLot" (id,"productId",code,"manufacturedAt","expiryDate","createdAt","receiptLineId")
SELECT (substr(md5('dm03-product-lot:'||v.lot_code),1,12)||'4'||substr(md5('dm03-product-lot:'||v.lot_code),14,3)||'a'||substr(md5('dm03-product-lot:'||v.lot_code),18,15))::uuid,l."productId",l."lotCode",l."manufacturedAt",l."expiryDate",r."postedAt",l.id
FROM dm03_products v JOIN "ProductReceipt" r ON r.code=v.receipt_code
JOIN "ProductReceiptLine" l ON l."receiptId"=r.id AND l."lotCode"=v.lot_code
WHERE r.status='POSTED';

INSERT INTO "ProductMovement" (id,"productId",quantity,"movementType","postedAt","receiptLineId")
SELECT (substr(md5('dm03-product-move:'||v.lot_code),1,12)||'4'||substr(md5('dm03-product-move:'||v.lot_code),14,3)||'a'||substr(md5('dm03-product-move:'||v.lot_code),18,15))::uuid,l."productId",l.quantity,'NHAP_MUA',r."postedAt",l.id
FROM dm03_products v JOIN "ProductReceipt" r ON r.code=v.receipt_code
JOIN "ProductReceiptLine" l ON l."receiptId"=r.id AND l."lotCode"=v.lot_code
WHERE r.status='POSTED';

INSERT INTO "ProductLotMovement" (id,"lotId",location,quantity,"postedAt","receiptLineId")
SELECT (substr(md5('dm03-product-ledger:'||v.lot_code),1,12)||'4'||substr(md5('dm03-product-ledger:'||v.lot_code),14,3)||'a'||substr(md5('dm03-product-ledger:'||v.lot_code),18,15))::uuid,lot.id,'WAREHOUSE',l.quantity,r."postedAt",l.id
FROM dm03_products v JOIN "ProductReceipt" r ON r.code=v.receipt_code
JOIN "ProductReceiptLine" l ON l."receiptId"=r.id AND l."lotCode"=v.lot_code
JOIN "ProductLot" lot ON lot."receiptLineId"=l.id
WHERE r.status='POSTED';


-- Danh sách phiếu để mở đúng phiếu trên web.
SELECT 'NVL' AS kind,code,status,"receivedAt" FROM "MaterialReceipt" WHERE code LIKE 'DM03-%'
UNION ALL
SELECT 'TP nhập mua',code,status,"receivedAt" FROM "ProductReceipt" WHERE code LIKE 'DM03-%'
ORDER BY kind,code;

-- Tồn đồ uống RIÊNG phần đã nhập bởi nhóm 03, tách lượng còn hạn / hết hạn.
SELECT p.code,p.name,u.symbol,
 SUM(m.quantity) AS total,
 SUM(CASE WHEN lot."expiryDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN m.quantity ELSE 0 END) AS unexpired,
 SUM(CASE WHEN lot."expiryDate"<(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN m.quantity ELSE 0 END) AS expired
FROM "ProductLot" lot JOIN "Product" p ON p.id=lot."productId"
JOIN "Unit" u ON u.id=p."unitId" JOIN "ProductLotMovement" m ON m."lotId"=lot.id
WHERE lot.code LIKE 'DM03-%' AND m.location='WAREHOUSE' AND m."receiptLineId" IS NOT NULL
GROUP BY p.id,p.code,p.name,u.symbol ORDER BY p.code;
-- Cửa hàng vẫn bằng 0 nếu trước đó chưa có nghiệp vụ khác.
-- Chưa có thịt hun khói/món kèm thành phẩm: phải thực hiện chế biến + nghiệm thu.


-- #####################################################################

SELECT pg_advisory_xact_lock(8112027);
SELECT pg_advisory_xact_lock(8112028);

CREATE TEMP TABLE dm04_context ON COMMIT DROP AS
SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS today,
       ((SELECT MAX("receivedAt") FROM "MaterialReceipt"
         WHERE code LIKE 'DM03-%' AND code<>'DM03-NVL-NHAP' AND status='POSTED')
         AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS made_day;

-- Hàm ID tạm cho phiên pgAdmin: UUID hợp lệ, cố định theo khóa dữ liệu.
CREATE OR REPLACE FUNCTION pg_temp.dm04_id(k text) RETURNS uuid
LANGUAGE sql IMMUTABLE AS $f$
 SELECT (substr(md5('dm04:'||k),1,12)||'4'||substr(md5('dm04:'||k),14,3)
       ||'a'||substr(md5('dm04:'||k),18,15))::uuid
$f$;
CREATE OR REPLACE FUNCTION pg_temp.dm04_person(login text) RETURNS uuid
LANGUAGE sql STABLE AS $f$
 SELECT e.id FROM "Employee" e JOIN "Account" a ON a.id=e."accountId"
 WHERE a.username='demo.bbq.'||login AND a.status='ACTIVE' AND e.status='ACTIVE'
$f$;

-- D. ĐIỀU KIỆN ĐẦU VÀO / CHỐNG NHẬP TRÙNG.
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM "Sale" WHERE code LIKE 'DM04-%')
 OR EXISTS(SELECT 1 FROM "ProductLot" WHERE code LIKE 'DM04-%')
 OR EXISTS(SELECT 1 FROM "ProductionOrder" WHERE id=pg_temp.dm04_id('order:BRISKET'))
 THEN RAISE EXCEPTION 'Phần DM04 đã tồn tại. Không nhập lại; file không đặt lại dữ liệu đã thao tác.'; END IF;
 IF (SELECT made_day FROM dm04_context) IS NULL THEN
 RAISE EXCEPTION 'Chạy nhóm 03 trước: cần phiếu nhập NVL đã ghi sổ.'; END IF;
 IF ((SELECT made_day FROM dm04_context)+TIME '23:30') AT TIME ZONE 'Asia/Ho_Chi_Minh'>CURRENT_TIMESTAMP THEN
 RAISE EXCEPTION 'Ngày nhập mẫu chưa phù hợp để tạo mẻ/lịch sử đến 23h30; sửa mốc thời gian hoặc dùng ngày nhập đã qua.'; END IF;
 IF EXISTS(SELECT 1 FROM dm04_batches v LEFT JOIN "Product" p ON p.code='DM-TP-'||v.code
 WHERE p.id IS NULL OR p.status<>'ACTIVE' OR p."supplyType"<>'PRODUCED')
 THEN RAISE EXCEPTION 'Thiếu món hoạt động của nhóm 01.'; END IF;
 IF EXISTS(SELECT 1 FROM dm04_batches v WHERE NOT EXISTS(
 SELECT 1 FROM "Bom" b JOIN "Product" p ON p.id=b."productId"
 WHERE p.code='DM-TP-'||v.code AND b.status='ACTIVE' AND b."effectiveAt"<=CURRENT_TIMESTAMP AND b."outputQuantity"=1))
 THEN RAISE EXCEPTION 'Chạy nhóm 02 trước: thiếu BOM đang áp dụng, định mức 1 đơn vị.'; END IF;
 IF EXISTS(SELECT 1 FROM (VALUES ('kho'),('nvkho'),('beptruong'),('bep1'),('bep2'),('quanly'),('phucvu1'),('thungan')) v(login)
 WHERE pg_temp.dm04_person(v.login) IS NULL) THEN RAISE EXCEPTION 'Thiếu nhân sự hoạt động nhóm 01.'; END IF;
 IF EXISTS(SELECT 1 FROM dm04_open_lines v LEFT JOIN "DiningTable" t ON t.name=v.table_name
 WHERE v.table_name IS NOT NULL AND (t.id IS NULL OR t.status<>'ACTIVE'))
 THEN RAISE EXCEPTION 'Thiếu bàn hoạt động nhóm 01.'; END IF;
 IF EXISTS(SELECT 1 FROM "Sale" s JOIN "DiningTable" t ON t.id=s."tableId"
 WHERE s.status IN ('DRAFT','CONFIRMED') AND t.name IN (SELECT table_name FROM dm04_open_lines))
 THEN RAISE EXCEPTION 'Bàn A01/A02/A03 đang có đơn khác. Đóng đơn đó hoặc đổi bàn ở khối C.'; END IF;
 IF EXISTS(SELECT 1 FROM dm04_batches WHERE qty<=0 OR accepted<=0 OR accepted>qty OR dispatch_qty<=0 OR dispatch_qty>accepted)
 THEN RAISE EXCEPTION 'Khối A: cần 0 < lượng chuyển <= lượng đạt <= lượng làm.'; END IF;
END $$;

-- E. CHẾ BIẾN. Dùng công thức ACTIVE mới nhất; chọn lô NVL còn hạn có
-- đủ lượng, ưu tiên HSD gần nhất. Mỗi dòng giữ chứng từ nguồn đầy đủ.
DO $$
DECLARE
 v record; bl record; bom_id uuid; product_id uuid; ord uuid; issue uuid;
 run_id uuid; lot_id uuid; issue_line uuid; consumption uuid; tp_lot uuid;
 need numeric; issued numeric; made date; at0 timestamptz; who uuid;
BEGIN
 SELECT made_day INTO made FROM dm04_context;
 at0:=(made+TIME '20:00') AT TIME ZONE 'Asia/Ho_Chi_Minh';
 FOR v IN
  SELECT b.*,made AS batch_day,b.code AS batch_key,false AS historical FROM dm04_batches b
  UNION ALL
  SELECT h.code,h.qty,h.qty,h.qty,
         CASE WHEN h.code IN ('BRISKET','SUON-HEO','HEO-XE') THEN 'bep1' ELSE 'bep2' END,
         h.day,to_char(h.day,'YYYYMMDD')||'-'||h.code,true
  FROM dm03_history_batches h
  ORDER BY batch_day,batch_key
 LOOP
  at0:=(v.batch_day+CASE WHEN v.historical THEN TIME '11:00' ELSE TIME '20:00' END) AT TIME ZONE 'Asia/Ho_Chi_Minh';
  SELECT id INTO STRICT product_id FROM "Product" WHERE code='DM-TP-'||v.code;
  SELECT b.id INTO STRICT bom_id FROM "Bom" b WHERE b."productId"=product_id
   AND b.status='ACTIVE' AND b."effectiveAt"<=at0 AND b."outputQuantity"=1
   ORDER BY b."effectiveAt" DESC,b.version DESC LIMIT 1;
  ord:=pg_temp.dm04_id('order:'||v.batch_key);issue:=pg_temp.dm04_id('issue:'||v.batch_key);
  run_id:=pg_temp.dm04_id('run:'||v.batch_key);who:=pg_temp.dm04_person(v.worker);
  INSERT INTO "ProductionOrder" (id,quantity,status,"assignedAt","dueAt","bomId","assignedById","assignedToId")
   VALUES(ord,v.qty,'COMPLETED',at0-CASE WHEN v.historical THEN INTERVAL '17 hours' ELSE INTERVAL '12 hours' END,
    at0+INTERVAL '1 hour',bom_id,pg_temp.dm04_person('beptruong'),who);
  INSERT INTO "MaterialIssue" (id,"productionOrderId","requestedById","requestedAt",status,reason,"reviewedById","approvedAt","reviewNote")
   VALUES(issue,ord,who,at0-CASE WHEN v.historical THEN INTERVAL '16 hours 15 minutes' ELSE INTERVAL '11 hours' END,
    'APPROVED','Cấp theo công thức cho mẻ BBQ chuẩn bị bán.',pg_temp.dm04_person('kho'),
    at0-CASE WHEN v.historical THEN INTERVAL '16 hours' ELSE INTERVAL '10 hours' END,
    'Đã đối chiếu số lượng, lô và hạn sử dụng khi bàn giao.');
  INSERT INTO "ProductionRun" (id,"productionOrderId","performedById","recordedAt","actualQuantity","acceptedQuantity",status,"inspectedById","inspectedAt","inspectionNote")
   VALUES(run_id,ord,who,at0,v.qty,v.accepted,'INSPECTED',pg_temp.dm04_person('beptruong'),at0+INTERVAL '10 minutes',
    CASE WHEN v.accepted<v.qty THEN 'Một phần không đạt chất lượng, không nhập kho.' ELSE 'Đạt số lượng và chất lượng theo mẻ demo.' END);
  FOR bl IN SELECT * FROM "BomLine" WHERE "bomId"=bom_id LOOP
   need:=round(bl.quantity*v.qty,3);
   IF need=0 THEN CONTINUE; END IF;
   issued:=need+CASE WHEN NOT v.historical AND v.code='BRISKET' AND bl."materialId"=(SELECT id FROM "Material" WHERE code='DM-NVL-MUOI') THEN 0.070 ELSE 0 END;
   SELECT l.id INTO lot_id FROM "MaterialLot" l
    LEFT JOIN "MaterialMovement" m ON m."lotId"=l.id AND m."postedAt"<=at0-CASE WHEN v.historical THEN INTERVAL '16 hours' ELSE INTERVAL '10 hours' END
    WHERE l."materialId"=bl."materialId"
     AND (l."expiryDate" IS NULL OR l."expiryDate">=CASE WHEN v.historical THEN v.batch_day ELSE (SELECT today FROM dm04_context) END)
     AND CASE WHEN v.historical THEN l.code LIKE 'LS-'||to_char(v.batch_day,'YYYYMMDD')||'-%' ELSE l.code NOT LIKE 'LS-%' END
    GROUP BY l.id
    HAVING COALESCE(SUM(CASE WHEN m."toSource"='TRONG_KHO' THEN m.quantity ELSE 0 END-
                         CASE WHEN m."fromSource"='TRONG_KHO' THEN m.quantity ELSE 0 END),0)>=issued
    ORDER BY l."expiryDate" NULLS LAST,l.code LIMIT 1;
   IF lot_id IS NULL THEN RAISE EXCEPTION 'Không đủ một lô NVL cho mẻ %, NVL %, lượng %. Kiểm tra nhóm 03 hoặc giảm mẻ ở khối A.',v.code,bl."materialId",issued; END IF;
   issue_line:=pg_temp.dm04_id('issue-line:'||v.batch_key||':'||bl."materialId");
   consumption:=pg_temp.dm04_id('consumption:'||v.batch_key||':'||bl."materialId");
   INSERT INTO "MaterialIssueLine" (id,"issueId","lotId","requestedQuantity","issuedQuantity") VALUES(issue_line,issue,lot_id,issued,issued);
   INSERT INTO "MaterialMovement" (id,"lotId","issueLineId",quantity,"fromSource","toSource","postedAt")
    VALUES(pg_temp.dm04_id('move-issue:'||issue_line),lot_id,issue_line,issued,'TRONG_KHO','DA_CAP',
     at0-CASE WHEN v.historical THEN INTERVAL '16 hours' ELSE INTERVAL '10 hours' END);
   INSERT INTO "ConsumptionLine" (id,"runId","issueLineId",quantity) VALUES(consumption,run_id,issue_line,need);
   INSERT INTO "MaterialMovement" (id,"lotId","consumptionLineId",quantity,"fromSource","toSource","postedAt")
    VALUES(pg_temp.dm04_id('move-use:'||consumption),lot_id,consumption,need,'DA_CAP','DA_SU_DUNG',at0);
  END LOOP;
  tp_lot:=pg_temp.dm04_id('tp-lot:'||v.batch_key);
  INSERT INTO "ProductLot" (id,"productId",code,"manufacturedAt","expiryDate","createdAt","runId")
   VALUES(tp_lot,product_id,'DM04-LO-'||v.batch_key,v.batch_day,
    CASE WHEN v.historical THEN v.batch_day ELSE (SELECT today+5 FROM dm04_context) END,
    at0+INTERVAL '10 minutes',run_id);
  INSERT INTO "ProductMovement" (id,"productId",quantity,"movementType","postedAt","runId")
   VALUES(pg_temp.dm04_id('move-run:'||v.batch_key),product_id,v.accepted,'NHAP_SAN_XUAT',at0+INTERVAL '10 minutes',run_id);
  INSERT INTO "ProductLotMovement" (id,"lotId",location,quantity,"postedAt","runId")
   VALUES(pg_temp.dm04_id('ledger-run:'||v.batch_key),tp_lot,'WAREHOUSE',v.accepted,at0+INTERVAL '10 minutes',run_id);
 END LOOP;
END $$;

-- E1. Mẻ brisket đã cấp dư 0.070 kg muối: hoàn 0.050, hao hụt 0.020.
DO $$
DECLARE l record; at0 timestamptz; doc uuid; ln uuid;
BEGIN
 SELECT il.* INTO STRICT l FROM "MaterialIssueLine" il JOIN "MaterialLot" lot ON lot.id=il."lotId"
 JOIN "Material" m ON m.id=lot."materialId"
 WHERE il."issueId"=pg_temp.dm04_id('issue:BRISKET') AND m.code='DM-NVL-MUOI';
 SELECT (made_day+TIME '20:20') AT TIME ZONE 'Asia/Ho_Chi_Minh' INTO at0 FROM dm04_context;
 doc:=pg_temp.dm04_id('return-salt');ln:=pg_temp.dm04_id('return-salt-line');
 INSERT INTO "MaterialReturn" (id,reason,status,"requestedAt","approvedAt","requestedById","reviewedById")
 VALUES(doc,'Muối dư còn sạch, đóng kín và hoàn kho.','APPROVED',at0,at0+INTERVAL '5 minutes',pg_temp.dm04_person('bep1'),pg_temp.dm04_person('kho'));
 INSERT INTO "MaterialReturnLine" (id,"returnId","issueLineId",quantity) VALUES(ln,doc,l.id,0.050);
 INSERT INTO "MaterialMovement" (id,"lotId","returnLineId",quantity,"fromSource","toSource","postedAt")
 VALUES(pg_temp.dm04_id('move-return-salt'),l."lotId",ln,0.050,'DA_CAP','TRONG_KHO',at0+INTERVAL '5 minutes');
 doc:=pg_temp.dm04_id('waste-salt');ln:=pg_temp.dm04_id('waste-salt-line');
 INSERT INTO "Waste" (id,reason,status,"reportedAt","approvedAt","reportedById","reviewedById")
 VALUES(doc,'Muối rơi vãi khi cân, không thu hồi sử dụng.','APPROVED',at0,at0+INTERVAL '5 minutes',pg_temp.dm04_person('bep1'),pg_temp.dm04_person('kho'));
 INSERT INTO "WasteLine" (id,"wasteId","sourceType","issueLineId",quantity) VALUES(ln,doc,'DA_CAP',l.id,0.020);
 INSERT INTO "MaterialMovement" (id,"lotId","wasteLineId",quantity,"fromSource","toSource","postedAt")
 VALUES(pg_temp.dm04_id('move-waste-salt'),l."lotId",ln,0.020,'DA_CAP','DA_HUY',at0+INTERVAL '5 minutes');
END $$;

-- E2. Lệnh còn mở, cấp NVL PENDING/REJECTED và sản lượng chưa nghiệm thu.
DO $$
DECLARE v record; p uuid; b uuid; ord uuid; who uuid; issue uuid; r uuid;
 bl record; lot uuid; ln uuid; c uuid; need numeric; used numeric;
BEGIN
 FOR v IN SELECT * FROM (VALUES
  ('PLAN','BRISKET',5::numeric,'NEW','bep1'),
  ('RECEIVED','GA-TAY',5::numeric,'RECEIVED','bep2'),
  ('WORKING','XUC-XICH',10::numeric,'IN_PROGRESS','bep1')
 ) t(k,code,qty,status,worker) LOOP
  SELECT id INTO STRICT p FROM "Product" WHERE code='DM-TP-'||v.code;
  SELECT id INTO STRICT b FROM "Bom" WHERE "productId"=p AND status='ACTIVE' AND "effectiveAt"<=CURRENT_TIMESTAMP ORDER BY "effectiveAt" DESC,version DESC LIMIT 1;
  ord:=pg_temp.dm04_id('open-order:'||v.k);who:=pg_temp.dm04_person(v.worker);
  INSERT INTO "ProductionOrder" (id,quantity,status,"assignedAt","dueAt","bomId","assignedById","assignedToId")
  VALUES(ord,v.qty,v.status,CURRENT_TIMESTAMP-INTERVAL '1 hour',CURRENT_TIMESTAMP+INTERVAL '1 day',b,pg_temp.dm04_person('beptruong'),who);
  IF v.k='RECEIVED' THEN
   SELECT id INTO STRICT lot FROM "MaterialLot" WHERE code='DM03-LO-GA-TAY-01';
   INSERT INTO "MaterialIssue" (id,"productionOrderId","requestedById",reason,status,"requestedAt")
   VALUES(pg_temp.dm04_id('issue-pending'),ord,who,'Cấp 2.7 kg cho lần chế biến đầu, phần còn lại chờ bổ sung.','PENDING',CURRENT_TIMESTAMP-INTERVAL '30 minutes');
   INSERT INTO "MaterialIssueLine" (id,"issueId","lotId","requestedQuantity")
   VALUES(pg_temp.dm04_id('issue-pending-line'),pg_temp.dm04_id('issue-pending'),lot,2.7);
   INSERT INTO "MaterialIssue" (id,"productionOrderId","requestedById",reason,status,"requestedAt","approvedAt","reviewedById","reviewNote")
   VALUES(pg_temp.dm04_id('issue-rejected'),ord,who,'Đề nghị cấp toàn bộ nguyên liệu mẻ mới.','REJECTED',CURRENT_TIMESTAMP-INTERVAL '55 minutes',CURRENT_TIMESTAMP-INTERVAL '45 minutes',pg_temp.dm04_person('kho'),'Chia lần cấp theo sức chứa bàn sơ chế; lập lại phiếu 2.7 kg trước.');
   INSERT INTO "MaterialIssueLine" (id,"issueId","lotId","requestedQuantity")
   VALUES(pg_temp.dm04_id('issue-rejected-line'),pg_temp.dm04_id('issue-rejected'),lot,6.75);
   INSERT INTO "MaterialShortage" (id,"productionOrderId","materialId",quantity,reason,status,"requestedAt","updatedAt","requestedById")
   SELECT pg_temp.dm04_id('shortage-pending'),ord,"materialId",15,'Đề nghị dự trữ thêm cho kế hoạch ngày mai, vượt lượng đang có ở kho.','PENDING',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,who FROM "MaterialLot" WHERE id=lot;
  ELSIF v.k='WORKING' THEN
   issue:=pg_temp.dm04_id('working-issue');r:=pg_temp.dm04_id('working-run');
   INSERT INTO "MaterialIssue" (id,"productionOrderId","requestedById",reason,status,"requestedAt","approvedAt","reviewedById","reviewNote")
   VALUES(issue,ord,who,'Cấp cho 10 cây xúc xích.','APPROVED',CURRENT_TIMESTAMP-INTERVAL '50 minutes',CURRENT_TIMESTAMP-INTERVAL '45 minutes',pg_temp.dm04_person('kho'),'Đã cấp đủ theo công thức.');
   INSERT INTO "ProductionRun" (id,"productionOrderId","performedById","actualQuantity",status,"recordedAt")
   VALUES(r,ord,who,5,'PENDING',CURRENT_TIMESTAMP-INTERVAL '20 minutes');
   FOR bl IN SELECT * FROM "BomLine" WHERE "bomId"=b LOOP
    need:=round(bl.quantity*10,3);used:=round(bl.quantity*5,3);
    SELECT l.id INTO lot FROM "MaterialLot" l JOIN "MaterialMovement" mm ON mm."lotId"=l.id
    WHERE l."materialId"=bl."materialId" AND (l."expiryDate" IS NULL OR l."expiryDate">=(SELECT today FROM dm04_context))
    GROUP BY l.id HAVING SUM(CASE WHEN mm."toSource"='TRONG_KHO' THEN mm.quantity ELSE 0 END-CASE WHEN mm."fromSource"='TRONG_KHO' THEN mm.quantity ELSE 0 END)>=need
    ORDER BY l."expiryDate" NULLS LAST LIMIT 1;
    IF lot IS NULL THEN RAISE EXCEPTION 'Thiếu NVL cho lệnh xúc xích đang làm.'; END IF;
    ln:=pg_temp.dm04_id('working-line:'||bl."materialId");c:=pg_temp.dm04_id('working-use:'||bl."materialId");
    INSERT INTO "MaterialIssueLine" (id,"issueId","lotId","requestedQuantity","issuedQuantity") VALUES(ln,issue,lot,need,need);
    INSERT INTO "MaterialMovement" (id,"lotId","issueLineId",quantity,"fromSource","toSource","postedAt") VALUES(pg_temp.dm04_id('working-issue-move:'||ln),lot,ln,need,'TRONG_KHO','DA_CAP',CURRENT_TIMESTAMP-INTERVAL '45 minutes');
    INSERT INTO "ConsumptionLine" (id,"runId","issueLineId",quantity) VALUES(c,r,ln,used);
    INSERT INTO "MaterialMovement" (id,"lotId","consumptionLineId",quantity,"fromSource","toSource","postedAt") VALUES(pg_temp.dm04_id('working-use-move:'||ln),lot,c,used,'DA_CAP','DA_SU_DUNG',CURRENT_TIMESTAMP-INTERVAL '20 minutes');
    IF bl."materialId"=(SELECT id FROM "Material" WHERE code='DM-NVL-SOT-BBQ') THEN
     INSERT INTO "MaterialReturn" (id,reason,status,"requestedById") VALUES(pg_temp.dm04_id('return-pending'),'Sốt dư sau đợt đầu, đề nghị hoàn.','PENDING',who);
     INSERT INTO "MaterialReturnLine" (id,"returnId","issueLineId",quantity) VALUES(pg_temp.dm04_id('return-pending-line'),pg_temp.dm04_id('return-pending'),ln,0.01);
    ELSE
     INSERT INTO "Waste" (id,reason,status,"reportedById") VALUES(pg_temp.dm04_id('waste-pending'),'Một cây bị rách vỏ khi thao tác, chờ quản lý duyệt.','PENDING',who);
     INSERT INTO "WasteLine" (id,"wasteId","sourceType","issueLineId",quantity) VALUES(pg_temp.dm04_id('waste-pending-line'),pg_temp.dm04_id('waste-pending'),'DA_CAP',ln,1);
    END IF;
   END LOOP;
  END IF;
 END LOOP;
END $$;

-- F. CHUYỂN THÀNH PHẨM SANG QUẦY, có phân bổ lô và hai sổ đối ứng.
CREATE TEMP TABLE dm04_transfer (
 code text, qty numeric(18,3), doc_key text, status text, note text
) ON COMMIT DROP;
INSERT INTO dm04_transfer SELECT code,dispatch_qty,'READY','APPROVED','Bàn giao thành phẩm đã nghiệm thu để mở bán.' FROM dm04_batches;
INSERT INTO dm04_transfer
SELECT code,qty,'BBQ-'||day,'APPROVED','Bàn giao mẻ BBQ và món ăn kèm cho ca trưa và ca tối.'
FROM dm03_history_batches;
INSERT INTO dm04_transfer
 SELECT p.code,coalesce(h.qty,0)+8+mod(length(p.code),5),'HISTORY','APPROVED',
       'Bàn giao đồ uống và món đóng gói cho quầy bán.'
FROM demo_bbq_purchased p
LEFT JOIN (SELECT code,sum(qty) AS qty FROM dm03_history_baskets GROUP BY code) h USING (code)
WHERE p.status='ACTIVE' AND p.code NOT IN ('TRA-VAI','MOUSSE');
-- Trà vải còn ở kho, chưa có tồn quầy.
INSERT INTO dm04_transfer VALUES
 ('COCA',40,'DRINKS','APPROVED','Bổ sung nước đóng lon/chai ra quầy.'),
 ('COCA-ZERO',30,'DRINKS','APPROVED','Bổ sung nước đóng lon/chai ra quầy.'),
 ('NUOC-SUOI',50,'DRINKS','APPROVED','Bổ sung nước đóng lon/chai ra quầy.'),
 ('TRA-O-LONG',24,'DRINKS','APPROVED','Bổ sung nước đóng lon/chai ra quầy.'),
 ('MOUSSE',9,'DESSERT','APPROVED','Bàn giao món tráng miệng giữ lạnh.'),
 ('BRISKET',0.5,'WAIT','PENDING','Kho còn hàng đã nấu; chờ quản lý bàn giao phần bổ sung ra quầy.'),
 ('GA-TAY',0.2,'NO','REJECTED','Không chuyển thêm vì quầy còn hàng; theo dõi bán trước.');
DO $$
DECLARE v record; alloc record; p uuid; d uuid; dl uuid; left_qty numeric; take_qty numeric; t timestamptz; recent_at timestamptz; history_at timestamptz;
BEGIN
 SELECT (made_day+TIME '21:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
        (today-84+TIME '09:00') AT TIME ZONE 'Asia/Ho_Chi_Minh'
 INTO recent_at,history_at FROM dm04_context;
 FOR v IN SELECT DISTINCT doc_key,status,note FROM dm04_transfer LOOP
  t:=CASE WHEN v.doc_key='HISTORY' THEN history_at
          WHEN v.doc_key LIKE 'BBQ-%' THEN (substr(v.doc_key,5)::date+TIME '11:20') AT TIME ZONE 'Asia/Ho_Chi_Minh'
          ELSE recent_at END;
  INSERT INTO "StoreDispatch" (id,status,reason,"requestedAt","approvedAt","requestedById","reviewedById")
  VALUES(pg_temp.dm04_id('dispatch:'||v.doc_key),v.status,v.note,t-INTERVAL '10 minutes',
   CASE WHEN v.status='PENDING' THEN NULL ELSE t END,pg_temp.dm04_person('nvkho'),
   CASE WHEN v.status='PENDING' THEN NULL ELSE pg_temp.dm04_person('kho') END);
 END LOOP;
 FOR v IN SELECT * FROM dm04_transfer ORDER BY CASE WHEN status='APPROVED' THEN 0 ELSE 1 END,doc_key,code LOOP
  t:=CASE WHEN v.doc_key='HISTORY' THEN history_at
          WHEN v.doc_key LIKE 'BBQ-%' THEN (substr(v.doc_key,5)::date+TIME '11:20') AT TIME ZONE 'Asia/Ho_Chi_Minh'
          ELSE recent_at END;
  SELECT id INTO STRICT p FROM "Product" WHERE code='DM-TP-'||v.code;
  d:=pg_temp.dm04_id('dispatch:'||v.doc_key);dl:=pg_temp.dm04_id('dispatch-line:'||v.doc_key||':'||v.code);
  INSERT INTO "StoreDispatchLine" (id,"dispatchId","productId",quantity) VALUES(dl,d,p,v.qty);
  left_qty:=v.qty;
  FOR alloc IN
   SELECT l.id,COALESCE(SUM(CASE WHEN m.location='WAREHOUSE' THEN m.quantity ELSE 0 END),0)
    -COALESCE((SELECT SUM(a.quantity) FROM "StoreDispatchLot" a JOIN "StoreDispatchLine" sl ON sl.id=a."dispatchLineId" JOIN "StoreDispatch" sd ON sd.id=sl."dispatchId" WHERE a."lotId"=l.id AND sd.status='PENDING'),0) AS available
   FROM "ProductLot" l LEFT JOIN "ProductLotMovement" m ON m."lotId"=l.id AND m."postedAt"<=t
   WHERE l."productId"=p AND l."expiryDate">=(t AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
   GROUP BY l.id ORDER BY l."expiryDate",l.code
  LOOP
   take_qty:=LEAST(left_qty,GREATEST(0,alloc.available));IF take_qty<=0 THEN CONTINUE; END IF;
   INSERT INTO "StoreDispatchLot" (id,"dispatchLineId","lotId",quantity)
   VALUES(pg_temp.dm04_id('dispatch-lot:'||dl||':'||alloc.id),dl,alloc.id,take_qty);
   IF v.status='APPROVED' THEN
    INSERT INTO "ProductLotMovement" (id,"lotId",location,quantity,"postedAt","dispatchLineId") VALUES
    (pg_temp.dm04_id('dispatch-out:'||dl||':'||alloc.id),alloc.id,'WAREHOUSE',-take_qty,t,dl),
    (pg_temp.dm04_id('dispatch-in:'||dl||':'||alloc.id),alloc.id,'STORE',take_qty,t,dl);
   END IF;
   left_qty:=left_qty-take_qty;EXIT WHEN left_qty=0;
  END LOOP;
  IF left_qty>0 THEN RAISE EXCEPTION 'Không đủ lô TP để chuyển %; kiểm tra nhóm 03 hoặc khối A.',v.code; END IF;
  IF v.status='APPROVED' THEN
   INSERT INTO "ProductMovement" (id,"productId",quantity,"movementType","postedAt","dispatchLineId") VALUES(pg_temp.dm04_id('move-dispatch:'||dl),p,v.qty,'CHUYEN_CUA_HANG',t,dl);
   INSERT INTO "StoreMovement" (id,"productId",quantity,"movementType","postedAt","dispatchLineId") VALUES(pg_temp.dm04_id('store-dispatch:'||dl),p,v.qty,'IN_TRANSFER',t,dl);
  END IF;
 END LOOP;
END $$;

