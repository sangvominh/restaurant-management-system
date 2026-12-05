/**
 * FILE: product-availability.ts
 * VAI TRÒ: Tính toán tồn khả dụng tại cửa hàng theo từng lô FEFO (hết hạn trước xuất trước), trừ đi lượng đã giữ chỗ của các đơn bán đang mở.
 * LUỒNG NGHIỆP VỤ: Dùng bởi SalesService, CustomerService và StoreService để kiểm tra tồn món trước khi nhận đặt món hoặc xuất bán.
 */
import { Prisma } from '../generated/prisma/client.js';
import { lotStocksBatch } from './product-lots.js';

// Phân bổ tồn cửa hàng còn hạn theo thứ tự FEFO cho các dòng đơn bán đang giữ chỗ và tính ra lượng khả dụng còn lại
function computeAvailability(
  lots: Awaited<ReturnType<typeof lotStocksBatch>> extends Map<string, infer V> ? V : never,
  demand: { id: string; quantity: Prisma.Decimal }[],
  moves: { movementType: string; quantity: Prisma.Decimal }[],
) {
  // Bước 1: Tính tổng tồn cửa hàng theo sổ tổng (StoreMovement): cộng phiếu chuyển vào (IN_TRANSFER), trừ bán/hoàn/hao hụt
  const stock = moves.reduce((s, m) => m.movementType === 'IN_TRANSFER' ? s.plus(m.quantity) : s.minus(m.quantity), new Prisma.Decimal(0));
  // Bước 2: Tổng lượng hàng cửa hàng đang bị giữ chỗ cho các phiếu hoàn/hao hụt chờ duyệt (storeHeld từ lotStocksBatch)
  const held = Prisma.Decimal.sum(0, ...lots.map(l => l.storeHeld));
  // Bước 3: Khởi tạo bản đồ (Map) lượng còn hạn chưa bán của từng lô tại cửa hàng để trừ dần theo thứ tự FEFO
  const remaining = new Map(lots.map(l => [l.id, l.storeAvailable]));
  // Bước 4: Duyệt từng dòng món của các đơn bán đang mở (demand) để phân bổ trừ dần vào các lô hết hạn trước
  const allocations = demand.map(line => {
    let missing = line.quantity; const allocated: { lotId: string; code: string; expiryDate: Date; quantity: Prisma.Decimal }[] = [];
    // Vòng lặp trừ dần số lượng cần (missing) qua từng lô theo thứ tự HSD tăng dần
    for (const lot of lots) {
      const q = Prisma.Decimal.min(missing, remaining.get(lot.id)!);
      if (q.gt(0)) allocated.push({ lotId: lot.id, code: lot.code, expiryDate: lot.expiryDate, quantity: q });
      remaining.set(lot.id, remaining.get(lot.id)!.minus(q)); missing = missing.minus(q);
      // Nếu đã phân bổ đủ cho dòng món này thì dừng sớm
      if (missing.isZero()) break;
    }
    return { lineId: line.id, ready: line.quantity.minus(missing), missing, lots: allocated, exported: new Prisma.Decimal(0), pending: new Prisma.Decimal(0) };
  });
  // Bước 5: Cộng toàn bộ lượng còn lại trên các lô sau khi đã giữ chỗ cho đơn đang mở -> ra tồn khả dụng thực tế (available)
  const available = Prisma.Decimal.sum(0, ...remaining.values());
  return { stock, available, held, reserved: Prisma.Decimal.sum(0, ...demand.map(l => l.quantity)), shortage: Prisma.Decimal.sum(0, ...allocations.map(a => a.missing)), expired: Prisma.Decimal.sum(0, ...lots.filter(l => l.expired).map(l => l.store)), untracked: stock.minus(Prisma.Decimal.sum(0, ...lots.map(l => l.store))), allocations, lots: lots.map(l => ({ ...l, available: remaining.get(l.id)! })) };
}

// Tính tồn khả dụng hàng loạt (batch) cho danh sách nhiều productId trong 1 lượt truy vấn song song để tránh N+1 query
export async function productsAvailabilityBatch(tx: Prisma.TransactionClient, productIds: string[]) {
  const result = new Map<string, ReturnType<typeof computeAvailability>>();
  // Nếu danh sách mã sản phẩm rỗng thì trả về Map rỗng ngay, không cần truy vấn DB
  if (productIds.length === 0) return result;
  // [QUERY-DB]: Tải song song tồn các lô (gọi lotStocksBatch từ product-lots.ts), các dòng đơn bán đang giữ chỗ (CONFIRMED) và sổ chuyển động cửa hàng
  const [lotsByProduct, allDemand, allMoves] = await Promise.all([
    lotStocksBatch(tx, productIds),
    tx.saleLine.findMany({
      where: { productId: { in: productIds }, sentAt: { not: null }, sale: { status: 'CONFIRMED', exports: { none: { status: { in: ['PENDING', 'APPROVED'] } } } } },
      orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
    }),
    tx.storeMovement.findMany({ where: { productId: { in: productIds } } }),
  ]);
  // Gom nhóm các dòng đơn bán đang giữ chỗ theo từng productId để tra cứu nhanh O(1)
  const demandByProduct = new Map<string, typeof allDemand>();
  for (const d of allDemand) {
    const list = demandByProduct.get(d.productId);
    if (list) list.push(d);
    else demandByProduct.set(d.productId, [d]);
  }
  // Gom nhóm sổ biến động cửa hàng theo từng productId
  const movesByProduct = new Map<string, typeof allMoves>();
  for (const m of allMoves) {
    const list = movesByProduct.get(m.productId);
    if (list) list.push(m);
    else movesByProduct.set(m.productId, [m]);
  }
  // Gọi computeAvailability (hàm nội bộ phía trên) cho từng sản phẩm để tính ra tồn khả dụng FEFO
  for (const id of productIds) {
    result.set(id, computeAvailability(lotsByProduct.get(id) ?? [], demandByProduct.get(id) ?? [], movesByProduct.get(id) ?? []));
  }
  return result;
}

// Hàm tiện ích tính tồn khả dụng cho 1 sản phẩm đơn lẻ bằng cách gọi lại productsAvailabilityBatch
export async function productAvailability(tx: Prisma.TransactionClient, productId: string) {
  const map = await productsAvailabilityBatch(tx, [productId]);
  return map.get(productId)!;
}


