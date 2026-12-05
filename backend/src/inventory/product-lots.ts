/**
 * FILE: product-lots.ts
 * VAI TRÒ: Chuẩn hóa ngày sản xuất/hạn sử dụng, tính tồn kho & cửa hàng theo từng lô thành phẩm (ProductLot) và phân bổ trừ lô theo FEFO.
 * LUỒNG NGHIỆP VỤ: Dùng chung bởi ExecutionService, ProductReceiptsService, StoreService, SalesService và ProductAvailability.
 */
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { daysRemaining, vietnamDay } from './expiry.js';
// Kiểm tra loại chuyển động thành phẩm có phải là chiều nhập kho hay không
export const productIncoming = (kind: string) => ['NHAP_SAN_XUAT', 'NHAP_MUA', 'HOAN_CUA_HANG'].includes(kind);
// Kiểm tra chuỗi ngày YYYY-MM-DD hợp lệ và chuyển sang đối tượng Date UTC
export function lotDate(value: unknown, label: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException(label + ' không hợp lệ');
  const d = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw new BadRequestException(label + ' không hợp lệ');
  return d;
}
// Xác thực cặp NSX và HSD: NSX không ở tương lai, HSD >= NSX và chưa hết hạn
export function lotDates(manufactured: unknown, expiry: unknown) {
  // Gọi lotDate (hàm nội bộ phía trên) để kiểm tra định dạng YYYY-MM-DD cho NSX và HSD
  const manufacturedAt = lotDate(manufactured, 'Ngày sản xuất'), expiryDate = lotDate(expiry, 'Hạn sử dụng');
  // So sánh với ngày hiện tại theo múi giờ Việt Nam (vietnamDay từ expiry.ts)
  if (manufacturedAt.toISOString().slice(0, 10) > vietnamDay() || expiryDate < manufacturedAt || expiryDate.toISOString().slice(0, 10) < vietnamDay()) throw new BadRequestException('Ngày sản xuất không ở tương lai; HSD phải từ ngày sản xuất và chưa hết hạn');
  return { manufacturedAt, expiryDate };
}
// Tính tồn theo lô cho 1 thành phẩm đơn lẻ
export async function lotStocks(tx: Prisma.TransactionClient, productId: string) {
  // Tái sử dụng lotStocksBatch (phía dưới) với mảng 1 phần tử để dùng chung logic tính tồn
  const map = await lotStocksBatch(tx, [productId]);
  return map.get(productId) ?? [];
}

// Truy vấn hàng loạt tồn kho (WAREHOUSE) và tồn cửa hàng (STORE) của các lô thành phẩm kèm lượng đang bị giữ chỗ (held) và cờ hết hạn
export async function lotStocksBatch(tx: Prisma.TransactionClient, productIds: string[]) {
  // [QUERY-DB]: Lấy toàn bộ lô thành phẩm sắp xếp theo HSD tăng dần (FEFO) kèm sổ cái, phiếu xuất chờ và phiếu điều chỉnh chờ
  const lots = productIds.length === 0
    ? []
    : await tx.productLot.findMany({
        where: { productId: { in: productIds } },
        include: {
          ledger: true,
          dispatchAllocations: { where: { dispatchLine: { dispatch: { status: 'PENDING' } } } },
          adjustments: { where: { status: 'PENDING' } },
          disposals: { include: { createdBy: { select: { name: true } } }, orderBy: { postedAt: 'desc' } },
        },
        orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
  // Duyệt từng lô để cộng sổ cái theo vị trí (WAREHOUSE / STORE), tính lượng đang giữ chỗ và số ngày còn hạn
  const mapped = lots.map(({ ledger, dispatchAllocations, adjustments, ...lot }) => {
    // Hàm cục bộ cộng tổng số lượng biến động tại 1 vị trí ('WAREHOUSE' hoặc 'STORE')
    const sum = (location: string) => Prisma.Decimal.sum(0, ...ledger.filter(m => m.location === location).map(m => m.quantity));
    const warehouse = sum('WAREHOUSE'), store = sum('STORE');
    // warehouseHeld: lượng kho đang giữ cho phiếu chuyển sang cửa hàng PENDING; storeHeld: lượng cửa hàng đang giữ cho phiếu hoàn/hao hụt PENDING
    const warehouseHeld = Prisma.Decimal.sum(0, ...dispatchAllocations.map(a => a.quantity));
    const storeHeld = Prisma.Decimal.sum(0, ...adjustments.map(a => a.quantity));
    // Gọi daysRemaining (từ expiry.ts) để tính số ngày còn lại đến hạn sử dụng (âm = đã hết hạn)
    const days = daysRemaining(lot.expiryDate.toISOString().slice(0, 10))!;
    return {
      ...lot,
      seenInStore: ledger.some(m => m.location === 'STORE'),
      warehouse,
      store,
      warehouseHeld,
      storeHeld,
      daysRemaining: days,
      expired: days < 0,
      soon: days >= 0 && days <= 7,
      // Nếu lô đã hết hạn thì tồn khả dụng lập tức bằng 0; ngược lại = tồn thực tế - lượng đang giữ chỗ
      warehouseAvailable: days < 0 ? new Prisma.Decimal(0) : Prisma.Decimal.max(0, warehouse.minus(warehouseHeld)),
      storeAvailable: days < 0 ? new Prisma.Decimal(0) : Prisma.Decimal.max(0, store.minus(storeHeld)),
    };
  });
  // Gom các lô đã tính vào Map theo từng productId để caller tra cứu nhanh
  const grouped = new Map<string, typeof mapped>();
  for (const item of mapped) {
    const list = grouped.get(item.productId);
    if (list) list.push(item);
    else grouped.set(item.productId, [item]);
  }
  return grouped;
}
// Phân bổ trừ số lượng cần xuất qua từng lô theo thứ tự FEFO; ném ConflictException nếu tổng tồn còn hạn không đủ
export function takeLots<T extends { id: string }>(lots: T[], quantity: Prisma.Decimal, available: (lot: T) => Prisma.Decimal) {
  let left = quantity;
  const result: { lotId: string; quantity: Prisma.Decimal }[] = [];
  // Duyệt lần lượt từng lô (đã sắp theo HSD tăng dần), lấy tối đa lượng khả dụng của lô hiện tại cho đến khi đủ quantity
  for (const lot of lots) { const q = Prisma.Decimal.min(left, Prisma.Decimal.max(0, available(lot))); if (q.gt(0)) result.push({ lotId: lot.id, quantity: q }); left = left.minus(q); if (left.isZero()) break; }
  // Nếu duyệt hết tất cả lô mà vẫn còn thiếu (left > 0) thì báo lỗi xung đột tồn kho
  if (left.gt(0)) throw new ConflictException('Không đủ thành phẩm còn hạn theo lô. Kiểm tra tồn, phiếu chờ và hàng chưa gán lô');
  return result;
}

