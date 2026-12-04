-- 01-danh-muc.sql
-- Hướng dẫn khi sửa hoặc đưa file cho AI
-- Mỗi mã DM-* và username phải duy nhất. Giữ các mã đã được BOM, phiếu nhập, lệnh bếp và đơn tham chiếu, hoặc sửa đồng bộ tất cả các file.
-- Món PRODUCED cần BOM ACTIVE; món PURCHASED cần phiếu nhập và lô nếu muốn bán. Giá tính bằng VND, số lượng dùng đúng đơn vị.
-- Chỉ dùng thông tin hư cấu. Giữ các tài khoản demo theo vai trò dùng trong nghiệp vụ; tài khoản mặc định khởi tạo riêng.
-- Giữ cấu trúc bảng tạm và khóa tham chiếu. BEGIN/COMMIT ở file đầu mối.

-- #####################################################################
-- NHÓM 1 / 4
-- #####################################################################
-- NHÓM 01: DỮ LIỆU NỀN BBQ HUN KHÓI
-- Chạy qua file đầu mối data-test.sql hoặc bản ghép trong README.md.
-- Không xóa dữ liệu; trùng khóa tự nhiên thì giữ bản hiện có.
-- Không có BOM, lô, phiếu nhập, tồn, lệnh chế biến, đơn bán hoặc thanh toán.
-- Tài khoản mới dùng mật khẩu: BbqDemo2026!
-- Tài khoản trùng username không bị đặt lại mật khẩu.
-- Nhân sự, NCC, địa chỉ và giá là dữ liệu hư cấu để demo.

-- 1. Quyền và 8 vai trò chuyên biệt, tên có tiền tố DEMO BBQ.
INSERT INTO "Permission" (id,code,name)
SELECT (substr(md5('demo-bbq-permission:'||v.code),1,12)||'4'||substr(md5('demo-bbq-permission:'||v.code),14,3)||'a'||substr(md5('demo-bbq-permission:'||v.code),18,15))::uuid,v.code,v.name
FROM (VALUES
  ('*', 'Toàn quyền hệ thống'),
  ('account:manage', 'Quản lý tài khoản và vai trò'),
  ('employee:manage', 'Quản lý thông tin người sử dụng'),
  ('catalog:manage', 'Quản lý danh mục kho và nhà cung cấp'),
  ('inventory:view', 'Xem tồn kho'),
  ('receipt:create', 'Lập phiếu nhập kho'),
  ('receipt:post', 'Xác nhận nhập kho'),
  ('material:view', 'Xem phiếu cấp/hoàn NVL để giao nhận'),
  ('material:request', 'Đề nghị cấp / hoàn NVL'),
  ('material:approve', 'Duyệt cấp / hoàn NVL'),
  ('bom:manage', 'Quản lý công thức chế biến'),
  ('production:manage', 'Giao và quản lý lệnh chế biến theo kế hoạch'),
  ('production:perform', 'Nhận lệnh và ghi nhận chế biến'),
  ('production:inspect', 'Nghiệm thu thành phẩm, gồm sản lượng tự làm'),
  ('waste:request', 'Báo hao hụt'),
  ('waste:approve', 'Duyệt hao hụt'),
  ('product:manage', 'Quản lý danh mục thành phẩm'),
  ('product:price', 'Quản lý giá bán tại Thiết lập bán hàng'),
  ('dining:manage', 'Quản lý khu vực và sơ đồ bàn'),
  ('sale:view', 'Xem đơn bán'),
  ('sale:create', 'Lập đơn bán'),
  ('export:request', 'Lập phiếu đề nghị xuất TP sang cửa hàng'),
  ('export:approve', 'Duyệt chuyển, hoàn và hao hụt thành phẩm'),
  ('store:manage', 'Quản lý tồn cửa hàng, đề nghị hoàn / hao hụt'),
  ('payment:create', 'Ghi nhận thanh toán'),
  ('report:stock', 'Xem báo cáo kho'),
  ('report:sales', 'Xem báo cáo bán hàng'),
  ('promotion:manage', 'Quản lý chương trình khuyến mãi và voucher'),
  ('payroll:manage', 'Quản lý bảng lương và in bảng lương'),
  ('customer:manage', 'Quản lý khách hàng thành viên')
) AS v(code,name)
ON CONFLICT (code) DO NOTHING;

INSERT INTO "Role" (id,name,description)
SELECT (substr(md5('demo-bbq-role:'||v.key),1,12)||'4'||substr(md5('demo-bbq-role:'||v.key),14,3)||'a'||substr(md5('demo-bbq-role:'||v.key),18,15))::uuid,'DEMO BBQ - '||v.name,v.description
FROM (VALUES
  ('warehouse-manager', 'Quản lý kho', 'Quản lý danh mục, nhập/cấp/hoàn, hao hụt và duyệt xuất. Có thể giao lệnh, nghiệm thu thay trưởng bếp.'),
  ('warehouse-staff', 'Nhân viên kho', 'Lập phiếu nhập và phiếu chuyển thành phẩm sang cửa hàng; không tự duyệt ghi sổ.'),
  ('head-chef', 'Trưởng bếp', 'Quản lý công thức, lập kế hoạch chế biến, giao lệnh và nghiệm thu theo quyền được cấp.'),
  ('cook', 'Nhân viên chế biến', 'Thực hiện lệnh được giao, cấp/hoàn/báo thiếu và ghi tiêu hao tại web Kho & Chế biến.'),
  ('restaurant-manager', 'Quản lý nhà hàng', 'Điều hành bàn/đơn, tồn cửa hàng, hoàn/hao hụt, giá bán, thu tiền và báo cáo.'),
  ('waiter', 'Nhân viên phục vụ', 'Nhận món trong lượng cửa hàng còn sẵn, giảm/bỏ món có lý do và đối chiếu đơn trước thanh toán.'),
  ('cashier', 'Thu ngân', 'Đối chiếu đơn với khách và thu tiền; không tự xuất kho.'),
  ('system-admin', 'Admin hệ thống', 'Quản trị toàn hệ thống; không phải bước duyệt bắt buộc trong luồng phục vụ.')
) AS v(key,name,description)
ON CONFLICT (name) DO NOTHING;

INSERT INTO "RolePermission" ("roleId","permissionId")
SELECT r.id,p.id
FROM (VALUES
  ('DEMO BBQ - Quản lý kho', 'catalog:manage'),
  ('DEMO BBQ - Quản lý kho', 'inventory:view'),
  ('DEMO BBQ - Quản lý kho', 'receipt:create'),
  ('DEMO BBQ - Quản lý kho', 'receipt:post'),
  ('DEMO BBQ - Quản lý kho', 'material:approve'),
  ('DEMO BBQ - Quản lý kho', 'waste:approve'),
  ('DEMO BBQ - Quản lý kho', 'export:approve'),
  ('DEMO BBQ - Quản lý kho', 'production:manage'),
  ('DEMO BBQ - Quản lý kho', 'production:inspect'),
  ('DEMO BBQ - Quản lý kho', 'bom:manage'),
  ('DEMO BBQ - Quản lý kho', 'report:stock'),
  ('DEMO BBQ - Nhân viên kho', 'inventory:view'),
  ('DEMO BBQ - Nhân viên kho', 'receipt:create'),
  ('DEMO BBQ - Nhân viên kho', 'material:view'),
  ('DEMO BBQ - Nhân viên kho', 'export:request'),
  ('DEMO BBQ - Trưởng bếp', 'bom:manage'),
  ('DEMO BBQ - Trưởng bếp', 'production:manage'),
  ('DEMO BBQ - Trưởng bếp', 'production:inspect'),
  ('DEMO BBQ - Trưởng bếp', 'production:perform'),
  ('DEMO BBQ - Trưởng bếp', 'material:request'),
  ('DEMO BBQ - Trưởng bếp', 'waste:request'),
  ('DEMO BBQ - Trưởng bếp', 'inventory:view'),
  ('DEMO BBQ - Trưởng bếp', 'report:stock'),
  ('DEMO BBQ - Nhân viên chế biến', 'production:perform'),
  ('DEMO BBQ - Nhân viên chế biến', 'material:request'),
  ('DEMO BBQ - Nhân viên chế biến', 'waste:request'),
  ('DEMO BBQ - Quản lý nhà hàng', 'sale:view'),
  ('DEMO BBQ - Quản lý nhà hàng', 'sale:create'),
  ('DEMO BBQ - Quản lý nhà hàng', 'dining:manage'),
  ('DEMO BBQ - Quản lý nhà hàng', 'product:price'),
  ('DEMO BBQ - Quản lý nhà hàng', 'payment:create'),
  ('DEMO BBQ - Quản lý nhà hàng', 'store:manage'),
  ('DEMO BBQ - Quản lý nhà hàng', 'report:sales'),
  ('DEMO BBQ - Nhân viên phục vụ', 'sale:view'),
  ('DEMO BBQ - Nhân viên phục vụ', 'sale:create'),
  ('DEMO BBQ - Thu ngân', 'sale:view'),
  ('DEMO BBQ - Thu ngân', 'payment:create'),
  ('DEMO BBQ - Admin hệ thống', '*')
) AS v(role_name,permission_code)
JOIN "Role" r ON r.name=v.role_name
JOIN "Permission" p ON p.code=v.permission_code
ON CONFLICT ("roleId","permissionId") DO NOTHING;

-- 2. Tài khoản và hồ sơ liên kết 1:1.
CREATE TEMP TABLE demo_bbq_people ON COMMIT DROP AS
SELECT * FROM (VALUES
  ('demo.bbq.admin', 'DEMO BBQ - Admin hệ thống', 'Nguyễn Minh An', 'ACTIVE', 'DM-NV-001', '0908000001', 'admin@bbq.example.invalid'),
  ('demo.bbq.kho', 'DEMO BBQ - Quản lý kho', 'Trần Quốc Huy', 'ACTIVE', 'DM-NV-002', '0908000002', 'kho@bbq.example.invalid'),
  ('demo.bbq.nvkho', 'DEMO BBQ - Nhân viên kho', 'Lê Hoàng Nam', 'ACTIVE', 'DM-NV-003', '0908000003', 'nvkho@bbq.example.invalid'),
  ('demo.bbq.beptruong', 'DEMO BBQ - Trưởng bếp', 'Phạm Minh Quân', 'ACTIVE', 'DM-NV-004', '0908000004', 'beptruong@bbq.example.invalid'),
  ('demo.bbq.bep1', 'DEMO BBQ - Nhân viên chế biến', 'Võ Thành Đạt', 'ACTIVE', 'DM-NV-005', '0908000005', 'bep1@bbq.example.invalid'),
  ('demo.bbq.bep2', 'DEMO BBQ - Nhân viên chế biến', 'Nguyễn Gia Bảo', 'ACTIVE', 'DM-NV-006', '0908000006', 'bep2@bbq.example.invalid'),
  ('demo.bbq.quanly', 'DEMO BBQ - Quản lý nhà hàng', 'Trần Ngọc Mai', 'ACTIVE', 'DM-NV-007', '0908000007', 'quanly@bbq.example.invalid'),
  ('demo.bbq.phucvu1', 'DEMO BBQ - Nhân viên phục vụ', 'Lê Thảo Vy', 'ACTIVE', 'DM-NV-008', '0908000008', 'phucvu1@bbq.example.invalid'),
  ('demo.bbq.phucvu2', 'DEMO BBQ - Nhân viên phục vụ', 'Phạm Tuấn Kiệt', 'ACTIVE', 'DM-NV-009', '0908000009', 'phucvu2@bbq.example.invalid'),
  ('demo.bbq.thungan', 'DEMO BBQ - Thu ngân', 'Đặng Thu Hà', 'ACTIVE', 'DM-NV-010', '0908000010', 'thungan@bbq.example.invalid'),
  ('demo.bbq.nghi', 'DEMO BBQ - Nhân viên phục vụ', 'Bùi Thanh Tâm', 'INACTIVE', 'DM-NV-011', '0908000011', 'nghi@bbq.example.invalid')
) AS v(username,role_name,name,status,code,phone,email);

-- Luân phiên vai trò; giữ nhóm tài khoản chính để test phân quyền từng bước.
INSERT INTO demo_bbq_people
SELECT 'demo.bbq.ca' || lpad(i::text,3,'0'),
       'DEMO BBQ - ' || (ARRAY['Nhân viên phục vụ','Thu ngân','Nhân viên kho',
                            'Nhân viên chế biến','Quản lý nhà hàng','Quản lý kho'])[1+mod(i-1,6)],
       (ARRAY['Nguyễn','Trần','Lê','Phạm','Võ','Đặng','Bùi'])[1+mod(i-1,7)]
       || ' ' || (ARRAY['Minh Anh','Bảo Ngọc','Tuấn Kiệt','Khánh Linh','Thanh Tùng',
                         'Hà My','Hoàng Long','Gia Hân','Đức Huy'])[1+mod(i-1,9)],
       CASE WHEN mod(i,13)=0 THEN 'INACTIVE' ELSE 'ACTIVE' END,
       'DM-NV-' || lpad((100+i)::text,3,'0'),
       '09081' || lpad(i::text,5,'0'),
       'ca' || i || '@bbq.example.invalid'
FROM demo_bbq_scale CROSS JOIN LATERAL generate_series(1,extra_employees) i;

INSERT INTO "Account" (id,username,"passwordHash",status,"roleId","createdAt")
SELECT (substr(md5('demo-bbq-account:'||v.username),1,12)||'4'||substr(md5('demo-bbq-account:'||v.username),14,3)||'a'||substr(md5('demo-bbq-account:'||v.username),18,15))::uuid,v.username,'scrypt$a59c663119b3a51c28a1bd3a9daec114$04bd9f603c66645815e49d85b6182ddb7fee8b9fa61c49e59291aad95ee807c915a7e530a5bc45a834a8ed0a8332e5687ee85981ec109cc1f181084387760360',v.status,r.id,
       CURRENT_TIMESTAMP-(210+mod(length(v.username)*83,250))*INTERVAL '1 day'
FROM demo_bbq_people v JOIN "Role" r ON r.name=v.role_name
ON CONFLICT (username) DO NOTHING;

INSERT INTO "Employee" (id,code,name,phone,email,status,"accountId")
SELECT (substr(md5('demo-bbq-employee:'||v.code),1,12)||'4'||substr(md5('demo-bbq-employee:'||v.code),14,3)||'a'||substr(md5('demo-bbq-employee:'||v.code),18,15))::uuid,v.code,v.name,v.phone,v.email,v.status,a.id
FROM demo_bbq_people v JOIN "Account" a ON a.username=v.username
WHERE NOT EXISTS (SELECT 1 FROM "Employee" e WHERE e."accountId"=a.id)
ON CONFLICT DO NOTHING;

-- 3. Đơn vị và nhóm danh mục.
INSERT INTO "Unit" (id,symbol,name)
SELECT (substr(md5('demo-bbq-unit:'||v.symbol),1,12)||'4'||substr(md5('demo-bbq-unit:'||v.symbol),14,3)||'a'||substr(md5('demo-bbq-unit:'||v.symbol),18,15))::uuid,v.symbol,v.name FROM (VALUES
  ('kg', 'Kilôgam'),
  ('l', 'Lít'),
  ('phần', 'Phần'),
  ('cây', 'Cây'),
  ('lon', 'Lon'),
  ('chai', 'Chai'),
  ('quả', 'Quả'),
  ('ly', 'Ly')
) AS v(symbol,name)
ON CONFLICT (symbol) DO NOTHING;

INSERT INTO "Category" (id,"objectType",name)
SELECT (substr(md5('demo-bbq-category:'||v.object_type||':'||v.name),1,12)||'4'||substr(md5('demo-bbq-category:'||v.object_type||':'||v.name),14,3)||'a'||substr(md5('demo-bbq-category:'||v.object_type||':'||v.name),18,15))::uuid,v.object_type,v.name FROM (VALUES
  ('MATERIAL', 'Thịt và đạm tươi'),
  ('MATERIAL', 'Rau củ và trái cây'),
  ('MATERIAL', 'Gia vị và sốt'),
  ('MATERIAL', 'Hàng khô, sữa và nguyên liệu bánh'),
  ('PRODUCT', 'Thịt hun khói'),
  ('PRODUCT', 'Món ăn kèm'),
  ('PRODUCT', 'Tráng miệng'),
  ('PRODUCT', 'Đồ uống')
) AS v(object_type,name)
ON CONFLICT (name,"objectType") DO NOTHING;

-- 4. Nguyên liệu; minStock chỉ là ngưỡng cảnh báo, không phải tồn.
INSERT INTO "Material" (id,code,name,"unitId","categoryId","minStock",status)
SELECT (substr(md5('demo-bbq-material:'||v.code),1,12)||'4'||substr(md5('demo-bbq-material:'||v.code),14,3)||'a'||substr(md5('demo-bbq-material:'||v.code),18,15))::uuid,'DM-NVL-'||v.code,v.name,u.id,c.id,v.minimum,'ACTIVE'
FROM (VALUES
  ('UC-BO', 'Ức bò nguyên tảng', 'kg', 'Thịt và đạm tươi', 15),
  ('SUON-HEO', 'Sườn heo nguyên tấm', 'kg', 'Thịt và đạm tươi', 12),
  ('VAI-HEO', 'Nạc vai heo', 'kg', 'Thịt và đạm tươi', 10),
  ('GA-TAY', 'Ức gà tây', 'kg', 'Thịt và đạm tươi', 6),
  ('XUC-XICH', 'Xúc xích bò heo sống', 'cây', 'Thịt và đạm tươi', 30),
  ('SUON-BO', 'Sườn bò nguyên tảng', 'kg', 'Thịt và đạm tươi', 0),
  ('BAP-CAI', 'Bắp cải trắng', 'kg', 'Rau củ và trái cây', 5),
  ('CA-ROT', 'Cà rốt', 'kg', 'Rau củ và trái cây', 2),
  ('KHOAI-TAY', 'Khoai tây', 'kg', 'Rau củ và trái cây', 5),
  ('HANH-TAY', 'Hành tây', 'kg', 'Rau củ và trái cây', 2),
  ('DUA-LEO', 'Dưa leo', 'kg', 'Rau củ và trái cây', 3),
  ('CHUOI', 'Chuối chín', 'kg', 'Rau củ và trái cây', 2),
  ('TOI', 'Tỏi', 'kg', 'Rau củ và trái cây', 1),
  ('MUOI', 'Muối hạt', 'kg', 'Gia vị và sốt', 2),
  ('TIEU', 'Tiêu đen xay', 'kg', 'Gia vị và sốt', 1),
  ('PAPRIKA', 'Bột paprika', 'kg', 'Gia vị và sốt', 1),
  ('DUONG-NAU', 'Đường nâu', 'kg', 'Gia vị và sốt', 2),
  ('GIAM-TAO', 'Giấm táo', 'l', 'Gia vị và sốt', 2),
  ('SOT-BBQ', 'Sốt BBQ nền', 'kg', 'Gia vị và sốt', 3),
  ('MAYONNAISE', 'Mayonnaise', 'kg', 'Gia vị và sốt', 2),
  ('MU-TAT', 'Mù tạt vàng', 'kg', 'Gia vị và sốt', 1),
  ('DAU-TRANG', 'Đậu trắng khô', 'kg', 'Hàng khô, sữa và nguyên liệu bánh', 3),
  ('BOT-BAP', 'Bột bắp làm bánh', 'kg', 'Hàng khô, sữa và nguyên liệu bánh', 3),
  ('BOT-MI', 'Bột mì đa dụng', 'kg', 'Hàng khô, sữa và nguyên liệu bánh', 2),
  ('SUA', 'Sữa tươi không đường', 'l', 'Hàng khô, sữa và nguyên liệu bánh', 5),
  ('BO', 'Bơ lạt', 'kg', 'Hàng khô, sữa và nguyên liệu bánh', 2),
  ('TRUNG', 'Trứng gà', 'quả', 'Hàng khô, sữa và nguyên liệu bánh', 30),
  ('DUONG', 'Đường trắng', 'kg', 'Hàng khô, sữa và nguyên liệu bánh', 3),
  ('VANI', 'Bột vani', 'kg', 'Hàng khô, sữa và nguyên liệu bánh', 0.1)
) AS v(code,name,unit_symbol,category_name,minimum)
JOIN "Unit" u ON u.symbol=v.unit_symbol
JOIN "Category" c ON c.name=v.category_name AND c."objectType"='MATERIAL'
ON CONFLICT (code) DO NOTHING;

-- 5. Thành phẩm: thịt và món kèm PRODUCED; nước đóng chai/lon PURCHASED.
-- Giá khởi tạo theo cấu hình demo, không tạo bảng giá riêng.
-- Dưa chua bán riêng, không mô phỏng món miễn phí.
INSERT INTO "Product" (id,code,name,"unitId","categoryId","sellingPrice","supplyType",status)
SELECT (substr(md5('demo-bbq-product:'||v.code),1,12)||'4'||substr(md5('demo-bbq-product:'||v.code),14,3)||'a'||substr(md5('demo-bbq-product:'||v.code),18,15))::uuid,'DM-TP-'||v.code,v.name,u.id,c.id,v.price,v.supply_type,v.status
FROM (VALUES
  ('BRISKET', 'Ức bò hun khói (brisket)', 'kg', 'Thịt hun khói', 980000, 'PRODUCED', 'ACTIVE'),
  ('SUON-HEO', 'Sườn heo hun khói', 'kg', 'Thịt hun khói', 620000, 'PRODUCED', 'ACTIVE'),
  ('HEO-XE', 'Heo xé hun khói', 'kg', 'Thịt hun khói', 480000, 'PRODUCED', 'ACTIVE'),
  ('GA-TAY', 'Ức gà tây hun khói', 'kg', 'Thịt hun khói', 650000, 'PRODUCED', 'ACTIVE'),
  ('XUC-XICH', 'Xúc xích hun khói', 'cây', 'Thịt hun khói', 65000, 'PRODUCED', 'ACTIVE'),
  ('SUON-BO', 'Sườn bò hun khói đặc biệt', 'kg', 'Thịt hun khói', 1250000, 'PRODUCED', 'INACTIVE'),
  ('DAU-HAM', 'Đậu hầm sốt BBQ', 'phần', 'Món ăn kèm', 45000, 'PRODUCED', 'ACTIVE'),
  ('COLESLAW', 'Salad bắp cải coleslaw', 'phần', 'Món ăn kèm', 40000, 'PRODUCED', 'ACTIVE'),
  ('SALAD-KHOAI', 'Salad khoai tây', 'phần', 'Món ăn kèm', 45000, 'PRODUCED', 'ACTIVE'),
  ('DUA-CHUA', 'Dưa leo muối chua', 'phần', 'Món ăn kèm', 20000, 'PRODUCED', 'ACTIVE'),
  ('BANH-BAP', 'Bánh bắp nướng', 'phần', 'Món ăn kèm', 35000, 'PRODUCED', 'ACTIVE'),
  ('PUDDING', 'Pudding chuối', 'ly', 'Tráng miệng', 45000, 'PRODUCED', 'ACTIVE'),
  ('COCA', 'Coca-Cola 320 ml', 'lon', 'Đồ uống', 25000, 'PURCHASED', 'ACTIVE'),
  ('COCA-ZERO', 'Coca-Cola Zero 320 ml', 'lon', 'Đồ uống', 25000, 'PURCHASED', 'ACTIVE'),
  ('NUOC-SUOI', 'Nước suối 500 ml', 'chai', 'Đồ uống', 15000, 'PURCHASED', 'ACTIVE'),
  ('TRA-O-LONG', 'Trà ô long đóng chai 455 ml', 'chai', 'Đồ uống', 25000, 'PURCHASED', 'ACTIVE')
) AS v(code,name,unit_symbol,category_name,price,supply_type,status)
JOIN "Unit" u ON u.symbol=v.unit_symbol
JOIN "Category" c ON c.name=v.category_name AND c."objectType"='PRODUCT'
ON CONFLICT (code) DO NOTHING;

-- Danh mục nhập mua mở rộng: một nguồn cho danh mục, nhập kho, chuyển quầy và đơn.
CREATE TEMP TABLE demo_bbq_purchased ON COMMIT DROP AS
SELECT * FROM (VALUES
 ('SODA-CHANH','Soda chanh', 'lon', 'Đồ uống', 35000, 15000, 'ACTIVE'),
 ('SODA-GUNG','Soda gừng', 'lon', 'Đồ uống', 37000, 17000, 'ACTIVE'),
 ('TRA-DAO','Trà đào đóng chai', 'chai', 'Đồ uống', 32000, 14000, 'ACTIVE'),
 ('TRA-CHANH','Trà chanh đóng chai', 'chai', 'Đồ uống', 28000, 12000, 'ACTIVE'),
 ('TAO-EP','Nước ép táo', 'chai', 'Đồ uống', 42000, 19000, 'ACTIVE'),
 ('CAM-EP','Nước ép cam', 'chai', 'Đồ uống', 45000, 21000, 'ACTIVE'),
 ('NUOC-KHOANG','Nước khoáng có ga', 'chai', 'Đồ uống', 29000, 13000, 'ACTIVE'),
 ('TONIC','Tonic đóng lon', 'lon', 'Đồ uống', 33000, 15000, 'ACTIVE'),
 ('MOUSSE','Mousse chocolate', 'ly', 'Tráng miệng', 69000, 36000, 'ACTIVE'),
 ('COOKIE','Bánh quy bơ đóng gói', 'phần', 'Tráng miệng', 39000, 18000, 'ACTIVE'),
 ('HAT-RANG','Hạt rang BBQ đóng gói', 'phần', 'Món ăn kèm', 49000, 23000, 'ACTIVE'),
 ('KHOAI-GION','Khoai tây giòn đóng gói', 'phần', 'Món ăn kèm', 39000, 19000, 'ACTIVE'),
 ('TRA-VAI','Trà vải phiên bản giới hạn', 'chai', 'Đồ uống', 38000, 17000, 'ACTIVE'),
 ('SODA-NHO','Soda nho ngừng bán', 'lon', 'Đồ uống', 32000, 14000, 'INACTIVE')
) v(code,name,unit_symbol,category_name,price,cost,status);

INSERT INTO "Product" (id,code,name,"unitId","categoryId","sellingPrice","supplyType",status)
SELECT md5('dm-extra-product:'||v.code)::uuid,'DM-TP-'||v.code,v.name,u.id,c.id,v.price,'PURCHASED',v.status
FROM demo_bbq_purchased v
JOIN "Unit" u ON u.symbol=v.unit_symbol
JOIN "Category" c ON c.name=v.category_name AND c."objectType"='PRODUCT'
ON CONFLICT (code) DO NOTHING;

-- 6. Nhà cung cấp hư cấu.
INSERT INTO "Supplier" (id,code,name,phone,address,status)
SELECT (substr(md5('demo-bbq-supplier:'||v.code),1,12)||'4'||substr(md5('demo-bbq-supplier:'||v.code),14,3)||'a'||substr(md5('demo-bbq-supplier:'||v.code),18,15))::uuid,'DM-NCC-'||v.code,v.name,v.phone,v.address,'ACTIVE'
FROM (VALUES
  ('THIT-BO', 'Thực phẩm Đồng Cỏ', '02873001001', 'Quận Bình Thạnh, TP.HCM'),
  ('THIT-HEO', 'Thực phẩm An Phú', '02873001002', 'TP. Thủ Đức, TP.HCM'),
  ('GIA-CAM', 'Gia cầm Bình Minh', '02873001003', 'Huyện Bình Chánh, TP.HCM'),
  ('RAU-CU', 'Nông sản Vườn Xanh', '02873001004', 'Huyện Củ Chi, TP.HCM'),
  ('GIA-VI', 'Nguyên liệu bếp Minh An', '02873001005', 'Quận Tân Phú, TP.HCM'),
  ('DO-UONG', 'Phân phối đồ uống Thành Đạt', '02873001006', 'Quận Tân Bình, TP.HCM')
) AS v(code,name,phone,address)
ON CONFLICT (code) DO NOTHING;

-- 7. Ba khu phục vụ, 14 bàn (có một bàn ngừng dùng).
INSERT INTO "DiningArea" (name,columns,rows,color) VALUES
 ('BBQ - Sảnh chính',4,3,'#42688b'),
 ('BBQ - Hiên ngoài',4,2,'#658566'),
 ('BBQ - Phòng nhóm',2,2,'#a77a45')
ON CONFLICT (name) DO NOTHING;

INSERT INTO "DiningTable" (id,name,area,x,y,status)
SELECT (substr(md5('demo-bbq-table:'||v.name),1,12)||'4'||substr(md5('demo-bbq-table:'||v.name),14,3)||'a'||substr(md5('demo-bbq-table:'||v.name),18,15))::uuid,v.name,v.area,v.x,v.y,v.status FROM (VALUES
  ('BBQ-A01', 'BBQ - Sảnh chính', 0, 0, 'ACTIVE'),
  ('BBQ-A02', 'BBQ - Sảnh chính', 1, 0, 'ACTIVE'),
  ('BBQ-A03', 'BBQ - Sảnh chính', 2, 0, 'ACTIVE'),
  ('BBQ-A04', 'BBQ - Sảnh chính', 3, 0, 'ACTIVE'),
  ('BBQ-A05', 'BBQ - Sảnh chính', 0, 1, 'ACTIVE'),
  ('BBQ-A06', 'BBQ - Sảnh chính', 1, 1, 'ACTIVE'),
  ('BBQ-A07', 'BBQ - Sảnh chính', 2, 1, 'ACTIVE'),
  ('BBQ-A08', 'BBQ - Sảnh chính', 3, 1, 'ACTIVE'),
  ('BBQ-B01', 'BBQ - Hiên ngoài', 0, 0, 'ACTIVE'),
  ('BBQ-B02', 'BBQ - Hiên ngoài', 1, 0, 'ACTIVE'),
  ('BBQ-B03', 'BBQ - Hiên ngoài', 2, 0, 'ACTIVE'),
  ('BBQ-B04', 'BBQ - Hiên ngoài', 3, 0, 'INACTIVE'),
  ('BBQ-C01', 'BBQ - Phòng nhóm', 0, 0, 'ACTIVE'),
  ('BBQ-C02', 'BBQ - Phòng nhóm', 1, 0, 'ACTIVE')
) AS v(name,area,x,y,status)
-- Nếu khu vực cùng tên đã bị đổi kích thước, bỏ bàn ngoài phạm vi.
JOIN "DiningArea" a ON a.name=v.area AND v.x<a.columns AND v.y<a.rows
WHERE NOT EXISTS (SELECT 1 FROM "DiningTable" t WHERE t.area=v.area AND t.x=v.x AND t.y=v.y)
ON CONFLICT (name) DO NOTHING;


-- Kết quả để đối chiếu sau khi import (tài khoản cũ giữ nguyên mật khẩu).
SELECT a.username,r.name AS role,e.name AS employee,a.status,
       CASE WHEN e.id IS NULL THEN 'CHƯA LIÊN KẾT' ELSE 'Đã liên kết' END AS profile
FROM "Account" a JOIN "Role" r ON r.id=a."roleId"
LEFT JOIN "Employee" e ON e."accountId"=a.id
WHERE a.username LIKE 'demo.bbq.%'
ORDER BY a.username;


