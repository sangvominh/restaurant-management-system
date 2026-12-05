import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receiptHtml } from '../src/utils/receipt.ts';
test('receipt escapes untrusted names and includes original price, code and discounted total', () => {
  const html = receiptHtml({ code: '<script>alert(1)</script>', trackingLabel: 'Chờ duyệt', createdAt: '2026-12-05', subtotal: '100000', total: '90000', discountAmount: '10000', voucherCode: 'SAVE10', lines: [{ productName: '<img src=x onerror=alert(1)>', quantity: '1', unitSymbol: 'phần', lineTotal: '100000' }] });
  assert.ok(!html.includes('<script>')); assert.ok(!html.includes('<img'));
  assert.ok(html.includes('SAVE10')); assert.ok(html.includes('100.000')); assert.ok(html.includes('90.000'));
});
