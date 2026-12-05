/**
 * FILE: admin-auth.service.ts
 * VAI TRÒ: Xác thực đăng nhập nội bộ (Admin, Kho & Chế biến, Quản lý nhà hàng), băm mật khẩu bằng scrypt và quản lý phiên token 8 giờ trên RAM.
 * LUỒNG NGHIỆP VỤ: Dùng chung bởi AdminAuthGuard, CatalogGuard, AdminAuthController, WarehouseAuthController và SalesController.
 */
import { BadRequestException, Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { PrismaService } from '../prisma/prisma.service.js';
import { canUseAdminWorkspace } from './admin-workspace-access.js';

// derive: phiên bản Promise của crypto.scrypt dùng để băm mật khẩu bất đồng bộ không chặn event loop
const derive = promisify(scrypt);
export interface AdminUser { id: string; username: string; name: string; roleName: string; permissions: string[] }
interface Session { accountId: string; passwordHash: string; roleId: string; rights: string; expiresAt: number }
// key: băm SHA-256 chuỗi Bearer token để làm khóa lưu trên RAM (không lưu token thô)
const key = (token: string) => createHash('sha256').update(token).digest('hex');
// include: cấu hình Prisma join sẵn hồ sơ nhân viên, vai trò và danh sách quyền khi truy vấn bảng Account
const include = { employee: true, role: { include: { permissions: { include: { permission: true } } } } } as const;

@Injectable()
export class AdminAuthService {
  // Phiên có hạn 8 giờ; restart backend thì đăng nhập lại. Không thêm bảng ngoài ERD.
  private readonly sessions = new Map<string, Session>();
  constructor(private readonly db: PrismaService) {}

  // Xác thực username/password bằng scrypt, kiểm tra quyền theo cổng đăng nhập (admin/warehouse/sales) và cấp token phiên
  async login(body: unknown, adminOnly = true, audience: 'warehouse' | 'sales' = 'warehouse') {
    if (!body || typeof body !== 'object') throw new BadRequestException('Dữ liệu không hợp lệ');
    const b = body as Record<string, unknown>;
    if (typeof b.username !== 'string' || !b.username.trim() || b.username.length > 100 ||
        typeof b.password !== 'string' || b.password.length > 128)
      throw new BadRequestException('Vui lòng nhập tên đăng nhập và mật khẩu hợp lệ');
    // Bước 1: Tìm tài khoản kèm thông tin nhân viên, vai trò và danh sách quyền
    // [QUERY-DB]: Truy vấn bảng account theo username
    const account = await this.db.account.findUnique({ where: { username: b.username.trim() }, include });
    // Bước 2: Kiểm tra mật khẩu bằng scrypt (derive) + timingSafeEqual để chống tấn công timing attack
    const hash = account?.passwordHash;
    // Chuỗi mật khẩu hợp lệ có định dạng: scrypt$<32 hex salt>$<128 hex key>
    const validFormat = hash && /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/.test(hash);
    const [, salt, stored] = validFormat ? hash.split('$') : ['scrypt', '0'.repeat(32), '0'.repeat(128)];
    const derived = await derive(b.password, salt, 64) as Buffer;
    if (!account || !validFormat || !timingSafeEqual(derived, Buffer.from(stored, 'hex')))
      throw new UnauthorizedException('Tên đăng nhập hoặc mật khẩu không đúng');
    // Bước 3: Kiểm tra trạng thái tài khoản, nhân viên và quyền truy cập tương ứng từng web (Admin / Bán hàng / Kho)
    if (account.status !== 'ACTIVE' || (account.employee && account.employee.status !== 'ACTIVE'))
      throw new ForbiddenException('Tài khoản hoặc người sử dụng đã ngừng hoạt động');
    // Rút trích danh sách mã quyền (permissions) của vai trò và sắp xếp tăng dần để dễ so sánh
    const codes = account.role.permissions.map(p => p.permission.code).sort();
    // Nếu đăng nhập web Quản trị (adminOnly = true) -> gọi canUseAdminWorkspace (từ admin-workspace-access.ts) kiểm tra quyền *, payroll hoặc customer
    if (adminOnly && !canUseAdminWorkspace(codes)) throw new ForbiddenException('Tài khoản không có quyền System Admin');
    // Nếu đăng nhập web Bán hàng (audience = 'sales') -> phải có ít nhất 1 quyền thuộc phân hệ bán hàng
    if (!adminOnly && audience === 'sales' && !codes.some(code => ['*', 'sale:view', 'sale:create', 'payment:create', 'store:manage', 'product:price', 'dining:manage', 'report:sales', 'promotion:manage'].includes(code))) throw new ForbiddenException('Tài khoản chưa được cấp quyền vào web Bán hàng');
    // Nếu đăng nhập web Kho & Chế biến (audience = 'warehouse') -> phải có ít nhất 1 quyền thuộc phân hệ kho/chế biến
    if (!adminOnly && audience === 'warehouse' && !codes.some(code => ['*', 'catalog:manage', 'inventory:view', 'product:manage', 'export:request', 'export:approve', 'report:stock', 'material:view', 'material:approve', 'production:inspect', 'waste:approve', 'bom:manage', 'production:manage', 'production:perform', 'material:request', 'waste:request', 'receipt:create', 'receipt:post'].includes(code)))
      throw new ForbiddenException('Tài khoản chưa được cấp quyền vào web Kho & Chế biến');
    // Bước 4: Dọn các phiên hết hạn trong Map this.sessions, tạo token ngẫu nhiên 32 byte và lưu phiên mới (hạn 8 giờ)
    for (const [id, session] of this.sessions) if (session.expiresAt <= Date.now()) this.sessions.delete(id);
    const token = randomBytes(32).toString('hex');
    this.sessions.set(key(token), { accountId: account.id, passwordHash: account.passwordHash,
      roleId: account.roleId, rights: codes.join(','), expiresAt: Date.now() + 8 * 60 * 60 * 1000 });
    return { token, user: { id: account.id, username: account.username, name: account.employee?.name || account.username, roleName: account.role.name, permissions: codes } };
  }

  // Xác thực token ở mỗi request và đối chiếu lại DB để vô hiệu hóa ngay nếu đổi mật khẩu/quyền/trạng thái
  async authenticate(token: string, adminOnly = true): Promise<AdminUser> {
    // Bước 1: Tra cứu phiên trên RAM bằng SHA-256 của token (gọi hàm key phía trên); nếu không thấy hoặc hết hạn thì từ chối
    const session = this.sessions.get(key(token));
    if (!session || session.expiresAt <= Date.now()) {
      this.sessions.delete(key(token));
      throw new UnauthorizedException('Phiên đăng nhập hết hạn, vui lòng đăng nhập lại');
    }
    // Bước 2: Đọc lại thông tin tài khoản mới nhất từ DB để kiểm tra xem quyền hoặc mật khẩu có thay đổi không
    // [QUERY-DB]: Truy vấn account hiện tại theo accountId của phiên (kèm hằng số include định nghĩa đầu file)
    const account = await this.db.account.findUnique({ where: { id: session.accountId }, include });
    const codes = account?.role.permissions.map(p => p.permission.code).sort() || [];
    // Nếu tài khoản/nhân viên bị khóa, hoặc mật khẩu/vai trò/quyền đã thay đổi so với lúc đăng nhập -> xóa phiên bắt đăng nhập lại
    if (!account || account.status !== 'ACTIVE' || (account.employee && account.employee.status !== 'ACTIVE') ||
        account.passwordHash !== session.passwordHash || account.roleId !== session.roleId ||
        codes.join(',') !== session.rights) {
      this.sessions.delete(key(token));
      throw new UnauthorizedException('Tài khoản hoặc quyền đã thay đổi, vui lòng đăng nhập lại');
    }
    // Nếu route yêu cầu toàn quyền System Admin (adminOnly = true) thì bắt buộc phải có mã quyền '*'
    if (adminOnly && !codes.includes('*')) {
      throw new ForbiddenException('Tài khoản không có toàn quyền System Admin');
    }
    return { id: account.id, username: account.username, name: account.employee?.name || account.username, roleName: account.role.name, permissions: codes };
  }
  // Xóa phiên đăng nhập khỏi bộ nhớ theo hash của token
  logout(token: string) { this.sessions.delete(key(token)); return { message: 'Đã đăng xuất' }; }
}
