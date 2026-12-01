import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTableCode } from '../src/utils/table-code.ts';

test('reads printed code and QR URLs without navigating to their host', () => {
  assert.equal(parseTableCode(' BBQ-A01 '), 'BBQ-A01');
  assert.equal(parseTableCode('https://restaurant.example/menu?table=BBQ-A01'), 'BBQ-A01');
  assert.equal(parseTableCode('customermobile:///?table=BBQ-B02'), 'BBQ-B02');
  assert.equal(parseTableCode('exp://192.168.1.10:8081/--/?table=BBQ-A01'), 'BBQ-A01');
});
test('rejects unrelated QR content, missing codes and unsafe input', () => {
  for (const code of ['', 'https://example.com', 'javascript://alert?table=A', 'A/B', 'A'.repeat(61), 'https://x/?table=%20']) {
    assert.throws(() => parseTableCode(code));
  }
});

test('normalizes copied table text with invisible characters and quote wrappers', () => {
  for (const value of ['\u200BBBQ-A01\uFEFF', '"BBQ-A01"', '“BBQ-A01”', '\r\nBBQ-A01\r\n', 'ＢＢＱ-Ａ０１']) {
    assert.equal(parseTableCode(value), 'BBQ-A01');
  }
});

test('explains QR generator redirect links without silently choosing a table', () => {
  assert.throws(() => parseTableCode('https://qr.example/abc123'), /chưa có mã bàn/);
  assert.throws(() => parseTableCode('BBQ A01'));
});
