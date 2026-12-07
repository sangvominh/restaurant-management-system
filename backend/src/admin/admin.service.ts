/**
 * FILE: admin.service.ts
 * VAI TRÒ: Xử lý nghiệp vụ quản trị tài khoản (Account), vai trò - phân quyền (Role/Permission) và hồ sơ nhân viên (Employee).
 * LUỒNG NGHIỆP VỤ: Được gọi bởi AdminController; thao tác trên các bảng account, role, rolePermission, permission, employee trong PostgreSQL.
 */
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { randomBytes, scryptSync } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { PERMISSIONS } from './permissions.js';

// Kiểm tra chuỗi bắt buộc không rỗng và không vượt quá độ dài tối đa
function text(value: unknown, name: string, max = 200): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new BadRequestException(`${name} không hợp lệ`);
  return value.trim();
}
// Kiểm tra chuỗi định dạng UUID hợp lệ (gọi lại hàm text phía trên)
function id(value: unknown): string {
  const result = text(value, 'ID', 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result))
    throw new BadRequestException('ID không hợp lệ');
  return result;
}
// Kiểm tra trạng thái nằm trong danh sách allowed (mặc định 'ACTIVE' nếu không truyền)
function status(value: unknown, allowed: string[]) {
  const result = value ?? 'ACTIVE';
  if (typeof result !== 'string' || !allowed.includes(result))
    throw new BadRequestException('Trạng thái không hợp lệ');
  return result;
}
// Ép kiểu và xác thực payload gửi lên là object phẳng (không phải mảng hay null)
function body(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Dữ liệu không hợp lệ');
  return value as Record<string, unknown>;
}
// accountSelect: tập cột chọn an toàn khi trả Account về frontend (tuyệt đối ẩn passwordHash)
const accountSelect = {
  id: true, username: true, status: true, createdAt: true,
  roleId: true, role: { select: { id: true, name: true } },
  employee: { select: { id: true, code: true, name: true } },
} as const;
// roleInclude: cấu hình join kèm danh sách quyền và số lượng tài khoản đang dùng vai trò đó
const roleInclude = {
  permissions: { include: { permission: true } },
  _count: { select: { accounts: true } },
} as const;

@Injectable()
export class AdminService {
  constructor(private readonly db: PrismaService) {}

  // Lấy danh sách tài khoản kèm vai trò và nhân viên liên kết (không trả về passwordHash)
  // [QUERY-DB]: Truy vấn bảng account
  accounts() { return this.db.account.findMany({ select: accountSelect, orderBy: { createdAt: 'desc' } }); }
  // Lấy danh sách vai trò kèm danh sách quyền và số lượng tài khoản đang dùng
  // [QUERY-DB]: Truy vấn bảng role
  roles() { return this.db.role.findMany({ include: roleInclude, orderBy: { name: 'asc' } }); }
  // Lấy danh sách hồ sơ nhân viên sắp xếp theo mã
  // [QUERY-DB]: Truy vấn bảng employee
  employees() { return this.db.employee.findMany({ orderBy: { code: 'asc' } }); }
  // Trả về danh mục quyền hằng số mà ứng dụng hỗ trợ
  permissions() { return PERMISSIONS; }

  // Tạo mới hoặc cập nhật tài khoản, băm mật khẩu scrypt và đồng bộ liên kết 1-1 với Employee trong transaction
  async saveAccount(input: unknown, accountId?: string, actorId?: string) {
    // Bước 1: Kiểm tra dữ liệu đầu vào và băm mật khẩu mới (nếu có) bằng scrypt + salt ngẫu nhiên
    const b = body(input);
    const username = text(b.username, 'Tên đăng nhập', 100);
    const roleId = id(b.roleId);
    const employeeId = b.employeeId ? id(b.employeeId) : null;
    const accountStatus = status(b.status, ['ACTIVE', 'LOCKED']);
    let passwordHash: string | undefined;
    if (b.password !== undefined && b.password !== '') {
      if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 128)
        throw new BadRequestException('Mật khẩu cần từ 8 đến 128 ký tự');
      const salt = randomBytes(16).toString('hex');
      passwordHash = `scrypt$${salt}$${scryptSync(b.password, salt, 64).toString('hex')}`;
    }
    if (!accountId && !passwordHash) throw new BadRequestException('Cần nhập mật khẩu');
    if (accountId) id(accountId);
    // Bước 2: Mở transaction kiểm tra quy tắc an toàn (không tự khóa/đổi vai trò chính mình) và lưu DB
    return this.db.$transaction(async tx => {
      if (accountId && accountId === actorId) {
        // [QUERY-DB]: Đọc tài khoản hiện tại của người đang thao tác
        const current = await tx.account.findUniqueOrThrow({ where: { id: accountId } });
        if (accountStatus !== 'ACTIVE' || roleId !== current.roleId)
          throw new BadRequestException('Không tự khóa hoặc đổi vai trò tài khoản đang đăng nhập');
      }
      // [QUERY-DB]: Xác nhận vai trò tồn tại
      await tx.role.findUniqueOrThrow({ where: { id: roleId } });
      if (employeeId) {
        // [QUERY-DB]: Kiểm tra nhân viên chưa gắn với tài khoản khác
        const employee = await tx.employee.findUniqueOrThrow({ where: { id: employeeId } });
        if (accountId && accountId === actorId && employee.status !== 'ACTIVE')
          throw new BadRequestException('Không tự liên kết với người sử dụng đã ngừng hoạt động');
        if (employee.accountId && employee.accountId !== accountId)
          throw new ConflictException('Người sử dụng đã có tài khoản');
      }
      const data = { username, roleId, status: accountStatus, passwordHash };
      // [QUERY-DB]: Cập nhật hoặc tạo mới tài khoản
      const account = accountId
        ? await tx.account.update({ where: { id: accountId }, data, select: accountSelect })
        : await tx.account.create({ data: { ...data, passwordHash: passwordHash! }, select: accountSelect });
      // Bước 3: Gỡ liên kết cũ và gắn liên kết mới cho nhân viên (quan hệ 1-1)
      // [QUERY-DB]: Cập nhật accountId trên bảng employee
      await tx.employee.updateMany({ where: { accountId: account.id }, data: { accountId: null } });
      if (employeeId) await tx.employee.update({ where: { id: employeeId }, data: { accountId: account.id } });
      // [QUERY-DB]: Trả lại thông tin tài khoản đầy đủ sau khi đồng bộ
      return tx.account.findUniqueOrThrow({ where: { id: account.id }, select: accountSelect });
    });
  }

  // Xóa tài khoản (chặn tự xóa chính mình) nhưng vẫn giữ lại hồ sơ Employee bằng cách gỡ accountId = null
  async deleteAccount(accountId: string, actorId?: string) {
    if (accountId === actorId) throw new BadRequestException('Không tự xóa tài khoản đang đăng nhập');
    return this.db.$transaction(async tx => {
      // [QUERY-DB]: Gỡ liên kết tài khoản khỏi nhân viên rồi xóa tài khoản
      await tx.employee.updateMany({ where: { accountId: id(accountId) }, data: { accountId: null } });
      await tx.account.delete({ where: { id: accountId } });
      return { message: 'Đã xóa tài khoản, giữ thông tin người sử dụng' };
    });
  }

  // Tạo mới hoặc cập nhật vai trò và đồng bộ lại bảng trung gian RolePermission trong transaction
  async saveRole(input: unknown, roleId?: string) {
    const b = body(input);
    const name = text(b.name, 'Tên vai trò', 100);
    const description = b.description ? text(b.description, 'Mô tả', 500) : null;
    if (!Array.isArray(b.permissions) || b.permissions.some(code => !PERMISSIONS.some(p => p.code === code)))
      throw new BadRequestException('Danh sách quyền không hợp lệ');
    const codes = [...new Set(b.permissions as string[])];
    if (roleId) id(roleId);
    return this.db.$transaction(async tx => {
      // Bước 1: Chặn gỡ quyền toàn hệ thống (*) khỏi vai trò System Admin đang có
      if (roleId) {
        // [QUERY-DB]: Đọc vai trò hiện tại kèm danh sách quyền
        const current = await tx.role.findUniqueOrThrow({ where: { id: roleId }, include: roleInclude });
        if (current.permissions.some(p => p.permission.code === '*') && !codes.includes('*'))
          throw new BadRequestException('Không được gỡ quyền toàn hệ thống khỏi vai trò System Admin');
      }
      // Bước 2: Lưu thông tin vai trò (tên, mô tả)
      // [QUERY-DB]: Tạo hoặc cập nhật bản ghi role
      const role = roleId
        ? await tx.role.update({ where: { id: roleId }, data: { name, description } })
        : await tx.role.create({ data: { name, description } });
      // Bước 3: Xóa quyền cũ và gán lại tập quyền mới qua bảng trung gian RolePermission
      // [QUERY-DB]: Đồng bộ danh sách quyền cho vai trò (đối chiếu định nghĩa từ hằng số PERMISSIONS trong permissions.ts)
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      // Duyệt từng mã quyền hợp lệ, upsert vào bảng Permission rồi tạo liên kết RolePermission
      for (const code of codes) {
        const definition = PERMISSIONS.find(p => p.code === code)!;
        const permission = await tx.permission.upsert({ where: { code }, update: { name: definition.name }, create: { code, name: definition.name } });
        await tx.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
      }
      // Trả về bản ghi vai trò mới nhất kèm toàn bộ quyền vừa gán (dùng hằng số roleInclude)
      return tx.role.findUniqueOrThrow({ where: { id: role.id }, include: roleInclude });
    });
  }

  // Xóa vai trò nếu không còn tài khoản nào đang sử dụng
  async deleteRole(roleId: string) {
    return this.db.$transaction(async tx => {
      // [QUERY-DB]: Đếm số tài khoản đang gán vai trò này
      const role = await tx.role.findUniqueOrThrow({ where: { id: id(roleId) }, include: { _count: { select: { accounts: true } } } });
      if (role._count.accounts) throw new ConflictException('Vai trò đang có tài khoản sử dụng');
      // [QUERY-DB]: Xóa bảng nối rolePermission rồi xóa role
      await tx.rolePermission.deleteMany({ where: { roleId } });
      await tx.role.delete({ where: { id: roleId } });
      return { message: 'Đã xóa vai trò' };
    });
  }

  // Tạo mới hoặc cập nhật hồ sơ nhân viên (tự sinh mã NV001... khi tạo mới; chặn tự vô hiệu hóa hồ sơ đang đăng nhập)
  async saveEmployee(input: unknown, employeeId?: string, actorId?: string) {
    const b = body(input);
    const email = b.email ? text(b.email, 'Email', 150).toLowerCase() : null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Email không hợp lệ');
    const rawCode = typeof b.code === 'string' ? b.code.trim() : '';
    let resolvedCode = rawCode;
    if (!employeeId && !resolvedCode) {
      const existingCodes = await this.db.employee.findMany({ select: { code: true } });
      let maxNum = 0;
      for (const row of existingCodes) {
        const m = /^NV(\d+)$/i.exec(row.code.trim());
        if (m) maxNum = Math.max(maxNum, Number(m[1]));
      }
      resolvedCode = `NV${String(maxNum + 1).padStart(3, '0')}`;
    }
    const baseData = {
      name: text(b.name, 'Họ tên'),
      phone: b.phone ? text(b.phone, 'Điện thoại', 20) : null,
      email,
      status: status(b.status, ['ACTIVE', 'INACTIVE']),
    };
    if (employeeId && actorId && baseData.status !== 'ACTIVE') {
      // [QUERY-DB]: Kiểm tra xem hồ sơ nhân viên có đang gắn với tài khoản Admin hiện tại không
      const current = await this.db.employee.findUniqueOrThrow({ where: { id: id(employeeId) } });
      if (current.accountId === actorId) throw new BadRequestException('Không tự ngừng hoạt động hồ sơ đang đăng nhập');
    }
    // [QUERY-DB]: Cập nhật hoặc tạo mới bản ghi employee
    return employeeId
      ? this.db.employee.update({
          where: { id: id(employeeId) },
          data: resolvedCode ? { ...baseData, code: text(resolvedCode, 'Mã người sử dụng', 50) } : baseData,
        })
      : this.db.employee.create({ data: { ...baseData, code: text(resolvedCode, 'Mã người sử dụng', 50) } });
  }
  // Xóa hồ sơ nhân viên (yêu cầu gỡ liên kết tài khoản trước)
  async deleteEmployee(employeeId: string) {
    // [QUERY-DB]: Kiểm tra và xóa bản ghi employee
    const employee = await this.db.employee.findUniqueOrThrow({ where: { id: id(employeeId) } });
    if (employee.accountId) throw new ConflictException('Hãy gỡ liên kết tài khoản trước khi xóa');
    await this.db.employee.delete({ where: { id: employeeId } });
    return { message: 'Đã xóa thông tin người sử dụng' };
  }
}
