import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeOrderHistory, mergeOrderHistory } from '../src/utils/order-history.ts';

test('retains multiple orders across reloads and updates without duplicating or reordering older orders', () => {
  const older = { code: 'A', createdAt: '2026-12-01T00:00:00Z', total: '10000', trackingLabel: 'Chờ xác nhận' };
  const newer = { code: 'B', createdAt: '2026-12-05T00:00:00Z', total: '20000' };
  const history = mergeOrderHistory(mergeOrderHistory([], older), newer);
  const restored = decodeOrderHistory(JSON.stringify(history), null);
  assert.deepEqual(restored.map(entry => entry.code), ['B', 'A']);
  const updated = mergeOrderHistory(restored, { ...older, trackingLabel: 'Đã hoàn tất' });
  assert.deepEqual(updated.map(entry => entry.code), ['B', 'A']);
  assert.equal(updated[1].trackingLabel, 'Đã hoàn tất');
});
test('recovers the legacy latest order without duplication and rejects corrupt data', () => {
  assert.deepEqual(decodeOrderHistory(null, 'LEGACY'), [{ code: 'LEGACY' }]);
  assert.deepEqual(decodeOrderHistory('{broken', 'LEGACY'), [{ code: 'LEGACY' }]);
  assert.deepEqual(decodeOrderHistory(JSON.stringify([null, { code: '' }, { code: 'A', total: {} }, { code: 'B' }, { code: 'B' }]), 'B'), [{ code: 'B' }]);
});
