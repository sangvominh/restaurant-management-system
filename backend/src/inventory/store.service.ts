/**
 * FILE: store.service.ts
 * VAI TRÒ: Điều phối luồng chuyển thành phẩm từ Kho sang Cửa hàng (phiếu StoreDispatch theo FEFO) và luồng Hoàn về kho / Báo hao hụt tại cửa hàng (StoreAdjustment).
 * LUỒNG NGHIỆP VỤ: Được gọi bởi FinishedController và StoreController; cập nhật đồng thời tồn kho WAREHOUSE và tồn cửa hàng STORE theo từng lô.
 */
import { lotStocks, takeLots, productIncoming } from './product-lots.js';
import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { AdminUser } from '../admin/admin-auth.service.js';
import { productAvailability } from './product-availability.js';
// inc: cấu hình Prisma join sẵn người lập, người duyệt và các dòng phân bổ lô của phiếu chuyển StoreDispatch
const inc = { requestedBy: { select: { name: true } }, reviewedBy: { select: { name: true } }, lines: { include: { lotAllocations: { include: { lot: true } }, product: { include: { unit: true } } } } } as const;
// Các hàm helper kiểm tra đầu vào: body, id (UUID), qty (Decimal > 0), reason (<= 1000 ký tự)
function body(v: unknown) { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new BadRequestException('Dữ liệu không hợp lệ'); return v as Record<string, unknown>; }
function id(v: unknown) { if (typeof v !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)) throw new BadRequestException('ID không hợp lệ'); return v; }
function qty(v: unknown) { if (!/^\d{1,15}(\.\d{1,3})?$/.test(String(v))) throw new BadRequestException('Số lượng không hợp lệ'); const q = new Prisma.Decimal(String(v)); if (q.lte(0)) throw new BadRequestException('Số lượng phải dương'); return q; }
function reason(v: unknown) { if (typeof v !== 'string' || !v.trim() || v.length > 1000) throw new BadRequestException('Cần lý do, tối đa 1000 ký tự'); return v.trim(); }
// incoming: alias của productIncoming (từ product-lots.ts) kiểm tra chiều nhập kho thành phẩm
const incoming = productIncoming;
// Tìm hồ sơ nhân viên (Employee) đang ACTIVE tương ứng với tài khoản đang đăng nhập
async function person(tx: Prisma.TransactionClient, u: AdminUser) { const p = await tx.employee.findUnique({ where: { accountId: u.id } }); if (!p || p.status !== 'ACTIVE') throw new ForbiddenException('Cần liên kết hồ sơ đang hoạt động'); return p; }
// Tính tổng tồn kho thành phẩm (WAREHOUSE) bằng cách cộng chiều nhập và trừ chiều xuất từ bảng ProductMovement
async function warehouse(tx: Prisma.TransactionClient, productId: string) { const moves = await tx.productMovement.findMany({ where: { productId } }); return moves.reduce((s, m) => incoming(m.movementType) ? s.plus(m.quantity) : s.minus(m.quantity), new Prisma.Decimal(0)); }
@Injectable()
export class StoreService {
  constructor(private readonly db: PrismaService) {}
  // Lấy danh sách phiếu chuyển thành phẩm từ kho sang cửa hàng kèm chi tiết phân bổ lô
  // [QUERY-DB]: Truy vấn bảng storeDispatch
  list() { return this.db.storeDispatch.findMany({ include: inc, orderBy: { requestedAt: 'desc' } }); }
  // Tính tồn kho (WAREHOUSE) và tồn cửa hàng (STORE) hiện tại của toàn bộ thành phẩm kèm chi tiết từng lô
  stock() { return this.db.$transaction(async tx => {
    // [QUERY-DB]: Lấy toàn bộ thành phẩm và tính tồn kho + khả dụng cửa hàng trong snapshot RepeatableRead
    const products = await tx.product.findMany({ include: { unit: true }, orderBy: { name: 'asc' } });
    // Duyệt từng thành phẩm để ghép tồn kho (warehouse phía trên) với tồn cửa hàng & phân bổ lô (productAvailability từ product-availability.ts)
    return Promise.all(products.map(async p => {
      const warehouseStock = await warehouse(tx, p.id), availability = await productAvailability(tx, p.id), lots = availability.lots;
      return { ...p, warehouse: warehouseStock, warehouseAvailable: Prisma.Decimal.sum(0, ...lots.map(l => l.warehouseAvailable)), warehouseExpired: Prisma.Decimal.sum(0, ...lots.filter(l => l.expired).map(l => l.warehouse)), warehouseUntracked: warehouseStock.minus(Prisma.Decimal.sum(0, ...lots.map(l => l.warehouse))), ...availability };
    }));
  }, { isolationLevel: 'RepeatableRead', timeout: 15000 }); }
  // Lập phiếu đề nghị chuyển thành phẩm từ kho sang cửa hàng và giữ chỗ các lô theo thứ tự FEFO
  async create(input: unknown, user: AdminUser) {
    const b = body(input), why = reason(b.reason);
    if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 100) throw new BadRequestException('Cần 1–100 dòng thành phẩm');
    const lines = b.lines.map(v => { const l = body(v); return { productId: id(l.productId), quantity: qty(l.quantity) }; });
    if (new Set(lines.map(l => l.productId)).size !== lines.length) throw new BadRequestException('Trùng thành phẩm');
    return this.db.$transaction(async tx => {
      // [QUERY-DB]: Khóa giao dịch, phân bổ lô kho khả dụng (takeLots FEFO) và tạo phiếu storeDispatch PENDING
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`; const p = await person(tx, user);
      const allocated = [];
      // Duyệt từng dòng thành phẩm: gọi lotStocks và takeLots (từ product-lots.ts) để tự động chọn các lô còn hạn theo FEFO
      for (const l of lines) {
        const product = await tx.product.findUniqueOrThrow({ where: { id: l.productId } });
        if (product.status !== 'ACTIVE') throw new ConflictException('TP đã ngừng dùng: ' + product.name);
        const lots = await lotStocks(tx, product.id);
        allocated.push({ ...l, lotAllocations: { create: takeLots(lots, l.quantity, lot => lot.warehouseAvailable) } });
      }
      return tx.storeDispatch.create({ data: { reason: why, requestedById: p.id, lines: { create: allocated } }, include: inc });
    });
  }
  // Duyệt hoặc từ chối phiếu chuyển thành phẩm sang cửa hàng (duyệt thì trừ WAREHOUSE và cộng STORE trên cả sổ lô lẫn sổ tổng)
  review(key: string, approve: boolean, user: AdminUser) { return this.db.$transaction(async tx => {
    // [QUERY-DB]: Khóa giao dịch, kiểm tra lại tồn lô và ghi chuyển động WAREHOUSE -> STORE nếu duyệt
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`; const p = await person(tx, user);
    const doc = await tx.storeDispatch.findUniqueOrThrow({ where: { id: id(key) }, include: inc }); if (doc.status !== 'PENDING') throw new ConflictException('Phiếu đã xử lý');
    // Nếu duyệt phiếu (approve = true): kiểm tra lại tồn từng lô đã giữ chỗ, trừ WAREHOUSE và cộng STORE trên cả sổ lô lẫn sổ tổng
    if (approve) for (const l of doc.lines) {
      if (l.product.status !== 'ACTIVE' || !l.lotAllocations.length || !Prisma.Decimal.sum(0, ...l.lotAllocations.map(a => a.quantity)).eq(l.quantity)) throw new ConflictException('Phiếu cũ chưa gán lô hoặc TP đã ngừng dùng; từ chối và lập lại');
      const lots = await lotStocks(tx, l.productId);
      for (const a of l.lotAllocations) {
        const lot = lots.find(lot => lot.id === a.lotId);
        if (!lot || lot.expired || lot.warehouse.lt(a.quantity)) throw new ConflictException('Lô hết hạn hoặc không đủ hàng: ' + a.lot.code + '. Từ chối và lập lại phiếu');
        await tx.productLotMovement.createMany({ data: [
          { lotId: a.lotId, location: 'WAREHOUSE', quantity: a.quantity.negated(), dispatchLineId: l.id },
          { lotId: a.lotId, location: 'STORE', quantity: a.quantity, dispatchLineId: l.id },
        ] });
      }
      await tx.productMovement.create({ data: { productId: l.productId, quantity: l.quantity, movementType: 'CHUYEN_CUA_HANG', dispatchLineId: l.id } });
      await tx.storeMovement.create({ data: { productId: l.productId, quantity: l.quantity, movementType: 'IN_TRANSFER', dispatchLineId: l.id } });
    }
    return tx.storeDispatch.update({ where: { id: doc.id }, data: { status: approve ? 'APPROVED' : 'REJECTED', approvedAt: new Date(), reviewedById: p.id }, include: inc });
  }); }
  // Lấy danh sách phiếu đề nghị hoàn kho / hao hụt tại cửa hàng
  // [QUERY-DB]: Truy vấn bảng storeAdjustment
  adjustments() { return this.db.storeAdjustment.findMany({ include: { lot: true, product: { include: { unit: true } }, requestedBy: { select: { name: true } }, reviewedBy: { select: { name: true } } }, orderBy: { requestedAt: 'desc' } }); }
  // Lập đề nghị hoàn thành phẩm còn hạn về kho (RETURN) hoặc báo hao hụt/hủy tại cửa hàng (WASTE)
  async adjust(input: unknown, user: AdminUser) { const b = body(input), productId = id(b.productId), lotId = id(b.lotId), quantity = qty(b.quantity), why = reason(b.reason); if (!['RETURN', 'WASTE'].includes(String(b.kind))) throw new BadRequestException('Chọn hoàn hoặc hao hụt'); return this.db.$transaction(async tx => {
    // [QUERY-DB]: Khóa giao dịch, kiểm tra tồn khả dụng của lô tại cửa hàng và tạo phiếu storeAdjustment PENDING
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`; const p = await person(tx, user); const availability = await productAvailability(tx, productId), lot = availability.lots.find(l => l.id === lotId);
    if (!lot || (b.kind === 'RETURN' && lot.expired) || (lot.expired ? lot.store.minus(lot.storeHeld) : lot.available).lt(quantity)) throw new ConflictException('Lô không đủ lượng chưa giữ cho đơn/phiếu khác. Lô hết hạn chỉ được hủy');
    return tx.storeAdjustment.create({ data: { productId, lotId, quantity, reason: why, kind: String(b.kind), requestedById: p.id } });
  }); }
  // Thủ kho duyệt hoặc từ chối phiếu hoàn/hao hụt tại cửa hàng (duyệt thì trừ STORE và nếu RETURN thì cộng lại WAREHOUSE)
  reviewAdjustment(key: string, approve: boolean, user: AdminUser) { return this.db.$transaction(async tx => {
    // [QUERY-DB]: Khóa giao dịch, ghi biến động giảm tồn STORE và cộng lại WAREHOUSE (nếu hoàn kho)
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`; const p = await person(tx, user); const a = await tx.storeAdjustment.findUniqueOrThrow({ where: { id: id(key) } }); if (a.status !== 'PENDING') throw new ConflictException('Phiếu đã xử lý');
    // Nếu duyệt phiếu hoàn/hao hụt: trừ tồn STORE (sổ tổng + sổ lô); nếu là hoàn kho (RETURN) thì cộng lại vào WAREHOUSE
    if (approve) {
      if (!a.lotId) throw new ConflictException('Phiếu cũ chưa gán lô; từ chối và lập lại');
      // Gọi lotStocks (từ product-lots.ts) để xác nhận lô tại cửa hàng còn đủ số lượng và chưa hết hạn (nếu hoàn kho)
      const lot = (await lotStocks(tx, a.productId)).find(l => l.id === a.lotId);
      if (!lot || lot.store.lt(a.quantity) || a.kind === 'RETURN' && lot.expired) throw new ConflictException('Không đủ tồn lô hoặc lô hết hạn không được hoàn kho');
      await tx.storeMovement.create({ data: { productId: a.productId, quantity: a.quantity, movementType: a.kind, adjustmentId: a.id } });
      await tx.productLotMovement.create({ data: { lotId: a.lotId, location: 'STORE', quantity: a.quantity.negated(), adjustmentId: a.id } });
      // Riêng trường hợp hoàn kho (RETURN) -> ghi nhận nhập lại vào kho thành phẩm (HOAN_CUA_HANG) và cộng sổ lô WAREHOUSE
      if (a.kind === 'RETURN') {
        await tx.productMovement.create({ data: { productId: a.productId, quantity: a.quantity, movementType: 'HOAN_CUA_HANG', storeAdjustmentId: a.id } });
        await tx.productLotMovement.create({ data: { lotId: a.lotId, location: 'WAREHOUSE', quantity: a.quantity, adjustmentId: a.id } });
      }
    }
    return tx.storeAdjustment.update({ where: { id: a.id }, data: { status: approve ? 'APPROVED' : 'REJECTED', approvedAt: new Date(), reviewedById: p.id } });
  }); }
}
