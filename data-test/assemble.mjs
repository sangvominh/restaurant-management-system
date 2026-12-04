import { readFile } from 'node:fs/promises';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--rollback')) {
  throw new Error('Cách dùng: node data-test/assemble.mjs [--rollback]');
}

const entry = new URL('../data-test.sql', import.meta.url);
const manifest = await readFile(entry, 'utf8');
const sections = [];
for (const line of manifest.split(/\r?\n/)) {
  const include = /^\\ir (data-test\/[0-9]{2}-[a-z-]+\.sql)$/.exec(line);
  if (include) {
    sections.push(await readFile(new URL(include[1], entry), 'utf8'));
  } else if (line !== '\\set ON_ERROR_STOP on') {
    if (line.startsWith('\\')) throw new Error(`Lệnh psql chưa được hỗ trợ: ${line}`);
    sections.push(args.includes('--rollback') && line === 'COMMIT;' ? 'ROLLBACK;' : line);
  }
}
process.stdout.write(sections.join('\n'));
