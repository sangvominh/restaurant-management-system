// Run against a local backend with DATABASE_URL configured. Creates and removes only its own test records.
import 'dotenv/config';
import pg from 'pg';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
const base = process.env.TEST_API_URL || 'http://localhost:3000';
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
let customerId;
const promotions = [];
let token;
async function request(path, method = 'GET', body, auth = token) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
try {
  const phone = '09' + String(Date.now()).slice(-8);
  const password = randomBytes(18).toString('hex');
  const registered = await request('/api/customer/auth/register', 'POST', { phone, password, name: 'TEST membership 5.3', city: 'TP.HCM', address: 'Test address' }, null);
  assert.equal(registered.status, 201); token = registered.data.token; customerId = registered.data.customer.id;
  assert.equal(registered.data.customer.city, 'TP.HCM');
  const profile = await request('/api/customer/profile', 'PUT', { name: 'TEST membership 5.3 updated', city: 'Hà Nội', address: 'Updated test address' });
  assert.equal(profile.status, 200); assert.equal(profile.data.city, 'Hà Nội');
  const login = await request('/api/customer/auth/login', 'POST', { phone, password }, null);
  assert.equal(login.status, 200); assert.equal(login.data.customer.city, 'Hà Nội'); token = login.data.token;
  const menu = await request('/api/public/products', 'GET', undefined, null);
  const product = menu.data.find(item => item.inStock && Number(item.available) >= 1);
  assert.ok(product, 'Needs one available menu product for test');
  const items = [{ productId: product.id, quantity: 1 }];
  for (const category of ['ORDER', 'PRODUCT', 'VOUCHER']) {
    const id = randomUUID(); const code = 'TEST53-' + id.slice(0, 8).toUpperCase(); promotions.push(id);
    await db.query('INSERT INTO "Promotion" (id,code,name,category,"discountType","discountValue","productId","usageLimit","startAt","endAt",status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW()-INTERVAL \'1 day\',NOW()+INTERVAL \'1 day\',$9)', [id, code, 'Test 5.3', category, 'PERCENT', 10, category === 'PRODUCT' ? product.id : null, 5, 'ACTIVE']);
    const quote = await request('/api/public/orders/quote', 'POST', { items, voucherCode: code });
    assert.equal(quote.status, 201); assert.equal(Number(quote.data.total), Math.round(Number(product.sellingPrice) * 90) / 100);
    if (category === 'VOUCHER') {
      const changedTotal = await request('/api/public/orders', 'POST', { items, voucherCode: code, expectedTotal: '1' });
      assert.equal(changedTotal.status, 409);
      const anonymous = await request('/api/public/orders/quote', 'POST', { items, voucherCode: code }, null);
      assert.equal(anonymous.status, 400);
      const responses = await Promise.all([request('/api/public/orders', 'POST', { items, voucherCode: code }), request('/api/public/orders', 'POST', { items, voucherCode: code })]);
      assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
      const accepted = responses.find(r => r.status === 201).data;
      assert.equal(accepted.voucherCode, code); assert.equal(accepted.total, quote.data.total);
      const tracking = await request('/api/public/orders/' + accepted.code);
      assert.equal(tracking.data.discountAmount, quote.data.discountAmount);
      const available = await request('/api/public/promotions');
      assert.ok(!available.data.some(p => p.code === code));
      const history = await request('/api/customer/orders');
      assert.ok(history.data.some(order => order.code === accepted.code));
    }
  }
  assert.equal((await request('/api/customer/auth/logout', 'POST')).status, 200);
  assert.equal((await request('/api/customer/auth/me')).status, 401);
  console.log('PASS: register, login, profile, 3 promotion types, server totals, duplicate voucher concurrency, history, logout');
} finally {
  if (customerId) {
    await db.query('DELETE FROM "CustomerOrderLine" WHERE "orderId" IN (SELECT id FROM "CustomerOrder" WHERE "customerId"=$1)', [customerId]);
    await db.query('DELETE FROM "CustomerOrder" WHERE "customerId"=$1', [customerId]);
    await db.query('DELETE FROM "Customer" WHERE id=$1', [customerId]);
  }
  for (const id of promotions) await db.query('DELETE FROM "Promotion" WHERE id=$1', [id]);
  await db.end();
}
