/**
 * FILE: stock-insights.service.ts
 * VAI TRÒ: Cung cấp phân tích cảnh báo tồn kho theo thời gian thực (tồn còn hạn, sắp hết hạn <= 7 ngày, đã hết hạn, thiếu so với tồn tối thiểu hoặc phiếu chờ).
 * LUỒNG NGHIỆP VỤ: Được gọi bởi InventoryController (GET /api/warehouse/stock-insights?kind=materials|products).
 */
import { lotStocks } from './product-lots.js';
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { vietnamDay, daysRemaining } from './expiry.js';
type Lot = { id: string; code: string; materialId: string; expiryDate: string | null; quantity: Prisma.Decimal };
@Injectable()
export class StockInsightsService {
  constructor(private readonly db: PrismaService) {}
  // Đọc báo cáo phân tích tồn kho theo loại (materials = kho NVL, products = kho Thành phẩm) trong transaction RepeatableRead
  async read(kind: string) {
    if (!['materials', 'products'].includes(kind)) throw new BadRequestException('Loại kho không hợp lệ');
    const now = new Date();
    const today = vietnamDay(now);
    return this.db.$transaction(async tx => {
      // Nhánh 1: Phân tích tồn kho nguyên vật liệu (tồn dùng được, hết hạn, sắp hết hạn, thiếu hụt so với minStock)
      if (kind === 'materials') {
        // [QUERY-DB]: Tải song song danh mục NVL, tồn theo lô và lịch sử hủy lô tại kho
        const [materials, lots, cancellations] = await Promise.all([
          tx.material.findMany({ include: { unit: true, category: true }, orderBy: { code: 'asc' } }),
          tx.$queryRaw<Lot[]>`SELECT l.id,l.code,l."materialId",to_char(l."expiryDate",'YYYY-MM-DD') AS "expiryDate",COALESCE(SUM(
            CASE WHEN m."toSource"='TRONG_KHO' THEN m.quantity ELSE 0 END - CASE WHEN m."fromSource"='TRONG_KHO' THEN m.quantity ELSE 0 END),0) AS quantity
            FROM "MaterialLot" l LEFT JOIN "MaterialMovement" m ON m."lotId"=l.id GROUP BY l.id ORDER BY l."expiryDate" NULLS LAST,l.code`,
          tx.wasteLine.findMany({ where: { lotId: { not: null }, sourceType: 'TRONG_KHO', waste: { status: 'APPROVED' } }, include: { waste: { include: { reviewedBy: { select: { name: true } } } } } }),
        ]);
        return { asOf: now.toISOString(), rows: materials.map(m => {
          const own = lots.filter(l => l.materialId === m.id).map(l => { const days = daysRemaining(l.expiryDate, today); return { ...l, daysRemaining: days, expired: days !== null && days < 0, soon: days !== null && days >= 0 && days <= 7, cancellations: cancellations.filter(c => c.lotId === l.id).map(c => ({ id: c.id, documentId: c.wasteId, quantity: c.quantity, at: c.waste.approvedAt, reason: c.waste.reason, by: c.waste.reviewedBy?.name || '' })) }; });
          const stock = Prisma.Decimal.sum(0, ...own.map(l => l.quantity));
          const expired = Prisma.Decimal.sum(0, ...own.filter(l => l.expired && l.quantity.gt(0)).map(l => l.quantity));
          const expiring = Prisma.Decimal.sum(0, ...own.filter(l => l.soon && l.quantity.gt(0)).map(l => l.quantity));
          const usable = m.status === 'ACTIVE' ? Prisma.Decimal.sum(0, ...own.filter(l => !l.expired && l.quantity.gt(0)).map(l => l.quantity)) : new Prisma.Decimal(0);
          return { id: m.id, code: m.code, name: m.name, status: m.status, unit: m.unit.symbol, category: m.category.name, stock, usable, expired, expiring, minimum: m.minStock, shortage: m.status === 'ACTIVE' ? Prisma.Decimal.max(0, m.minStock.minus(usable)) : new Prisma.Decimal(0), lots: own };
        }) };
      }
      // Nhánh 2: Phân tích tồn kho thành phẩm (tồn kho, tồn cửa hàng, nhu cầu từ phiếu chuyển PENDING và cảnh báo HSD)
      // [QUERY-DB]: Tải song song danh mục thành phẩm, sổ biến động kho/cửa hàng và phiếu chuyển chờ duyệt
      const [products, moves, storeMoves, pendingLines] = await Promise.all([
        tx.product.findMany({ include: { unit: true, category: true }, orderBy: { code: 'asc' } }),
        tx.productMovement.findMany(),
        tx.storeMovement.findMany(),
        tx.storeDispatchLine.findMany({ where: { dispatch: { status: 'PENDING' } }, include: { dispatch: true } }),
      ]);
      return { asOf: now.toISOString(), rows: await Promise.all(products.map(async p => {
        const productLots = await lotStocks(tx, p.id);
        const usable = Prisma.Decimal.sum(0, ...productLots.filter(l => !l.expired).map(l => l.warehouse));
        const expired = Prisma.Decimal.sum(0, ...productLots.filter(l => l.expired).map(l => l.warehouse));
        const expiring = Prisma.Decimal.sum(0, ...productLots.filter(l => l.soon).map(l => l.warehouse));
        const stock = moves.filter(m => m.productId === p.id).reduce((q, m) => ['NHAP_SAN_XUAT', 'NHAP_MUA', 'HOAN_CUA_HANG'].includes(m.movementType) ? q.plus(m.quantity) : q.minus(m.quantity), new Prisma.Decimal(0));
        const storeStock = storeMoves.filter(m => m.productId === p.id).reduce((q, m) => m.movementType === 'IN_TRANSFER' ? q.plus(m.quantity) : q.minus(m.quantity), new Prisma.Decimal(0));
        const own = pendingLines.filter(l => l.productId === p.id), pending = Prisma.Decimal.sum(0, ...own.map(l => l.quantity));
        return { id: p.id, code: p.code, name: p.name, status: p.status, unit: p.unit.symbol, category: p.category.name, supplyType: p.supplyType, usable, expired, expiring, untracked: stock.minus(Prisma.Decimal.sum(0, ...productLots.map(l => l.warehouse))), stock, storeStock, totalStock: stock.plus(storeStock), pending, demand: pending, shortage: Prisma.Decimal.max(0, pending.minus(usable)), surplus: Prisma.Decimal.max(0, stock.minus(pending)), orders: own.map(l => ({ code: 'Chuyển ' + l.dispatch.id.slice(0, 8), remaining: l.quantity, pending: l.quantity })) };
      })) };

    }, { isolationLevel: 'RepeatableRead' });
  }
}
