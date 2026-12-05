/**
 * FILE: payroll.service.ts
 * VAI TRÒ: Xử lý nghiệp vụ tính lương nhân viên theo tháng (lập bảng lương nháp, tự động tính thưởng 2% doanh số, chỉnh sửa chi tiết và chốt bảng lương).
 * LUỒNG NGHIỆP VỤ: Được gọi bởi PayrollController; truy vấn bảng employee, sale/payment và ghi vào payrollSheet, payrollLine.
 */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminUser } from './admin-auth.service.js';
import { payrollPermission } from './admin-workspace-access.js';

// ALLOWED_PAYROLL_PERMISSIONS: danh sách mã quyền được phép thao tác phân hệ bảng lương (* = toàn quyền, payrollPermission từ admin-workspace-access.ts)
const ALLOWED_PAYROLL_PERMISSIONS = [
  '*',
  payrollPermission,
];

// Kiểm tra payload đầu vào là object phẳng hợp lệ
function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('Dữ liệu bảng lương không hợp lệ');
  }
  return value as Record<string, unknown>;
}

// Kiểm tra chuỗi định dạng UUID hợp lệ cho khóa chính/khóa ngoại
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

// Chuyển giá trị đầu vào sang số không âm (dùng fallback nếu để trống)
function toNonNegativeNumber(value: unknown, label: string, fallback = 0): number {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new BadRequestException(`${label} phải là số không âm`);
  }
  return num;
}

// Công thức tính lương thực lĩnh: (Lương cơ bản * Ngày công / 26) + Phụ cấp + Thưởng doanh số - Khấu trừ (không âm)
function computeNetSalary(
  workDays: number,
  baseSalary: number,
  allowance: number,
  salesBonus: number,
  deduction: number,
): number {
  const raw = (baseSalary * Number(workDays)) / 26 + allowance + salesBonus - deduction;
  return Math.max(0, Math.round(raw));
}

// Xác định khoảng thời gian [từ đầu tháng, đến đầu tháng sau) theo múi giờ Việt Nam (+07:00)
function resolveVnMonthRange(year: number, month: number): { from: Date; until: Date } {
  const startStr = `${year}-${String(month).padStart(2, '0')}-01T00:00:00+07:00`;
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const endStr = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+07:00`;
  return {
    from: new Date(startStr),
    until: new Date(endStr),
  };
}

const payrollSheetInclude = {
  createdBy: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
  lines: {
    include: {
      employee: {
        select: {
          id: true,
          code: true,
          name: true,
          phone: true,
          email: true,
        },
      },
    },
    orderBy: {
      employee: {
        code: 'asc' as const,
      },
    },
  },
} as const;

@Injectable()
export class PayrollService {
  constructor(private readonly db: PrismaService) {}

  /** Kiểm tra quyền truy cập phân hệ bảng lương */
  assertPermission(user: AdminUser) {
    const hasAccess = user.permissions.some((code) =>
      ALLOWED_PAYROLL_PERMISSIONS.includes(code),
    );
    if (!hasAccess) {
      throw new ForbiddenException('Tài khoản không có quyền quản lý bảng lương');
    }
  }

  /** Chuẩn hóa dữ liệu bảng lương trả về frontend kèm tổng thực lĩnh */
  private formatSheet(sheet: {
    id: string;
    code: string;
    month: number;
    year: number;
    status: string;
    note: string;
    createdAt: Date;
    finalizedAt: Date | null;
    createdById: string;
    createdBy: { id: string; code: string; name: string };
    lines: Array<{
      id: string;
      sheetId: string;
      employeeId: string;
      workDays: unknown;
      baseSalary: unknown;
      allowance: unknown;
      salesBonus: unknown;
      deduction: unknown;
      netSalary: unknown;
      note: string;
      employee: {
        id: string;
        code: string;
        name: string;
        phone: string | null;
        email: string | null;
      };
    }>;
  }) {
    const lines = sheet.lines.map((line) => ({
      id: line.id,
      sheetId: line.sheetId,
      employeeId: line.employeeId,
      workDays: Number(line.workDays),
      baseSalary: Number(line.baseSalary),
      allowance: Number(line.allowance),
      salesBonus: Number(line.salesBonus),
      deduction: Number(line.deduction),
      netSalary: Number(line.netSalary),
      note: line.note,
      employee: line.employee,
    }));

    const totalNetSalary = lines.reduce((sum, line) => sum + line.netSalary, 0);

    return {
      id: sheet.id,
      code: sheet.code,
      month: sheet.month,
      year: sheet.year,
      status: sheet.status,
      note: sheet.note,
      createdAt: sheet.createdAt,
      finalizedAt: sheet.finalizedAt,
      createdById: sheet.createdById,
      createdBy: sheet.createdBy,
      lines,
      totalNetSalary,
    };
  }

  /** Ghi đúng người lập bảng lương theo tài khoản đang đăng nhập. */
  private async resolveCreatorEmployeeId(accountId: string): Promise<string> {
    // [QUERY-DB]: Tìm hồ sơ nhân viên liên kết với tài khoản lập bảng lương.
    const linked = await this.db.employee.findUnique({
      where: { accountId },
      select: { id: true },
    });
    if (!linked) {
      throw new BadRequestException(
        'Cần liên kết tài khoản với hồ sơ người sử dụng để ghi nhận người lập bảng lương',
      );
    }
    return linked.id;
  }

  /** Danh sách tất cả bảng lương theo năm giảm dần, tháng giảm dần */
  async list(user: AdminUser) {
    this.assertPermission(user);

    // [QUERY-DB]: Truy vấn danh sách kỳ lương kèm người lập và chi tiết lương từng nhân viên
    const sheets = await this.db.payrollSheet.findMany({
      include: payrollSheetInclude,
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });

    return sheets.map((sheet) => this.formatSheet(sheet));
  }

  /** Khởi tạo hoặc làm mới bảng lương nháp (DRAFT) cho toàn bộ nhân viên đang hoạt động */
  async generate(input: unknown, user: AdminUser) {
    this.assertPermission(user);
    const b = asObject(input);

    const month = Number(b.month);
    const year = Number(b.year);
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      throw new BadRequestException('Tháng lương phải từ 1 đến 12');
    }
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new BadRequestException('Năm lương phải từ 2000 đến 2100');
    }

    const baseSalaryDefault = toNonNegativeNumber(
      b.baseSalaryDefault,
      'Lương cơ bản mặc định',
      7_000_000,
    );
    const note = typeof b.note === 'string' ? b.note.trim().slice(0, 500) : '';
    const code = `BL-${year}-${String(month).padStart(2, '0')}`;

    // [QUERY-DB]: Kiểm tra bảng lương kỳ tháng/năm đã tồn tại hay đã chốt chưa
    const existing = await this.db.payrollSheet.findUnique({
      where: { year_month: { year, month } },
      include: { lines: true },
    });

    if (existing && existing.status === 'FINALIZED') {
      throw new ConflictException(
        `Bảng lương ${existing.code} đã chốt, không thể tạo lại hoặc ghi đè`,
      );
    }

    // [QUERY-DB]: Lấy danh sách nhân viên đang hoạt động cho kỳ lương.
    const activeEmployees = await this.db.employee.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { code: 'asc' },
    });

    if (activeEmployees.length === 0) {
      throw new BadRequestException('Không có nhân viên đang hoạt động để tính lương');
    }

    const creatorId = existing?.createdById ?? await this.resolveCreatorEmployeeId(user.id);
    const { from, until } = resolveVnMonthRange(year, month);

    // [QUERY-DB]: Tổng hợp doanh thu đơn bán đã thanh toán trong kỳ theo nhân viên lập đơn để tính thưởng 2%
    const paidSales = await this.db.sale.findMany({
      where: {
        payment: {
          status: 'PAID',
          paidAt: { gte: from, lt: until },
        },
      },
      select: {
        createdById: true,
        payment: {
          select: {
            amount: true,
          },
        },
      },
    });

    // Bước 1: Tính tổng doanh thu các hóa đơn PAID trong tháng theo từng nhân viên (createdById) để tính thưởng 2%
    const revenueByEmployee = new Map<string, number>();
    for (const sale of paidSales) {
      const amount = Number(sale.payment?.amount ?? 0);
      if (amount > 0) {
        const prev = revenueByEmployee.get(sale.createdById) ?? 0;
        revenueByEmployee.set(sale.createdById, prev + amount);
      }
    }

    // Bước 2: Lập Map các dòng lương cũ (nếu đang làm mới bảng lương DRAFT) để giữ lại ngày công/lương cơ bản/phụ cấp/khấu trừ đã nhập
    const existingLineByEmp = new Map(
      (existing?.lines ?? []).map((line) => [line.employeeId, line]),
    );

    // Bước 3: Duyệt từng nhân viên đang hoạt động, tính thưởng 2% doanh số và gọi computeNetSalary (hàm nội bộ đầu file)
    const preparedLines = activeEmployees.map((emp) => {
      const prevLine = existingLineByEmp.get(emp.id);
      const workDays = prevLine ? Number(prevLine.workDays) : 26;
      const baseSalary = prevLine ? Number(prevLine.baseSalary) : baseSalaryDefault;
      const allowance = prevLine ? Number(prevLine.allowance) : 500_000;
      const deduction = prevLine ? Number(prevLine.deduction) : 0;
      const empRevenue = revenueByEmployee.get(emp.id) ?? 0;
      const salesBonus = Math.round(empRevenue * 0.02);
      const netSalary = computeNetSalary(
        workDays,
        baseSalary,
        allowance,
        salesBonus,
        deduction,
      );

      return {
        employeeId: emp.id,
        workDays,
        baseSalary,
        allowance,
        salesBonus,
        deduction,
        netSalary,
        note: prevLine?.note ?? '',
      };
    });

    // Bước 4: Lưu bảng lương và các dòng chi tiết trong 1 transaction (nếu đã có bản DRAFT thì khóa lạc quan và ghi đè dòng mới)
    // [QUERY-DB]: Ghi nhận bảng lương nháp và danh sách dòng lương nhân viên trong một giao dịch
    const saved = await this.db.$transaction(async (tx) => {
      // Nhánh cập nhật lại bảng lương DRAFT đã tồn tại
      if (existing) {
        const locked = await tx.payrollSheet.updateMany({
          where: { id: existing.id, status: 'DRAFT' },
          data: { code, ...(note ? { note } : {}) },
        });
        if (locked.count === 0) {
          throw new ConflictException('Kỳ lương vừa thay đổi. Vui lòng tải lại danh sách.');
        }
        await tx.payrollLine.deleteMany({ where: { sheetId: existing.id } });
        return tx.payrollSheet.update({
          where: { id: existing.id },
          data: {
            lines: {
              create: preparedLines,
            },
          },
          include: payrollSheetInclude,
        });
      }

      // Nhánh tạo mới hoàn toàn bảng lương kỳ tháng/năm
      return tx.payrollSheet.create({
        data: {
          code,
          month,
          year,
          status: 'DRAFT',
          note,
          createdById: creatorId,
          lines: {
            create: preparedLines,
          },
        },
        include: payrollSheetInclude,
      });
    });

    return this.formatSheet(saved);
  }

  /** Cập nhật ghi chú và chỉnh sửa dòng lương khi bảng lương đang ở trạng thái DRAFT */
  async update(sheetId: string, input: unknown, user: AdminUser, finalize = false) {
    this.assertPermission(user);
    const validSheetId = validateUuid(sheetId, 'Mã bảng lương');
    const b = asObject(input);

    // [QUERY-DB]: Kiểm tra trạng thái bảng lương trước khi cập nhật chi tiết dòng lương
    const sheet = await this.db.payrollSheet.findUnique({
      where: { id: validSheetId },
      include: { lines: true },
    });

    if (!sheet) {
      throw new NotFoundException('Không tìm thấy bảng lương');
    }
    if (sheet.status !== 'DRAFT') {
      throw new ConflictException('Bảng lương đã chốt, không thể chỉnh sửa');
    }
    if (finalize && sheet.lines.length === 0) {
      throw new BadRequestException('Bảng lương chưa có dòng nhân viên nào để chốt');
    }

    const note =
      typeof b.note === 'string' ? b.note.trim().slice(0, 500) : undefined;
    const rawLines = Array.isArray(b.lines) ? b.lines : [];

    // Bước 1: Tạo tập tra cứu các dòng lương hiện có theo lineId và employeeId để xác thực đầu vào
    const existingLineIds = new Set(sheet.lines.map((l) => l.id));
    const existingByEmployee = new Map(
      sheet.lines.map((l) => [l.employeeId, l.id]),
    );

    // Bước 2: Duyệt từng dòng gửi lên, kiểm tra hợp lệ các khoản tiền/ngày công và tính lại thực lĩnh (computeNetSalary)
    const updates = rawLines.map((item) => {
      const row = asObject(item);
      let targetLineId: string | undefined;

      // Tìm đúng dòng lương cần sửa theo ID dòng hoặc theo mã nhân viên
      if (typeof row.id === 'string' && existingLineIds.has(row.id)) {
        targetLineId = row.id;
      } else if (
        typeof row.employeeId === 'string' &&
        existingByEmployee.has(row.employeeId)
      ) {
        targetLineId = existingByEmployee.get(row.employeeId);
      }

      if (!targetLineId) {
        throw new BadRequestException('Dòng lương nhân viên không thuộc bảng lương này');
      }

      const workDays = Math.round(toNonNegativeNumber(row.workDays, 'Ngày công', 26) * 10) / 10;
      if (workDays > 31) {
        throw new BadRequestException('Ngày công trong tháng không vượt quá 31 ngày');
      }
      const baseSalary = toNonNegativeNumber(row.baseSalary, 'Lương cơ bản', 0);
      const allowance = toNonNegativeNumber(row.allowance, 'Phụ cấp', 0);
      const salesBonus = toNonNegativeNumber(row.salesBonus, 'Thưởng doanh số', 0);
      const deduction = toNonNegativeNumber(row.deduction, 'Khấu trừ', 0);
      const lineNote =
        typeof row.note === 'string' ? row.note.trim().slice(0, 300) : '';
      const netSalary = computeNetSalary(
        workDays,
        baseSalary,
        allowance,
        salesBonus,
        deduction,
      );

      return {
        id: targetLineId,
        workDays,
        baseSalary,
        allowance,
        salesBonus,
        deduction,
        netSalary,
        note: lineNote,
      };
    });

    // [QUERY-DB]: Kiểm tra lại trạng thái và khóa kỳ lương trước khi sửa dòng hoặc chốt.
    const updated = await this.db.$transaction(async (tx) => {
      const locked = await tx.payrollSheet.updateMany({
        where: { id: validSheetId, status: 'DRAFT' },
        data: {
          note,
          status: finalize ? 'FINALIZED' : 'DRAFT',
          ...(finalize ? { finalizedAt: new Date() } : {}),
        },
      });
      if (locked.count === 0) {
        throw new ConflictException('Kỳ lương vừa thay đổi. Vui lòng tải lại danh sách.');
      }
      for (const line of updates) {
        const changed = await tx.payrollLine.updateMany({
          where: { id: line.id, sheetId: validSheetId },
          data: {
            workDays: line.workDays,
            baseSalary: line.baseSalary,
            allowance: line.allowance,
            salesBonus: line.salesBonus,
            deduction: line.deduction,
            netSalary: line.netSalary,
            note: line.note,
          },
        });
        if (changed.count === 0) {
          throw new ConflictException('Danh sách nhân viên vừa thay đổi. Vui lòng tải lại kỳ lương.');
        }
      }

      return tx.payrollSheet.findUniqueOrThrow({
        where: { id: validSheetId },
        include: payrollSheetInclude,
      });
    });

    return this.formatSheet(updated);
  }

  /** Chốt bảng lương chính thức (FINALIZED) để hạch toán vào Tổng chi hệ thống */
  async finalize(sheetId: string, user: AdminUser, input?: unknown) {
    return this.update(sheetId, input ?? {}, user, true);
  }

  /** Xóa bảng lương nháp (DRAFT) */
  async remove(sheetId: string, user: AdminUser) {
    this.assertPermission(user);
    const validSheetId = validateUuid(sheetId, 'Mã bảng lương');

    const sheet = await this.db.payrollSheet.findUnique({
      where: { id: validSheetId },
    });

    if (!sheet) {
      throw new NotFoundException('Không tìm thấy bảng lương');
    }
    if (sheet.status !== 'DRAFT') {
      throw new ConflictException('Không thể xóa bảng lương đã chốt');
    }

    // [QUERY-DB]: Xóa bảng lương nháp (các dòng PayrollLine tự động xóa theo onDelete: Cascade)
    const removed = await this.db.payrollSheet.deleteMany({
      where: { id: validSheetId, status: 'DRAFT' },
    });
    if (removed.count === 0) {
      throw new ConflictException('Kỳ lương vừa thay đổi. Vui lòng tải lại danh sách.');
    }

    return { message: `Đã xóa bảng lương nháp ${sheet.code}` };
  }
}
