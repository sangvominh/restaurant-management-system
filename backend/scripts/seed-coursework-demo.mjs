import { config } from 'dotenv';
import pg from 'pg';
import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';

/**
 * Script nạp bổ sung dữ liệu demo phục vụ chấm đồ án (idempotent — chạy nhiều lần không trùng lặp):
 * - 10 món ăn chơi (kèm lô tồn kho cửa hàng để bán được ngay)
 * - 10 khách hàng thành viên ở TP.HCM, Hà Nội, Đà Nẵng, Cần Thơ (để test SĐT & phép Hợp OR)
 * - 9 chương trình khuyến mãi đủ 3 tab (Mức hóa đơn, Sản phẩm, Mã Voucher)
 * - Lịch sử Hóa đơn, Phiếu nhập & Bảng lương rải đều 4 Quý / 3 Năm (2024, 2025, 2026) cho biểu đồ Giám đốc.
 */

function detId(key) {
  const hex = createHash('sha256').update(`coursework-demo-v1:${key}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function hashPassword(pw) {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${scryptSync(pw, salt, 64).toString('hex')}`;
}

const SNACK_ITEMS = [
  ['SNACK-01', 'Khoai tây múi cau lắc phô mai', 45000, 'Khoai tây chiên giòn xóc phô mai thơm béo.'],
  ['SNACK-02', 'Cánh gà xốt BBQ mật ong', 69000, 'Cánh gà chiên áo xốt khói mật ong đậm đà.'],
  ['SNACK-03', 'Xúc xích bi xông khói chấm mù tạt', 59000, 'Xúc xích heo hun khói gỗ sồi dùng kèm mù tạt vàng.'],
  ['SNACK-04', 'Bắp Mỹ nướng bơ tỏi', 39000, 'Bắp ngọt nướng bơ lạt và tỏi phi thơm lừng.'],
  ['SNACK-05', 'Hành tây chiên giòn Onion Rings', 49000, 'Vòng hành tây tẩm bột giòn rụm chấm sốt cay nhẹ.'],
  ['SNACK-06', 'Nachos bò bằm phô mai đút lò', 79000, 'Bánh bắp giòn phủ bò bằm BBQ và phô mai chảy.'],
  ['SNACK-07', 'Phô mai que kéo sợi chiên xù', 55000, 'Phô mai Mozzarella chiên vàng giòn nóng hổi.'],
  ['SNACK-08', 'Đậu nành Nhật Edamame rang muối', 35000, 'Đậu nành Nhật luộc xóc muối biển ăn chơi nhẹ bụng.'],
  ['SNACK-09', 'Bánh mì bơ tỏi nướng phô mai', 42000, 'Bánh mì baguette phết bơ tỏi đút lò giòn tan.'],
  ['SNACK-10', 'Gân bò cháy tỏi ớt hiểm', 89000, 'Gân bò giòn sần sật xóc tỏi phi và ớt hiểm thơm cay.'],
];

const DEMO_CUSTOMERS = [
  ['0901000001', 'Nguyễn Minh Anh', 'TP.HCM', '12 Nguyễn Huệ, Quận 1'],
  ['0901000002', 'Trần Hoàng Nam', 'Hà Nội', '45 Phố Huế, Hai Bà Trưng'],
  ['0901000003', 'Lê Thu Hà', 'TP.HCM', '88 Lê Văn Sỹ, Quận 3'],
  ['0901000004', 'Phạm Quốc Bảo', 'Hà Nội', '19 Cầu Giấy, Quận Cầu Giấy'],
  ['0901000005', 'Võ Thanh Tùng', 'Đà Nẵng', '102 Bạch Đằng, Hải Châu'],
  ['0901000006', 'Đặng Ngọc Mai', 'TP.HCM', '210 Phan Xích Long, Phú Nhuận'],
  ['0901000007', 'Bùi Đức Duy', 'Hà Nội', '68 Nguyễn Chí Thanh, Đống Đa'],
  ['0901000008', 'Hoàng Gia Hân', 'Cần Thơ', '33 Đại lộ Hòa Bình, Ninh Kiều'],
  ['0901000009', 'Đỗ Minh Khôi', 'TP.HCM', '15 Thảo Điền, TP. Thủ Đức'],
  ['0901000010', 'Ngô Phương Thảo', 'Đà Nẵng', '54 Nguyễn Văn Linh, Hải Châu'],
];

async function recordPurchase(client, { code, productId, supplierId, employeeId, quantity, price, receivedAt, expiresOn, toStore }) {
  const receiptId = detId(`ProductReceipt:${code}`);
  const lineId = detId(`ProductReceiptLine:${code}`);
  const lotId = detId(`ProductLot:${code}`);
  const receipt = await client.query(
    `INSERT INTO "ProductReceipt"
      (id, code, "supplierId", "createdById", "postedById", "receivedAt", "postedAt", status)
     VALUES ($1, $2, $3, $4, $4, $5, $5, 'POSTED')
     ON CONFLICT (code) DO NOTHING RETURNING id`,
    [receiptId, code, supplierId, employeeId, receivedAt],
  );
  if (!receipt.rowCount) return;

  await client.query(
    `INSERT INTO "ProductReceiptLine"
      (id, "receiptId", "productId", "lotCode", "manufacturedAt", "expiryDate", quantity, "unitPrice")
     VALUES ($1, $2, $3, $4, $5::timestamptz::date, $6, $7, $8)`,
    [lineId, receiptId, productId, `LO-${code}`, receivedAt, expiresOn, quantity, price],
  );
  await client.query(
    `INSERT INTO "ProductLot" (id, "productId", code, "manufacturedAt", "expiryDate", "createdAt", "receiptLineId")
     VALUES ($1, $2, $3, $4::timestamptz::date, $5, $4, $6)`,
    [lotId, productId, `LO-${code}`, receivedAt, expiresOn, lineId],
  );
  await client.query(
    `INSERT INTO "ProductMovement" (id, "productId", quantity, "movementType", "postedAt", "receiptLineId")
     VALUES ($1, $2, $3, 'NHAP_MUA', $4, $5)`,
    [detId(`ProductIn:${code}`), productId, quantity, receivedAt, lineId],
  );
  await client.query(
    `INSERT INTO "ProductLotMovement" (id, "lotId", location, quantity, "postedAt", "receiptLineId")
     VALUES ($1, $2, 'WAREHOUSE', $3, $4, $5)`,
    [detId(`WarehouseIn:${code}`), lotId, quantity, receivedAt, lineId],
  );
  if (!toStore) {
    const disposalId = detId(`ProductLotDisposal:${code}`);
    const elapsedAt = `${expiresOn}T23:59:59+07:00`;
    await client.query(
      `INSERT INTO "ProductLotDisposal" (id, "lotId", quantity, reason, "postedAt", "createdById")
       VALUES ($1, $2, $3, 'Kết chuyển lô mẫu lịch sử', $4, $5)`,
      [disposalId, lotId, quantity, elapsedAt, employeeId],
    );
    await client.query(
      `INSERT INTO "ProductMovement" (id, "productId", quantity, "movementType", "postedAt", "lotDisposalId")
       VALUES ($1, $2, $3, 'HUY_LO', $4, $5)`,
      [detId(`ProductDispose:${code}`), productId, quantity, elapsedAt, disposalId],
    );
    await client.query(
      `INSERT INTO "ProductLotMovement" (id, "lotId", location, quantity, "postedAt", "disposalId")
       VALUES ($1, $2, 'WAREHOUSE', -$3::numeric, $4, $5)`,
      [detId(`WarehouseDispose:${code}`), lotId, quantity, elapsedAt, disposalId],
    );
    return;
  }

  const dispatchId = detId(`StoreDispatch:${code}`);
  const dispatchLineId = detId(`StoreDispatchLine:${code}`);
  await client.query(
    `INSERT INTO "StoreDispatch" (id, "requestedById", "reviewedById", "requestedAt", "approvedAt", status, reason)
     VALUES ($1, $2, $2, $3, $3, 'APPROVED', 'Chuyển hàng mẫu đến quầy')`,
    [dispatchId, employeeId, receivedAt],
  );
  await client.query(
    `INSERT INTO "StoreDispatchLine" (id, "dispatchId", "productId", quantity) VALUES ($1, $2, $3, $4)`,
    [dispatchLineId, dispatchId, productId, quantity],
  );
  await client.query(
    `INSERT INTO "StoreDispatchLot" (id, "dispatchLineId", "lotId", quantity) VALUES ($1, $2, $3, $4)`,
    [detId(`DispatchLot:${code}`), dispatchLineId, lotId, quantity],
  );
  await client.query(
    `INSERT INTO "ProductMovement" (id, "productId", quantity, "movementType", "postedAt", "dispatchLineId")
     VALUES ($1, $2, $3, 'CHUYEN_CUA_HANG', $4, $5)`,
    [detId(`ProductOut:${code}`), productId, quantity, receivedAt, dispatchLineId],
  );
  await client.query(
    `INSERT INTO "StoreMovement" (id, "productId", quantity, "movementType", "postedAt", "dispatchLineId")
     VALUES ($1, $2, $3, 'IN_TRANSFER', $4, $5)`,
    [detId(`StoreIn:${code}`), productId, quantity, receivedAt, dispatchLineId],
  );
  await client.query(
    `INSERT INTO "ProductLotMovement" (id, "lotId", location, quantity, "postedAt", "dispatchLineId")
     VALUES ($1, $3, 'WAREHOUSE', -$4::numeric, $5, $6), ($2, $3, 'STORE', $4::numeric, $5, $6)`,
    [detId(`WarehouseOut:${code}`), detId(`StoreLotIn:${code}`), lotId, quantity, receivedAt, dispatchLineId],
  );
}

async function main() {
  config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
  const dryRun = process.argv.includes('--dry-run');
  if (process.env.NODE_ENV === 'production') throw new Error('Không nạp dữ liệu mẫu khi NODE_ENV=production.');
  if (!process.env.DATABASE_URL) {
    throw new Error('Thiếu DATABASE_URL trong backend/.env');
  }

  const url = new URL(process.env.DATABASE_URL);
  const schema = url.searchParams.get('schema') || 'public';
  url.searchParams.delete('schema');

  const client = new pg.Client({ connectionString: url.toString(), connectionTimeoutMillis: 8000 });
  await client.connect();

  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL search_path TO "${schema.replaceAll('"', '""')}"`);

    // 1. Đảm bảo đơn vị 'phan' và nhóm 'Món ăn chơi' tồn tại
    const unitId = detId('Unit:phan');
    await client.query(
      `INSERT INTO "Unit" (id, name, symbol) VALUES ($1, 'Phần', 'phan') ON CONFLICT (symbol) DO NOTHING`,
      [unitId],
    );
    const unitRes = await client.query(`SELECT id FROM "Unit" WHERE symbol = 'phan' LIMIT 1`);
    const phanUnitId = unitRes.rows[0].id;

    const snackCatId = detId('Category:PRODUCT:MonAnChoi');
    await client.query(
      `INSERT INTO "Category" (id, name, "objectType") VALUES ($1, 'Món ăn chơi', 'PRODUCT')
       ON CONFLICT (name, "objectType") DO NOTHING`,
      [snackCatId],
    );
    const catRes = await client.query(
      `SELECT id FROM "Category" WHERE name = 'Món ăn chơi' AND "objectType" = 'PRODUCT' LIMIT 1`,
    );
    const activeSnackCatId = catRes.rows[0].id;

    // 2. Thêm 10 món ăn chơi (supplyType = PURCHASED để tạo lô cửa hàng bán ngay không vướng BOM)
    for (const [code, name, sellingPrice, description] of SNACK_ITEMS) {
      const prodId = detId(`Product:${code}`);
      await client.query(
        `INSERT INTO "Product" (id, code, name, "sellingPrice", description, status, "supplyType", "unitId", "categoryId")
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE', 'PURCHASED', $6, $7)
         ON CONFLICT (code) DO NOTHING`,
        [prodId, code, name, sellingPrice, description, phanUnitId, activeSnackCatId],
      );
    }

    // 3. Thêm 10 Khách hàng thành viên (TP.HCM, Hà Nội, Đà Nẵng, Cần Thơ)
    const defaultPwHash = hashPassword('bbq123456');
    const customerIds = [];
    for (const [phone, name, city, address] of DEMO_CUSTOMERS) {
      const custId = detId(`Customer:${phone}`);
      await client.query(
        `INSERT INTO "Customer" (id, phone, name, city, address, "passwordHash", status)
         VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE')
         ON CONFLICT (phone) DO NOTHING`,
        [custId, phone, name, city, address, defaultPwHash],
      );
      const r = await client.query(`SELECT id FROM "Customer" WHERE id = $1`, [custId]);
      if (r.rows[0]) customerIds.push(r.rows[0].id);
    }

    // Lấy danh sách sản phẩm & nhân viên hiện có để tạo Khuyến mãi, Lịch sử Hóa đơn & Bảng lương
    const productsRes = await client.query(
      `SELECT id, code, name, "sellingPrice" FROM "Product" WHERE status = 'ACTIVE' AND "sellingPrice" > 0 ORDER BY "sellingPrice" DESC`,
    );
    const products = productsRes.rows;
    const topProductId = products[0]?.id || null;
    const secondProductId = products[1]?.id || topProductId;
    const snackProductId = products.find((p) => p.code === 'SNACK-02')?.id || topProductId;

    // 4. Thêm 9 chương trình Khuyến mãi đủ 3 tab (ORDER, PRODUCT, VOUCHER)
    const promotions = [
      ['KM-HD500', 'Giảm 10% hóa đơn từ 500k', 'ORDER', 'PERCENT', 10, 500000, 120000, null, null, 'Áp dụng cho hóa đơn từ 500.000 ₫, giảm tối đa 120.000 ₫.'],
      ['KM-HD1TR', 'Giảm ngay 150k đơn tiệc từ 1 triệu', 'ORDER', 'FIXED', 150000, 1000000, null, null, null, 'Ưu đãi nhóm khách đi đông từ 1.000.000 ₫.'],
      ['KM-HD300', 'Ưu đãi buổi trưa giảm 5%', 'ORDER', 'PERCENT', 5, 300000, 50000, null, null, 'Giảm 5% cho mọi hóa đơn từ 300.000 ₫.'],
      ['KM-SP-TOP1', 'Ưu đãi món chủ lực giảm 12%', 'PRODUCT', 'PERCENT', 12, 0, 100000, topProductId, null, 'Giảm 12% trực tiếp trên dòng món đặc trưng.'],
      ['KM-SP-TOP2', 'Giảm 30.000 ₫ món nướng hun khói', 'PRODUCT', 'FIXED', 30000, 0, null, secondProductId, null, 'Giảm 30.000 ₫ trên mỗi đơn vị món áp dụng.'],
      ['KM-SP-SNACK', 'Giảm 15% Cánh gà xốt BBQ mật ong', 'PRODUCT', 'PERCENT', 15, 0, 40000, snackProductId, null, 'Khuyến mãi nhóm món ăn chơi buổi tối.'],
      ['BBQ50K', 'Voucher chào bạn mới 50K', 'VOUCHER', 'FIXED', 50000, 250000, null, null, 200, 'Nhập mã BBQ50K giảm 50.000 ₫ cho đơn từ 250.000 ₫.'],
      ['VIP10', 'Voucher khách thành viên VIP 10%', 'VOUCHER', 'PERCENT', 10, 400000, 150000, null, 100, 'Dành cho khách thành viên có SĐT trên hệ thống.'],
      ['CUOITUAN80', 'Voucher cuối tuần giảm 80K', 'VOUCHER', 'FIXED', 80000, 600000, null, null, 50, 'Giảm 80.000 ₫ cho bàn gia đình cuối tuần.'],
    ];

    for (const [code, name, category, discountType, discountValue, minOrder, maxDiscount, productId, usageLimit, description] of promotions) {
      await client.query(
        `INSERT INTO "Promotion"
          (id, code, name, category, "discountType", "discountValue", "minOrderAmount", "maxDiscountAmount", "productId", "usageLimit", "startAt", "endAt", status, description)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, '2024-01-01T00:00:00+07:00', '2027-12-31T23:59:59+07:00', 'ACTIVE', $11)
         ON CONFLICT (code) DO NOTHING`,
        [detId(`Promotion:${code}`), code, name, category, discountType, discountValue, minOrder, maxDiscount, productId, usageLimit, description],
      );
    }

    // 5. Nếu đã có Employee trong DB -> nạp lịch sử Hóa đơn & Bảng lương đa Quý / 3 Năm (2024, 2025, 2026)
    const empRes = await client.query(`SELECT id, code, name FROM "Employee" WHERE status = 'ACTIVE' ORDER BY code ASC`);
    const employees = empRes.rows;
    const tablesRes = await client.query(`SELECT id FROM "DiningTable" WHERE status = 'ACTIVE' ORDER BY name ASC`);
    const tableIds = tablesRes.rows.map((t) => t.id);

    if (employees.length > 0 && products.length >= 4) {
      // Ghi nhận mua và chuyển hàng theo cùng sổ kho mà ứng dụng đọc.
      const creatorId = employees[0].id;
      const supplierId = detId('Supplier:DEMO-DO-AN');
      await client.query(
        `INSERT INTO "Supplier" (id, code, name) VALUES ($1, 'DEMO-DO-AN', 'Nhà cung cấp mẫu đồ án')
         ON CONFLICT (code) DO NOTHING`, [supplierId],
      );
      const supplier = await client.query(`SELECT id FROM "Supplier" WHERE id = $1`, [supplierId]);
      if (!supplier.rowCount) throw new Error('Mã nhà cung cấp DEMO-DO-AN đã được sử dụng.');
      const now = new Date();
      const expiresOn = new Date(now.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
      const snacks = products.filter(p => p.id === detId(`Product:${p.code}`) && p.code.startsWith('SNACK-'));
      for (const snack of snacks) {
        await recordPurchase(client, {
          code: `PN-DEMO-${snack.code}`, productId: snack.id, supplierId, employeeId: creatorId,
          quantity: 50, price: Math.round(Number(snack.sellingPrice) * 0.4),
          receivedAt: now.toISOString(), expiresOn, toStore: true,
        });
      }

      // Mỗi kỳ lịch sử có nhập hàng và thanh toán để báo cáo thể hiện cả thu lẫn chi.
      const currentYear = now.getFullYear();
      const years = [currentYear - 2, currentYear - 1, currentYear];
      const voucherId = detId('Promotion:BBQ50K');
      const demoVoucher = await client.query(
        'SELECT id FROM "Promotion" WHERE id = $1 AND code = $2', [voucherId, 'BBQ50K'],
      );
      const rawMaterial = await client.query(
        'SELECT id FROM "Material" WHERE status = $1 ORDER BY code LIMIT 1', ['ACTIVE'],
      );
      let linkedVoucherSales = 0;
      let seq = 0;
      for (const year of years) {
        for (let month = 1; month <= 12; month++) {
          const period = `${year}-${String(month).padStart(2, '0')}`;
          const expenseSnack = snacks[(year + month) % snacks.length];
          if (expenseSnack && new Date(`${period}-26T23:59:59+07:00`) < now) {
            await recordPurchase(client, {
              code: `PN-DEMO-${period}`, productId: expenseSnack.id, supplierId, employeeId: creatorId,
              quantity: 120 + month * 2, price: Math.round(Number(expenseSnack.sellingPrice) * 0.4),
              receivedAt: `${period}-03T08:00:00+07:00`, expiresOn: `${period}-26`, toStore: false,
            });
          }
          const receivedAt = `${period}-05T08:00:00+07:00`;
          if (rawMaterial.rowCount && new Date(receivedAt) <= now) {
            const code = `PN-NVL-DEMO-${period}`;
            const receiptId = detId(code);
            const created = await client.query(
              `INSERT INTO "MaterialReceipt" (id, code, "supplierId", "createdById", "receivedAt", status)
               VALUES ($1,$2,$3,$4,$5,'POSTED') ON CONFLICT (code) DO NOTHING RETURNING id`,
              [receiptId, code, supplierId, creatorId, receivedAt],
            );
            if (created.rowCount) {
              const lotId = detId(code + '-lot');
              const lineId = detId(code + '-line');
              const quantity = 120 + 3 * month;
              await client.query('INSERT INTO "MaterialLot" (id, code, "materialId") VALUES ($1,$2,$3)',
                [lotId, code + '-01', rawMaterial.rows[0].id]);
              await client.query('INSERT INTO "MaterialReceiptLine" (id, "receiptId", "lotId", quantity, "unitPrice") VALUES ($1,$2,$3,$4,$5)',
                [lineId, receiptId, lotId, quantity, 85000]);
              await client.query(`INSERT INTO "MaterialMovement" (id, "receiptLineId", "lotId", quantity, "postedAt", "fromSource", "toSource")
                VALUES ($1,$2,$3,$4,$5,'BEN_NGOAI','TRONG_KHO')`,
                [detId(code + '-movement'), lineId, lotId, quantity, receivedAt]);
            }
          }
          for (let orderIdx = 1; orderIdx <= 42; orderIdx++) {
            seq++;
            const code = `HD-DEMO-${year}${String(month).padStart(2, '0')}-0${orderIdx}`;
            const saleId = detId(`Sale:${code}`);
            const emp = employees[seq % employees.length];
            const custId = seq % 5 === 0 || customerIds.length === 0 ? null : customerIds[seq % customerIds.length];
            const tableId = tableIds.length > 0 && seq % 3 !== 0 ? tableIds[seq % tableIds.length] : null;
            const day = orderIdx <= 2 ? 4 + orderIdx * 9 : 1 + (orderIdx - 3) % 28;
            const ts = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T19:15:00+07:00`;
            if (new Date(ts) > now) continue;

            const p1 = products[seq % Math.min(8, products.length)];
            const p2 = products[(seq + 3) % products.length];
            const p3 = products[(seq + 6) % products.length];
            const partySize = orderIdx <= 2 ? 1 : 4 + seq % 9;
            const qty1 = partySize * (1 + seq % 2);
            const qty2 = partySize * 2;
            const qty3 = partySize * (1 + seq % 3);

            const subtotal =
              qty1 * Number(p1.sellingPrice) +
              qty2 * Number(p2.sellingPrice) +
              qty3 * Number(p3.sellingPrice);
            const discount = orderIdx <= 2 && subtotal >= 250000 && seq % 4 === 0 ? 50000 : 0;
            const netTotal = Math.max(0, subtotal - discount);

            await client.query(
              `INSERT INTO "Sale"
                (id, code, "createdAt", status, "closedAt", "closedById", "tableId", "createdById", "customerId", "voucherCode", "subtotalAmount", "discountAmount")
               VALUES ($1, $2, $3, 'COMPLETED', $3, $4, $5, $4, $6, $7, $8, $9)
               ON CONFLICT (code) DO NOTHING`,
              [saleId, code, ts, emp.id, tableId, custId, discount > 0 ? 'BBQ50K' : null, subtotal, discount],
            );

            const saleCheck = await client.query(`SELECT id FROM "Sale" WHERE code = $1`, [code]);
            if (saleCheck.rows[0]?.id !== saleId) continue;

            const chosenLines = [
              ['L1', p1, qty1],
              ['L2', p2, qty2],
              ['L3', p3, qty3],
            ];
            for (const [lKey, prod, qty] of chosenLines) {
              await client.query(
                `INSERT INTO "SaleLine" (id, "saleId", "productId", "productName", quantity, "unitPrice", "sentAt", "sentById", batch)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1)
                 ON CONFLICT (id) DO NOTHING`,
                [detId(`SaleLine:${code}:${lKey}`), saleId, prod.id, prod.name, qty, prod.sellingPrice, ts, emp.id],
              );
            }

            await client.query(
              `INSERT INTO "Payment" (id, "saleId", amount, method, status, "paidAt", "receivedById")
               VALUES ($1, $2, $3, $4, 'PAID', $5, $6)
               ON CONFLICT ("saleId") DO NOTHING`,
              [detId(`Payment:${code}`), saleId, netTotal, seq % 2 === 0 ? 'TRANSFER' : 'CASH', ts, emp.id],
            );
            if (demoVoucher.rowCount && discount > 0) {
              const linked = await client.query(
                `UPDATE "Sale" SET "promotionId" = $2
                 WHERE id = $1 AND "promotionId" IS NULL AND "voucherCode" = 'BBQ50K'`,
                [saleId, voucherId],
              );
              linkedVoucherSales += linked.rowCount;
            }
          }
        }
      }
      if (linkedVoucherSales > 0) {
        await client.query(
          'UPDATE "Promotion" SET "usedCount" = "usedCount" + $2 WHERE id = $1',
          [voucherId, linkedVoucherSales],
        );
      }

      // Tạo 2 Bảng lương mẫu (1 kỳ đã chốt FINALIZED, 1 kỳ nháp DRAFT)
      
      const payrollPeriods = [];
      for (const year of years) {
        for (let month = 1; month <= 12; month++) {
          if (year === currentYear && month > now.getMonth() + 1) break;
          const current = year === currentYear && month === now.getMonth() + 1;
          payrollPeriods.push([year, month, current ? 'DRAFT' : 'FINALIZED']);
        }
      }
      for (const [pYear, pMonth, pStatus] of payrollPeriods) {
        const sheetCode = `BL-${pYear}-${String(pMonth).padStart(2, '0')}`;
        const sheetId = detId(`PayrollSheet:${sheetCode}`);
        const sheet = await client.query(
          `INSERT INTO "PayrollSheet" (id, code, month, year, status, note, "createdById", "finalizedAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (year, month) DO NOTHING RETURNING id`,
          [
            sheetId,
            sheetCode,
            pMonth,
            pYear,
            pStatus,
            `Bảng lương tháng ${pMonth}/${pYear}`,
            creatorId,
            pStatus === 'FINALIZED' ? new Date(Date.UTC(pYear, pMonth, 0, 10)).toISOString() : null,
          ],
        );
        if (!sheet.rowCount) continue;
        for (let i = 0; i < employees.length; i++) {
          const e = employees[i];
          const base = 7000000 + (i % 3) * 1500000;
          const allowance = 600000;
          const bonus = 350000 + i * 80000;
          const deduction = i % 4 === 0 ? 100000 : 0;
          const net = base + allowance + bonus - deduction;
          await client.query(
            `INSERT INTO "PayrollLine"
              (id, "sheetId", "employeeId", "workDays", "baseSalary", allowance, "salesBonus", deduction, "netSalary")
             VALUES ($1, $2, $3, 26, $4, $5, $6, $7, $8)
             ON CONFLICT ("sheetId", "employeeId") DO NOTHING`,
            [detId(`PayrollLine:${sheetCode}:${e.id}`), sheetId, e.id, base, allowance, bonus, deduction, net],
          );
        }
      }
    }

    await client.query(dryRun ? 'ROLLBACK' : 'COMMIT');
    console.log(dryRun ? 'Đã kiểm tra dữ liệu mẫu và hoàn tác giao dịch.' : 'Đã nạp dữ liệu mẫu đồ án.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
