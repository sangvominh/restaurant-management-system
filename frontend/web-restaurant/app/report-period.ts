/**
 * FILE: report-period.ts
 * VAI TRÒ: Định nghĩa kiểu dữ liệu và các hàm xử lý kỳ báo cáo, định dạng số tiền rút gọn, tính tổng ma trận cho phân hệ Báo cáo Giám đốc.
 * LUỒNG NGHIỆP VỤ: Tách logic thuần khỏi UI; được dùng bởi `sales-report.tsx`, `report-charts.tsx`, `report-table.tsx` và `report-print.tsx`.
 */

import { todayVN } from './sales-dates';

/**
 * Các kiểu dữ liệu & hàm tiện ích thuần (pure functions) cho Phân hệ Thống kê & Báo cáo Giám đốc.
 * Tách độc lập khỏi giao diện React để sinh viên dễ đọc, dễ bảo vệ và dễ viết lại từng phần.
 */

/** 4 Tab báo cáo điều hành dành cho Giám đốc */
export type DirectorReportTab = 'overview' | 'products' | 'employees' | 'customers';

/** Chế độ chọn kỳ thời gian của Tab 1 (Tổng Thu · Tổng Chi · Lợi Nhuận) */
export type OverviewPeriodMode = 'dateRange' | 'month' | 'quarter' | 'recent3Years';

/** Độ chia cột thời gian cho các bảng Ma trận (Tab 2, Tab 3, Tab 4) */
export type MatrixGranularity = 'quarter' | 'month' | 'quarterMonths' | 'year';

/** Bộ lọc Top-N tức thì trên RAM ở Tab Sản phẩm */
export type TopSliceOption = 'top5' | 'top10' | 'all';

/** Trạng thái bộ lọc gửi lên API `GET /api/restaurant/reports/sales` */
export interface DirectorReportFilter {
  /** Tab 1: Chế độ kỳ Tổng quan */
  overviewMode: OverviewPeriodMode;
  year: number;
  overviewQuarter: number;
  month: number; // 1..12
  monthSplit: 'week' | 'day';
  recentSplit: 'year' | 'quarter';
  start: string; // YYYY-MM-DD
  end: string;   // YYYY-MM-DD

  /** Tab 2, 3, 4: Bộ chọn Năm & Quý/Tháng cho các bảng ma trận */
  matrixYear: number;
  matrixGranularity: MatrixGranularity;
  matrixQuarter: number; // 1..4 (dùng khi matrixGranularity === 'quarterMonths')
  matrixQuarterCount: number; // Số quý tính từ đầu năm

  /** Bộ lọc phương thức thanh toán chung */
  method: '' | 'CASH' | 'TRANSFER';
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

export interface CityContributionRow {
  city: string;
  customers: number;
  orders: number;
  revenue: string;
}

/** Cấu trúc JSON trả về từ `SalesReportService.getSalesReport` */
export interface ReportSnapshotMeta {
  fromSnapshot: boolean;
  generatedAt: string;
  createdBy: string | null;
  cooldownSeconds: number;
  nextRefreshAt: string;
}

export interface DirectorSalesReportResponse {
  generatedAt: string;
  method: string;
  _snapshot?: ReportSnapshotMeta;
  overview: {
    mode: OverviewPeriodMode;
    heading: string;
    start: string;
    end: string;
    totals: {
      orders: number;
      revenue: string;
      materialExpense: string;
      productExpense: string;
      payrollExpense: string;
      expense: string;
      profit: string;
      cash: string;
      transfer: string;
    };
    rows: OverviewBucketRow[];
  };
  matrix: {
    year: number;
    granularity: MatrixGranularity;
    quarter: number;
    heading: string;
    columns: MatrixColumnDef[];
    productsMatrix: {
      rows: ProductMatrixRow[];
      columnTotals: Record<string, string>;
      grandTotal: string;
    };
    employeesMatrix: {
      rows: EmployeeMatrixRow[];
      totalOrders: number;
      columnTotals: Record<string, string>;
      grandTotal: string;
    };
    customersMatrix: {
      rows: CustomerMatrixRow[];
      byCity: CityContributionRow[];
      totalOrders: number;
      memberRevenue: string;
      guestRevenue: string;
      columnTotals: Record<string, string>;
      grandTotal: string;
    };
  };
}

/** Tạo bộ lọc mặc định ban đầu theo ngày giờ Việt Nam hiện tại. */
export function createDefaultDirectorFilter(): DirectorReportFilter {
  // Lấy ngày hôm nay theo múi giờ Việt Nam từ todayVN() (sales-dates.ts) rồi suy ra năm, tháng và quý hiện tại
  const today = todayVN();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const quarter = Math.ceil(month / 3);

  return {
    overviewMode: 'quarter',
    year,
    overviewQuarter: 0,
    month,
    monthSplit: 'week',
    recentSplit: 'year',
    start: `${today.slice(0, 7)}-01`,
    end: today,
    matrixYear: year,
    matrixGranularity: 'quarter',
    matrixQuarter: quarter,
    matrixQuarterCount: 4,
    method: '',
  };
}

/** Danh sách 6 năm gần nhất cho thẻ `<select>` chọn Năm. */
export function getYearOptions(): number[] {
  // Dùng todayVN() từ sales-dates.ts để lấy năm hiện tại và sinh mảng 6 năm lùi dần
  const currentYear = Number(todayVN().slice(0, 4));
  return Array.from({ length: 6 }, (_, idx) => currentYear - idx);
}

/** Đóng gói bộ lọc thành chuỗi query URL gửi lên Backend. */
export function buildDirectorReportQuery(filter: DirectorReportFilter): string {
  // Chuyển từng tiêu chí lọc (kỳ Tổng quan, độ chia Ma trận, phương thức thanh toán) sang URLSearchParams gửi lên GET /reports/sales
  const params = new URLSearchParams();
  params.set('overviewMode', filter.overviewMode);
  if (filter.overviewMode !== 'recent3Years') params.set('year', String(filter.year));
  params.set('overviewQuarter', String(filter.overviewQuarter));
  params.set('month', String(filter.month));
  params.set('monthSplit', filter.monthSplit);
  params.set('recentSplit', filter.recentSplit);
  params.set('start', filter.start);
  params.set('end', filter.end);

  params.set('matrixYear', String(filter.matrixYear));
  params.set('matrixGranularity', filter.matrixGranularity);
  params.set('matrixQuarter', String(filter.matrixQuarter));
  // Chỉ gửi matrixQuarterCount khi lọc nhanh 1/2/3 quý đầu năm (khác mặc định 4 quý)
  if (filter.matrixGranularity === 'quarter' && filter.matrixQuarterCount !== 4) {
    params.set('matrixQuarterCount', String(filter.matrixQuarterCount));
  }

  if (filter.method) {
    params.set('method', filter.method);
  }
  return params.toString();
}

/** Rút gọn số tiền lớn (k / tr / tỷ) để bảng 12 tháng và trục Y biểu đồ luôn vừa 1 màn hình không cuộn ngang. */
export function formatShortMoney(value: string | number): string {
  // Tách dấu âm và trị tuyệt đối để phân tầng đơn vị: >= 1 tỷ -> "tỷ", >= 1 triệu -> "tr", >= 1 nghìn -> "k"
  const num = Number(value) || 0;
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);

  if (abs === 0) return '0';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')} tỷ`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')} tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000).toLocaleString('vi-VN')}k`;
  }
  return `${sign}${Math.round(abs).toLocaleString('vi-VN')}`;
}

/** Định dạng tiền tệ gọn cho ô bảng ma trận: khi có >= 6 cột thời gian (12 tháng) dùng dạng rút gọn có tooltip đầy đủ. */
export function formatMatrixCellMoney(value: string | number, compactMode: boolean): string {
  const num = Number(value) || 0;
  if (num === 0) return '—';
  if (compactMode) {
    return formatShortMoney(num);
  }
  return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
}

/** Định dạng ngày YYYY-MM-DD sang DD/MM/YYYY. */
export function formatVnDateYmd(ymdStr: string): string {
  if (!ymdStr || !ymdStr.includes('-')) return ymdStr;
  return ymdStr.split('-').reverse().join('/');
}

/** Xóa tiền tố "[BBQ mẫu]" (nếu dữ liệu seed có gắn nhãn mẫu) để biểu đồ & báo cáo sạch đẹp. */
export function cleanLabel(text: string): string {
  return (text || '').replace(/^\[BBQ mẫu\]\s*/i, '');
}

/** Tính tổng các cột kỳ của một tập dòng ma trận đang hiển thị (phục vụ dòng Tổng cộng động trên giao diện/Excel/In). */
export function sumMatrixRows(
  rows: Array<{ periods: Record<string, string>; total: string }>,
  columns: MatrixColumnDef[],
): { columnTotals: Record<string, number>; grandTotal: number } {
  // Bước 1: Khởi tạo tổng bằng 0 cho từng cột kỳ trong danh sách columns
  const columnTotals: Record<string, number> = {};
  for (const col of columns) {
    columnTotals[col.key] = 0;
  }
  let grandTotal = 0;

  // Bước 2: Cộng dồn giá trị từng ô theo cột và tổng toàn bảng (grandTotal)
  for (const row of rows) {
    for (const col of columns) {
      columnTotals[col.key] += Number(row.periods[col.key] || 0);
    }
    grandTotal += Number(row.total || 0);
  }

  return { columnTotals, grandTotal };
}
