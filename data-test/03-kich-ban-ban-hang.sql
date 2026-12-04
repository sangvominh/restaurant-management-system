-- 03-kich-ban-ban-hang.sql
-- Hướng dẫn khi sửa hoặc đưa file cho AI
-- Đổi giỏ lịch sử và kịch bản đơn đang mở ở đây. Mã món bỏ tiền tố DM-TP-. Mỗi giỏ có tối đa một dòng cho mỗi mã món.
-- Dùng phần nguyên cho chai, lon, cây, phần, ly; kg cho phép đến ba số lẻ. Bán BBQ theo quy mô nhóm, đồ uống và món kèm đi theo giỏ.
-- Số lượng cấp quầy phải đủ cho đơn đã trả, đơn CONFIRMED và phiếu đang giữ hàng. Đơn DRAFT thiếu tồn là tình huống cố ý; đừng tăng lượng nháp hàng loạt.
-- Khi thêm món PURCHASED vào lịch sử, kiểm tra bộ lọc mặt hàng nhập và chuyển quầy ở file 04.
-- Giữ cấu trúc bảng tạm và khóa tham chiếu. BEGIN/COMMIT ở file đầu mối.

CREATE TEMP TABLE dm03_history_baskets ON COMMIT DROP AS
WITH menus AS (
 SELECT * FROM (VALUES
  (1,'TRA-DAO','COOKIE',NULL,NULL),(2,'SODA-CHANH','KHOAI-GION','HAT-RANG',NULL),
  (3,'CAM-EP','COOKIE','TAO-EP',NULL),(4,'NUOC-KHOANG','HAT-RANG',NULL,NULL),
  (5,'SODA-GUNG','KHOAI-GION',NULL,NULL),(6,'TONIC','HAT-RANG','COOKIE','NUOC-KHOANG'),
  (7,'TRA-CHANH','KHOAI-GION',NULL,NULL),(8,'TAO-EP','COOKIE','HAT-RANG',NULL),
  (9,'SODA-CHANH','COOKIE','TRA-DAO','KHOAI-GION'),(10,'TRA-DAO',NULL,NULL,NULL)
 ) AS m(menu,drink,snack,extra,side)
)
SELECT h.seq,v.code,(v.qty+CASE WHEN v.position=1 AND mod(h.seq*7,13)<4 THEN 1 ELSE 0 END)::numeric AS qty
FROM demo_bbq_history h
JOIN menus m ON m.menu=1+mod(('x'||substr(md5('menu:'||h.seq),1,6))::bit(24)::int,10)
CROSS JOIN LATERAL (VALUES (m.drink,1,1),(m.snack,1,2),(m.extra,1,3),(m.side,1,4)) v(code,qty,position)
WHERE v.code IS NOT NULL AND (v.position<3 OR mod(h.seq+v.position,5)<>0)
UNION ALL
SELECT h.seq,v.code,v.qty
FROM demo_bbq_history h
CROSS JOIN LATERAL (SELECT ('x'||substr(md5('party:'||h.seq),1,6))::bit(24)::int AS party) k
CROSS JOIN LATERAL (VALUES
 (1,(ARRAY['BRISKET','SUON-HEO','HEO-XE','BRISKET','GA-TAY','SUON-HEO','HEO-XE'])[1+mod(k.party,7)],0.15+0.05*mod(k.party/7,9)),
 (2,(ARRAY['COLESLAW','SALAD-KHOAI','DAU-HAM','DUA-CHUA'])[1+mod(k.party/11,4)],(1+mod(k.party/13,3))::numeric),
 (3,'XUC-XICH',(1+mod(k.party/17,4))::numeric)
) v(position,code,qty)
WHERE (v.position=1 AND mod(k.party,17)<>0)
   OR (v.position=2 AND mod(k.party,5)<4)
   OR (v.position=3 AND mod(k.party,8)<2);

CREATE TEMP TABLE dm03_history_batches ON COMMIT DROP AS
SELECT (h.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day,v.code,sum(v.qty) AS qty
FROM dm03_history_baskets v JOIN demo_bbq_history h USING (seq)
JOIN "Product" p ON p.code='DM-TP-'||v.code AND p."supplyType"='PRODUCED'
GROUP BY 1,2;


-- A. MẺ ĐÃ HOÀN THÀNH. Mã món là phần sau DM-TP-.
-- qty: đã làm; accepted: đạt nghiệm thu; dispatch_qty: chuyển quầy.
-- Số lượng theo đơn vị Product: kg / cây / phần / ly.
CREATE TEMP TABLE dm04_batches (
 code text, qty numeric(18,3), accepted numeric(18,3),
 dispatch_qty numeric(18,3), worker text
) ON COMMIT DROP;
INSERT INTO dm04_batches VALUES
 ('BRISKET',5,5,4,'bep1'),
 ('SUON-HEO',5,5,4,'bep1'),
 ('HEO-XE',5,5,4,'bep1'),
 ('GA-TAY',2,2,1.5,'bep2'),
 ('XUC-XICH',20,20,15,'bep2'),
 ('DAU-HAM',20,20,18,'bep2'),
 ('COLESLAW',20,19,18,'bep2'), -- 1 phần không đạt; không nhập kho phần đó
 ('SALAD-KHOAI',20,20,18,'bep2'),
 ('DUA-CHUA',20,20,18,'bep2'),
 ('BANH-BAP',20,20,5,'bep2'), -- chuyển 5, các đơn demo bán hết 5 tại quầy
 ('PUDDING',20,20,4,'bep2');  -- chuyển 4, các đơn demo bán hết 4 tại quầy

-- B. ĐƠN ĐÃ THANH TOÁN: 30 đơn, 15 đơn ngày nhập mẻ và 15 đơn hôm nay.
-- Nếu ngày nhập mẻ trùng hôm nay thì tất cả thuộc hôm nay.
CREATE TEMP TABLE dm04_paid_count (count integer) ON COMMIT DROP;
INSERT INTO dm04_paid_count VALUES (30);
-- Ba món chính luân phiên, thay đổi khẩu phần và thêm món phụ ở khối G.
CREATE TEMP TABLE dm04_paid_menu (
 pattern integer, code text, qty numeric(18,3)
) ON COMMIT DROP;
INSERT INTO dm04_paid_menu VALUES
 (0,'BRISKET',0.2),(0,'COLESLAW',1),(0,'NUOC-SUOI',1),
 (1,'HEO-XE',0.2),(1,'SALAD-KHOAI',1),(1,'COCA',1),
 (2,'SUON-HEO',0.2),(2,'DAU-HAM',1),(2,'COCA-ZERO',1);

-- C. ĐƠN CHƯA THU TIỀN: confirmed=true giữ hàng, false là nháp chưa giữ.
CREATE TEMP TABLE dm04_open_lines (
 sale_key text, table_name text, code text, qty numeric(18,3), confirmed boolean
) ON COMMIT DROP;
INSERT INTO dm04_open_lines VALUES
 ('CHO-THU','BBQ-A01','BRISKET',0.5,true),
 ('CHO-THU','BBQ-A01','COLESLAW',2,true),
 ('CHO-THU','BBQ-A01','NUOC-SUOI',2,true),
 ('GOI-THEM','BBQ-A02','SUON-HEO',0.5,true),
 ('GOI-THEM','BBQ-A02','XUC-XICH',2,true),
 ('GOI-THEM','BBQ-A02','TRA-O-LONG',2,false),
 ('THIEU-HANG','BBQ-A03','BRISKET',10,false), -- cố ý vượt hàng: phải giảm
 ('MANG-DI',NULL,'HEO-XE',0.5,true),
 ('MANG-DI',NULL,'SALAD-KHOAI',1,true);

