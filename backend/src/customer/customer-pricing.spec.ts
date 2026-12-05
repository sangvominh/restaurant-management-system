import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { CustomerService } from './customer.service.js';
const productId = '22222222-2222-4222-8222-222222222222';
const member = { id: '11111111-1111-4111-8111-111111111111', name: 'Khách', phone: '0900000000', createdAt: new Date() };
function setup(category = 'VOUCHER', used = 0) {
  const tx = {
    product: { findMany: vi.fn().mockResolvedValue([{ id: productId, sellingPrice: new Prisma.Decimal(100000) }]) },
    promotion: { findUnique: vi.fn().mockResolvedValue({ id: 'promo', code: 'TEST', name: 'Test', category, productId, status: 'ACTIVE', discountType: 'PERCENT', discountValue: new Prisma.Decimal(10), minOrderAmount: new Prisma.Decimal(0), maxDiscountAmount: null, usageLimit: 10, usedCount: 0, startAt: new Date(0), endAt: new Date('2099-01-01') }) },
    customerOrder: { count: vi.fn().mockResolvedValue(used) }, sale: { count: vi.fn().mockResolvedValue(0) },
  };
  const db = { $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx) } as unknown as PrismaService;
  return { service: new CustomerService(db), tx };
}
describe('Customer order pricing', () => {
  for (const category of ['ORDER', 'PRODUCT', 'VOUCHER']) it(`computes ${category} from server prices, ignores client totals`, async () => {
    const { service } = setup(category);
    const quote = await service.quoteOrder({ items: [{ productId, quantity: 2, unitPrice: 1 }], voucherCode: 'TEST', discountAmount: 999999 }, member);
    expect(quote.subtotal.toString()).toBe('200000'); expect(quote.discountAmount.toString()).toBe('20000'); expect(quote.total.toString()).toBe('180000');
  });
  it('rejects anonymous voucher and repeated member redemption', async () => {
    const input = { items: [{ productId, quantity: 1 }], voucherCode: 'TEST' };
    await expect(setup().service.quoteOrder(input, null)).rejects.toThrow('đăng nhập');
    await expect(setup('VOUCHER', 1).service.quoteOrder(input, member)).rejects.toThrow('đã được');
  });
  it('includes pending orders in limited promotion capacity', async () => {
    const { service, tx } = setup('ORDER', 10);
    await expect(service.quoteOrder({ items: [{ productId, quantity: 1 }], voucherCode: 'TEST' }, member)).rejects.toThrow('hết lượt');
    expect(tx.customerOrder.count).toHaveBeenCalled();
  });
  it('rejects expired promotions', async () => {
    const { service, tx } = setup('ORDER');
    const promotion = await tx.promotion.findUnique();
    tx.promotion.findUnique.mockResolvedValue({ ...promotion, endAt: new Date(1) });
    await expect(service.quoteOrder({ items: [{ productId, quantity: 1 }], voucherCode: 'TEST' }, member)).rejects.toThrow('hiệu lực');
  });
});
