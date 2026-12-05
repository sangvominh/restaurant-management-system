import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeCart, createWriteQueue } from '../src/utils/cart-storage.ts';

const item = { productId: 'p1', code: 'P1', name: 'Món', unitPrice: '30000', unitSymbol: 'phần', unitName: 'Phần', categoryId: 'c1', categoryName: 'Món ăn', available: '10', note: 'Ít cay', inStock: true, quantity: 2, description: null, imageUrl: null };
test('restores items, table and notes across app restarts', () => {
  const cart = { items: [item], selectedTable: { id: 't1', code: 'BBQ-A01', name: 'A01', area: 'A' }, orderNote: 'Không hành' };
  assert.deepEqual(decodeCart(JSON.stringify(cart)), cart);
});
test('ignores corrupt storage and invalid quantities without crashing', () => {
  assert.equal(decodeCart('{broken'), null);
  assert.equal(decodeCart(null), null);
  const restored = decodeCart(JSON.stringify({ items: [null, item, { ...item, quantity: -1 }, { ...item, unitPrice: 'bad' }], selectedTable: { id: 3 } }));
  assert.deepEqual(restored, { items: [item], selectedTable: null, orderNote: '' });
});
test('serializes writes so the latest cart wins and recovers after storage failures', async () => {
  const writes = [];
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  const enqueue = createWriteQueue(async value => {
    if (value === 'old') await barrier;
    if (value === 'fail') throw new Error('storage unavailable');
    writes.push(value);
  });
  const old = enqueue('old');
  const failed = assert.rejects(enqueue('fail'));
  const latest = enqueue('new');
  await Promise.resolve();
  assert.deepEqual(writes, []);
  release();
  await Promise.all([old, failed, latest]);
  assert.deepEqual(writes, ['old', 'new']);
});
