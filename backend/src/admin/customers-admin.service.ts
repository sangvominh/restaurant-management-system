/**
 * FILE: customers-admin.service.ts
 * VAI TRÒ: Xử lý nghiệp vụ quản lý khách hàng thành viên từ cổng Quản trị (xem kèm tổng chi tiêu, thêm, sửa, xóa và nhập hàng loạt từ Excel).
 * LUỒNG NGHIỆP VỤ: Được gọi bởi CustomersAdminController; thao tác trên bảng customer và tổng hợp chi tiêu từ sale/payment.
 */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes, scryptSync } from 'node:crypto';
import { normalizePhone } from '../customer/customer-auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminUser } from './admin-auth.service.js';
import { customerPermission } from './admin-workspace-access.js';

// ALLOWED_CUSTOMER_PERMISSIONS: danh sách mã quyền được phép quản lý khách hàng thành viên (* hoặc customer:manage)
const ALLOWED_CUSTOMER_PERMISSIONS = [
  '*',
  customerPermission,
];

// Kiểm tra dữ liệu đầu vào là object phẳng hợp lệ
function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('Dữ liệu khách hàng không hợp lệ');
  }
  return value as Record<string, unknown>;
}

// Kiểm tra định dạng UUID hợp lệ cho mã khách hàng
function validateUuid(value: unknown, label = 'ID'): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value.trim(),
    )
  ) {
    throw new BadRequestException(`${label} không hợp lệ`);
  }
  return value.trim();
}

// Chuẩn hóa tên Tỉnh/Thành phố phổ biến (TP.HCM, Hà Nội) để thống kê báo cáo không bị tách nhóm
function normalizeCity(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim().slice(0, 100);
  const lower = trimmed.toLocaleLowerCase('vi');
  if (
    lower === 'hcm' ||
    lower === 'tp hcm' ||
    lower === 'tp.hcm' ||
    lower === 'tp. hcm' ||
    lower === 'hồ chí minh' ||
    lower === 'tp hồ chí minh' ||
    lower === 'tp. hồ chí minh'
  ) {
    return 'TP.HCM';
  }
  if (
    lower === 'hn' ||
    lower === 'ha noi' ||
    lower === 'hà nội' ||
    lower === 'tp hà nội' ||
    lower === 'tp. hà nội'
  ) {
    return 'Hà Nội';
  }
  return trimmed;
}

// Băm mật khẩu khách hàng bằng thuật toán scrypt kèm salt ngẫu nhiên 16 byte
function hashCustomerPassword(password: string): string {
  if (!password) return '';
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

// customerAdminSelect: cấu hình cột chọn khi truy vấn bảng Customer kèm số đơn (_count) và tiền các hóa đơn đã PAID
const customerAdminSelect = {
  id: true,
  phone: true,
  name: true,
  city: true,
  address: true,
  status: true,
  createdAt: true,
  _count: {
    select: {
      sales: true,
      orders: true,
    },
  },
  sales: {
    where: {
      payment: {
        status: 'PAID',
      },
    },
    select: {
      payment: {
        select: {
          amount: true,
        },
      },
    },
  },
} as const;

@Injectable()
export class CustomersAdminService {
  constructor(private readonly db: PrismaService) {}

  /** Kiểm tra quyền truy cập phân hệ khách hàng thành viên */
  assertPermission(user: AdminUser) {
    const hasAccess = user.permissions.some((code) =>
      ALLOWED_CUSTOMER_PERMISSIONS.includes(code),
    );
    if (!hasAccess) {
      throw new ForbiddenException(
        'Tài khoản không có quyền quản lý khách hàng thành viên',
      );
    }
  }

  /** Chuẩn hóa dữ liệu khách hàng kèm tổng chi tiêu từ các đơn đã thanh toán */
  private formatCustomer(row: {
    id: string;
    phone: string;
    name: string;
    city: string;
    address: string;
    status: string;
    createdAt: Date;
    _count: { sales: number; orders: number };
    sales: Array<{ payment: { amount: unknown } | null }>;
  }) {
    const totalSpent = row.sales.reduce(
      (sum, sale) => sum + Number(sale.payment?.amount ?? 0),
      0,
    );

    return {
      id: row.id,
      phone: row.phone,
      name: row.name,
      city: row.city,
      address: row.address,
      status: row.status,
      createdAt: row.createdAt,
      _count: row._count,
      totalSpent,
    };
  }

  /** Danh sách tất cả khách hàng thành viên kèm số đơn & tổng chi tiêu */
  async list(user: AdminUser) {
    this.assertPermission(user);

    // [QUERY-DB]: Truy vấn danh sách khách hàng thành viên kèm số lượng đơn hàng và tổng tiền đã thanh toán
    const customers = await this.db.customer.findMany({
      select: customerAdminSelect,
      orderBy: { createdAt: 'desc' },
    });

    return customers.map((c) => this.formatCustomer(c));
  }

  /** Thêm mới khách hàng thành viên */
  async create(input: unknown, user: AdminUser) {
    // Bước 1: Kiểm tra quyền và chuẩn hóa SĐT (gọi normalizePhone từ customer-auth.service.ts), tên, tỉnh/TP (normalizeCity)
    this.assertPermission(user);
    const b = asObject(input);

    const phone = normalizePhone(b.phone);
    const name =
      typeof b.name === 'string' && b.name.trim().length <= 100
        ? b.name.trim()
        : '';
    if (!name) {
      throw new BadRequestException('Họ tên khách hàng cần từ 1 đến 100 ký tự');
    }

    const city = normalizeCity(b.city);
    const address =
      typeof b.address === 'string' ? b.address.trim().slice(0, 250) : '';
    const status = b.status === 'LOCKED' ? 'LOCKED' : 'ACTIVE';

    const rawPassword = typeof b.password === 'string' ? b.password.trim() : '';
    if (rawPassword && (rawPassword.length < 6 || rawPassword.length > 128)) {
      throw new BadRequestException('Mật khẩu cần từ 6 đến 128 ký tự');
    }

    // Bước 2: Kiểm tra trùng số điện thoại trong DB trước khi tạo mới
    // [QUERY-DB]: Tìm khách hàng theo khóa duy nhất phone
    const existing = await this.db.customer.findUnique({ where: { phone } });
    if (existing) {
      throw new ConflictException(`Số điện thoại ${phone} đã được đăng ký`);
    }

    // Bước 3: Băm mật khẩu (nếu có, gọi hashCustomerPassword) và lưu bản ghi khách hàng mới
    // [QUERY-DB]: Tạo mới hồ sơ khách hàng thành viên trong CSDL
    const created = await this.db.customer.create({
      data: {
        phone,
        name,
        city,
        address,
        status,
        passwordHash: hashCustomerPassword(rawPassword),
      },
      select: customerAdminSelect,
    });

    return this.formatCustomer(created);
  }

  /** Cập nhật thông tin khách hàng thành viên */
  async update(customerId: string, input: unknown, user: AdminUser) {
    this.assertPermission(user);
    const validId = validateUuid(customerId, 'Mã khách hàng');
    const b = asObject(input);

    const current = await this.db.customer.findUnique({
      where: { id: validId },
    });
    if (!current) {
      throw new NotFoundException('Không tìm thấy khách hàng thành viên');
    }

    const phone = b.phone !== undefined ? normalizePhone(b.phone) : current.phone;
    if (phone !== current.phone) {
      const duplicate = await this.db.customer.findUnique({ where: { phone } });
      if (duplicate) {
        throw new ConflictException(`Số điện thoại ${phone} đã thuộc về khách hàng khác`);
      }
    }

    const name =
      typeof b.name === 'string' && b.name.trim()
        ? b.name.trim().slice(0, 100)
        : current.name;
    const city = b.city !== undefined ? normalizeCity(b.city) : current.city;
    const address =
      typeof b.address === 'string'
        ? b.address.trim().slice(0, 250)
        : current.address;
    const status =
      b.status === 'ACTIVE' || b.status === 'LOCKED' ? b.status : current.status;

    let passwordHash: string | undefined;
    if (typeof b.password === 'string' && b.password.trim() !== '') {
      if (b.password.trim().length < 6 || b.password.trim().length > 128) {
        throw new BadRequestException('Mật khẩu mới cần từ 6 đến 128 ký tự');
      }
      passwordHash = hashCustomerPassword(b.password.trim());
    }

    // [QUERY-DB]: Cập nhật thông tin hồ sơ khách hàng thành viên
    const updated = await this.db.customer.update({
      where: { id: validId },
      data: {
        phone,
        name,
        city,
        address,
        status,
        ...(passwordHash ? { passwordHash } : {}),
      },
      select: customerAdminSelect,
    });

    return this.formatCustomer(updated);
  }

  /** Xóa hồ sơ khách hàng (chỉ cho phép xóa khi chưa phát sinh đơn hàng/hóa đơn) */
  async remove(customerId: string, user: AdminUser) {
    this.assertPermission(user);
    const validId = validateUuid(customerId, 'Mã khách hàng');

    const current = await this.db.customer.findUnique({
      where: { id: validId },
      include: {
        _count: {
          select: { sales: true, orders: true },
        },
      },
    });

    if (!current) {
      throw new NotFoundException('Không tìm thấy khách hàng thành viên');
    }

    if (current._count.sales > 0 || current._count.orders > 0) {
      throw new ConflictException(
        'Khách hàng đã có lịch sử đặt món / hóa đơn, vui lòng chuyển sang trạng thái Đã khóa thay vì xóa',
      );
    }

    // [QUERY-DB]: Xóa hồ sơ khách hàng chưa phát sinh giao dịch
    await this.db.customer.delete({ where: { id: validId } });

    return { message: `Đã xóa khách hàng ${current.name}` };
  }

  /** Nhập hàng loạt từ file Excel (.xlsx) theo cơ chế Upsert theo số điện thoại */
  async bulkImport(input: unknown, user: AdminUser) {
    this.assertPermission(user);
    const b = asObject(input);

    if (!Array.isArray(b.customers) || b.customers.length === 0) {
      throw new BadRequestException('Danh sách khách hàng nhập từ Excel đang trống');
    }
    if (b.customers.length > 1000) {
      throw new BadRequestException('Mỗi lần nhập tối đa 1.000 dòng khách hàng');
    }

    // Bước 1: Duyệt toàn bộ dòng từ file Excel để chuẩn hóa SĐT (normalizePhone), Tỉnh/TP (normalizeCity), trạng thái và mật khẩu
    const parsedRows = b.customers.map((raw, idx) => {
      const item = asObject(raw);
      const phone = normalizePhone(item.phone);
      const name =
        typeof item.name === 'string' && item.name.trim()
          ? item.name.trim().slice(0, 100)
          : '';
      if (!name) {
        throw new BadRequestException(`Dòng ${idx + 2}: Thiếu họ tên khách hàng`);
      }
      const city = normalizeCity(item.city);
      const address =
        typeof item.address === 'string' ? item.address.trim().slice(0, 250) : '';
      const statusText = typeof item.status === 'string'
        ? item.status.trim().toLocaleUpperCase('vi')
        : '';
      const status = ['LOCKED', 'ĐÃ KHÓA', 'KHÓA'].includes(statusText)
        ? 'LOCKED'
        : statusText ? 'ACTIVE' : undefined;
      const password = typeof item.password === 'string' ? item.password.trim() : '';
      if (password && (password.length < 6 || password.length > 128)) {
        throw new BadRequestException(`Dòng ${idx + 2}: Mật khẩu cần từ 6 đến 128 ký tự`);
      }

      return { phone, name, city, address, status, password };
    });

    // Khử trùng lặp SĐT ngay trong cùng file Excel (ưu tiên dòng cuối cùng)
    const dedupedMap = new Map<string, (typeof parsedRows)[number]>();
    for (const row of parsedRows) {
      dedupedMap.set(row.phone, row);
    }
    const uniqueRows = [...dedupedMap.values()];

    let createdCount = 0;
    let updatedCount = 0;

    // Bước 2: Mở transaction duyệt từng dòng duy nhất — có SĐT rồi thì cập nhật (update), chưa có thì tạo mới (create)
    // [QUERY-DB]: Upsert hàng loạt khách hàng từ file Excel theo khóa duy nhất phone
    await this.db.$transaction(async (tx) => {
      for (const row of uniqueRows) {
        const existing = await tx.customer.findUnique({
          where: { phone: row.phone },
          select: { id: true },
        });

        // Nếu SĐT đã tồn tại trong DB -> cập nhật họ tên, tỉnh/TP, địa chỉ và trạng thái
        if (existing) {
          await tx.customer.update({
            where: { phone: row.phone },
            data: {
              name: row.name,
              city: row.city,
              address: row.address,
              ...(row.status ? { status: row.status } : {}),
            },
          });
          updatedCount++;
        // Ngược lại -> tạo mới hồ sơ khách hàng kèm mật khẩu đã băm scrypt (hashCustomerPassword)
        } else {
          await tx.customer.create({
            data: {
              phone: row.phone,
              name: row.name,
              city: row.city,
              address: row.address,
              status: row.status ?? 'ACTIVE',
              passwordHash: hashCustomerPassword(row.password),
            },
          });
          createdCount++;
        }
      }
    });

    return {
      totalProcessed: uniqueRows.length,
      createdCount,
      updatedCount,
      message: `Đã nhập ${uniqueRows.length} khách hàng (${createdCount} thêm mới, ${updatedCount} cập nhật)`,
    };
  }
}
