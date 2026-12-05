/**
 * FILE: admin-report.service.ts
 * VAI TRÒ: Tính toán báo cáo quản trị tổng hợp theo năm (doanh thu 12 tháng, quỹ lương 12 tháng, phân bố khách hàng theo Tỉnh/TP và cơ cấu vai trò).
 * LUỒNG NGHIỆP VỤ: Được gọi bởi AdminReportController; dùng ReportSnapshotService để chống trùng lặp request và truy vấn DB qua PrismaService.
 */
import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReportSnapshotService } from '../prisma/report-snapshot.service.js';

// ZERO: hằng số Prisma.Decimal(0) dùng để khởi tạo và cộng dồn số tiền chính xác không bị sai số dấu phẩy động
const ZERO = new Prisma.Decimal(0);

@Injectable()
export class AdminReportService {
  constructor(
    private readonly db: PrismaService,
    private readonly snapshots: ReportSnapshotService,
  ) {}

  // Chuẩn hóa tham số năm (mặc định năm hiện tại) và ủy quyền tính toán qua ReportSnapshotService
  async getSystemReport(yearParam?: string, forceRefresh = false, createdBy?: string | null) {
    const now = new Date();
    const parsedYear = Number(yearParam);
    const year = Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
      ? parsedYear
      : now.getFullYear();

    return this.snapshots.getOrCompute({
      reportType: 'ADMIN_SYSTEM_REPORT',
      filterKey: JSON.stringify({ year }),
      forceRefresh,
      createdBy: createdBy ?? null,
      compute: () => this.compute(year),
    });
  }

  // Truy vấn song song dữ liệu cả năm từ các bảng cốt lõi và tổng hợp chỉ số KPI
  private async compute(year: number) {
    // Bước 1: Xác định mốc đầu năm và cuối năm theo múi giờ Việt Nam (+07:00)
    const from = new Date(`${year}-01-01T00:00:00+07:00`);
    const until = new Date(`${year + 1}-01-01T00:00:00+07:00`);

    // Bước 2: Truy vấn song song 8 nguồn dữ liệu (tài khoản, vai trò, nhân viên, khách hàng, bảng lương, hóa đơn, nhập kho, chế biến)
    // [QUERY-DB]: Chạy đồng thời các truy vấn tổng hợp trên PostgreSQL bằng Promise.all
    const [
      accounts,
      roles,
      employees,
      customers,
      payrollSheets,
      paidSales,
      materialReceiptsCount,
      productionOrdersCount,
    ] = await Promise.all([
      this.db.account.findMany({ include: { role: { select: { id: true, name: true } } } }),
      this.db.role.findMany({ include: { _count: { select: { accounts: true, permissions: true } } }, orderBy: { name: 'asc' } }),
      this.db.employee.findMany({ select: { id: true, code: true, name: true, status: true, accountId: true } }),
      this.db.customer.findMany({
        select: {
          id: true,
          name: true,
          phone: true,
          city: true,
          status: true,
          createdAt: true,
          sales: {
            where: { status: 'COMPLETED', payment: { status: 'PAID', paidAt: { gte: from, lt: until } } },
            select: { id: true, payment: { select: { amount: true } } },
          },
        },
      }),
      this.db.payrollSheet.findMany({
        where: { year },
        include: { lines: true },
        orderBy: { month: 'asc' },
      }),
      this.db.sale.findMany({
        where: { status: 'COMPLETED', payment: { status: 'PAID', paidAt: { gte: from, lt: until } } },
        select: { id: true, payment: { select: { amount: true, paidAt: true } } },
      }),
      this.db.materialReceipt.count({ where: { status: { in: ['POSTED', 'APPROVED', 'RECEIVED'] }, receivedAt: { gte: from, lt: until } } }),
      this.db.productionRun.count({ where: { recordedAt: { gte: from, lt: until } } }),
    ]);

    // Bước 3: Đếm số tài khoản, nhân viên và khách hàng đang hoạt động (ACTIVE) so với bị khóa
    const activeAccounts = accounts.filter(a => a.status === 'ACTIVE').length;
    const lockedAccounts = accounts.filter(a => a.status !== 'ACTIVE').length;
    const activeEmployees = employees.filter(e => e.status === 'ACTIVE').length;
    const activeCustomers = customers.filter(c => c.status === 'ACTIVE').length;

    // Bước 4: Tổng hợp quỹ lương theo 12 tháng từ các PayrollSheet của năm được chọn (cộng dồn từng khoản bằng Decimal)
    const payrollByMonth = Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      const sheet = payrollSheets.find(s => s.month === m);
      let baseSalary = ZERO;
      let allowance = ZERO;
      let salesBonus = ZERO;
      let deduction = ZERO;
      let netSalary = ZERO;
      // Nếu tháng m đã lập bảng lương -> duyệt từng dòng nhân viên để cộng dồn các khoản lương
      if (sheet) {
        for (const line of sheet.lines) {
          baseSalary = baseSalary.plus(line.baseSalary);
          allowance = allowance.plus(line.allowance);
          salesBonus = salesBonus.plus(line.salesBonus);
          deduction = deduction.plus(line.deduction);
          netSalary = netSalary.plus(line.netSalary);
        }
      }
      return {
        month: m,
        label: `T${m}`,
        status: sheet?.status ?? 'NONE',
        code: sheet?.code ?? '',
        employeeCount: sheet?.lines.length ?? 0,
        baseSalary: baseSalary.toFixed(2),
        allowance: allowance.toFixed(2),
        salesBonus: salesBonus.toFixed(2),
        deduction: deduction.toFixed(2),
        netSalary: netSalary.toFixed(2),
      };
    });

    // Tổng thực lĩnh cả năm và số tháng đã chốt bảng lương (FINALIZED)
    const totalPayrollNet = payrollByMonth.reduce((acc, row) => acc.plus(row.netSalary), ZERO);
    const finalizedPayrollCount = payrollSheets.filter(s => s.status === 'FINALIZED').length;

    // Bước 5: Gom doanh thu và số đơn đã thanh toán vào 12 ô tháng (quy đổi paidAt sang múi giờ VN +07:00)
    const revenueByMonth = Array.from({ length: 12 }, (_, idx) => ({
      month: idx + 1,
      label: `T${idx + 1}`,
      orders: 0,
      revenue: ZERO,
    }));
    let totalRevenue = ZERO;
    for (const s of paidSales) {
      const amt = s.payment?.amount ?? ZERO;
      totalRevenue = totalRevenue.plus(amt);
      if (s.payment?.paidAt) {
        const vnDate = new Date(s.payment.paidAt.getTime() + 7 * 60 * 60 * 1000);
        const mIdx = vnDate.getUTCMonth();
        if (mIdx >= 0 && mIdx < 12) {
          revenueByMonth[mIdx].orders += 1;
          revenueByMonth[mIdx].revenue = revenueByMonth[mIdx].revenue.plus(amt);
        }
      }
    }

    // Bước 6: Tổng hợp chi tiêu từng khách hàng thành viên & gom nhóm theo Tỉnh/TP (cityMap)
    const cityMap = new Map<string, { city: string; customers: number; orders: number; spent: Prisma.Decimal }>();
    const customerRows = customers.map(c => {
      const orders = c.sales.length;
      const spent = c.sales.reduce((acc, s) => acc.plus(s.payment?.amount ?? ZERO), ZERO);
      const cityKey = c.city.trim() || 'Chưa cập nhật';
      const cityEntry = cityMap.get(cityKey) || { city: cityKey, customers: 0, orders: 0, spent: ZERO };
      cityEntry.customers += 1;
      cityEntry.orders += orders;
      cityEntry.spent = cityEntry.spent.plus(spent);
      cityMap.set(cityKey, cityEntry);
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        city: cityKey,
        status: c.status,
        createdAt: c.createdAt.toISOString(),
        orders,
        spent: spent.toFixed(2),
      };
    }).sort((a, b) => Number(b.spent) - Number(a.spent) || b.orders - a.orders);

    // Chuyển Map tỉnh/thành thành mảng và sắp xếp giảm dần theo tổng chi tiêu
    const customersByCity = [...cityMap.values()]
      .map(c => ({ city: c.city, customers: c.customers, orders: c.orders, spent: c.spent.toFixed(2) }))
      .sort((a, b) => Number(b.spent) - Number(a.spent) || b.customers - a.customers);

    // Bước 7: Thống kê cơ cấu vai trò (mỗi vai trò có bao nhiêu tài khoản và bao nhiêu quyền)
    const roleBreakdown = roles.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description ?? '',
      accountCount: r._count.accounts,
      permissionCount: r._count.permissions,
    }));

    return {
      year,
      summary: {
        totalAccounts: accounts.length,
        activeAccounts,
        lockedAccounts,
        totalEmployees: employees.length,
        activeEmployees,
        totalRoles: roles.length,
        totalCustomers: customers.length,
        activeCustomers,
        totalOrders: paidSales.length,
        totalRevenue: totalRevenue.toFixed(2),
        totalPayrollNet: totalPayrollNet.toFixed(2),
        finalizedPayrollCount,
        materialReceiptsCount,
        productionOrdersCount,
      },
      revenueByMonth: revenueByMonth.map(r => ({
        month: r.month,
        label: r.label,
        orders: r.orders,
        revenue: r.revenue.toFixed(2),
      })),
      payrollByMonth,
      customersByCity,
      topCustomers: customerRows,
      roleBreakdown,
    };
  }
}
