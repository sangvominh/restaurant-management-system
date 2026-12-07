'use client';
/**
 * FILE: sales-report.tsx
 * VAI TRÒ: Màn hình Báo cáo Quản trị Giám đốc gồm 4 tab (Thu–Chi–Lợi nhuận, Sản phẩm, Nhân viên, Khách thành viên), kèm biểu đồ, bảng số liệu, Xuất Excel và In A4.
 * LUỒNG NGHIỆP VỤ: Gọi API `GET reports/sales` (hỗ trợ snapshot & nút làm mới có cooldown); kết hợp `report-period.ts`, `report-charts.tsx`, `report-table.tsx`, `report-print.tsx` và `excel-utils.ts`.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Clock, FileSpreadsheet, Printer, RefreshCw } from 'lucide-react';
import { api, money } from './sales-api';
import { dateVN } from './sales-dates';
import DateInputVN from './date-input-vn';
import { normalizeVi } from './lookup-picker-modal';
import { CustomersContributionChart, EmployeesBarChart, OverviewProfitChart, ProductsRankedChart } from './report-charts';
import {
  buildDirectorReportQuery,
  cleanLabel,
  createDefaultDirectorFilter,
  formatShortMoney,
  getYearOptions,
  sumMatrixRows,
  type DirectorReportFilter,
  type DirectorReportTab,
  type DirectorSalesReportResponse,
  type TopSliceOption,
} from './report-period';
import { exportRowsToXlsx } from './excel-utils';
import { Pagination, usePagination } from './list-pagination';
import { openDirectorReportPrintWindow } from './report-print';
import ReportTable, { type ReportRow, type ReportTableData } from './report-table';
import { Collapsible } from 'radix-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const reportGrid = 'tw:grid tw:grid-cols-1 tw:items-start tw:gap-4';
const defaultReportColumns = 'tw:xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]';

const titles: Record<DirectorReportTab, string> = {
  overview: 'Thu – Chi – Lợi nhuận',
  products: 'Doanh thu sản phẩm',
  employees: 'Doanh thu nhân viên',
  customers: 'Doanh thu khách thành viên',
};

const quarterPresets = [
  [1, '3 tháng'], [2, '6 tháng'], [3, '9 tháng'], [4, 'Cả năm'],
] as const;

type KpiCardData = { label: string; value: string; detail: string; negative?: boolean };
const moneyRound = (value: number) => money(Math.round(value));
const pctText = (part: number, total: number) => (total > 0 ? `${((part / total) * 100).toFixed(1)}%` : '0%');

/**
 * Chuyển đổi JSON báo cáo từ Backend thành dữ liệu bảng (`ReportTableData`), 4 thẻ KPI theo ngữ cảnh tab và biểu đồ Recharts tương ứng.
 */
function reportView(data: DirectorSalesReportResponse, tab: DirectorReportTab, top: TopSliceOption, search: string) {
  const { overview, matrix } = data;
  // Bước 1: Nếu là tab Tổng quan, dựng bảng Số đơn – Thu – Chi – Lợi nhuận – Biên LN (%) và biểu đồ OverviewProfitChart từ report-charts.tsx
  if (tab === 'overview') {
    const values = (row: typeof overview.totals | typeof overview.rows[number]) => [
      row.orders, row.revenue, row.expense, row.profit, Number(row.revenue) ? Math.round(Number(row.profit) / Number(row.revenue) * 10000) / 100 : 0,
    ].map(Number);
    const table: ReportTableData = {
      headers: ['Kỳ', 'Số đơn', 'Tổng thu', 'Tổng chi', 'Lợi nhuận', 'Biên LN (%)'],
      rows: overview.rows.map(row => [row.label, ...values(row)]),
      total: ['Tổng cộng', ...values(overview.totals)],
    };
    const rev = Number(overview.totals.revenue);
    const exp = Number(overview.totals.expense);
    const prof = Number(overview.totals.profit);
    const cash = Number(overview.totals.cash);
    const transfer = Number(overview.totals.transfer);
    const activePeriods = overview.rows.filter(r => r.orders > 0 || Number(r.revenue) > 0).length;
    const kpis: KpiCardData[] = [
      {
        label: 'Tổng doanh thu',
        value: moneyRound(rev),
        detail: `${overview.totals.orders.toLocaleString('vi-VN')} đơn · CK ${pctText(transfer, rev)} · TM ${pctText(cash, rev)}`,
      },
      {
        label: 'Tổng chi phí',
        value: moneyRound(exp),
        detail: `Chiếm ${pctText(exp, rev)} doanh thu (NVL ${formatShortMoney(Number(overview.totals.materialExpense))} · TP ${formatShortMoney(Number(overview.totals.productExpense))} · Lương ${formatShortMoney(Number(overview.totals.payrollExpense))})`,
      },
      {
        label: 'Lợi nhuận ròng',
        value: moneyRound(prof),
        negative: prof < 0,
        detail: `Biên lợi nhuận ${pctText(prof, rev)}`,
      },
      {
        label: 'Giá trị TB / đơn',
        value: overview.totals.orders > 0 ? moneyRound(rev / overview.totals.orders) : '0 ₫',
        detail: activePeriods > 0 ? `TB ${formatShortMoney(rev / activePeriods)} / kỳ có phát sinh` : 'Chưa có phát sinh',
      },
    ];
    return { table, chart: <OverviewProfitChart rows={overview.rows} />, period: overview.heading, kpis };
  }

  // Bước 2: Với 3 tab Ma trận, chuẩn hóa từ khóa bằng normalizeVi() (lookup-picker-modal.tsx) để lọc nhanh trên RAM
  const keyword = normalizeVi(search.trim());
  const matchText = (text: string) => normalizeVi(text).includes(keyword);
  const quarterlyProducts = tab === 'products' && matrix.granularity === 'quarter';
  const { columns } = matrix;
  // [REUSE-LIST-SEARCH]: Lọc dòng ma trận Sản phẩm (kèm cắt Top 5/Top 10), Nhân viên hoặc Khách thành viên (bỏ khách lẻ) ngay trên RAM
  const productRows = matrix.productsMatrix.rows
    .filter(r => matchText(`${r.name} ${r.code} ${r.category}`))
    .slice(0, top === 'top5' ? 5 : top === 'top10' ? 10 : undefined);
  const employeeRows = matrix.employeesMatrix.rows.filter(r => matchText(`${r.name} ${r.code}`));
  const customerRows = matrix.customersMatrix.rows.filter(row => !row.isGuest && matchText(`${row.name} ${row.phone} ${row.city}`));
  const rows = tab === 'products' ? productRows : tab === 'employees' ? employeeRows : customerRows;

  // Bước 3: Tính lại dòng Tổng cộng động trên tập dòng đã lọc bằng sumMatrixRows() và làm sạch nhãn bằng cleanLabel() từ report-period.ts
  const { columnTotals, grandTotal } = sumMatrixRows(rows, columns);
  const showOrders = tab === 'employees' || tab === 'customers';
  const totalOrders = showOrders
    ? (rows as Array<{ orders: number }>).reduce((sum, row) => sum + Number(row.orders || 0), 0)
    : 0;
  const table: ReportTableData = {
    headers: [
      tab === 'products' ? 'Sản phẩm' : tab === 'employees' ? 'Nhân viên' : 'Khách hàng',
      ...(showOrders ? ['Số đơn'] : []),
      ...columns.map(column => column.label),
      'Tổng cộng',
    ],
    rows: rows.map(row => [
      'phone' in row ? `${row.name} (${row.phone})` : cleanLabel(row.name),
      ...(showOrders ? [Number('orders' in row ? row.orders : 0)] : []),
      ...columns.map(column => Number(row.periods[column.key])),
      Number(row.total),
    ]),
    total: [
      rows.length > 12 ? `Tổng cộng (${rows.length})` : 'Tổng cộng',
      ...(showOrders ? [totalOrders] : []),
      ...columns.map(column => columnTotals[column.key]),
      grandTotal,
    ],
  };
  // Bước 4: Chọn bộ biểu đồ Recharts và 4 thẻ KPI theo ngữ cảnh từng tab
  const chart = tab === 'products'
    ? <ProductsRankedChart rows={productRows} columns={columns} grandTotal={grandTotal} quarterly={quarterlyProducts} />
    : tab === 'employees'
      ? <EmployeesBarChart rows={employeeRows} columns={columns} grandTotal={grandTotal} />
      : <CustomersContributionChart rows={customerRows} grandTotal={grandTotal} />;

  let kpis: KpiCardData[];
  if (tab === 'products') {
    const allTotal = Number(matrix.productsMatrix.grandTotal);
    const topItem = productRows[0];
    const byCategory = new Map<string, number>();
    for (const item of productRows) {
      const cat = item.category || 'Khác';
      byCategory.set(cat, (byCategory.get(cat) ?? 0) + Number(item.total || 0));
    }
    const topCat = Array.from(byCategory.entries()).sort((a, b) => b[1] - a[1])[0];
    kpis = [
      {
        label: 'Doanh thu danh sách',
        value: moneyRound(grandTotal),
        detail: `Chiếm ${pctText(grandTotal, allTotal)} tổng doanh thu món`,
      },
      {
        label: 'Món bán chạy nhất',
        value: topItem ? cleanLabel(topItem.name) : '—',
        detail: topItem ? `${moneyRound(Number(topItem.total))} (${pctText(Number(topItem.total), grandTotal)})` : 'Chưa có dữ liệu',
      },
      {
        label: 'Số món đang xem',
        value: `${productRows.length} / ${matrix.productsMatrix.rows.length} món`,
        detail: top === 'all' ? 'Hiển thị toàn bộ danh mục' : `Đang lọc ${top === 'top5' ? 'Top 5' : 'Top 10'} doanh thu cao nhất`,
      },
      {
        label: 'Nhóm món dẫn đầu',
        value: topCat ? topCat[0] : '—',
        detail: topCat ? `${moneyRound(topCat[1])} (${pctText(topCat[1], grandTotal)})` : 'Chưa có dữ liệu',
      },
    ];
  } else if (tab === 'employees') {
    const topEmp = employeeRows[0];
    const empCount = employeeRows.length;
    kpis = [
      {
        label: 'Doanh thu đội ngũ',
        value: moneyRound(grandTotal),
        detail: `${empCount} nhân viên · ${totalOrders.toLocaleString('vi-VN')} đơn hoàn tất`,
      },
      {
        label: 'Nhân viên dẫn đầu',
        value: topEmp ? cleanLabel(topEmp.name) : '—',
        detail: topEmp ? `${moneyRound(Number(topEmp.total))} · ${topEmp.orders.toLocaleString('vi-VN')} đơn` : 'Chưa có dữ liệu',
      },
      {
        label: 'Doanh thu TB / nhân viên',
        value: empCount > 0 ? moneyRound(grandTotal / empCount) : '0 ₫',
        detail: empCount > 0 ? `TB ${Math.round(totalOrders / empCount).toLocaleString('vi-VN')} đơn / nhân viên` : 'Chưa có dữ liệu',
      },
      {
        label: 'Giá trị TB / đơn',
        value: totalOrders > 0 ? moneyRound(grandTotal / totalOrders) : '0 ₫',
        detail: 'Hiệu quả bán hàng trung bình toàn đội ngũ',
      },
    ];
  } else {
    const allMatrixRev = Number(matrix.customersMatrix.grandTotal);
    const topCust = customerRows[0];
    const custCount = customerRows.length;
    kpis = [
      {
        label: 'Doanh thu khách thành viên',
        value: moneyRound(grandTotal),
        detail: `Chiếm ${pctText(grandTotal, allMatrixRev)} tổng doanh thu (còn lại khách lẻ)`,
      },
      {
        label: 'Khách thành viên hoạt động',
        value: `${custCount.toLocaleString('vi-VN')} khách`,
        detail: `${totalOrders.toLocaleString('vi-VN')} đơn hàng trong kỳ`,
      },
      {
        label: 'Khách chi tiêu cao nhất',
        value: topCust ? topCust.name : '—',
        detail: topCust ? `${moneyRound(Number(topCust.total))} · ${topCust.orders.toLocaleString('vi-VN')} đơn` : 'Chưa có dữ liệu',
      },
      {
        label: 'Chi tiêu TB / khách',
        value: custCount > 0 ? moneyRound(grandTotal / custCount) : '0 ₫',
        detail: custCount > 0 ? `TB ${(totalOrders / custCount).toFixed(1)} đơn / khách` : 'Chưa có dữ liệu',
      },
    ];
  }

  const period = matrix.heading;
  return { table, chart, period, kpis };
}

/**
 * Component trang Báo cáo bán hàng & Tài chính dành cho quản lý/giám đốc.
 */
export default function SalesReport() {
  // tab = 1 trong 4 tab báo cáo; filter = trạng thái bộ lọc khởi tạo từ createDefaultDirectorFilter() (report-period.ts)
  const [tab, setTab] = useState<DirectorReportTab>('overview');
  const [filter, setFilter] = useState(createDefaultDirectorFilter);
  const [top, setTop] = useState<TopSliceOption>('top10');
  const [search, setSearch] = useState('');
  const [selectedRowIndex, setSelectedRowIndex] = useState<number | null>(null);
  // result/failure gắn kèm chuỗi query để đảm bảo không hiển thị nhầm dữ liệu của bộ lọc cũ khi đang tải bộ lọc mới
  const [result, setResult] = useState<{ query: string; data: DirectorSalesReportResponse }>();
  const [failure, setFailure] = useState<{ query: string; message: string }>();
  const [printError, setPrintError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [attempt, setAttempt] = useState(0);
  // Đóng gói bộ lọc thành URL query string qua buildDirectorReportQuery() từ report-period.ts
  const query = buildDirectorReportQuery(tab === 'products' ? filter : { ...filter, matrixQuarterCount: 4 });
  const data = result?.query === query ? result.data : undefined;
  const error = failure?.query === query ? failure.message : '';
  // Tính bảng + biểu đồ cho tab hiện tại bằng reportView() và ghi nhớ qua useMemo
  const view = useMemo(() => data && reportView(data, tab, top, search), [data, tab, top, search]);
  const pager = usePagination(view?.table.rows ?? [], `${tab}|${query}|${top}|${search}`, 12);
  const displayTable = useMemo<ReportTableData | undefined>(() => {
    if (!view) return undefined;
    if (tab === 'overview' || view.table.rows.length <= 12) return view.table;
    return { ...view.table, rows: pager.rows };
  }, [view, tab, pager.rows]);
  const tableProbe = useRef<HTMLDivElement>(null);
  const [expandTable, setExpandTable] = useState(false);

  // Đo chiều rộng thực tế của bảng bằng ResizeObserver để tự mở rộng cột bảng (expandTable=true) khi có nhiều cột (VD: 12 tháng)
  useLayoutEffect(() => {
    const container = tableProbe.current?.querySelector<HTMLElement>('[data-slot="table-container"]');
    if (!container) return;
    const table = container.querySelector('table');
    if (!table) return;

    const cells = Array.from(table.querySelectorAll<HTMLElement>('th, td'));
    const measure = () => {
      if (!container.clientWidth) return;
      setExpandTable(container.scrollWidth > container.clientWidth ||
        cells.some(cell => cell.scrollWidth > cell.clientWidth));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(table);
    document.fonts.addEventListener('loadingdone', measure);
    measure();
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [view]);

  // Lấy danh sách 6 năm gần nhất từ getYearOptions() (report-period.ts) và metadata bản chụp (_snapshot) từ server
  const years = getYearOptions();
  const snapshot = data?._snapshot;

  // Bộ đếm ngược thời gian chờ (cooldown) từng giây dựa trên snapshot.nextRefreshAt trước khi cho phép bấm "Cập nhật báo cáo" lại
  useEffect(() => {
    const nextAt = snapshot?.nextRefreshAt ? Date.parse(snapshot.nextRefreshAt) : 0;
    if (!nextAt) { setCooldownLeft(0); return; }
    const tick = () => setCooldownLeft(Math.max(0, Math.ceil((nextAt - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [snapshot?.nextRefreshAt]);

  // Tự động gọi api('reports/sales') từ sales-api.ts mỗi khi chuỗi query hoặc attempt (nút Thử lại) thay đổi
  useEffect(() => {
    let active = true;
    setRefreshError('');
    api<DirectorSalesReportResponse>(`reports/sales?${query}`).then(
      next => {
        if (active) {
          setResult({ query, data: next });
          setFailure(undefined);
        }
      },
      (reason: unknown) => {
        if (active) setFailure({ query, message: reason instanceof Error ? reason.message : 'Không tải được báo cáo.' });
      },
    );
    return () => { active = false; };
  }, [query, attempt]);

  // Bỏ qua snapshot cũ, gọi api('reports/sales?...&refresh=1') từ sales-api.ts buộc Backend tính toán lại báo cáo trực tiếp từ DB
  async function refreshNow() {
    if (refreshing || cooldownLeft > 0) return;
    setRefreshing(true);
    setRefreshError('');
    try {
      // [REALTIME-SYNC]: Yêu cầu Backend tính lại số liệu báo cáo mới nhất từ DB thay vì dùng bản chụp cũ
      const next = await api<DirectorSalesReportResponse>(`reports/sales?${query}&refresh=1`);
      setResult({ query, data: next });
      setFailure(undefined);
    } catch (reason: unknown) {
      setRefreshError(reason instanceof Error ? reason.message : 'Không cập nhật được báo cáo.');
    } finally {
      setRefreshing(false);
    }
  }

  // Cập nhật 1 trường trong state filter (tự đặt lại matrixQuarterCount = 4 khi đổi độ chia kỳ) và xóa dòng đang chọn
  function patch<K extends keyof DirectorReportFilter>(key: K, value: DirectorReportFilter[K]) {
    setFilter(previous => ({
      ...previous,
      matrixQuarterCount: key === 'matrixGranularity' ? 4 : previous.matrixQuarterCount,
      [key]: value,
    }));
    setSelectedRowIndex(null);
    setPrintError('');
  }

  // Định dạng bảng số liệu hiện tại bằng money() (sales-api.ts) và mở cửa sổ In A4 / Lưu PDF qua openDirectorReportPrintWindow() (report-print.tsx)
  function print() {
    if (!view) return;
    const { headers, rows, total } = view.table;
    const formatted = ([label, ...numbers]: ReportRow) => [
      label,
      ...numbers.map((value, i) => {
        const header = headers[i + 1] ?? '';
        if (header.includes('(%)')) return `${value.toLocaleString('vi-VN')}%`;
        if (header === 'Số đơn') return value.toLocaleString('vi-VN');
        return money(value);
      }),
    ];
    setPrintError(openDirectorReportPrintWindow({
      reportTitle: titles[tab],
      periodSubtitle: view.period,
      kpis: [],
      headers,
      numericColIndices: headers.slice(1).map((_, index) => index + 1),
      rows: rows.map(formatted),
      summaryRow: formatted(total),
    }));
  }

  return (
    <section aria-label="Báo cáo bán hàng" className="tw:flex tw:w-full tw:min-w-0 tw:flex-col tw:gap-6 tw:bg-background tw:font-sans tw:text-foreground">
      <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-4">
        <div className="tw:flex tw:min-w-0 tw:flex-col tw:items-start tw:gap-2">
          {snapshot && (
            <Badge variant="outline" className="tw:max-w-full tw:rounded-md tw:bg-card tw:font-mono tw:wrap-break-word tw:whitespace-normal tw:text-muted-foreground tw:tabular-nums">
              <Clock aria-hidden="true" />
              <span>
                {snapshot.fromSnapshot ? 'Bản chụp gần nhất' : 'Vừa cập nhật'}:{' '}
                {dateVN(snapshot.generatedAt)}
                {snapshot.createdBy ? ` · ${snapshot.createdBy}` : ''}
              </span>
            </Badge>
          )}
        </div>
        <div className="tw:flex tw:flex-wrap tw:gap-2">
          <Button type="button" variant="outline" className="tw:tabular-nums" disabled={refreshing || cooldownLeft > 0} onClick={() => void refreshNow()}>
            <RefreshCw aria-hidden="true" />
            {refreshing ? 'Đang cập nhật…' : cooldownLeft > 0 ? `Cập nhật lại (${cooldownLeft}s)` : 'Cập nhật báo cáo'}
          </Button>
          <Button type="button" variant="outline" disabled={!view} onClick={() => {
            if (view) exportRowsToXlsx(`bao-cao-${tab}`, titles[tab], view.table.headers, [...view.table.rows, view.table.total]);
          }}><FileSpreadsheet aria-hidden="true" />Xuất Excel (.xlsx)</Button>
          <Button type="button" disabled={!view} onClick={print}><Printer aria-hidden="true" />In báo cáo / Lưu PDF</Button>
        </div>
      </div>
      {refreshError && <p className={alertClass} role="alert">{refreshError}</p>}
      <Tabs value={tab} activationMode="manual" onValueChange={key => { setTab(key as DirectorReportTab); setPrintError(''); }} className="tw:min-w-0 tw:gap-4">
        <div className="tw:min-w-0">
          <div className="tw:overflow-x-auto tw:px-1 tw:pb-1">
            <TabsList variant="line" aria-label="Loại báo cáo" className="tw:min-w-full tw:justify-start">
              {(Object.keys(titles) as DirectorReportTab[]).map(key => (
                <TabsTrigger key={key} value={key} className="tw:flex-none tw:px-3">
                  {titles[key]}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <Separator />
        </div>
        <TabsContent value={tab} className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4">
          <div role="group" aria-label="Bộ lọc báo cáo" className="tw:flex tw:flex-wrap tw:items-end tw:gap-3 tw:rounded-lg tw:border tw:border-solid tw:border-border tw:bg-card tw:p-4">
            {tab === 'overview' ? (
              <ReportSelect label="Kỳ báo cáo" value={filter.overviewMode}
                onChange={value => patch('overviewMode', value as DirectorReportFilter['overviewMode'])}
                options={[[ 'quarter', 'Theo quý' ], [ 'month', 'Theo tháng' ], [ 'recent3Years', '3 năm gần nhất' ], [ 'dateRange', 'Khoảng ngày' ]]} />
            ) : (
              <ReportSelect label="Chia kỳ" value={filter.matrixGranularity}
                onChange={value => patch('matrixGranularity', value as DirectorReportFilter['matrixGranularity'])}
                options={[[ 'quarter', '4 quý' ], [ 'month', '12 tháng' ], [ 'quarterMonths', 'Các tháng trong quý' ], [ 'year', '3 năm gần nhất' ]]} />
            )}
            {tab === 'overview' && filter.overviewMode === 'dateRange' ? <>
              <label className={fieldClass}>
                Từ ngày
                <DateInputVN aria-label="Từ ngày" value={filter.start} onChange={value => patch('start', value)} />
              </label>
              <label className={fieldClass}>
                Đến ngày
                <DateInputVN aria-label="Đến ngày" value={filter.end} onChange={value => patch('end', value)} />
              </label>
            </> : (tab === 'overview' ? filter.overviewMode !== 'recent3Years' : filter.matrixGranularity !== 'year') && (
              <ReportSelect label="Năm" value={tab === 'overview' ? filter.year : filter.matrixYear}
                onChange={value => patch(tab === 'overview' ? 'year' : 'matrixYear', Number(value))}
                options={years.map(year => [year, year])} />
            )}
            {tab === 'overview' && filter.overviewMode === 'month' && (
              <ReportSelect label="Tháng" value={filter.month} onChange={value => patch('month', Number(value))}
                options={Array.from({ length: 12 }, (_, index) => [index + 1, index + 1])} />
            )}
            {tab === 'overview' && filter.overviewMode === 'quarter' && (
              <ReportSelect label="Quý" value={filter.overviewQuarter} onChange={value => patch('overviewQuarter', Number(value))}
                options={[[0, 'Cả năm'], ...([1, 2, 3, 4] as const).map(quarter => [quarter, `Quý ${quarter}`] as const)]} />
            )}
            {tab !== 'overview' && filter.matrixGranularity === 'quarterMonths' && (
              <ReportSelect label="Quý" value={filter.matrixQuarter} onChange={value => patch('matrixQuarter', Number(value))}
                options={[1, 2, 3, 4].map(quarter => [quarter, quarter])} />
            )}
            {tab === 'products' && (
              <ReportSelect label="Xếp hạng" value={top} onChange={value => { setTop(value as TopSliceOption); setSelectedRowIndex(null); }}
                options={[[ 'top5', 'Top 5' ], [ 'top10', 'Top 10' ], [ 'all', 'Tất cả' ]]} />
            )}
            {tab === 'products' && filter.matrixGranularity === 'quarter' && (
              <div className="tw:flex tw:w-64 tw:max-w-full tw:flex-col tw:gap-2 tw:text-label-sm tw:text-muted-foreground">
                <span>Từ đầu năm</span>
                <div role="group" aria-label="Lọc nhanh từ đầu năm" className="tw:grid tw:grid-cols-4 tw:gap-1">
                  {quarterPresets.map(([quarters, label]) => {
                    const active = filter.matrixQuarterCount === quarters;
                    return <Button key={quarters} type="button" className="tw:px-1 tw:whitespace-normal" variant={active ? 'default' : 'outline'}
                      aria-pressed={active} onClick={() => patch('matrixQuarterCount', quarters)}>{label}</Button>;
                  })}
                </div>
              </div>
            )}
            <ReportSelect label="Thanh toán" value={filter.method || 'all'}
              onChange={value => patch('method', value === 'all' ? '' : value as DirectorReportFilter['method'])}
              options={[[ 'all', 'Tất cả' ], [ 'CASH', 'Tiền mặt' ], [ 'TRANSFER', 'Chuyển khoản' ]]} />
            {tab !== 'overview' && (
              <label className={`${fieldClass} tw:min-w-48`}>
                {tab === 'products' ? 'Tìm sản phẩm' : tab === 'employees' ? 'Tìm nhân viên' : 'Tìm khách thành viên'}
                <Input type="search"
                  placeholder={tab === 'products' ? 'Tên, mã hoặc nhóm món…'
                    : tab === 'employees' ? 'Tên hoặc mã nhân viên…' : 'Tên, SĐT hoặc tỉnh/TP…'}
                  value={search}
                  onChange={e => { setSearch(e.target.value); setSelectedRowIndex(null); }}
                />
              </label>
            )}
          </div>
          {view && (
            <div className="tw:grid tw:grid-cols-1 tw:gap-4 tw:md:grid-cols-2 tw:lg:grid-cols-4">
              {view.kpis.map(kpi => (
                <MetricCard key={kpi.label} label={kpi.label} value={kpi.value} detail={kpi.detail} negative={kpi.negative} />
              ))}
            </div>
          )}
          {printError && <p className={alertClass} role="alert">{printError}</p>}
          {error && !view && (
            <div className={alertClass} role="alert">
              <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
                <span>{error}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => { setFailure(undefined); setAttempt(attempt + 1); }}>Thử lại</Button>
              </div>
            </div>
          )}
          {!view && !error && (
            <Card role="status"><CardContent className="tw:text-sm tw:text-muted-foreground">Đang tải báo cáo…</CardContent></Card>
          )}
          {view && displayTable && <>
            {/* Đo theo bố cục gốc để bảng có thể thu về khi đủ chỗ. */}
            <div className={`${reportGrid} tw:relative ${expandTable ? 'tw:xl:grid-cols-[minmax(0,1fr)_minmax(270px,25%)]' : defaultReportColumns}`}>
              <div aria-hidden="true" ref={tableProbe} className={`${reportGrid} ${defaultReportColumns} tw:pointer-events-none tw:invisible tw:absolute tw:inset-x-0 tw:top-0 tw:h-0 tw:overflow-hidden`}>
                <Card className="tw:min-w-0 tw:overflow-hidden tw:py-0">
                  <ReportTable table={displayTable} />
                </Card>
              </div>
              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4">
                <Card className="tw:min-w-0 tw:gap-4 tw:overflow-hidden tw:pb-0">
                  <CardHeader className="tw:flex tw:flex-row tw:items-center tw:justify-between tw:gap-2">
                    <CardTitle className="tw:tabular-nums">{view.period}</CardTitle>
                    {tab === 'products' && (
                      <span className="tw:text-xs tw:text-muted-foreground">
                        Bấm vào tên sản phẩm để xem biểu đồ chi tiết
                      </span>
                    )}
                  </CardHeader>
                  <Separator />
                  <ReportTable
                    table={displayTable}
                    fit={expandTable}
                    selectedRowIndex={tab === 'products' && selectedRowIndex !== null ? selectedRowIndex - pager.start : null}
                    onRowClick={tab === 'products' ? (idx) => {
                      const absIdx = pager.start + idx;
                      setSelectedRowIndex((prev) => (prev === absIdx ? null : absIdx));
                    } : undefined}
                  />
                  {tab !== 'overview' && view.table.rows.length > 12 && (
                    <div className="tw:border-t tw:border-border tw:px-4 tw:py-2">
                      <Pagination pager={pager} />
                    </div>
                  )}
                </Card>
                {tab === 'overview' && data && (
                  <Card className="tw:min-w-0 tw:gap-0 tw:overflow-hidden tw:py-0">
                    <Collapsible.Root defaultOpen>
                      <Collapsible.Trigger asChild>
                        <Button type="button" variant="ghost" className="tw:h-auto tw:w-full tw:justify-between tw:rounded-none tw:px-6 tw:py-4 tw:text-left tw:whitespace-normal tw:[&[data-state=open]>svg]:rotate-180">
                          Chi tiết 3 khoản chi (NVL / Thành phẩm / Lương)
                          <ChevronDown aria-hidden="true" />
                        </Button>
                      </Collapsible.Trigger>
                      <Collapsible.Content>
                        <Separator />
                        <ReportTable table={{
                          headers: ['Kỳ', 'Nguyên vật liệu', 'Thành phẩm', 'Lương', 'Tổng chi'],
                          rows: data.overview.rows.map(row => [row.label, Number(row.materialExpense), Number(row.productExpense), Number(row.payrollExpense), Number(row.expense)]),
                          total: ['Tổng cộng', Number(data.overview.totals.materialExpense), Number(data.overview.totals.productExpense), Number(data.overview.totals.payrollExpense), Number(data.overview.totals.expense)],
                        }} />
                      </Collapsible.Content>
                    </Collapsible.Root>
                  </Card>
                )}
              </div>
              <div className={`tw:min-w-0 tw:space-y-4 ${expandTable ? 'tw:[--report-chart-columns:minmax(0,1fr)]' : ''}`}>
                {tab === 'products' && selectedRowIndex !== null && view.table.rows[selectedRowIndex] && (
                  <Card className="tw:min-w-0 tw:border-primary/40">
                    <CardHeader className="tw:flex tw:flex-row tw:items-center tw:justify-between tw:gap-2 tw:pb-2">
                      <CardTitle className="tw:text-sm">
                        Chi tiết theo kỳ: {view.table.rows[selectedRowIndex][0]}
                      </CardTitle>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setSelectedRowIndex(null)}>
                        Đóng
                      </Button>
                    </CardHeader>
                    <CardContent className="tw:space-y-2 tw:text-xs">
                      {view.table.headers.slice(1, -1).map((colLabel, i) => {
                        const val = Number(view.table.rows[selectedRowIndex][i + 1] || 0);
                        const maxVal = Math.max(
                          1,
                          ...view.table.rows[selectedRowIndex].slice(1, -1).map((n) => Number(n || 0)),
                        );
                        const pct = Math.round((val / maxVal) * 100);
                        return (
                          <div key={colLabel} className="tw:space-y-1">
                            <div className="tw:flex tw:justify-between tw:tabular-nums">
                              <span className="tw:font-medium">{colLabel}</span>
                              <span>{money(val)}</span>
                            </div>
                            <div className="tw:h-2 tw:w-full tw:overflow-hidden tw:rounded-full tw:bg-muted">
                              <div className="tw:h-full tw:rounded-full tw:bg-primary" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </CardContent>
                  </Card>
                )}
                {view.chart}
              </div>
            </div>
          </>}
        </TabsContent>
      </Tabs>
    </section>
  );
}

const fieldClass = 'tw:m-0 tw:flex tw:min-w-32 tw:flex-[1_1_auto] tw:flex-col tw:gap-2 tw:text-label-sm tw:text-muted-foreground';
const alertClass = 'tw:m-0 tw:rounded-md tw:border tw:border-solid tw:border-destructive/25 tw:bg-card tw:px-4 tw:py-3 tw:text-sm tw:text-destructive';

// Hộp chọn tiêu chí lọc dùng riêng trong thanh lọc báo cáo
function ReportSelect({ label, value, options, onChange }: {
  label: string;
  value: string | number;
  options: ReadonlyArray<readonly [string | number, string | number]>;
  onChange: (value: string) => void;
}) {
  return (
    <div className={fieldClass}>
      <span>{label}</span>
      <Select value={String(value)} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="tw:w-full tw:tabular-nums">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" className="tw:tabular-nums">
          {options.map(([option, text]) => <SelectItem key={option} value={String(option)}>{text}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

// Thẻ hiển thị 1 chỉ số KPI tổng quan (Doanh thu, Chi phí, Lợi nhuận ròng, Giá trị TB/đơn)
function MetricCard({ label, value, detail, negative }: {
  label: string;
  value: string;
  detail: string;
  negative?: boolean;
}) {
  return (
    <Card className="tw:min-w-0 tw:gap-2 tw:py-5">
      <CardHeader className="tw:block tw:px-5">
        <CardTitle className="tw:text-label-sm tw:text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent className="tw:flex tw:flex-col tw:gap-2 tw:px-5 tw:tabular-nums">
        <strong className={`tw:text-heading-md tw:wrap-break-word ${negative ? 'tw:text-destructive' : 'tw:text-foreground'}`}>{value}</strong>
        <span className="tw:text-xs tw:text-muted-foreground">{detail}</span>
      </CardContent>
    </Card>
  );
}
