/**
 * FILE: production.service.ts
 * VAI TRÒ: Xử lý nghiệp vụ quản lý công thức định mức (BOM - nhiều phiên bản) và vòng đời khởi tạo/nhận/hủy lệnh chế biến.
 * LUỒNG NGHIỆP VỤ: Được gọi bởi ProductionController; thao tác trên các bảng bom, bomLine, productionOrder với khóa advisory lock tránh trùng phiên bản.
 */
import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { AdminUser } from '../admin/admin-auth.service.js';
// bomInclude: cấu hình Prisma join sẵn thành phẩm, đơn vị, người tạo và danh sách dòng NVL định mức khi đọc BOM
const bomInclude = { product: { include: { unit: true } }, createdBy: true, lines: { include: { material: { include: { unit: true } } } } } as const;
// orderInclude: cấu hình Prisma join sẵn BOM, người giao/nhận lệnh và phiếu bổ sung liên quan khi đọc Lệnh chế biến
const orderInclude = { bom: { include: bomInclude }, assignedBy: true, assignedTo: true, replenishments: { include: { saleLine: { include: { sale: { include: { table: true } } } } } } } as const;
// Các hàm helper kiểm tra đầu vào: body (object phẳng), uuid (định dạng UUID), quantity (Decimal > 0), date (ISO UTC)
function body(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Dữ liệu không hợp lệ');
  return value as Record<string, unknown>;
}
function uuid(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new BadRequestException('ID không hợp lệ');
  return value;
}
function quantity(value: unknown) {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^\d{1,15}(\.\d{1,3})?$/.test(String(value))) throw new BadRequestException('Số lượng không hợp lệ (tối đa 3 số lẻ)');
  const result = new Prisma.Decimal(value);
  if (result.lte(0)) throw new BadRequestException('Số lượng phải lớn hơn 0');
  return result;
}
function date(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{3})?)?Z$/.test(value) || !Number.isFinite(Date.parse(value))) throw new BadRequestException('Ngày giờ không hợp lệ');
  return new Date(value);
}
// manager: kiểm tra người dùng có toàn quyền (*) hoặc quyền quản lý lệnh sản xuất (production:manage)
const manager = (user: AdminUser) => user.permissions.some(p => ['*', 'production:manage'].includes(p));
@Injectable()
export class ProductionService {
  constructor(private readonly db: PrismaService) {}
  // Lấy danh sách thành phẩm tự chế biến (PRODUCED), nguyên liệu đang hoạt động và nhân viên có quyền chế biến
  async references() {
    // [QUERY-DB]: Truy vấn song song 3 danh mục tham chiếu cho màn hình BOM & Giao lệnh
    const [products, materials, employees] = await Promise.all([
      this.db.product.findMany({ where: { status: 'ACTIVE', supplyType: 'PRODUCED' }, include: { unit: true }, orderBy: { code: 'asc' } }),
      this.db.material.findMany({ where: { status: 'ACTIVE' }, include: { unit: true }, orderBy: { code: 'asc' } }),
      this.db.employee.findMany({ where: { status: 'ACTIVE', account: { status: 'ACTIVE', role: { permissions: { some: { permission: { code: { in: ['*', 'production:perform'] } } } } } } }, select: { id: true, name: true, code: true }, orderBy: { name: 'asc' } }),
    ]);
    return { products, materials, employees };
  }
  // Lấy toàn bộ danh sách BOM kèm chi tiết định mức nguyên liệu, sắp xếp theo sản phẩm và phiên bản mới nhất
  // [QUERY-DB]: Truy vấn bảng bom kèm bomLine
  boms() { return this.db.bom.findMany({ include: bomInclude, orderBy: [{ productId: 'asc' }, { version: 'desc' }] }); }
  // Tạo mới hoặc sửa công thức BOM nháp (tự động tăng số phiên bản theo từng thành phẩm)
  async saveBom(input: unknown, user: AdminUser, existingId?: string) {
    // Bước 1: Kiểm tra cấu trúc định mức (luôn định mức cho 1 đơn vị thành phẩm, 1-100 NVL không trùng)
    const b = body(input), productId = uuid(b.productId), outputQuantity = new Prisma.Decimal(1), effectiveAt = date(b.effectiveAt);
    if (b.outputQuantity !== undefined && !quantity(b.outputQuantity).eq(1)) throw new BadRequestException('Công thức phải khai báo cho 1 đơn vị thành phẩm');
    if (!Array.isArray(b.lines) || b.lines.length < 1 || b.lines.length > 100) throw new BadRequestException('Cần 1–100 nguyên liệu');
    const lines = b.lines.map(item => { const l = body(item); return { materialId: uuid(l.materialId), quantity: quantity(l.quantity) }; });
    if (new Set(lines.map(l => l.materialId)).size !== lines.length) throw new BadRequestException('Nguyên liệu bị trùng');
    // Bước 2: Mở transaction kèm advisory lock để tính version mới và ghi BOM/BomLine
    return this.db.$transaction(async tx => {
      // [QUERY-DB]: Khóa giao dịch tránh 2 request cùng sinh trùng số phiên bản BOM
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      const employee = await tx.employee.findUnique({ where: { accountId: user.id } });
      if (!employee || employee.status !== 'ACTIVE') throw new ForbiddenException('Cần liên kết người sử dụng đang hoạt động');
      const current = existingId ? await tx.bom.findUniqueOrThrow({ where: { id: uuid(existingId) } }) : null;
      if (current) {
        if (current.status !== 'DRAFT') throw new ConflictException('Chỉ sửa BOM nháp; BOM đã áp dụng cần tạo phiên bản mới');
        if (current.productId !== productId) throw new BadRequestException('Không đổi thành phẩm của công thức đã lưu; hãy tạo công thức mới');
      }
      // [QUERY-DB]: Tìm phiên bản lớn nhất hiện tại của thành phẩm để tăng +1
      const highest = current ? null : await tx.bom.aggregate({ where: { productId }, _max: { version: true } });
      const version = current?.version ?? (highest?._max.version ?? 0) + 1;
      if (version > 2147483647) throw new ConflictException('Đã đạt giới hạn phiên bản công thức');
      const product = await tx.product.findUniqueOrThrow({ where: { id: productId } });
      if (product.supplyType !== 'PRODUCED') throw new BadRequestException('Thành phẩm nhập trực tiếp không lập công thức/lệnh chế biến');
      if (product.status !== 'ACTIVE' || await tx.material.count({ where: { id: { in: lines.map(l => l.materialId) }, status: 'ACTIVE' } }) !== lines.length) throw new BadRequestException('Thành phẩm và nguyên liệu phải đang hoạt động');
      const data = { productId, version, outputQuantity, effectiveAt, lines: { create: lines } };
      // [QUERY-DB]: Cập nhật lại dòng định mức (nếu sửa nháp) hoặc tạo BOM mới
      if (existingId) {
        await tx.bomLine.deleteMany({ where: { bomId: existingId } });
        return tx.bom.update({ where: { id: existingId }, data, include: bomInclude });
      }
      return tx.bom.create({ data: { ...data, createdById: employee.id }, include: bomInclude });
    });
  }
  // Kích hoạt (ACTIVE) hoặc xóa (delete) một công thức BOM đang ở trạng thái DRAFT
  async bomAction(id: string, action: 'activate' | 'delete') {
    return this.db.$transaction(async tx => {
      // [QUERY-DB]: Khóa giao dịch và kiểm tra trạng thái DRAFT của BOM
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      const bom = await tx.bom.findUniqueOrThrow({ where: { id: uuid(id) }, include: bomInclude });
      if (bom.status !== 'DRAFT') throw new ConflictException('Chỉ thực hiện trên BOM nháp');
      // Nếu action === 'delete': xóa sạch dòng định mức BomLine rồi xóa bản ghi BOM nháp
      if (action === 'delete') {
        await tx.bomLine.deleteMany({ where: { bomId: id } });
        return tx.bom.delete({ where: { id } });
      }
      // Nếu action === 'activate': kiểm tra thành phẩm là PRODUCED, mọi NVL đang ACTIVE và outputQuantity === 1 rồi kích hoạt
      if (bom.product.supplyType !== 'PRODUCED') throw new BadRequestException('Thành phẩm nhập trực tiếp không áp dụng công thức chế biến');
      if (!bom.lines.length || bom.product.status !== 'ACTIVE' || bom.lines.some(l => l.material.status !== 'ACTIVE')) throw new BadRequestException('BOM cần nguyên liệu và thành phẩm đang hoạt động');
      if (!bom.outputQuantity.eq(1)) throw new BadRequestException('BOM nháp cũ cần sửa định mức về 1 đơn vị thành phẩm trước khi áp dụng');
      // [QUERY-DB]: Chuyển trạng thái BOM sang ACTIVE
      return tx.bom.update({ where: { id }, data: { status: 'ACTIVE' } });
    });
  }
  // Lấy danh sách lệnh chế biến (quản lý/kho/kiểm tra xem tất cả; nhân viên bếp chỉ xem lệnh giao cho mình)
  orders(user: AdminUser) {
    // [QUERY-DB]: Truy vấn bảng productionOrder kèm BOM và thông tin người giao/người nhận
    return this.db.productionOrder.findMany({ where: manager(user) || user.permissions.some(p => ['material:view', 'material:approve', 'production:inspect', 'waste:approve'].includes(p)) ? {} : { assignedTo: { accountId: user.id } }, include: orderInclude, orderBy: { assignedAt: 'desc' } });
  }
  // Tạo và giao lệnh chế biến mới theo công thức BOM ACTIVE mới nhất của thành phẩm
  async createOrder(input: unknown, user: AdminUser) {
    const b = body(input), productId = uuid(b.productId), assignedToId = uuid(b.assignedToId), amount = quantity(b.quantity), dueAt = b.dueAt ? date(b.dueAt) : null;
    return this.db.$transaction(async tx => {
      // Bước 1: Khóa giao dịch, xác thực người giao lệnh và tìm BOM ACTIVE mới nhất đã đến ngày hiệu lực
      // [QUERY-DB]: Khóa giao dịch và truy vấn employee + bom đang hiệu lực
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      const employee = await tx.employee.findUnique({ where: { accountId: user.id } });
      if (!employee || employee.status !== 'ACTIVE') throw new ForbiddenException('Cần liên kết người sử dụng đang hoạt động');
      const bom = await tx.bom.findFirst({ where: { productId, status: 'ACTIVE', effectiveAt: { lte: new Date() } }, orderBy: [{ effectiveAt: 'desc' }, { version: 'desc' }], include: bomInclude });
      if (bom?.product.supplyType === 'PURCHASED') throw new BadRequestException('Thành phẩm nhập trực tiếp dùng phiếu nhập TP, không lập lệnh chế biến');
      if (!bom) throw new BadRequestException('Thành phẩm chưa có công thức được áp dụng và đến ngày hiệu lực');
      if (!bom.outputQuantity.eq(1)) throw new BadRequestException('Công thức cũ có định mức khác 1 đơn vị; tạo phiên bản mới cho 1 đơn vị trước khi giao lệnh');
      if (b.expectedBomId !== undefined && uuid(b.expectedBomId) !== bom.id) throw new ConflictException('Công thức đang áp dụng đã thay đổi. Hãy tải lại trước khi giao lệnh');
      if (bom.status !== 'ACTIVE' || bom.effectiveAt > new Date() || bom.product.status !== 'ACTIVE' || !bom.lines.length || bom.lines.some(l => l.material.status !== 'ACTIVE')) throw new BadRequestException('BOM chưa có hiệu lực hoặc có thành phẩm/nguyên liệu ngừng hoạt động');
      if (dueAt && dueAt <= new Date()) throw new BadRequestException('Hạn hoàn thành phải ở tương lai');
      // Bước 2: Kiểm tra người nhận lệnh phải có tài khoản ACTIVE và quyền production:perform
      // [QUERY-DB]: Xác thực người nhận lệnh
      const assignee = await tx.employee.findFirst({ where: { id: assignedToId, status: 'ACTIVE', account: { status: 'ACTIVE', role: { permissions: { some: { permission: { code: { in: ['*', 'production:perform'] } } } } } } } });
      if (!assignee) throw new BadRequestException('Người nhận cần tài khoản hoạt động và quyền thực hiện sản xuất');
      if (b.replenishmentId) throw new BadRequestException('Lập lệnh theo kế hoạch, không chế biến theo đơn khách');
      // Bước 3: Ghi lệnh chế biến mới vào DB ở trạng thái NEW
      // [QUERY-DB]: Tạo bản ghi productionOrder
      const order = await tx.productionOrder.create({ data: { bomId: bom.id, quantity: amount, assignedById: employee.id, assignedToId, dueAt }, include: orderInclude });
      return order;
    });
  }
  // Xử lý nhận lệnh (NEW -> RECEIVED) bởi người được giao hoặc hủy lệnh (NEW -> CANCELLED) khi chưa có phát sinh
  async orderAction(id: string, action: 'receive' | 'cancel', user: AdminUser) {
    return this.db.$transaction(async tx => {
      // [QUERY-DB]: Khóa giao dịch và đọc lệnh chế biến cần cập nhật trạng thái
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: uuid(id) }, include: { assignedTo: true } });
      // Nhánh 1 (receive): người được giao bấm nhận lệnh -> chuyển trạng thái NEW sang RECEIVED
      if (action === 'receive') {
        if (order.assignedTo.accountId !== user.id) throw new ForbiddenException('Chỉ người được giao mới được nhận lệnh');
        if (order.status !== 'NEW') throw new ConflictException('Lệnh đã được nhận hoặc đã hủy');
        // [QUERY-DB]: Cập nhật trạng thái lệnh sang RECEIVED
        return tx.productionOrder.update({ where: { id }, data: { status: 'RECEIVED' } });
      }
      // Nhánh 2 (cancel): quản lý hủy lệnh khi lệnh vẫn ở NEW và chưa có phiếu cấp NVL hay mẻ sản xuất nào
      if (order.status !== 'NEW') throw new ConflictException('Chỉ hủy lệnh chưa được nhận');
      if (await tx.materialIssue.count({ where: { productionOrderId: id } }) || await tx.productionRun.count({ where: { productionOrderId: id } })) throw new ConflictException('Lệnh đã có phát sinh');
      // [QUERY-DB]: Cập nhật trạng thái lệnh sang CANCELLED
      return tx.productionOrder.update({ where: { id }, data: { status: 'CANCELLED' } });
    });
  }
}
