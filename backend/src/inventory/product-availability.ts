import { Prisma } from '../generated/prisma/client.js';
import { lotStocksBatch } from './product-lots.js';

function computeAvailability(
  lots: Awaited<ReturnType<typeof lotStocksBatch>> extends Map<string, infer V> ? V : never,
  demand: { id: string; quantity: Prisma.Decimal }[],
  moves: { movementType: string; quantity: Prisma.Decimal }[],
) {
  const stock = moves.reduce((s, m) => m.movementType === 'IN_TRANSFER' ? s.plus(m.quantity) : s.minus(m.quantity), new Prisma.Decimal(0));
  const held = Prisma.Decimal.sum(0, ...lots.map(l => l.storeHeld));
  const remaining = new Map(lots.map(l => [l.id, l.storeAvailable]));
  const allocations = demand.map(line => {
    let missing = line.quantity; const allocated: { lotId: string; code: string; expiryDate: Date; quantity: Prisma.Decimal }[] = [];
    for (const lot of lots) {
      const q = Prisma.Decimal.min(missing, remaining.get(lot.id)!);
      if (q.gt(0)) allocated.push({ lotId: lot.id, code: lot.code, expiryDate: lot.expiryDate, quantity: q });
      remaining.set(lot.id, remaining.get(lot.id)!.minus(q)); missing = missing.minus(q);
      if (missing.isZero()) break;
    }
    return { lineId: line.id, ready: line.quantity.minus(missing), missing, lots: allocated, exported: new Prisma.Decimal(0), pending: new Prisma.Decimal(0) };
  });
  const available = Prisma.Decimal.sum(0, ...remaining.values());
  return { stock, available, held, reserved: Prisma.Decimal.sum(0, ...demand.map(l => l.quantity)), shortage: Prisma.Decimal.sum(0, ...allocations.map(a => a.missing)), expired: Prisma.Decimal.sum(0, ...lots.filter(l => l.expired).map(l => l.store)), untracked: stock.minus(Prisma.Decimal.sum(0, ...lots.map(l => l.store))), allocations, lots: lots.map(l => ({ ...l, available: remaining.get(l.id)! })) };
}

export async function productsAvailabilityBatch(tx: Prisma.TransactionClient, productIds: string[]) {
  const result = new Map<string, ReturnType<typeof computeAvailability>>();
  if (productIds.length === 0) return result;
  const [lotsByProduct, allDemand, allMoves] = await Promise.all([
    lotStocksBatch(tx, productIds),
    tx.saleLine.findMany({
      where: { productId: { in: productIds }, sentAt: { not: null }, sale: { status: 'CONFIRMED', exports: { none: { status: { in: ['PENDING', 'APPROVED'] } } } } },
      orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
    }),
    tx.storeMovement.findMany({ where: { productId: { in: productIds } } }),
  ]);
  const demandByProduct = new Map<string, typeof allDemand>();
  for (const d of allDemand) {
    const list = demandByProduct.get(d.productId);
    if (list) list.push(d);
    else demandByProduct.set(d.productId, [d]);
  }
  const movesByProduct = new Map<string, typeof allMoves>();
  for (const m of allMoves) {
    const list = movesByProduct.get(m.productId);
    if (list) list.push(m);
    else movesByProduct.set(m.productId, [m]);
  }
  for (const id of productIds) {
    result.set(id, computeAvailability(lotsByProduct.get(id) ?? [], demandByProduct.get(id) ?? [], movesByProduct.get(id) ?? []));
  }
  return result;
}

export async function productAvailability(tx: Prisma.TransactionClient, productId: string) {
  const map = await productsAvailabilityBatch(tx, [productId]);
  return map.get(productId)!;
}


