import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import pg from 'pg';

const PRODUCT_QUERIES = {
  // Thịt hun khói (Smokehouse BBQ studio photography)
  'DM-TP-BRISKET': 'texas smoked beef brisket sliced wooden board food photography',
  'DM-TP-SUON-BO': 'smoked beef dino ribs barbecue food photography',
  'DM-TP-SUON-HEO': 'smoked bbq pork baby back ribs glazed food photography',
  'DM-TP-HEO-XE': 'smoked pulled pork bbq platter food photography',
  'DM-TP-GA-TAY': 'smoked turkey breast sliced bbq platter food photography',
  'DM-TP-XUC-XICH': 'smoked texas bbq jalapeño cheddar sausage sliced food photography',

  // Món ăn kèm (BBQ sides studio photography)
  'DM-TP-BANH-BAP': 'golden skillet cornbread honey butter food photography',
  'DM-TP-DAU-HAM': 'smoked bbq baked beans cast iron bowl food photography',
  'DM-TP-DUA-CHUA': 'homemade dill pickle slices bbq side bowl food photography',
  'DM-TP-HAT-RANG': 'smoked bbq roasted almonds nuts bowl food photography',
  'DM-TP-KHOAI-GION': 'crispy kettle cooked potato chips bowl food photography',
  'DM-TP-COLESLAW': 'creamy southern coleslaw salad bowl bbq side food photography',
  'DM-TP-SALAD-KHOAI': 'southern creamy potato salad bowl food photography',

  // Tráng miệng (Desserts studio photography)
  'DM-TP-COOKIE': 'danish butter cookies stack bakery food photography',
  'DM-TP-MOUSSE': 'rich dark chocolate mousse glass cup dessert food photography',
  'DM-TP-PUDDING': 'southern banana pudding nilla wafers cup dessert food photography',

  // Đồ uống (Drinks studio photography)
  'DM-TP-COCA': 'coca cola can ice glass dark background photography',
  'DM-TP-COCA-ZERO': 'coca cola zero sugar black can cold drink photography',
  'DM-TP-CAM-EP': 'fresh orange juice glass ice breakfast photography',
  'DM-TP-TAO-EP': 'fresh golden apple juice glass ice restaurant photography',
  'DM-TP-NUOC-KHOANG': 'sparkling mineral water glass ice lemon slice photography',
  'DM-TP-NUOC-SUOI': 'cold bottled mineral water condensation studio photography',
  'DM-TP-SODA-CHANH': 'fresh lime soda mint ice tall glass drink photography',
  'DM-TP-SODA-GUNG': 'ginger ale soda ice lime glass drink photography',
  'DM-TP-SODA-NHO': 'purple grape soda ice glass drink photography',
  'DM-TP-TONIC': 'tonic water can glass ice lime drink photography',
  'DM-TP-TRA-CHANH': 'iced lemon tea tall glass mint restaurant photography',
  'DM-TP-TRA-DAO': 'iced peach tea glass peach slices restaurant photography',
  'DM-TP-TRA-O-LONG': 'cold oolong iced tea glass ice restaurant photography',
  'DM-TP-TRA-VAI': 'lychee iced tea glass fresh lychee restaurant photography',
};

const BLOCKED_DOMAINS = [
  'shutterstock.com',
  'istockphoto.com',
  'gettyimages.com',
  'alamy.com',
  'dreamstime.com',
  '123rf.com',
  'depositphotos.com',
  'vecteezy.com',
  'freepik.com',
  'pinterest.com',
  'pinimg.com',
  'ftcdn.net',
  'pngtree.com',
];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

async function searchBingImageUrls(query) {
  const url = `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&qft=+filterui:imagesize-large&form=HDRSC3`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' } });
  if (!res.ok) {
    throw new Error(`Bing HTTP ${res.status}`);
  }
  const html = await res.text();
  const matches = [...html.matchAll(/murl&quot;:&quot;(https?:\/\/[^&]+)&quot;/g)].map(m => m[1]);
  return matches.filter(candidate => {
    const lower = candidate.toLowerCase();
    if (BLOCKED_DOMAINS.some(d => lower.includes(d))) return false;
    if (/\.(svg|gif)(\?|$)/i.test(lower)) return false;
    return true;
  });
}

async function downloadFirstValidImage(urls, usedUrls) {
  for (const imageUrl of urls.slice(0, 12)) {
    if (usedUrls.has(imageUrl)) continue;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(imageUrl, {
        headers: { 'User-Agent': UA, Accept: 'image/jpeg,image/webp,image/png,image/*;q=0.8' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) continue;
      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length < 15_000 || buffer.length > 3_500_000) continue;
      usedUrls.add(imageUrl);
      return { buffer, sourceUrl: imageUrl };
    } catch {
      // Try next candidate
    }
  }
  throw new Error('Không tải được ảnh hợp lệ từ danh sách ứng viên');
}

async function main() {
  const uploadRoot = process.env.UPLOAD_DIR
    ? resolve(process.cwd(), process.env.UPLOAD_DIR)
    : join(process.cwd(), 'uploads');
  const productsDir = join(uploadRoot, 'products');
  await mkdir(productsDir, { recursive: true });

  const onlyArg = process.argv.find(a => a.startsWith('--only='));
  const onlyCodes = onlyArg ? new Set(onlyArg.slice(7).split(',').map(s => s.trim()).filter(Boolean)) : null;

  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  if (process.argv.includes('--bust-cache')) {
    const v = String(Date.now());
    const res = await pool.query(
      `UPDATE "Product" SET "imageUrl" = split_part("imageUrl", '?', 1) || '?v=' || $1 WHERE "imageUrl" LIKE '/uploads/products/%'`,
      [v],
    );
    console.log(`Đã cập nhật cache-buster (?v=${v}) cho ${res.rowCount} sản phẩm.`);
    await pool.end();
    return;
  }
  const { rows: allProducts } = await pool.query(`
    SELECT p.id, p.code, p.name, c.name AS category
    FROM "Product" p
    JOIN "Category" c ON c.id = p."categoryId"
    ORDER BY c.name, p.name
  `);
  const products = onlyCodes ? allProducts.filter(p => onlyCodes.has(p.code)) : allProducts;

  const usedUrls = new Set();
  let success = 0;
  let failed = 0;

  for (const product of products) {
    const query = PRODUCT_QUERIES[product.code] || `${product.name} bbq food photography`;
    const filename = `${product.code.toLowerCase()}.jpg`;
    const localPath = join(productsDir, filename);
    const publicUrl = `/uploads/products/${filename}?v=${Date.now()}`;

    try {
      const candidates = await searchBingImageUrls(query);
      const { buffer, sourceUrl } = await downloadFirstValidImage(candidates, usedUrls);
      await writeFile(localPath, buffer);
      await pool.query('UPDATE "Product" SET "imageUrl" = $1 WHERE id = $2', [publicUrl, product.id]);
      success++;
      const host = new URL(sourceUrl).hostname.replace(/^www\./, '');
      console.log(`[OK] ${product.code.padEnd(18)} | ${product.name.padEnd(30)} | ${(buffer.length / 1024).toFixed(0).padStart(4)} KB | ${host}`);
    } catch (err) {
      failed++;
      console.error(`[FAIL] ${product.code} (${product.name}): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  await pool.end();
  console.log(`\nHoàn tất đồng bộ ảnh studio: ${success}/${products.length} thành công, ${failed} lỗi.`);
  if (failed > 0) process.exit(1);
}

await main();
