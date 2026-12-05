'use client';
/**
 * FILE: sales-report.tsx
 * VAI TRÒ: Màn hình Báo cáo Quản trị Giám đốc gồm 4 tab (Thu–Chi–Lợi nhuận, Sản phẩm, Nhân viên, Khách thành viên), kèm biểu đồ, bảng số liệu, Xuất Excel và In A4.
 * LUỒNG NGHIỆP VỤ: Gọi API `GET reports/sales` (hỗ trợ snapshot & nút làm mới có cooldown); kết hợp `report-period.ts`, `report-charts.tsx`, `report-table.tsx`, `report-print.tsx` và `excel-utils.ts`.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Clock, FileSpreadsheet, Printer, RefreshCw } from 'lucide-react';
import { api, money } from './sales-api';
import { normalizeVi } from './lookup-picker-modal';
import { CustomersContributionChart, EmployeesBarChart, OverviewProfitChart, ProductsRankedChart } from './report-charts';
import {
  buildDirectorReportQuery,
  cleanLabel,
  createDefaultDirectorFilter,
  getYearOptions,
  sumMatrixRows,
  type DirectorReportFilter,
  type DirectorReportTab,
  type DirectorSalesReportResponse,
  type TopSliceOption,
} from './report-period';
import { exportRowsToXlsx } from './excel-utils';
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

/**
 * Chuyển đổi JSON báo cáo từ Backend thành dữ liệu bảng (`ReportTableData`) và biểu đồ Recharts tương ứng cho tab đang chọn.
 */
function reportView(data: DirectorSalesReportResponse, tab: DirectorReportTab, top: TopSliceOption, search: string) {
  const { overview, matrix } = data;
  // Bước 1: Nếu là tab Tổng quan, dựng bảng Thu – Chi – Lợi nhuận – Biên LN (%) và biểu đồ OverviewProfitChart từ report-charts.tsx
  if (tab === 'overview') {
    // Hàm con lấy mảng 4 số [revenue, expense, profit, biên LN %] cho mỗi dòng kỳ và dòng tổng cộng
    const values = (row: typeof overview.totals | typeof overview.rows[number]) => [
      row.revenue, row.expense, row.profit, Number(row.revenue) ? Math.round(Number(row.profit) / Number(row.revenue) * 10000) / 100 : 0,
    ].map(Number);
    const table: ReportTableData = {
      headers: ['Kỳ', 'Tổng thu', 'Tổng chi', 'Lợi nhuận', 'Biên LN (%)'],
      rows: overview.rows.map(row => [row.label, ...values(row)]),
      total: ['Tổng cộng', ...values(overview.totals)],
    };
    return { table, chart: <OverviewProfitChart rows={overview.rows} />, period: overview.heading };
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
  const table: ReportTableData = {
    headers: [tab === 'products' ? 'Sản phẩm' : tab === 'employees' ? 'Nhân viên' : 'Khách hàng', ...columns.map(column => column.label), 'Tổng cộng'],
    rows: rows.map(row => [
      'phone' in row ? `${row.name} (${row.phone})` : cleanLabel(row.name),
      ...columns.map(column => Number(row.periods[column.key])),
      Number(row.total),
    ]),
    total: ['Tổng cộng', ...columns.map(column => columnTotals[column.key]), grandTotal],
  };
  // Bước 4: Chọn bộ biểu đồ Recharts tương ứng từng tab từ report-charts.tsx
  const chart = tab === 'products'
    ? <ProductsRankedChart rows={productRows} columns={columns} grandTotal={grandTotal} quarterly={quarterlyProducts} />
    : tab === 'employees'
      ? <EmployeesBarChart rows={employeeRows} columns={columns} grandTotal={grandTotal} />
      : <CustomersContributionChart rows={customerRows} grandTotal={grandTotal} />;
  const period = matrix.heading;
  return { table, chart, period };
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
    // Cột thứ 4 (index 3) ở tab Tổng quan là Biên LN (%) nên gắn hậu tố %, các cột còn lại định dạng tiền VND
    const formatted = ([label, ...numbers]: ReportRow) => [label, ...numbers.map((value, i) => tab === 'overview' && i === 3 ? value.toLocaleString('vi-VN') + '%' : money(value))];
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
                {new Date(snapshot.generatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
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
                <Input type="date" value={filter.start} onChange={event => patch('start', event.target.value)} />
              </label>
              <label className={fieldClass}>
                Đến ngày
                <Input type="date" value={filter.end} onChange={event => patch('end', event.target.value)} />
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
          {data && (
            <div className="tw:grid tw:grid-cols-1 tw:gap-4 tw:md:grid-cols-2 tw:lg:grid-cols-4">
              <MetricCard label="Tổng doanh thu" value={money(Number(data.overview.totals.revenue))}
                detail={`${data.overview.totals.orders.toLocaleString('vi-VN')} đơn hoàn tất`} />
              <MetricCard label="Tổng chi phí" value={money(Number(data.overview.totals.expense))}
                detail={`NVL ${money(Number(data.overview.totals.materialExpense))} · Lương ${money(Number(data.overview.totals.payrollExpense))}`} />
              <MetricCard label="Lợi nhuận ròng" value={money(Number(data.overview.totals.profit))}
                negative={Number(data.overview.totals.profit) < 0}
                detail={`Biên LN ${Number(data.overview.totals.revenue) > 0 ? `${((Number(data.overview.totals.profit) / Number(data.overview.totals.revenue)) * 100).toFixed(1)}%` : '0%'}`} />
              <MetricCard label="Giá trị bình quân / đơn"
                value={data.overview.totals.orders > 0 ? money(Number(data.overview.totals.revenue) / data.overview.totals.orders) : '0 ₫'}
                detail={data.overview.heading} />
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
          {view && <>
            {/* Đo theo bố cục gốc để bảng có thể thu về khi đủ chỗ. */}
            <div className={`${reportGrid} tw:relative ${expandTable ? 'tw:xl:grid-cols-[minmax(0,1fr)_minmax(270px,25%)]' : defaultReportColumns}`}>
              <div aria-hidden="true" ref={tableProbe} className={`${reportGrid} ${defaultReportColumns} tw:pointer-events-none tw:invisible tw:absolute tw:inset-x-0 tw:top-0 tw:h-0 tw:overflow-hidden`}>
                <Card className="tw:min-w-0 tw:overflow-hidden tw:py-0">
                  <ReportTable table={view.table} />
                </Card>
              </div>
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
                  table={view.table}
                  fit={expandTable}
                  selectedRowIndex={tab === 'products' ? selectedRowIndex : null}
                  onRowClick={tab === 'products' ? (idx) => setSelectedRowIndex((prev) => (prev === idx ? null : idx)) : undefined}
                />
              </Card>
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
                      headers: ['Kỳ', 'Nguyên vật liệu', 'Thành phẩm', 'Lương'],
                      rows: data.overview.rows.map(row => [row.label, Number(row.materialExpense), Number(row.productExpense), Number(row.payrollExpense)]),
                      total: ['Tổng cộng', Number(data.overview.totals.materialExpense), Number(data.overview.totals.productExpense), Number(data.overview.totals.payrollExpense)],
                    }} />
                  </Collapsible.Content>
                </Collapsible.Root>
              </Card>
            )}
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
