/**
 * FILE: shortage.service.ts
 * VAI TRÒ: Xử lý nghiệp vụ báo thiếu nguyên liệu khi đang chế biến và quy trình quản lý kho phản hồi/xác nhận đã bổ sung đủ.
 * LUỒNG NGHIỆP VỤ: Được gọi bởi ProductionController; truy vấn và cập nhật bảng materialShortage đối chiếu tồn kho thực tế.
 */
import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { vietnamDay } from '../inventory/expiry.js';
import type { AdminUser } from '../admin/admin-auth.service.js';
const include = { material: { include: { unit: true } }, productionOrder: { include: { bom: { include: { product: true } } } }, requestedBy: { select: { name: true } }, reviewedBy: { select: { name: true } } } as const;
const manage = (u: AdminUser) => u.permissions.some(p => ['*', 'production:manage', 'material:approve'].includes(p));
function uuid(v: unknown) { if (typeof v !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)) throw new BadRequestException('ID không hợp lệ'); return v; }
function text(v: unknown) { if (typeof v !== 'string' || !v.trim() || v.length > 1000) throw new BadRequestException('Cần lý do/ghi chú, tối đa 1000 ký tự'); return v.trim(); }
@Injectable()
export class ShortageService {
  constructor(private readonly db: PrismaService) {}
  // Lấy danh sách phiếu báo thiếu NVL (quản lý xem toàn bộ; bếp chỉ xem của lệnh mình phụ trách)
  list(user: AdminUser) {
    if (!manage(user) && !user.permissions.includes('material:request')) throw new ForbiddenException('Không có quyền xem báo thiếu');
    // [QUERY-DB]: Truy vấn bảng materialShortage kèm NVL, lệnh chế biến và người lập/người duyệt
    return this.db.materialShortage.findMany({ where: manage(user) ? {} : { productionOrder: { assignedTo: { accountId: user.id } } }, include, orderBy: { requestedAt: 'desc' } });
  }
  // Tạo phiếu báo thiếu NVL mới (bếp) hoặc xử lý/rút phiếu báo thiếu hiện có (quản lý/người lập)
  async save(input: unknown, user: AdminUser, reportId?: string) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Dữ liệu không hợp lệ');
    const b = input as Record<string, unknown>;
    return this.db.$transaction(async tx => {
      // [QUERY-DB]: Khóa giao dịch đồng bộ với tồn kho và lệnh sản xuất
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112027)::text`;
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      const employee = await tx.employee.findUnique({ where: { accountId: user.id } });
      if (!employee || employee.status !== 'ACTIVE') throw new ForbiddenException('Cần hồ sơ người sử dụng hoạt động');
      // Bước 1: Nếu có reportId -> cập nhật trạng thái phiếu báo thiếu (rút CANCELLED, hoặc PROCESSING/RESOLVED/REJECTED)
      if (reportId) {
        const current = await tx.materialShortage.findUniqueOrThrow({ where: { id: uuid(reportId) }, include: { productionOrder: true } });
        if (!['PENDING', 'PROCESSING'].includes(current.status)) throw new ConflictException('Báo thiếu đã kết thúc');
        if (b.status === 'CANCELLED') {
          if (current.requestedById !== employee.id) throw new ForbiddenException('Chỉ người lập được rút báo thiếu');
          return tx.materialShortage.update({ where: { id: current.id }, data: { status: 'CANCELLED' }, include });
        }
        if (!manage(user)) throw new ForbiddenException('Chỉ quản lý được xử lý báo thiếu');
        if (!['PROCESSING', 'RESOLVED', 'REJECTED'].includes(String(b.status))) throw new BadRequestException('Trạng thái không hợp lệ');
        if (!['RECEIVED', 'IN_PROGRESS'].includes(current.productionOrder.status)) throw new ConflictException('Lệnh không còn thực hiện');
        if (b.status === 'RESOLVED') {
          const material = await tx.material.findUniqueOrThrow({ where: { id: current.materialId } });
          const lots = await tx.materialLot.findMany({ where: { materialId: current.materialId }, include: { movements: true } });
          const today = vietnamDay();
          const stock = lots.filter(l => !l.expiryDate || l.expiryDate.toISOString().slice(0, 10) >= today).reduce((sum, l) => sum.plus(l.movements.reduce((q, m) => q.plus(m.toSource === 'TRONG_KHO' ? m.quantity : 0).minus(m.fromSource === 'TRONG_KHO' ? m.quantity : 0), new Prisma.Decimal(0))), new Prisma.Decimal(0));
          // Hàng đã cấp sau khi báo thiếu cũng đã đáp ứng yêu cầu; không bắt nhập lại chỉ vì kho đã giảm.
          const deliveredLines = await tx.materialIssueLine.findMany({ where: { lotId: { in: lots.filter(l => !l.expiryDate || l.expiryDate.toISOString().slice(0, 10) >= today).map(l => l.id) }, issue: { productionOrderId: current.productionOrderId, status: 'APPROVED', approvedAt: { gte: current.requestedAt } } }, include: { returnLines: { include: { return: true } } } });
          const delivered = Prisma.Decimal.sum(0, ...deliveredLines.map(l => Prisma.Decimal.max(0, (l.issuedQuantity || new Prisma.Decimal(0)).minus(Prisma.Decimal.sum(0, ...l.returnLines.filter(r => r.return.status !== 'REJECTED').map(r => r.quantity))))));
          if (material.status !== 'ACTIVE' || stock.plus(delivered).lt(current.quantity)) throw new ConflictException('Tồn còn hạn và lượng đã cấp sau báo thiếu chưa đủ. Cần bổ sung hoặc phản hồi không đáp ứng');
        }
        return tx.materialShortage.update({ where: { id: current.id }, data: { status: String(b.status), reviewNote: text(b.reviewNote), reviewedById: employee.id }, include });
      }
      // Bước 2: Nếu chưa có reportId -> bếp tạo phiếu báo thiếu NVL mới cho lệnh đang thực hiện
      if (!user.permissions.includes('*') && !user.permissions.includes('material:request')) throw new ForbiddenException('Chưa có quyền báo thiếu NVL');
      const orderId = uuid(b.productionOrderId), materialId = uuid(b.materialId);
      const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId }, include: { bom: { include: { lines: true } } } });
      if (order.assignedToId !== employee.id || !['RECEIVED', 'IN_PROGRESS'].includes(order.status)) throw new ForbiddenException('Chỉ người nhận lệnh đang thực hiện được báo thiếu');
      if (!order.bom.lines.some(l => l.materialId === materialId)) throw new BadRequestException('NVL không thuộc công thức của lệnh');
      const material = await tx.material.findUniqueOrThrow({ where: { id: materialId } });
      if (material.status !== 'ACTIVE') throw new BadRequestException('NVL ngừng sử dụng; cần quản lý kiểm tra công thức');
      if (await tx.materialShortage.count({ where: { productionOrderId: orderId, materialId, status: { in: ['PENDING', 'PROCESSING'] } } })) throw new ConflictException('Đã có báo thiếu nguyên liệu này đang chờ xử lý trong lệnh');
      if (!['string', 'number'].includes(typeof b.quantity) || !/^\d{1,15}(\.\d{1,3})?$/.test(String(b.quantity))) throw new BadRequestException('Số lượng không hợp lệ');
      const quantity = new Prisma.Decimal(String(b.quantity));
      if (quantity.lte(0)) throw new BadRequestException('Số lượng phải lớn hơn 0');
      return tx.materialShortage.create({ data: { productionOrderId: orderId, materialId, quantity, reason: text(b.reason), requestedById: employee.id }, include });
    });
  }
}
