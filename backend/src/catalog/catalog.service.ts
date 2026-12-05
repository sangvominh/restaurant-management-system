/**
 * FILE: catalog.service.ts
 * VAI TRÒ: Xử lý nghiệp vụ CRUD cho 5 danh mục nền tảng (Đơn vị tính, Phân loại, Nguyên liệu, Nhà cung cấp, Thành phẩm) kèm kiểm tra toàn vẹn dữ liệu.
 * LUỒNG NGHIỆP VỤ: Được gọi bởi CatalogController; truy vấn trực tiếp các bảng unit, category, material, supplier, product qua PrismaService.
 */
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { randomBytes } from 'node:crypto';
export type CatalogKind = 'units' | 'categories' | 'materials' | 'suppliers' | 'products';
// Kiểm tra và chuẩn hóa tên loại danh mục hợp lệ
export function kind(value: string): CatalogKind {
  if (!['units', 'categories', 'materials', 'suppliers', 'products'].includes(value)) throw new BadRequestException('Danh mục không hợp lệ');
  return value as CatalogKind;
}
// Kiểm tra chuỗi bắt buộc không rỗng và không vượt quá độ dài tối đa
function text(value: unknown, label: string, max = 200): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new BadRequestException(`${label} không hợp lệ`);
  return value.trim();
}
// Kiểm tra định dạng UUID hợp lệ cho khóa ngoại/khóa chính
function uuid(value: unknown) {
  const result = text(value, 'ID', 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result)) throw new BadRequestException('ID không hợp lệ');
  return result;
}
@Injectable()
export class CatalogService {
  constructor(private readonly db: PrismaService) {}
  // Lấy danh sách hiển thị kèm cờ canDelete/canEdit dựa trên số bản ghi liên kết trong DB
  async presentation(type: CatalogKind) {
    // Bước 1: Tải danh sách bản ghi gốc của danh mục
    const rows = await this.list(type);
    // Bước 2: Đếm số tham chiếu (_count) của từng bản ghi để quyết định có được sửa/xóa hay không
    return Promise.all(rows.map(async row => {
      const where = { id: row.id };
      // [QUERY-DB]: Đếm số bản ghi con đang tham chiếu tới mục danh mục này
      const record = type === 'units' ? await this.db.unit.findUniqueOrThrow({ where, include: { _count: true } }) : type === 'categories' ? await this.db.category.findUniqueOrThrow({ where, include: { _count: true } }) : type === 'materials' ? await this.db.material.findUniqueOrThrow({ where, include: { _count: true } }) : type === 'suppliers' ? await this.db.supplier.findUniqueOrThrow({ where, include: { _count: true } }) : await this.db.product.findUniqueOrThrow({ where, include: { _count: true } });
      const canDelete = Object.values(record._count).every(n => n === 0);
      return { ...row, canDelete, canEdit: type !== 'units' || canDelete };
    }));
  }
  // Truy vấn danh sách đầy đủ theo từng loại danh mục (riêng products kèm công thức BOM đang hiệu lực)
  async list(type: CatalogKind) {
    switch (type) {
      // [QUERY-DB]: Lấy danh sách đơn vị tính sắp xếp theo tên
      case 'units': return this.db.unit.findMany({ orderBy: { name: 'asc' } });
      // [QUERY-DB]: Lấy danh sách phân loại sắp xếp theo loại đối tượng và tên
      case 'categories': return this.db.category.findMany({ orderBy: [{ objectType: 'asc' }, { name: 'asc' }] });
      // [QUERY-DB]: Lấy danh sách nguyên vật liệu kèm đơn vị và phân loại
      case 'materials': return this.db.material.findMany({ include: { unit: true, category: true }, orderBy: { code: 'asc' } });
      // [QUERY-DB]: Lấy danh sách nhà cung cấp
      case 'suppliers': return this.db.supplier.findMany({ orderBy: { code: 'asc' } });
      case 'products': {
        // [QUERY-DB]: Lấy danh sách thành phẩm kèm BOM ACTIVE mới nhất đã đến ngày hiệu lực
        const products = await this.db.product.findMany({ include: { unit: true, category: true, boms: { where: { status: 'ACTIVE', effectiveAt: { lte: new Date() } }, orderBy: [{ effectiveAt: 'desc' }, { version: 'desc' }], take: 1, include: { lines: { include: { material: { include: { unit: true } } } } } } }, orderBy: { code: 'asc' } });
        return products.map(({ boms, ...p }) => ({ ...p, currentBom: boms[0] || null }));
      }
    }
  }
  // Tạo mới hoặc cập nhật bản ghi danh mục trong 1 transaction để đảm bảo quy tắc bất biến dữ liệu
  async save(type: CatalogKind, input: unknown, itemId?: string) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Dữ liệu không hợp lệ');
    const b = input as Record<string, unknown>;
    if (itemId) uuid(itemId);
    const name = text(b.name, 'Tên');
    // Bước 1: Mở transaction DB để kiểm tra ràng buộc và ghi dữ liệu an toàn
    return this.db.$transaction(async tx => {
      // [QUERY-DB]: Khóa advisory lock khi thao tác sản phẩm để tránh xung đột đồng thời
      if (type === 'products') await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      if (type === 'units') {
        const data = { name, symbol: text(b.symbol, 'Ký hiệu', 20) };
        if (itemId) {
          // [QUERY-DB]: Kiểm tra đơn vị tính đã được gán cho NVL/TP chưa trước khi cho đổi tên/ký hiệu
          const current = await tx.unit.findUniqueOrThrow({ where: { id: itemId }, include: { _count: { select: { materials: true, products: true } } } });
          if ((current.name !== data.name || current.symbol !== data.symbol) && current._count.materials + current._count.products > 0) throw new ConflictException('Đơn vị đã được sử dụng, không được đổi tên hoặc ký hiệu');
        }
        // [QUERY-DB]: Lưu đơn vị tính (cập nhật hoặc tạo mới)
        return itemId ? tx.unit.update({ where: { id: itemId }, data }) : tx.unit.create({ data });
      }
      if (type === 'categories') {
        const objectType = text(b.objectType, 'Loại đối tượng');
        if (!['MATERIAL', 'PRODUCT'].includes(objectType)) throw new BadRequestException('Loại đối tượng không hợp lệ');
        if (itemId) {
          // [QUERY-DB]: Kiểm tra phân loại đã có NVL/TP sử dụng chưa trước khi đổi objectType
          const current = await tx.category.findUniqueOrThrow({ where: { id: itemId }, include: { _count: { select: { materials: true, products: true } } } });
          if (current.objectType !== objectType && current._count.materials + current._count.products > 0)
            throw new ConflictException('Phân loại đang được sử dụng, không thể đổi loại đối tượng');
        }
        // [QUERY-DB]: Lưu phân loại (cập nhật hoặc tạo mới)
        return itemId ? tx.category.update({ where: { id: itemId }, data: { name, objectType } }) : tx.category.create({ data: { name, objectType } });
      }
      // Bước 2: Tự động sinh mã duy nhất (NVL-/NCC-/TP-) khi tạo mới
      let code: string;
      if (!itemId && ['materials', 'suppliers', 'products'].includes(type)) {
        do { code = `${type === 'materials' ? 'NVL' : type === 'suppliers' ? 'NCC' : 'TP'}-${randomBytes(6).toString('hex').toUpperCase()}`; }
        // [QUERY-DB]: Đảm bảo mã vừa sinh chưa trùng trong DB
        while (type === 'materials' ? await tx.material.findUnique({ where: { code } }) : type === 'suppliers' ? await tx.supplier.findUnique({ where: { code } }) : await tx.product.findUnique({ where: { code } }));
      } else code = text(b.code, 'Mã', 50);
      const status = b.status ?? 'ACTIVE';
      if (status !== 'ACTIVE' && status !== 'INACTIVE') throw new BadRequestException('Trạng thái không hợp lệ');
      if (type === 'suppliers') {
        // [QUERY-DB]: Kiểm tra nhà cung cấp hiện tại (không cho sửa mã/tên sau khi tạo)
        if (itemId) { const old = await tx.supplier.findUniqueOrThrow({ where: { id: itemId } }); if (old.code !== code || old.name !== name) throw new ConflictException('Mã và tên nhà cung cấp không thay đổi sau khi tạo'); }
        const data = { code, name, status, phone: b.phone ? text(b.phone, 'Điện thoại', 20) : null, address: b.address ? text(b.address, 'Địa chỉ', 500) : null };
        // [QUERY-DB]: Lưu nhà cung cấp
        return itemId ? tx.supplier.update({ where: { id: itemId }, data }) : tx.supplier.create({ data });
      }
      // Bước 3: Xác thực đơn vị tính và phân loại tương ứng với NVL hoặc Thành phẩm
      const unitId = uuid(b.unitId), categoryId = uuid(b.categoryId);
      // [QUERY-DB]: Kiểm tra đơn vị tính và phân loại có tồn tại
      await tx.unit.findUniqueOrThrow({ where: { id: unitId } });
      const category = await tx.category.findUniqueOrThrow({ where: { id: categoryId } });
      if (category.objectType !== (type === 'materials' ? 'MATERIAL' : 'PRODUCT')) throw new BadRequestException('Phân loại không phù hợp với danh mục này');
      if (type === 'materials') {
        if (b.minStock !== undefined) throw new BadRequestException('Điều chỉnh tồn tối thiểu tại màn hình Tồn nguyên liệu');
        if (itemId) {
          // [QUERY-DB]: Đọc NVL hiện tại để chặn đổi mã/tên/đơn vị, chỉ cho cập nhật trạng thái và phân loại
          const current = await tx.material.findUniqueOrThrow({ where: { id: itemId } });
          if (current.code !== code || current.name !== name || current.unitId !== unitId) throw new ConflictException('Mã, tên và đơn vị NVL không được thay đổi sau khi tạo. Hãy tạo nguyên liệu mới');
          // [QUERY-DB]: Cập nhật trạng thái và phân loại nguyên liệu
          return tx.material.update({ where: { id: itemId }, data: { status, categoryId } });
        }
        // [QUERY-DB]: Tạo mới nguyên liệu
        return tx.material.create({ data: { code, name, status, unitId, categoryId } });
      }
      if (b.supplyType !== undefined && b.supplyType !== 'PRODUCED' && b.supplyType !== 'PURCHASED') throw new BadRequestException('Nguồn thành phẩm không hợp lệ');
      if (b.sellingPrice !== undefined) throw new BadRequestException('Giá bán chỉ được chỉnh tại Thiết lập bán hàng của web nhà hàng');
      if (itemId) {
        // [QUERY-DB]: Kiểm tra thành phẩm hiện tại và chặn ngừng kinh doanh nếu còn lệnh chế biến/đơn bán đang chạy
        const current = await tx.product.findUniqueOrThrow({ where: { id: itemId } });
        if (current.code !== code || current.name !== name || current.unitId !== unitId || b.supplyType !== undefined && b.supplyType !== current.supplyType) throw new ConflictException('Mã, tên, đơn vị và nguồn thành phẩm không thay đổi sau khi tạo. Tạo mặt hàng mới khi đổi nguồn');
        if (status === 'INACTIVE' && current.status === 'ACTIVE') {
          // [QUERY-DB]: Đếm số lệnh chế biến và đơn bán đang mở có liên quan tới thành phẩm này
          const [orders, sales] = await Promise.all([
            tx.productionOrder.count({ where: { bom: { productId: itemId }, status: { in: ['NEW', 'RECEIVED', 'IN_PROGRESS'] } } }),
            tx.saleLine.count({ where: { productId: itemId, sale: { status: 'CONFIRMED' } } }),
          ]);
          if (orders || sales) throw new ConflictException('Thành phẩm còn lệnh chế biến hoặc đơn bán đang xử lý. Hoàn tất/hủy nghiệp vụ trước khi ngừng sử dụng');
        }
        // [QUERY-DB]: Cập nhật trạng thái và phân loại thành phẩm
        return tx.product.update({ where: { id: itemId }, data: { status, categoryId } });
      }
      const data = { code, name, status, unitId, categoryId, supplyType: b.supplyType === 'PURCHASED' ? 'PURCHASED' : 'PRODUCED', sellingPrice: new Prisma.Decimal(0) };
      // [QUERY-DB]: Tạo mới thành phẩm với giá bán mặc định ban đầu bằng 0
      return tx.product.create({ data });
    });
  }
  // Xóa bản ghi danh mục theo loại và ID (DB sẽ chặn qua khóa ngoại nếu đã phát sinh dữ liệu)
  async remove(type: CatalogKind, itemId: string) {
    const where = { id: uuid(itemId) };
    // [QUERY-DB]: Xóa bản ghi tương ứng trong bảng danh mục
    switch (type) {
      case 'units': await this.db.unit.delete({ where }); break;
      case 'categories': await this.db.category.delete({ where }); break;
      case 'materials': await this.db.material.delete({ where }); break;
      case 'suppliers': await this.db.supplier.delete({ where }); break;
      case 'products': await this.db.product.delete({ where }); break;
    }
    return { message: 'Đã xóa bản ghi' };
  }
}
