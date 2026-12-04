import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const flags = process.argv.slice(2);
const allowedFlags = ['--dry-run', '--sales-history'];
if (flags.some(flag => !allowedFlags.includes(flag)) || new Set(flags).size !== flags.length) {
  throw new Error('Cách dùng: node data-test/add-demo.mjs [--sales-history] [--dry-run]');
}
const sqlFile = flags.includes('--sales-history') ? './add-sales-history.sql' : './add-demo.sql';

const result = spawnSync('docker', [
  'compose', 'exec', '-T', 'db', 'psql', '-X', '-v', 'ON_ERROR_STOP=1',
  '-v', `dry_run=${flags.includes('--dry-run') ? 'true' : 'false'}`,
  '-U', 'restaurant', '-d', 'restaurant_mrp',
], {
  cwd: fileURLToPath(new URL('../', import.meta.url)),
  input: readFileSync(new URL(sqlFile, import.meta.url)),
  stdio: ['pipe', 'inherit', 'inherit'],
});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
