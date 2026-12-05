/**
 * FILE: sales-report.service.ts
 * VAI TRÒ: Tính toán Báo cáo Giám đốc 4 tab theo thời gian thực: (1) Tổng Thu - Tổng Chi - Lợi Nhuận, (2) Ma trận Sản phẩm, (3) Ma trận Nhân viên, (4) Ma trận Khách hàng & Tỉnh/TP.
 * LUỒNG NGHIỆP VỤ: Được gọi bởi SalesController (GET /api/restaurant/reports/sales); dùng ReportSnapshotService để gộp request trùng và truy vấn trực tiếp từ Payment, MaterialReceipt, ProductReceipt, PayrollSheet.
 */
import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReportSnapshotService } from '../prisma/report-snapshot.service.js';

/**
 * 4 chế độ xem kỳ của Tab 1 (Tổng Thu - Tổng Chi - Lợi Nhuận)
 * - dateRange    : Từ ngày A tới ngày B
 * - month        : Các ngày hoặc các tuần trong Tháng M năm Y
 * - quarter      : 4 Quý (Q1, Q2, Q3, Q4) của Năm Y
 * - recent3Years : 3 năm gần nhất (Y-2, Y-1, Y) (hoặc chia theo Quý)
 */
export type OverviewPeriodMode = 'dateRange' | 'month' | 'quarter' | 'recent3Years';

/**
 * Cách chia cột thời gian cho các bảng ma trận (Sản phẩm / Nhân viên / Khách hàng):
 * - quarter       : 4 cột Quý Q1, Q2, Q3, Q4 trong Năm Y
 * - month         : 12 cột Tháng T1..T12 trong Năm Y
 * - quarterMonths : 3 cột Tháng trong một Quý cụ thể (vd Quý 1 -> T1, T2, T3)
 */
export type MatrixGranularity = 'quarter' | 'month' | 'quarterMonths' | 'year';

export interface SalesReportQuery {
  /** Chế độ kỳ cho Tab 1: 'dateRange' | 'month' | 'quarter' | 'recent3Years' (hỗ trợ cả 'year' / 'custom' cũ) */
  overviewMode?: string;
  mode?: string;
  /** Năm được chọn (dùng chung hoặc riêng từng tab) */
  year?: string;
  month?: string;
  quarter?: string;
  overviewQuarter?: string;
  /** Tùy chọn chia nhỏ trong Tháng: 'week' (4-5 tuần) hoặc 'day' (từng ngày) */
  monthSplit?: string;
  /** Tùy chọn hiển thị 3 năm gần nhất: 'year' (3 cột năm) hoặc 'quarter' */
  recentSplit?: string;
  /** Từ ngày A -> Đến ngày B (YYYY-MM-DD) */
  start?: string;
  end?: string;
  /** Năm & độ chia cột cho ma trận Sản phẩm / Nhân viên / Khách hàng */
  matrixYear?: string;
  matrixGranularity?: string;
  matrixQuarter?: string;
  matrixQuarterCount?: string;
  /** Lọc phương thức thanh toán (tùy chọn: '' | 'CASH' | 'TRANSFER') */
  method?: string;
  /** Bắt buộc tính lại báo cáo mới thay vì lấy snapshot ('1' | 'true') */
  refresh?: string;
}

export interface TimeBucketDef {
  key: string;
  label: string;
  fullLabel: string;
  startYmd: string;
  endYmd: string;
  from: Date;
  until: Date;
}

export interface OverviewBucketRow {
  key: string;
  label: string;
  fullLabel: string;
  orders: number;
  revenue: string;
  materialExpense: string;
  productExpense: string;
  payrollExpense: string;
  expense: string;
  profit: string;
}

export interface MatrixColumnDef {
  key: string;
  label: string;
  fullLabel: string;
}

export interface ProductMatrixRow {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  quantity: string;
  periods: Record<string, string>;
  total: string;
}

export interface EmployeeMatrixRow {
  id: string;
  code: string;
  name: string;
  orders: number;
  periods: Record<string, string>;
  total: string;
}

export interface CustomerMatrixRow {
  id: string;
  isGuest: boolean;
  name: string;
  phone: string;
  city: string;
  orders: number;
  periods: Record<string, string>;
  total: string;
}

// Các hằng số thời gian & toán học dùng toàn file: VN_OFFSET_MS (+7 giờ VN), DAY_MS (1 ngày = 86.400.000 ms), ZERO (Decimal 0)
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ZERO = new Prisma.Decimal(0);

/** Ghép chuỗi YYYY-MM-DD chuẩn từ năm, tháng (1..12), ngày (1..31). */
function ymd(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Trả về số ngày của tháng dương lịch (month: 1..12). */
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Lấy ngày hiện tại theo múi giờ Việt Nam (YYYY-MM-DD). */
function todayVN(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

/** Đổi một Date bất kỳ sang chuỗi YYYY-MM-DD theo giờ Việt Nam (+07:00). */
function toVnYmd(date: Date): string {
  return new Date(date.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** Kiểm tra chuỗi YYYY-MM-DD hợp lệ và đổi sang mốc 00:00:00+07:00. */
function parseVnDay(value: string): Date {
  const date = new Date(`${value}T00:00:00+07:00`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value || '') ||
    !Number.isFinite(date.getTime()) ||
    toVnYmd(date) !== value
  ) {
    throw new BadRequestException('Ngày báo cáo không hợp lệ (định dạng YYYY-MM-DD)');
  }
  return date;
}

/** Format hiển thị DD/MM/YYYY ngắn gọn từ chuỗi YYYY-MM-DD. */
function fmtShortVnDate(value: string): string {
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}

/** Tạo một định nghĩa cột thời gian hoàn chỉnh từ ngày đầu đến ngày cuối. */
function makeBucket(key: string, label: string, fullLabel: string, startYmd: string, endYmd: string): TimeBucketDef {
  const from = parseVnDay(startYmd);
  const until = new Date(parseVnDay(endYmd).getTime() + DAY_MS);
  return { key, label, fullLabel, startYmd, endYmd, from, until };
}

/** Kiểm tra 1 mốc thời gian (Date) có nằm trong bucket [from, until) không. */
function findBucketKey(buckets: TimeBucketDef[], date: Date | null | undefined): string | null {
  if (!date) return null;
  const ms = date.getTime();
  for (const b of buckets) {
    if (ms >= b.from.getTime() && ms < b.until.getTime()) {
      return b.key;
    }
  }
  return null;
}

/**
 * Service thống kê điều hành dành cho Giám đốc (4 phân hệ báo cáo):
 *   1. Tổng Thu - Tổng Chi - Lợi Nhuận (Overview)
 *   2. Doanh thu Sản phẩm theo Quý / Tháng (Products Matrix)
 *   3. Doanh thu theo Nhân viên & Thời gian (Employees Matrix)
 *   4. Doanh thu theo Khách hàng thành viên & Tỉnh/TP (Customers Matrix)
 */
@Injectable()
export class SalesReportService {
  constructor(
    private readonly db: PrismaService,
    private readonly snapshots: ReportSnapshotService,
  ) {}

  /**
   * Bước 1: Xây dựng các mốc thời gian (buckets) cho Tab 1 (Thu - Chi - Lợi Nhuận).
   * Đảm bảo số cột luôn gọn gàng, hiển thị vừa 100% khung hình không có thanh cuộn ngang.
   */
  private buildOverviewBuckets(query: SalesReportQuery): {
    mode: OverviewPeriodMode;
    heading: string;
    startYmd: string;
    endYmd: string;
    from: Date;
    until: Date;
    buckets: TimeBucketDef[];
  } {
    const today = todayVN();
    const defaultYear = Number(today.slice(0, 4));
    const defaultMonth = Number(today.slice(5, 7));

    const raw = (query.overviewMode || query.mode || 'quarter').trim();
    let mode: OverviewPeriodMode = 'quarter';
    if (raw === 'dateRange' || raw === 'custom') mode = 'dateRange';
    else if (raw === 'month') mode = 'month';
    else if (raw === 'recent3Years' || raw === 'year') mode = 'recent3Years';
    else mode = 'quarter';

    // Chế độ 1: Khoảng ngày từ A tới B
    if (mode === 'dateRange') {
      const startYmd = query.start || `${today.slice(0, 7)}-01`;
      const endYmd = query.end || today;
      const from = parseVnDay(startYmd);
      const until = new Date(parseVnDay(endYmd).getTime() + DAY_MS);
      const totalDays = Math.round((until.getTime() - from.getTime()) / DAY_MS);

      if (totalDays < 1 || totalDays > 1096) {
        throw new BadRequestException('Khoảng ngày báo cáo phải từ 1 đến 1096 ngày');
      }

      const buckets: TimeBucketDef[] = [];
      if (totalDays <= 14) {
        // <= 14 ngày: chia từng ngày để nhìn chi tiết mà vẫn vừa 1 màn hình
        for (let i = 0; i < totalDays; i++) {
          const dStr = toVnYmd(new Date(from.getTime() + i * DAY_MS));
          buckets.push(
            makeBucket(
              dStr,
              `${dStr.slice(8, 10)}/${dStr.slice(5, 7)}`,
              `Ngày ${fmtShortVnDate(dStr)}`,
              dStr,
              dStr,
            ),
          );
        }
      } else if (totalDays <= 92) {
        // 15..92 ngày: gom theo từng tuần (7 ngày/cột, tối đa ~13 cột)
        let cursor = from.getTime();
        let weekIdx = 1;
        while (cursor < until.getTime()) {
          const wStart = toVnYmd(new Date(cursor));
          const nextMs = Math.min(until.getTime() - DAY_MS, cursor + 6 * DAY_MS);
          const wEnd = toVnYmd(new Date(nextMs));
          buckets.push(
            makeBucket(
              `W${weekIdx}-${wStart}`,
              `Tuần ${weekIdx}`,
              `Tuần ${weekIdx} (${wStart.slice(8, 10)}/${wStart.slice(5, 7)} – ${wEnd.slice(8, 10)}/${wEnd.slice(5, 7)})`,
              wStart,
              wEnd,
            ),
          );
          cursor = nextMs + DAY_MS;
          weekIdx += 1;
        }
      } else {
        // > 92 ngày: gom theo từng tháng (YYYY-MM)
        let y = Number(startYmd.slice(0, 4));
        let m = Number(startYmd.slice(5, 7));
        const endY = Number(endYmd.slice(0, 4));
        const endM = Number(endYmd.slice(5, 7));
        while (y < endY || (y === endY && m <= endM)) {
          const mStart = y === Number(startYmd.slice(0, 4)) && m === Number(startYmd.slice(5, 7))
            ? startYmd
            : ymd(y, m, 1);
          const mEnd = y === endY && m === endM ? endYmd : ymd(y, m, daysInMonth(y, m));
          const key = `${y}-${String(m).padStart(2, '0')}`;
          buckets.push(
            makeBucket(key, `T${m}/${String(y).slice(2)}`, `Tháng ${m}/${y}`, mStart, mEnd),
          );
          m += 1;
          if (m > 12) {
            m = 1;
            y += 1;
          }
        }
      }

      return {
        mode,
        heading: `Từ ${fmtShortVnDate(startYmd)} đến ${fmtShortVnDate(endYmd)}`,
        startYmd,
        endYmd,
        from,
        until,
        buckets,
      };
    }

    // Chế độ 2: Trong một Tháng M của Năm Y (chia theo Tuần hoặc theo Ngày)
    if (mode === 'month') {
      const year = Number(query.year) || defaultYear;
      const month = Number(query.month) || defaultMonth;
      if (year < 2000 || year > 2100 || month < 1 || month > 12) {
        throw new BadRequestException('Tháng hoặc năm báo cáo không hợp lệ');
      }
      const lastDay = daysInMonth(year, month);
      const startYmd = ymd(year, month, 1);
      const endYmd = ymd(year, month, lastDay);
      const split = query.monthSplit === 'day' ? 'day' : 'week';
      const buckets: TimeBucketDef[] = [];

      if (split === 'day') {
        for (let d = 1; d <= lastDay; d++) {
          const dStr = ymd(year, month, d);
          buckets.push(
            makeBucket(
              dStr,
              `${String(d).padStart(2, '0')}/${String(month).padStart(2, '0')}`,
              `Ngày ${fmtShortVnDate(dStr)}`,
              dStr,
              dStr,
            ),
          );
        }
      } else {
        // Mặc định chia thành 4-5 tuần trong tháng để bảng & biểu đồ cực gọn
        const ranges: [number, number][] = [
          [1, 7],
          [8, 14],
          [15, 21],
          [22, Math.min(28, lastDay)],
        ];
        if (lastDay > 28) {
          ranges.push([29, lastDay]);
        }
        ranges.forEach(([d1, d2], idx) => {
          const s = ymd(year, month, d1);
          const e = ymd(year, month, d2);
          buckets.push(
            makeBucket(
              `W${idx + 1}`,
              `Tuần ${idx + 1} (${d1}–${d2})`,
              `Tuần ${idx + 1}: ${fmtShortVnDate(s)} – ${fmtShortVnDate(e)}`,
              s,
              e,
            ),
          );
        });
      }

      return {
        mode,
        heading: `Tháng ${month}/${year}`,
        startYmd,
        endYmd,
        from: parseVnDay(startYmd),
        until: new Date(parseVnDay(endYmd).getTime() + DAY_MS),
        buckets,
      };
    }

    // Chế độ 3: 4 Quý (Q1, Q2, Q3, Q4) của Năm Y
    if (mode === 'quarter') {
      const year = Number(query.year) || defaultYear;
      if (year < 2000 || year > 2100) {
        throw new BadRequestException('Năm báo cáo không hợp lệ');
      }
      const quarter = Number(query.overviewQuarter || 0);
      if (!Number.isInteger(quarter) || quarter < 0 || quarter > 4) {
        throw new BadRequestException('Quý báo cáo không hợp lệ');
      }
      if (quarter) {
        const plan = this.buildMatrixBuckets({
          matrixYear: String(year),
          matrixQuarter: String(quarter),
          matrixGranularity: 'quarterMonths',
        });
        return {
          mode,
          heading: `Quý ${quarter}/${year}`,
          startYmd: toVnYmd(plan.from),
          endYmd: toVnYmd(new Date(plan.until.getTime() - DAY_MS)),
          from: plan.from,
          until: plan.until,
          buckets: plan.buckets,
        };
      }
      const buckets: TimeBucketDef[] = [1, 2, 3, 4].map((q) => {
        const mStart = (q - 1) * 3 + 1;
        const mEnd = mStart + 2;
        const s = ymd(year, mStart, 1);
        const e = ymd(year, mEnd, daysInMonth(year, mEnd));
        return makeBucket(`Q${q}`, `Quý ${q}`, `Quý ${q}/${year} (T${mStart}–T${mEnd})`, s, e);
      });
      const startYmd = ymd(year, 1, 1);
      const endYmd = ymd(year, 12, 31);
      return {
        mode,
        heading: `4 Quý năm ${year}`,
        startYmd,
        endYmd,
        from: parseVnDay(startYmd),
        until: new Date(parseVnDay(endYmd).getTime() + DAY_MS),
        buckets,
      };
    }

    // Chế độ 4: So sánh 3 năm gần nhất (Y-2, Y-1, Y)
    const endYear = Number(query.year) || defaultYear;
    if (endYear < 2002 || endYear > 2100) {
      throw new BadRequestException('Năm báo cáo không hợp lệ');
    }
    const years = [endYear - 2, endYear - 1, endYear];
    const buckets: TimeBucketDef[] = [];

    if (query.recentSplit === 'quarter') {
      for (const y of years) {
        for (let q = 1; q <= 4; q++) {
          const mStart = (q - 1) * 3 + 1;
          const mEnd = mStart + 2;
          buckets.push(
            makeBucket(
              `${y}-Q${q}`,
              `Q${q}/${String(y).slice(2)}`,
              `Quý ${q}/${y}`,
              ymd(y, mStart, 1),
              ymd(y, mEnd, daysInMonth(y, mEnd)),
            ),
          );
        }
      }
    } else {
      for (const y of years) {
        buckets.push(makeBucket(String(y), `Năm ${y}`, `Năm ${y}`, ymd(y, 1, 1), ymd(y, 12, 31)));
      }
    }

    const startYmd = ymd(years[0], 1, 1);
    const endYmd = ymd(years[2], 12, 31);
    return {
      mode: 'recent3Years',
      heading: `3 năm gần nhất (${years[0]} – ${years[2]})`,
      startYmd,
      endYmd,
      from: parseVnDay(startYmd),
      until: new Date(parseVnDay(endYmd).getTime() + DAY_MS),
      buckets,
    };
  }

  /**
   * Bước 2: Xây dựng cấu trúc cột thời gian cho các bảng Ma trận (Tab 2, Tab 3, Tab 4):
   * - 'quarter'       -> 4 cột Q1, Q2, Q3, Q4 của Năm matrixYear
   * - 'month'         -> 12 cột T1..T12 của Năm matrixYear
   * - 'quarterMonths' -> 3 cột Tháng của 1 Quý cụ thể trong Năm matrixYear
   */
  private buildMatrixBuckets(query: SalesReportQuery): {
    year: number;
    granularity: MatrixGranularity;
    quarter: number;
    heading: string;
    from: Date;
    until: Date;
    buckets: TimeBucketDef[];
  } {
    const today = todayVN();
    const defaultYear = Number(today.slice(0, 4));
    const defaultQuarter = Math.ceil(Number(today.slice(5, 7)) / 3);

    const year = Number(query.matrixYear || query.year) || defaultYear;
    if (year < 2000 || year > 2100) {
      throw new BadRequestException('Năm thống kê ma trận không hợp lệ');
    }

    const rawGran = (query.matrixGranularity || 'quarter').trim();
    const granularity: MatrixGranularity =
      rawGran === 'month' || rawGran === 'quarterMonths' || rawGran === 'year' ? rawGran : 'quarter';
    const quarter = Math.min(4, Math.max(1, Number(query.matrixQuarter || query.quarter) || defaultQuarter));

    if (granularity === 'year') {
      const buckets = [defaultYear - 2, defaultYear - 1, defaultYear].map(value =>
        makeBucket(String(value), String(value), `Năm ${value}`, ymd(value, 1, 1), ymd(value, 12, 31)),
      );
      return {
        year: defaultYear,
        granularity,
        quarter,
        heading: '3 năm gần nhất',
        from: parseVnDay(ymd(defaultYear - 2, 1, 1)),
        until: parseVnDay(ymd(defaultYear + 1, 1, 1)),
        buckets,
      };
    }

    if (granularity === 'month') {
      const buckets = Array.from({ length: 12 }, (_, idx) => {
        const m = idx + 1;
        return makeBucket(
          `T${m}`,
          `T${m}`,
          `Tháng ${m}/${year}`,
          ymd(year, m, 1),
          ymd(year, m, daysInMonth(year, m)),
        );
      });
      return {
        year,
        granularity,
        quarter,
        heading: `12 Tháng năm ${year}`,
        from: parseVnDay(ymd(year, 1, 1)),
        until: new Date(parseVnDay(ymd(year, 12, 31)).getTime() + DAY_MS),
        buckets,
      };
    }

    if (granularity === 'quarterMonths') {
      const startMonth = (quarter - 1) * 3 + 1;
      const buckets = [0, 1, 2].map((offset) => {
        const m = startMonth + offset;
        return makeBucket(
          `T${m}`,
          `Tháng ${m}`,
          `Tháng ${m}/${year} (Quý ${quarter})`,
          ymd(year, m, 1),
          ymd(year, m, daysInMonth(year, m)),
        );
      });
      const endMonth = startMonth + 2;
      return {
        year,
        granularity,
        quarter,
        heading: `Các tháng Quý ${quarter}/${year}`,
        from: parseVnDay(ymd(year, startMonth, 1)),
        until: new Date(parseVnDay(ymd(year, endMonth, daysInMonth(year, endMonth))).getTime() + DAY_MS),
        buckets,
      };
    }

    const quarterCount = Number(query.matrixQuarterCount ?? 4);
    if (!Number.isInteger(quarterCount) || quarterCount < 1 || quarterCount > 4) {
      throw new BadRequestException('Số quý báo cáo phải từ 1 đến 4');
    }
    const endMonth = quarterCount * 3;
    const buckets = Array.from({ length: quarterCount }, (_, index) => {
      const q = index + 1;
      const mStart = (q - 1) * 3 + 1;
      const mEnd = mStart + 2;
      return makeBucket(
        `Q${q}`,
        `Q${q}`,
        `Quý ${q}/${year} (T${mStart}–T${mEnd})`,
        ymd(year, mStart, 1),
        ymd(year, mEnd, daysInMonth(year, mEnd)),
      );
    });
    return {
      year,
      granularity: 'quarter',
      quarter,
      heading: quarterCount === 4 ? `4 Quý năm ${year}` : `Tháng 1–${endMonth}/${year}`,
      from: parseVnDay(ymd(year, 1, 1)),
      until: new Date(parseVnDay(ymd(year, endMonth, daysInMonth(year, endMonth))).getTime() + DAY_MS),
      buckets,
    };
  }

  /**
   * Bước 3: Tổng hợp Tab 1 — Tổng Thu · Tổng Chi · Lợi Nhuận theo công thức chuẩn:
   * - Tổng thu (revenue) = tổng Payment.amount (status = 'PAID', Sale.status = 'COMPLETED')
   * - Tổng chi (expense) = Chi nhập NVL đã duyệt hoặc ghi sổ
   *                      + Chi nhập Thành phẩm mua ngoài (status === 'POSTED')
   *                      + Chi lương nhân viên (PayrollSheet.status === 'FINALIZED')
   * - Lợi nhuận (profit) = revenue - expense
   */
  private async computeOverviewSection(
    overviewPlan: ReturnType<SalesReportService['buildOverviewBuckets']>,
    method: string,
  ) {
    const { from, until, buckets } = overviewPlan;
    const minYear = Number(overviewPlan.startYmd.slice(0, 4));
    const maxYear = Number(overviewPlan.endYmd.slice(0, 4));

    // [QUERY-DB]: Truy vấn tất cả khoản Thanh toán hợp lệ (Payment.status = 'PAID', Sale.status = 'COMPLETED') trong kỳ Tổng quan để tính Tổng Thu
    const paidSales = await this.db.sale.findMany({
      where: {
        status: 'COMPLETED',
        payment: {
          status: 'PAID',
          paidAt: { gte: from, lt: until },
          ...(method ? { method } : {}),
        },
      },
      select: {
        id: true,
        payment: {
          select: {
            amount: true,
            method: true,
            paidAt: true,
          },
        },
      },
    });

    // [QUERY-DB]: Lấy các dòng phiếu nhập nguyên vật liệu đã duyệt hoặc ghi sổ trong kỳ.
    const materialReceiptLines = await this.db.materialReceiptLine.findMany({
      where: {
        receipt: {
          status: { in: ['POSTED', 'APPROVED', 'RECEIVED'] },
          receivedAt: { gte: from, lt: until },
        },
      },
      select: {
        quantity: true,
        unitPrice: true,
        receipt: { select: { receivedAt: true } },
      },
    });

    // [QUERY-DB]: Truy vấn các dòng Phiếu nhập Thành phẩm mua trực tiếp đã ghi sổ (ProductReceipt.status === 'POSTED') trong kỳ để tính Chi phí nhập hàng hóa
    const productReceiptLines = await this.db.productReceiptLine.findMany({
      where: {
        receipt: {
          status: 'POSTED',
          OR: [
            { postedAt: { gte: from, lt: until } },
            { postedAt: null, receivedAt: { gte: from, lt: until } },
          ],
        },
      },
      select: {
        quantity: true,
        unitPrice: true,
        receipt: { select: { postedAt: true, receivedAt: true } },
      },
    });

    // [QUERY-DB]: Truy vấn Bảng lương đã chốt (PayrollSheet.status === 'FINALIZED') thuộc khoảng năm báo cáo để cộng Chi phí lương thực lĩnh (PayrollLine.netSalary)
    const finalizedPayrolls = await this.db.payrollSheet.findMany({
      where: {
        status: 'FINALIZED',
        OR: [
          { finalizedAt: { gte: from, lt: until } },
          { finalizedAt: null, year: { gte: minYear, lte: maxYear } },
        ],
      },
      select: {
        year: true,
        month: true,
        finalizedAt: true,
        lines: {
          select: { netSalary: true },
        },
      },
    });

    // Khởi tạo bộ tích lũy cho từng cột thời gian (bucket)
    const accMap = new Map<
      string,
      {
        def: TimeBucketDef;
        orders: number;
        revenue: Prisma.Decimal;
        materialExpense: Prisma.Decimal;
        productExpense: Prisma.Decimal;
        payrollExpense: Prisma.Decimal;
      }
    >();
    for (const b of buckets) {
      accMap.set(b.key, {
        def: b,
        orders: 0,
        revenue: ZERO,
        materialExpense: ZERO,
        productExpense: ZERO,
        payrollExpense: ZERO,
      });
    }

    let cashTotal = ZERO;
    let transferTotal = ZERO;

    // 3.1. Cộng dồn Tổng Thu theo thời điểm thanh toán (paidAt)
    for (const sale of paidSales) {
      if (!sale.payment?.paidAt) continue;
      const amount = sale.payment.amount;
      if (sale.payment.method === 'CASH') cashTotal = cashTotal.plus(amount);
      if (sale.payment.method === 'TRANSFER') transferTotal = transferTotal.plus(amount);

      const key = findBucketKey(buckets, sale.payment.paidAt);
      if (key) {
        const slot = accMap.get(key)!;
        slot.orders += 1;
        slot.revenue = slot.revenue.plus(amount);
      }
    }

    // 3.2. Cộng dồn Chi nhập Nguyên vật liệu = quantity * unitPrice
    for (const line of materialReceiptLines) {
      const lineCost = line.quantity.mul(line.unitPrice);
      const key = findBucketKey(buckets, line.receipt.receivedAt);
      if (key) {
        const slot = accMap.get(key)!;
        slot.materialExpense = slot.materialExpense.plus(lineCost);
      }
    }

    // 3.3. Cộng dồn Chi nhập Thành phẩm = quantity * unitPrice
    for (const line of productReceiptLines) {
      const lineCost = line.quantity.mul(line.unitPrice);
      const effectiveDate = line.receipt.postedAt ?? line.receipt.receivedAt;
      const key = findBucketKey(buckets, effectiveDate);
      if (key) {
        const slot = accMap.get(key)!;
        slot.productExpense = slot.productExpense.plus(lineCost);
      }
    }

    // Ghi nhận chi lương đúng kỳ lương (năm, tháng) để lương tháng nào tính vào tháng/quý đó.
    for (const sheet of finalizedPayrolls) {
      const sheetNetSalary = sheet.lines.reduce((sum, l) => sum.plus(l.netSalary), ZERO);
      if (sheetNetSalary.lte(0)) continue;

      const effectiveDate = parseVnDay(
        ymd(sheet.year, sheet.month, daysInMonth(sheet.year, sheet.month)),
      );
      const key = findBucketKey(buckets, effectiveDate);

      if (key) {
        const slot = accMap.get(key)!;
        slot.payrollExpense = slot.payrollExpense.plus(sheetNetSalary);
      }
    }

    // 3.5. Kết xuất danh sách dòng & tính dòng Tổng cộng
    let totalOrders = 0;
    let totalRevenue = ZERO;
    let totalMaterialExpense = ZERO;
    let totalProductExpense = ZERO;
    let totalPayrollExpense = ZERO;

    const rows: OverviewBucketRow[] = buckets.map((b) => {
      const slot = accMap.get(b.key)!;
      const expense = slot.materialExpense.plus(slot.productExpense).plus(slot.payrollExpense);
      const profit = slot.revenue.minus(expense);

      totalOrders += slot.orders;
      totalRevenue = totalRevenue.plus(slot.revenue);
      totalMaterialExpense = totalMaterialExpense.plus(slot.materialExpense);
      totalProductExpense = totalProductExpense.plus(slot.productExpense);
      totalPayrollExpense = totalPayrollExpense.plus(slot.payrollExpense);

      return {
        key: b.key,
        label: b.label,
        fullLabel: b.fullLabel,
        orders: slot.orders,
        revenue: slot.revenue.toFixed(2),
        materialExpense: slot.materialExpense.toFixed(2),
        productExpense: slot.productExpense.toFixed(2),
        payrollExpense: slot.payrollExpense.toFixed(2),
        expense: expense.toFixed(2),
        profit: profit.toFixed(2),
      };
    });

    const totalExpense = totalMaterialExpense.plus(totalProductExpense).plus(totalPayrollExpense);
    const totalProfit = totalRevenue.minus(totalExpense);

    return {
      mode: overviewPlan.mode,
      heading: overviewPlan.heading,
      start: overviewPlan.startYmd,
      end: overviewPlan.endYmd,
      totals: {
        orders: totalOrders,
        revenue: totalRevenue.toFixed(2),
        materialExpense: totalMaterialExpense.toFixed(2),
        productExpense: totalProductExpense.toFixed(2),
        payrollExpense: totalPayrollExpense.toFixed(2),
        expense: totalExpense.toFixed(2),
        profit: totalProfit.toFixed(2),
        cash: cashTotal.toFixed(2),
        transfer: transferTotal.toFixed(2),
      },
      rows,
    };
  }

  /**
   * Bước 4: Tổng hợp các bảng Ma trận cho Tab 2 (Sản phẩm), Tab 3 (Nhân viên), Tab 4 (Khách hàng).
   * Tận dụng chung các đơn bán đã thanh toán trong phạm vi Năm / Quý ma trận để đảm bảo số liệu khớp 100%.
   */
  private async computeMatrixSections(
    matrixPlan: ReturnType<SalesReportService['buildMatrixBuckets']>,
    method: string,
  ) {
    const { from, until, buckets } = matrixPlan;
    const columns: MatrixColumnDef[] = buckets.map((b) => ({
      key: b.key,
      label: b.label,
      fullLabel: b.fullLabel,
    }));

    // Tạo map khởi tạo = 0 cho mọi cột kỳ (ví dụ { Q1: 0, Q2: 0, Q3: 0, Q4: 0 })
    const emptyDecimalPeriods = (): Record<string, Prisma.Decimal> => {
      const rec: Record<string, Prisma.Decimal> = {};
      for (const c of columns) rec[c.key] = ZERO;
      return rec;
    };

    const serializePeriods = (rec: Record<string, Prisma.Decimal>): Record<string, string> => {
      const out: Record<string, string> = {};
      for (const c of columns) out[c.key] = (rec[c.key] || ZERO).toFixed(2);
      return out;
    };

    // [QUERY-DB]: Truy vấn danh mục Sản phẩm, Nhân viên và Khách hàng để hiển thị đầy đủ mã/tên/tỉnh thành trên báo cáo Giám đốc
    const [allEmployees, allCustomers, matrixSales] = await Promise.all([
      this.db.employee.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true, code: true, name: true },
        orderBy: { code: 'asc' },
      }),
      this.db.customer.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true, name: true, phone: true, city: true },
        orderBy: { name: 'asc' },
      }),
      // [QUERY-DB]: Truy vấn toàn bộ Đơn bán hoàn tất (Sale.status = 'COMPLETED', Payment.status = 'PAID') kèm chi tiết món, nhân viên và khách hàng trong kỳ ma trận
      this.db.sale.findMany({
        where: {
          status: 'COMPLETED',
          payment: {
            status: 'PAID',
            paidAt: { gte: from, lt: until },
            ...(method ? { method } : {}),
          },
        },
        include: {
          payment: true,
          createdBy: { select: { id: true, code: true, name: true } },
          customer: { select: { id: true, name: true, phone: true, city: true } },
          customerOrders: {
            where: { status: 'APPROVED', customerId: { not: null } },
            distinct: ['customerId'],
            take: 2,
            select: { customer: { select: { id: true, name: true, phone: true, city: true } } },
          },
          lines: {
            orderBy: { id: 'asc' },
            include: {
              product: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  unit: { select: { symbol: true } },
                  category: { select: { name: true } },
                },
              },
            },
          },
        },
        orderBy: { payment: { paidAt: 'desc' } },
      }),
    ]);

    // Bộ tích lũy Tab 2: Sản phẩm
    const productMap = new Map<
      string,
      {
        id: string;
        code: string;
        name: string;
        category: string;
        unit: string;
        quantity: Prisma.Decimal;
        periods: Record<string, Prisma.Decimal>;
        total: Prisma.Decimal;
      }
    >();

    // Bộ tích lũy Tab 3: Nhân viên (khởi tạo sẵn các nhân viên đang hoạt động để dễ so sánh NV1, NV2...)
    const employeeMap = new Map<
      string,
      {
        id: string;
        code: string;
        name: string;
        orders: number;
        periods: Record<string, Prisma.Decimal>;
        total: Prisma.Decimal;
      }
    >();
    for (const emp of allEmployees) {
      employeeMap.set(emp.id, {
        id: emp.id,
        code: emp.code,
        name: emp.name,
        orders: 0,
        periods: emptyDecimalPeriods(),
        total: ZERO,
      });
    }

    // Bộ tích lũy Tab 4: Khách hàng thành viên + dòng Khách lẻ vãng lai
    const customerMap = new Map<
      string,
      {
        id: string;
        isGuest: boolean;
        name: string;
        phone: string;
        city: string;
        orders: number;
        periods: Record<string, Prisma.Decimal>;
        total: Prisma.Decimal;
      }
    >();
    for (const cust of allCustomers) {
      customerMap.set(cust.id, {
        id: cust.id,
        isGuest: false,
        name: cust.name,
        phone: cust.phone,
        city: cust.city || 'Chưa cập nhật',
        orders: 0,
        periods: emptyDecimalPeriods(),
        total: ZERO,
      });
    }

    const guestRow = {
      id: '__GUEST__',
      isGuest: true,
      name: 'Khách lẻ vãng lai',
      phone: '—',
      city: 'Tại quầy / Vãng lai',
      orders: 0,
      periods: emptyDecimalPeriods(),
      total: ZERO,
    };

    // Tổng cột kỳ cho từng ma trận
    const productColumnTotals = emptyDecimalPeriods();
    let productGrandTotal = ZERO;

    const saleColumnTotals = emptyDecimalPeriods();
    let saleGrandTotal = ZERO;

    // Duyệt từng hóa đơn đã thanh toán để phân bổ vào đúng cột Quý/Tháng
    for (const sale of matrixSales) {
      const paidAt = sale.payment?.paidAt;
      if (!paidAt) continue;
      const bucketKey = findBucketKey(buckets, paidAt);
      if (!bucketKey) continue;

      const paidAmount = sale.payment!.amount;
      saleColumnTotals[bucketKey] = saleColumnTotals[bucketKey].plus(paidAmount);
      saleGrandTotal = saleGrandTotal.plus(paidAmount);

      // Cộng doanh thu cho Nhân viên phụ trách đơn (Sale.createdBy)
      const empEntry = employeeMap.get(sale.createdBy.id) || {
        id: sale.createdBy.id,
        code: sale.createdBy.code,
        name: sale.createdBy.name,
        orders: 0,
        periods: emptyDecimalPeriods(),
        total: ZERO,
      };
      empEntry.orders += 1;
      empEntry.periods[bucketKey] = empEntry.periods[bucketKey].plus(paidAmount);
      empEntry.total = empEntry.total.plus(paidAmount);
      employeeMap.set(empEntry.id, empEntry);

      // Đơn cũ từ QR được ghép vào bàn có thể chỉ lưu thành viên trên phiếu đã duyệt.
      const detectedMember = sale.customerOrders.length === 1 ? sale.customerOrders[0].customer : null;
      const member = sale.customer ?? detectedMember;
      if (member) {
        const custEntry = customerMap.get(member.id) || {
          id: member.id,
          isGuest: false,
          name: member.name,
          phone: member.phone,
          city: member.city || 'Chưa cập nhật',
          orders: 0,
          periods: emptyDecimalPeriods(),
          total: ZERO,
        };
        custEntry.orders += 1;
        custEntry.periods[bucketKey] = custEntry.periods[bucketKey].plus(paidAmount);
        custEntry.total = custEntry.total.plus(paidAmount);
        customerMap.set(custEntry.id, custEntry);
      } else {
        guestRow.orders += 1;
        guestRow.periods[bucketKey] = guestRow.periods[bucketKey].plus(paidAmount);
        guestRow.total = guestRow.total.plus(paidAmount);
      }

      // Cộng doanh thu từng Món ăn trong hóa đơn
      // Nếu hóa đơn có chiết khấu (discountAmount > 0), phân bổ doanh thu thực thu theo tỷ lệ thành tiền từng món
      // để tổng doanh thu các món khớp chính xác với thực thu hóa đơn.
      const positiveLines = sale.lines.filter((l) => l.quantity.gt(0));
      const rawLinesTotal = positiveLines.reduce(
        (sum, l) => sum.plus(l.quantity.mul(l.unitPrice)),
        ZERO,
      );

      let grossSoFar = ZERO;
      let allocatedSoFar = ZERO;
      for (const line of positiveLines) {
        const grossLine = line.quantity.mul(line.unitPrice);
        grossSoFar = grossSoFar.plus(grossLine);
        const allocated = rawLinesTotal.gt(0)
          ? grossSoFar.mul(paidAmount).div(rawLinesTotal).toDecimalPlaces(2)
          : ZERO;
        const netLineRevenue = allocated.minus(allocatedSoFar);
        allocatedSoFar = allocated;

        const prodEntry = productMap.get(line.productId) || {
          id: line.productId,
          code: line.product.code,
          name: line.productName || line.product.name,
          category: line.product.category.name,
          unit: line.product.unit.symbol,
          quantity: ZERO,
          periods: emptyDecimalPeriods(),
          total: ZERO,
        };
        prodEntry.quantity = prodEntry.quantity.plus(line.quantity);
        prodEntry.periods[bucketKey] = prodEntry.periods[bucketKey].plus(netLineRevenue);
        prodEntry.total = prodEntry.total.plus(netLineRevenue);
        productMap.set(prodEntry.id, prodEntry);

        productColumnTotals[bucketKey] = productColumnTotals[bucketKey].plus(netLineRevenue);
        productGrandTotal = productGrandTotal.plus(netLineRevenue);
      }
    }

    // Sắp xếp giảm dần theo Tổng cộng doanh thu
    const productRows: ProductMatrixRow[] = [...productMap.values()]
      .sort((a, b) => b.total.cmp(a.total) || a.name.localeCompare(b.name, 'vi'))
      .map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        category: p.category,
        unit: p.unit,
        quantity: p.quantity.toFixed(3).replace(/\.?0+$/, ''),
        periods: serializePeriods(p.periods),
        total: p.total.toFixed(2),
      }));

    // Nhân viên: giữ các nhân viên có đơn bán hoặc các nhân viên bán hàng đang hoạt động (ưu tiên người có doanh thu lên đầu)
    const employeeRows: EmployeeMatrixRow[] = [...employeeMap.values()]
      .filter((e) => e.orders > 0 || employeeMap.size <= 12)
      .sort((a, b) => b.total.cmp(a.total) || a.code.localeCompare(b.code, 'vi'))
      .map((e) => ({
        id: e.id,
        code: e.code,
        name: e.name,
        orders: e.orders,
        periods: serializePeriods(e.periods),
        total: e.total.toFixed(2),
      }));

    // Khách hàng: khách thành viên sắp theo doanh thu giảm dần, kèm dòng Khách lẻ vãng lai (nếu có phát sinh) ở cuối
    const memberRows: CustomerMatrixRow[] = [...customerMap.values()]
      .sort((a, b) => b.total.cmp(a.total) || a.name.localeCompare(b.name, 'vi'))
      .map((c) => ({
        id: c.id,
        isGuest: false,
        name: c.name,
        phone: c.phone,
        city: c.city,
        orders: c.orders,
        periods: serializePeriods(c.periods),
        total: c.total.toFixed(2),
      }));

    const customerRows: CustomerMatrixRow[] =
      guestRow.orders > 0
        ? [
            ...memberRows,
            {
              id: guestRow.id,
              isGuest: true,
              name: guestRow.name,
              phone: guestRow.phone,
              city: guestRow.city,
              orders: guestRow.orders,
              periods: serializePeriods(guestRow.periods),
              total: guestRow.total.toFixed(2),
            },
          ]
        : memberRows;

    // Gom tỷ trọng theo Tỉnh / Thành phố của khách hàng thành viên để vẽ biểu đồ vùng miền
    const cityMap = new Map<string, { city: string; customers: number; orders: number; revenue: Prisma.Decimal }>();
    for (const c of customerMap.values()) {
      const cityKey = (c.city || 'Chưa cập nhật').trim() || 'Chưa cập nhật';
      const slot = cityMap.get(cityKey) || { city: cityKey, customers: 0, orders: 0, revenue: ZERO };
      slot.customers += 1;
      slot.orders += c.orders;
      slot.revenue = slot.revenue.plus(c.total);
      cityMap.set(cityKey, slot);
    }
    const byCity = [...cityMap.values()]
      .sort((a, b) => b.revenue.cmp(a.revenue))
      .map((item) => ({
        city: item.city,
        customers: item.customers,
        orders: item.orders,
        revenue: item.revenue.toFixed(2),
      }));

    return {
      year: matrixPlan.year,
      granularity: matrixPlan.granularity,
      quarter: matrixPlan.quarter,
      heading: matrixPlan.heading,
      columns,
      productsMatrix: {
        rows: productRows,
        columnTotals: serializePeriods(productColumnTotals),
        grandTotal: productGrandTotal.toFixed(2),
      },
      employeesMatrix: {
        rows: employeeRows,
        totalOrders: matrixSales.length,
        columnTotals: serializePeriods(saleColumnTotals),
        grandTotal: saleGrandTotal.toFixed(2),
      },
      customersMatrix: {
        rows: customerRows,
        byCity,
        totalOrders: matrixSales.length,
        memberRevenue: saleGrandTotal.minus(guestRow.total).toFixed(2),
        guestRevenue: guestRow.total.toFixed(2),
        columnTotals: serializePeriods(saleColumnTotals),
        grandTotal: saleGrandTotal.toFixed(2),
      },
    };
  }

  /**
   * API chính `GET /api/restaurant/reports/sales`:
   * Trả về trọn bộ dữ liệu cho cả 4 Tab Báo cáo Giám đốc để giao diện chuyển tab & lọc Top 5/10/Tất cả tức thì.
   */
  async getSalesReport(query: SalesReportQuery, createdBy?: string | null) {
    const method = (query.method || '').trim().toUpperCase();
    if (method && !['CASH', 'TRANSFER'].includes(method)) {
      throw new BadRequestException('Phương thức thanh toán không hợp lệ');
    }

    // Bước 1: Xây dựng danh sách cột thời gian cho Tab 1 (buildOverviewBuckets) và cho 3 bảng Ma trận (buildMatrixBuckets)
    const overviewPlan = this.buildOverviewBuckets(query);
    const matrixPlan = this.buildMatrixBuckets(query);
    const forceRefresh = query.refresh === '1' || query.refresh === 'true';

    // Bước 2: Tạo khóa định danh bộ lọc (filterKey) và ủy quyền cho ReportSnapshotService.getOrCompute (chống trùng request song song)
    const filterKey = JSON.stringify({
      method,
      oMode: overviewPlan.mode,
      oStart: overviewPlan.startYmd,
      oEnd: overviewPlan.endYmd,
      oBuckets: overviewPlan.buckets.map(b => b.key),
      mYear: matrixPlan.year,
      mQuarter: matrixPlan.quarter,
      mGran: matrixPlan.granularity,
      mBuckets: matrixPlan.buckets.map(b => b.key),
    });

    return this.snapshots.getOrCompute({
      reportType: 'SALES_REPORT',
      filterKey,
      forceRefresh,
      createdBy: createdBy ?? null,
      compute: async () => {
        // Chạy song song 2 khối tính toán chính: Tab 1 (Thu-Chi-Lãi) và Tab 2-3-4 (Ma trận Sản phẩm/Nhân viên/Khách hàng)
        const [overview, matrices] = await Promise.all([
          this.computeOverviewSection(overviewPlan, method),
          this.computeMatrixSections(matrixPlan, method),
        ]);

        return {
          generatedAt: new Date().toISOString(),
          method,
          overview,
          matrix: matrices,
        };
      },
    });
  }
}
