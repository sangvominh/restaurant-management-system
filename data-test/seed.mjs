/**
 * CLI quản lý dữ liệu demo BBQ (PostgreSQL local qua Docker Compose).
 *
 * Cách dùng phổ biến:
 *   node data-test/seed.mjs --reset                 # Xóa sạch data cũ + tạo admin + nạp đủ bộ demo đẹp (1 lệnh duy nhất)
 *   node data-test/seed.mjs --all                   # Nạp bổ sung toàn bộ gói mở rộng (không xóa dữ liệu cũ)
 *   node data-test/seed.mjs --all --dry-run         # Chạy thử toàn bộ gói mở rộng rồi ROLLBACK
 *   node data-test/seed.mjs --base [--dry-run]      # Chỉ nạp bộ nền BBQ (00..06)
 *   node data-test/seed.mjs --orders [--dry-run]    # Chỉ thêm đơn khách bổ sung (add-demo.sql)
 *   node data-test/seed.mjs --sales-history [--dry-run]
 *   node data-test/seed.mjs --sales-web [--dry-run]
 *   node data-test/seed.mjs --realism [--dry-run]
 */
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const flags = process.argv.slice(2);
const dryRun = flags.includes('--dry-run');
const modeFlags = ['--reset', '--all', '--base', '--orders', '--sales-history', '--sales-web', '--realism', '--store-stock', '--floor-plan'];
const allowedFlags = ['--dry-run', '--help', '-h', ...modeFlags];

if (
  flags.includes('--help') ||
  flags.includes('-h') ||
  flags.length === 0 ||
  flags.some(f => !allowedFlags.includes(f)) ||
  flags.filter(f => modeFlags.includes(f)).length !== 1
) {
  console.log(`Cách dùng:
  node data-test/seed.mjs --reset                     Xóa sạch data, tạo admin, nạp đủ bộ demo đẹp
  node data-test/seed.mjs --all [--dry-run]           Nạp tất cả gói mở rộng vào DB hiện tại
  node data-test/seed.mjs --base [--dry-run]          Chỉ nạp bộ nền BBQ (00..06)
  node data-test/seed.mjs --orders [--dry-run]        Thêm đợt đơn khách mẫu (add-demo.sql)
  node data-test/seed.mjs --sales-history [--dry-run] Thêm lịch sử bán hàng 2024–2026
  node data-test/seed.mjs --sales-web [--dry-run]     Thêm khách hàng, khuyến mãi, đơn khách & đơn 30 ngày
  node data-test/seed.mjs --realism [--dry-run]       Cân đối Thu–Chi–Lợi nhuận đủ 12 quý (2024–2026)
  node data-test/seed.mjs --store-stock [--dry-run]   Bổ sung tồn thành phẩm dồi dào tại quầy cửa hàng
  node data-test/seed.mjs --floor-plan [--dry-run]    Mở rộng sơ đồ 6 khu vực & 53 bàn nhà hàng lớn`);
  process.exit(flags.includes('--help') || flags.includes('-h') ? 0 : 1);
}

const mode = flags.find(f => modeFlags.includes(f));

function runPsql(sql, extraVars = []) {
  const args = [
    'compose', 'exec', '-T', 'db', 'psql', '-X', '-v', 'ON_ERROR_STOP=1',
    ...extraVars.flatMap(([k, v]) => ['-v', `${k}=${v}`]),
    '-U', 'restaurant', '-d', 'restaurant_mrp',
  ];
  const res = spawnSync('docker', args, {
    cwd: rootDir,
    input: sql,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (res.error) throw res.error;
  if (res.status !== 0) process.exit(res.status ?? 1);
}

function assembleBase(rollback) {
  const parts = [
    '00-config.sql',
    '01-danh-muc.sql',
    '02-cong-thuc.sql',
    '03-kich-ban-ban-hang.sql',
    '04-kho-va-bep.sql',
    '05-don-hang-va-thanh-toan.sql',
    '06-luong-va-kiem-tra.sql',
  ];
  const body = parts
    .map(name => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8').replace(/^\uFEFF/, ''))
    .join('\n\n');
  return `BEGIN;\n${body}\n${rollback ? 'ROLLBACK;' : 'COMMIT;'}\n`;
}

function runAddon(fileName, label) {
  console.log(`\n==> ${label}${dryRun ? ' (DRY-RUN / ROLLBACK)' : ''}...`);
  const sql = readFileSync(new URL(`./${fileName}`, import.meta.url), 'utf8');
  runPsql(sql, [['dry_run', dryRun ? 'true' : 'false']]);
}

function truncateAll() {
  console.log('\n==> Xóa sạch dữ liệu cũ (giữ nguyên cấu trúc bảng & migration)...');
  const sql = `DO $$
DECLARE r text;
BEGIN
  SELECT string_agg(format('%I.%I', schemaname, tablename), ', ') INTO r
  FROM pg_tables
  WHERE schemaname = 'public' AND tablename <> '_prisma_migrations';
  IF r IS NOT NULL THEN
    EXECUTE 'TRUNCATE TABLE ' || r || ' RESTART IDENTITY CASCADE';
  END IF;
END $$;`;
  runPsql(sql);
}

function initAdminIfBuilt() {
  const prismaClientPath = fileURLToPath(new URL('../backend/dist/generated/prisma/client.js', import.meta.url));
  if (!existsSync(prismaClientPath)) {
    console.log('\n==> Bỏ qua init-admin (chưa có backend/dist). Có thể chạy `node backend/scripts/init-admin.mjs` sau khi backend khởi động.');
    return;
  }
  console.log('\n==> Khởi tạo tài khoản System Admin từ backend/.env...');
  const res = spawnSync(process.execPath, ['backend/scripts/init-admin.mjs'], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  if (res.error) throw res.error;
}

if (mode === '--reset') {
  if (dryRun) {
    console.error('Không hỗ trợ --dry-run cùng với --reset.');
    process.exit(1);
  }
  truncateAll();
  initAdminIfBuilt();
  console.log('\n==> Nạp bộ dữ liệu nền BBQ (00..06)...');
  runPsql(assembleBase(false));
  runAddon('add-sales-history.sql', 'Nạp lịch sử bán hàng 2024–2026');
  runAddon('add-sales-web-demo.sql', 'Nạp dữ liệu Web Bán Hàng (KH, KM, đơn khách, 30 ngày)');
  runAddon('add-sales-realism.sql', 'Cân đối Thu–Chi–Lợi nhuận đủ 12 quý (2024–2026)');
  runAddon('add-store-stock.sql', 'Bổ sung tồn thành phẩm dồi dào tại quầy cửa hàng');
  runAddon('add-floor-plan.sql', 'Mở rộng sơ đồ 6 khu vực & bàn nhà hàng lớn');
  console.log('\nHoàn tất! Vào Báo cáo bán hàng và bấm "Cập nhật báo cáo" để làm mới số liệu.');
} else if (mode === '--base') {
  console.log(`\n==> Nạp bộ dữ liệu nền BBQ (00..06)${dryRun ? ' (DRY-RUN / ROLLBACK)' : ''}...`);
  runPsql(assembleBase(dryRun));
} else if (mode === '--all') {
  runAddon('add-sales-history.sql', 'Nạp lịch sử bán hàng 2024–2026');
  runAddon('add-sales-web-demo.sql', 'Nạp dữ liệu Web Bán Hàng (KH, KM, đơn khách, 30 ngày)');
  runAddon('add-sales-realism.sql', 'Cân đối Thu–Chi–Lợi nhuận đủ 12 quý (2024–2026)');
  runAddon('add-store-stock.sql', 'Bổ sung tồn thành phẩm dồi dào tại quầy cửa hàng');
  runAddon('add-floor-plan.sql', 'Mở rộng sơ đồ 6 khu vực & bàn nhà hàng lớn');
} else if (mode === '--orders') {
  runAddon('add-demo.sql', 'Thêm đợt đơn khách mẫu');
} else if (mode === '--sales-history') {
  runAddon('add-sales-history.sql', 'Nạp lịch sử bán hàng 2024–2026');
} else if (mode === '--sales-web') {
  runAddon('add-sales-web-demo.sql', 'Nạp dữ liệu Web Bán Hàng');
} else if (mode === '--realism') {
  runAddon('add-sales-realism.sql', 'Cân đối Thu–Chi–Lợi nhuận đủ 12 quý (2024–2026)');
} else if (mode === '--store-stock') {
  runAddon('add-store-stock.sql', 'Bổ sung tồn thành phẩm dồi dào tại quầy cửa hàng');
} else if (mode === '--floor-plan') {
  runAddon('add-floor-plan.sql', 'Mở rộng sơ đồ 6 khu vực & bàn nhà hàng lớn');
}
