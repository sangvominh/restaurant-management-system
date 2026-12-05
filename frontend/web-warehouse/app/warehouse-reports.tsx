'use client';
/**
 * FILE: warehouse-reports.tsx
 * VAI TRÒ: Màn hình Báo cáo thống kê & kế hoạch kho (5 góc nhìn: Nhập hàng & chế biến, Nhập–xuất–tồn, Hiệu quả chế biến, Định mức BOM, Hao hụt) kèm biểu đồ Recharts, snapshot cooldown, xuất CSV và xuất sổ Excel đa sheet.
 * LUỒNG NGHIỆP VỤ: Được gọi từ `finished-app.tsx` (`mode="report"`); gọi API `warehouse-report` và sử dụng helper từ `report-api.ts`.
 */
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table as DataTable, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import * as XLSX from 'xlsx-js-style';
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Clock, FileSpreadsheet, Printer, RefreshCw } from 'lucide-react';
import { api } from './catalog-api';
import { Drawer } from './workspace-ui';
import { Pagination, usePagination } from './list-pagination';
import { exportCsv, fmt, num, pct, wasteSource, type StockRow, type WarehouseReport } from './report-api';
type Tab = 'plan' | 'stock' | 'production' | 'formula' | 'waste';
/** Tính ngày bắt đầu và ngày kết thúc (YYYY-MM-DD) tương ứng với kỳ báo cáo (tháng / quý / năm). */
function bounds(year: number, period: string, index: number) { const first = period === 'year' ? 1 : period === 'quarter' ? (index - 1) * 3 + 1 : index; const last = period === 'year' ? 12 : period === 'quarter' ? first + 2 : first; return { start: `${year}-${String(first).padStart(2, '0')}-01`, end: `${year}-${String(last).padStart(2, '0')}-${new Date(year, last, 0).getDate()}` }; }
/** Bảng dữ liệu có phân trang dùng chung cho các tab trong báo cáo kho. */
function Table({ headers, rows, reset }: { headers: string[]; rows: { id: string; cells: ReactNode[] }[]; reset: string }) {
  const pager = usePagination(rows, reset);
  return <><Card className="tw:overflow-hidden tw:py-0"><DataTable className="tw:tabular-nums"><TableHeader><TableRow>{headers.map(h => <TableHead scope="col" className="tw:min-w-24 tw:whitespace-normal tw:px-4 tw:py-2 tw:first:min-w-44" key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{pager.rows.map(r => <TableRow key={r.id}>{r.cells.map((c, i) => <TableCell className="tw:px-4 tw:py-3 tw:whitespace-normal" key={i}>{c}</TableCell>)}</TableRow>)}{!rows.length && <TableRow><TableCell colSpan={headers.length} className="empty">Không có dữ liệu phù hợp.</TableCell></TableRow>}</TableBody></DataTable></Card><Pagination pager={pager} /></>;
}
/** Component trang Báo cáo kho: quản lý kỳ báo cáo, snapshot refresh, lọc bảng trên RAM, vẽ biểu đồ và xuất CSV/Excel. */
export default function WarehouseReports() {
  // Khởi tạo kỳ báo cáo mặc định là tháng hiện tại bằng hàm bounds (cùng file)
  const today = new Date(); const initial = bounds(today.getFullYear(), 'month', today.getMonth() + 1);
  // period/year/index/start/end/horizon: các state trên form chọn kỳ; query: bộ tham số thực sự đang dùng để gọi API
  const [period, setPeriod] = useState('month'), [year, setYear] = useState(String(today.getFullYear())), [index, setIndex] = useState(today.getMonth() + 1), [start, setStart] = useState(initial.start), [end, setEnd] = useState(initial.end), [horizon, setHorizon] = useState('7');
  // data: kết quả báo cáo WarehouseReport (từ report-api.ts); cooldownLeft: số giây còn lại trước khi được bấm "Cập nhật báo cáo" lại
  const [query, setQuery] = useState({ ...initial, horizon: '7' }), [data, setData] = useState<WarehouseReport>(), [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false), [error, setError] = useState(''), [cooldownLeft, setCooldownLeft] = useState(0);
  // tab: 1 trong 5 góc nhìn báo cáo; kind: kho NVL hoặc kho TP ở tab Nhập-Xuất-Tồn; onlyAttention: lọc nhanh mục cảnh báo; selected: mặt hàng đang mở Drawer biến động
  const [tab, setTab] = useState<Tab>('plan'), [kind, setKind] = useState('materials'), [search, setSearch] = useState(''), [onlyAttention, setAttention] = useState(false), [selected, setSelected] = useState<{ kind: string; id: string }>();
  const sequence = useRef(0);
  const snapshot = data?._snapshot;
  // Bước 1: Đếm ngược thời gian chờ (cooldown) mỗi 1 giây giữa hai lần ép làm mới snapshot báo cáo
  useEffect(() => {
    const nextAt = snapshot?.nextRefreshAt ? Date.parse(snapshot.nextRefreshAt) : 0;
    if (!nextAt) { setCooldownLeft(0); return; }
    const tick = () => setCooldownLeft(Math.max(0, Math.ceil((nextAt - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [snapshot?.nextRefreshAt]);
  /** Gọi API tổng hợp báo cáo kho bằng hàm api (từ catalog-api.ts); truyền `forceRefresh=true` sẽ thêm `&refresh=1` để ép tính lại snapshot mới từ DB. */
  const load = useCallback(async (forceRefresh = false) => {
    const id = ++sequence.current;
    if (forceRefresh) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const result = await api<WarehouseReport>(`warehouse-report?start=${query.start}&end=${query.end}&horizon=${query.horizon}${forceRefresh ? '&refresh=1' : ''}`);
      if (id === sequence.current) setData(result);
    } catch (e) {
      if (id === sequence.current) setError(e instanceof Error ? e.message : 'Không tải được báo cáo');
    } finally {
      if (id === sequence.current) { setLoading(false); setRefreshing(false); }
    }
  }, [query]);
  // useEffect chạy mỗi khi người dùng đổi kỳ báo cáo (query) để gọi load() lấy số liệu tương ứng
  useEffect(() => { const pending = sequence; const initial = window.setTimeout(() => void load(), 0); return () => { window.clearTimeout(initial); pending.current++; }; }, [load]);
  /** Áp dụng bộ lọc kỳ báo cáo do người dùng chọn (gọi bounds nếu chọn tháng/quý/năm, kiểm tra ngày đầu <= ngày cuối rồi cập nhật query). */
  function apply(e: FormEvent) { e.preventDefault(); const dates = period === 'custom' ? { start, end } : bounds(Number(year), period, index); if (dates.start > dates.end) { setError('Ngày đầu phải trước hoặc bằng ngày cuối'); return; } setQuery({ ...dates, horizon }); }
  const match = (s: string) => s.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'));
  // [REUSE-LIST-SEARCH]: Lọc và sắp xếp 5 bảng báo cáo ngay trên RAM theo từ khóa tìm kiếm, hàm num (từ report-api.ts) và cờ "Chỉ mục cần chú ý"
  const materials = (data?.materials || []).filter(m => match(`${m.code} ${m.name} ${m.category}`));
  const products = (data?.products || []).filter(p => match(`${p.code} ${p.name} ${p.category}`));
  const purchases = materials.filter(m => m.status === 'ACTIVE' && (!onlyAttention || num(m.suggestedPurchase) > 0 || num(m.expired) > 0 || m.expiring.length)).sort((a, b) => Number(num(b.suggestedPurchase) > 0) - Number(num(a.suggestedPurchase) > 0) || a.code.localeCompare(b.code));
  const production = products.filter(p => p.status === 'ACTIVE' && (!onlyAttention || num(p.suggested) > 0 || (p.supplyType !== 'PURCHASED' && !p.hasBom && num(p.demand) > num(p.totalStock)))).sort((a, b) => Number(num(b.suggested) > 0) - Number(num(a.suggested) > 0) || a.code.localeCompare(b.code));
  const stockRows = (kind === 'materials' ? materials : products).filter(r => !onlyAttention || num(r.closing) < 0 || (num(r.incoming) === 0 && num(r.outgoing) === 0 && num(r.closing) > 0));
  const formulaRows = (data?.formulas || []).filter(f => match(`${f.product} ${f.material} v${f.version}`) && (!onlyAttention || Math.abs(num(f.deltaPercent)) > 10 || (num(f.expected) === 0 && num(f.actual) > 0))).sort((a, b) => Math.abs(num(b.deltaPercent)) - Math.abs(num(a.deltaPercent)));
  const wastes = (data?.wastes || []).filter(w => match(`${w.name} ${w.lot || ''} ${w.reason} ${w.by}`));
  const detail = selected && data ? (selected.kind === 'materials' ? data.materials : data.products).find(r => r.id === selected.id) : undefined;
  const reset = `${tab}:${query.start}:${query.end}:${query.horizon}:${search}:${onlyAttention}:${kind}`;
  const identity = (r: StockRow) => <><strong>{r.name}</strong><small>{r.code} · {r.unit}{r.status !== 'ACTIVE' ? ' · Ngừng sử dụng' : ''}</small></>;
  const stockLink = (r: StockRow, rowKind: string) => <Button variant="link" size="xs" className="tw:px-0" onClick={() => setSelected({ kind: rowKind, id: r.id })}>Xem biến động →</Button>;
  /** Xuất file CSV danh sách gợi ý chế biến thành phẩm (gọi exportCsv từ report-api.ts). */
  function productionCsv() {
    if (!data) return;
    exportCsv(`che-bien-${data.period.start}-${data.period.end}`, ['Mã', 'Thành phẩm', 'ĐVT', 'Tồn kho', 'Tồn cửa hàng', 'Tổng hai nơi', 'Đơn đang giữ', 'Dự kiến bán', 'Đang làm', 'Chờ nghiệm thu', 'Gợi ý làm thêm', 'Công thức khả dụng'], production.map(p => [p.code, p.name, p.unit, p.stock, p.storeStock, p.totalStock, p.demand, p.forecast, p.inProduction, p.awaitingInspection, p.suggested, p.hasBom ? 'Có' : 'Cần kiểm tra']));
  }
  /** Xuất file CSV cho bảng dữ liệu thuộc tab báo cáo đang mở (gọi exportCsv & wasteSource từ report-api.ts). */
  function csv() {
    if (!data) return;
    const file = `kho-${tab}-${data.period.start}-${data.period.end}`;
    // Rẽ nhánh theo tab hiện tại để dựng đúng bộ cột và dữ liệu đã lọc tương ứng
    if (tab === 'plan') { exportCsv(file + '-nhap-nvl', ['Mã', 'NVL', 'ĐVT', 'Còn hạn hiện tại', 'Cần lệnh đang mở', 'Theo chế biến gợi ý', 'Tối thiểu', 'Gợi ý bổ sung'], purchases.map(m => [m.code, m.name, m.unit, m.usable, m.openNeed, m.proposedNeed, m.minimum, m.suggestedPurchase])); return; }
    if (tab === 'stock') exportCsv(file, ['Mã', 'Tên', 'ĐVT', 'Tồn đầu', 'Nhập', 'Xuất', 'Tồn cuối', 'Xuất kỳ trước'], stockRows.map(r => [r.code, r.name, r.unit, r.opening, r.incoming, r.outgoing, r.closing, r.previousOut]));
    if (tab === 'production') exportCsv(file, ['Mã', 'TP', 'ĐVT', 'Đã làm trong kỳ', 'Đạt đã nghiệm thu', 'Không đạt', 'Chờ nghiệm thu', 'Tỷ lệ đạt %', 'Đã bán (thu tiền)', 'Tồn cuối kỳ'], products.map(p => [p.code, p.name, p.unit, p.actual, p.accepted, p.rejected, num(p.actual) - num(p.accepted) - num(p.rejected), p.yieldPercent ?? '', p.exported, p.closing]));
    if (tab === 'formula') exportCsv(file, ['TP', 'Phiên bản', 'NVL', 'ĐVT', 'Định mức', 'Thực dùng', 'Lệch', 'Lệch %', 'Số lần'], formulaRows.map(f => [f.product, f.version, f.material, f.unit, f.expected, f.actual, f.delta, f.deltaPercent ?? '', f.runCount]));
    if (tab === 'waste') exportCsv(file, ['Phiếu', 'Tên', 'Lô', 'ĐVT', 'Nguồn', 'Số lượng', 'Duyệt lúc', 'Người duyệt', 'Lý do'], wastes.map(w => [w.documentId, w.name, w.lot || '', w.unit, wasteSource(w.source), w.quantity, w.at, w.by, w.reason]));
  }
  /** Thiết lập nhanh khoảng thời gian báo cáo (7 ngày qua, Tháng này, Quý này, Năm nay) và kích hoạt tải lại qua setQuery. */
  function quickRange(preset: '7d' | 'month' | 'quarter' | 'year') {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    // Nếu chọn "7 ngày qua": tính lùi 6 ngày so với hôm nay và chuyển kỳ sang dạng custom
    if (preset === '7d') {
      const endD = now.toISOString().slice(0, 10);
      const startD = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
      setPeriod('custom'); setStart(startD); setEnd(endD); setQuery({ start: startD, end: endD, horizon });
      return;
    }
    // Với tháng/quý/năm: gọi bounds (cùng file) để lấy cặp ngày đầu–cuối kỳ rồi cập nhật toàn bộ state bộ lọc
    const idx = preset === 'quarter' ? Math.ceil(m / 3) : m;
    const b = bounds(y, preset, idx);
    setPeriod(preset); setYear(String(y)); setIndex(idx); setStart(b.start); setEnd(b.end);
    setQuery({ ...b, horizon });
  }
  /** Xuất file Excel tổng hợp (.xlsx) gồm 5 sheet (Đề xuất nhập NVL, Đề xuất chế biến, Định mức BOM, Hao hụt, Nhập-Xuất-Tồn) có định dạng header bằng xlsx-js-style. */
  function exportWorkbook() {
    if (!data) return;
    // Bước 1: Tạo workbook mới và lần lượt gắn 5 sheet báo cáo (gọi num & wasteSource từ report-api.ts)
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(purchases.map(m => ({
      'Mã': m.code, 'Nguyên liệu': m.name, 'ĐVT': m.unit, 'Còn hạn': num(m.usable), 'Cần lệnh mở': num(m.openNeed), 'Theo gợi ý': num(m.proposedNeed), 'Tối thiểu': num(m.minimum), 'Gợi ý nhập': num(m.suggestedPurchase),
    }))), 'DeXuatNhapNVL');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(production.map(p => ({
      'Mã': p.code, 'Thành phẩm': p.name, 'ĐVT': p.unit, 'Tồn kho': num(p.stock), 'Tồn cửa hàng': num(p.storeStock), 'Đơn giữ': num(p.demand), 'Dự kiến': num(p.forecast), 'Gợi ý làm thêm': num(p.suggested),
    }))), 'DeXuatCheBien');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.formulas.map(f => ({
      'Thành phẩm': f.product, 'Phiên bản': f.version, 'Nguyên liệu': f.material, 'ĐVT': f.unit, 'Định mức': num(f.expected), 'Thực dùng': num(f.actual), 'Lệch': num(f.delta), 'Lệch %': f.deltaPercent ?? '',
    }))), 'DinhMucBOM');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.wastes.map(w => ({
      'Phiếu': w.documentId, 'Mặt hàng': w.name, 'Lô': w.lot || '', 'Nguồn': wasteSource(w.source), 'Số lượng': num(w.quantity), 'ĐVT': w.unit, 'Lý do': w.reason, 'Người duyệt': w.by,
    }))), 'HaoHut');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stockRows.map(r => ({
      'Mã': r.code, 'Mặt hàng': r.name, 'ĐVT': r.unit, 'Tồn đầu': num(r.opening), 'Nhập': num(r.incoming), 'Xuất': num(r.outgoing), 'Tồn cuối': num(r.closing), 'Xuất kỳ trước': num(r.previousOut),
    }))), 'NhapXuatTon');
    // Bước 2: Tô đậm chữ và tô nền xanh nhạt cho dòng tiêu đề đầu tiên của cả 5 sheet trước khi tải file xuống
    for (const name of wb.SheetNames) {
      const sheet = wb.Sheets[name];
      if (!sheet['!ref']) continue;
      const range = XLSX.utils.decode_range(sheet['!ref']);
      for (let col = range.s.c; col <= range.e.c; col++) {
        const cell = sheet[XLSX.utils.encode_cell({ r: range.s.r, c: col })];
        if (cell) cell.s = { font: { bold: true, color: { rgb: '243B34' } }, fill: { fgColor: { rgb: 'E2ECE7' } } };
      }
    }
    XLSX.writeFile(wb, `bao-cao-kho-${data.period.start}-${data.period.end}.xlsx`);
  }
  return <div className="tw:font-sans tw:text-foreground tw:tabular-nums tw:[&_small]:text-muted-foreground"><header className="tw:mb-5 tw:flex tw:flex-wrap tw:items-start tw:gap-4 tw:[&_p:last-of-type]:text-muted-foreground"><div>{snapshot && <Badge variant="secondary" className={`tw:mt-3 ${snapshot.fromSnapshot ? 'tw:bg-muted tw:text-muted-foreground' : 'tw:bg-emerald-50 tw:text-emerald-800'}`}><Clock size={13} />{snapshot.fromSnapshot ? 'Bản chụp gần nhất' : 'Vừa cập nhật'}: {new Date(snapshot.generatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}{snapshot.createdBy ? ` · ${snapshot.createdBy}` : ''}</Badge>}</div><div className="tw:flex tw:flex-wrap tw:gap-2"><Button disabled={loading || refreshing || cooldownLeft > 0} onClick={() => void load(true)}><RefreshCw size={14} />{refreshing ? 'Đang cập nhật…' : cooldownLeft > 0 ? `Cập nhật lại (${cooldownLeft}s)` : 'Cập nhật báo cáo'}</Button><Button variant="outline" disabled={!data} onClick={exportWorkbook}><FileSpreadsheet size={14} />Xuất Excel (.xlsx)</Button><Button variant="outline" disabled={!data} onClick={() => window.print()}><Printer size={14} />In / Lưu PDF</Button></div></header>
    <div className="tw:mb-3 tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-xs tw:text-muted-foreground" aria-label="Chọn nhanh kỳ báo cáo"><span>Chọn nhanh:</span><Button variant="outline" type="button" onClick={() => quickRange('7d')}>7 ngày qua</Button><Button variant="outline" type="button" onClick={() => quickRange('month')}>Tháng này</Button><Button variant="outline" type="button" onClick={() => quickRange('quarter')}>Quý này</Button><Button variant="outline" type="button" onClick={() => quickRange('year')}>Năm nay</Button></div>
    <Card className="tw:mb-4 tw:p-4"><form onSubmit={apply}><fieldset className="tw:flex tw:flex-wrap tw:items-end tw:gap-3 tw:[&>label]:grid tw:[&>label]:min-w-28 tw:[&>label]:flex-1 tw:[&>label]:gap-2 tw:[&>label]:text-xs tw:[&>label]:text-muted-foreground" disabled={loading}><label>Kỳ báo cáo<select className="tw:h-9 tw:rounded-md tw:border-input tw:bg-card tw:px-3 tw:py-0 tw:text-sm tw:text-foreground tw:focus:outline-ring" value={period} onChange={e => { setPeriod(e.target.value); setIndex(1); }}><option value="month">Tháng</option><option value="quarter">Quý</option><option value="year">Năm</option><option value="custom">Tùy chọn</option></select></label>{period === 'custom' ? <><label>Từ ngày<Input required type="date" value={start} onChange={e => setStart(e.target.value)} /></label><label>Đến ngày<Input required type="date" min={start} value={end} onChange={e => setEnd(e.target.value)} /></label></> : <><label>Năm<Input required type="number" min="2000" max="9999" value={year} onChange={e => setYear(e.target.value)} /></label>{period !== 'year' && <label>{period === 'month' ? 'Tháng' : 'Quý'}<select className="tw:h-9 tw:rounded-md tw:border-input tw:bg-card tw:px-3 tw:py-0 tw:text-sm tw:text-foreground tw:focus:outline-ring" value={index} onChange={e => setIndex(Number(e.target.value))}>{Array.from({ length: period === 'month' ? 12 : 4 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>}</>}<label>Kế hoạch dự kiến<select className="tw:h-9 tw:rounded-md tw:border-input tw:bg-card tw:px-3 tw:py-0 tw:text-sm tw:text-foreground tw:focus:outline-ring" value={horizon} onChange={e => setHorizon(e.target.value)}><option value="7">7 ngày tới</option><option value="14">14 ngày tới</option><option value="30">30 ngày tới</option></select></label><Button type="submit">Xem báo cáo</Button></fieldset></form></Card>
    {error && <p className="error" role="alert">{error}</p>}{loading ? <p className="empty" role="status">Đang tổng hợp báo cáo…</p> : data && <><p className="tw:my-4 tw:text-xs tw:text-muted-foreground">Trong kỳ: <strong>{data.period.start} → {data.period.end}</strong> · {data.period.observedDays} ngày đã quan sát. {snapshot ? `${snapshot.fromSnapshot ? 'Bản chụp gần nhất' : 'Vừa cập nhật'} lúc ${new Date(snapshot.generatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}${snapshot.createdBy ? ` · bởi ${snapshot.createdBy}` : ''}` : `Hiện trạng tại ${new Date(data.asOf).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`}.</p>
      <Card className="tw:my-4 tw:grid tw:grid-cols-2 tw:gap-0 tw:py-0 tw:lg:grid-cols-4 tw:[&>div]:border-r tw:[&>div]:border-b tw:[&>div]:border-solid tw:[&>div]:border-border tw:[&>div:nth-child(2n)]:border-r-0 tw:lg:[&>div:nth-child(2)]:border-r tw:lg:[&>div]:border-b-0 tw:[&>div]:p-4 tw:[&_strong]:my-1 tw:[&_strong]:block tw:[&_strong]:text-lg tw:[&_span]:text-xs tw:[&_span]:text-muted-foreground"><div><small>Giá trị nhập NCC trong kỳ</small><strong className="tw:text-foreground">{fmt(data.summary.receiptValue)} ₫</strong><span>{data.summary.receiptCount} phiếu đã nhập</span></div><div><small>Lần chế biến trong kỳ</small><strong>{data.summary.runCount}</strong><span>{data.summary.wasteDocuments} phiếu hao hụt đã duyệt</span></div><div><small>Cần bổ sung NVL</small><strong>{data.summary.purchaseItems} mặt hàng</strong><span>{data.summary.expiredItems} mặt hàng có tồn hết hạn</span></div><div><small>Lệnh SX đang mở</small><strong>{data.summary.openOrderCount}</strong><span>{data.summary.overdueOrders} quá hạn · {data.summary.openShortages} báo thiếu</span></div></Card>
      <div className="tw:mb-5 tw:grid tw:gap-3 tw:md:grid-cols-3 tw:[&>button]:h-auto tw:[&>button]:flex-col tw:[&>button]:items-start tw:[&>button]:p-4 tw:[&>button]:text-left tw:[&>button]:whitespace-normal tw:[&_span]:text-xs tw:[&_span]:text-muted-foreground" aria-label="Các việc cần xem xét">
        <Button variant="outline" onClick={() => { setTab('plan'); setSearch(''); setAttention(true); }}><strong>Chuẩn bị hàng</strong><span>{data.summary.purchaseItems} NVL cần bổ sung · {data.summary.productionItems} món có nhu cầu làm thêm.</span><small>Xem lượng gợi ý và tồn còn hạn →</small></Button>
        <Button variant="outline" onClick={() => { setTab('formula'); setSearch(''); setAttention(true); }}><strong>Rà soát công thức</strong><span>{data.formulas.filter(f => Math.abs(num(f.deltaPercent)) > 10 || (num(f.expected) === 0 && num(f.actual) > 0)).length} dòng NVL lệch trên 10% hoặc dùng ngoài BOM.</span><small>Đối chiếu phiên bản và cỡ mẫu →</small></Button>
        <Button variant="outline" onClick={() => { setTab('production'); setSearch(''); setAttention(false); }}><strong>Kiểm tra chất lượng chế biến</strong><span>{data.products.filter(p => num(p.rejected) > 0).length} món có sản lượng không đạt trong kỳ; {data.products.filter(p => num(p.actual) > num(p.accepted) + num(p.rejected)).length} món có lần còn chờ nghiệm thu.</span><small>Xem sản lượng và tỷ lệ nghiệm thu →</small></Button>
      </div>
      <Tabs value={tab} activationMode="manual" onValueChange={id => { setTab(id as Tab); setSearch(''); setAttention(false); }}>
        <div className="tw:overflow-x-auto tw:border-b tw:border-solid tw:border-border tw:pb-1">
          <TabsList variant="line" aria-label="Góc nhìn báo cáo">
            {([['plan', 'Nhập hàng & chế biến'], ['stock', 'Nhập–xuất–tồn'], ['production', 'Hiệu quả chế biến'], ['formula', 'Định mức & thực tế'], ['waste', 'Hao hụt']] as [Tab, string][]).map(([id, title]) => (
              <TabsTrigger key={id} value={id} className="tw:px-3"
                onClick={() => { if (tab === id) { setSearch(''); setAttention(false); } }}>
                {title}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value={tab}>
      {/* Bố cục chuẩn: Bên TRÁI là Bảng số liệu — Bên PHẢI là Biểu đồ trực quan */}
      <div className="tw:grid tw:grid-cols-1 tw:items-start tw:gap-4 tw:xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <Card className="tw:min-w-0 tw:gap-0 tw:p-4 tw:sm:p-6"><div className="tw:mb-4 tw:flex tw:flex-wrap tw:items-center tw:gap-3 tw:[&>input]:max-w-sm tw:[&>select]:w-auto"><Input aria-label="Tìm trong báo cáo" placeholder="Tìm mã, tên, nguyên liệu…" value={search} onChange={e => setSearch(e.target.value)} />{tab === 'stock' && <select className="tw:h-9 tw:rounded-md tw:border-input tw:bg-card tw:px-3 tw:py-0 tw:text-sm tw:text-foreground tw:focus:outline-ring" aria-label="Kho báo cáo" value={kind} onChange={e => setKind(e.target.value)}><option value="materials">Nguyên vật liệu</option><option value="products">Thành phẩm tại kho</option></select>}{['plan', 'stock', 'formula'].includes(tab) && <label className="tw:flex tw:items-center tw:gap-2 tw:text-xs tw:text-muted-foreground tw:[&>input]:size-4 tw:[&>input]:accent-primary"><input type="checkbox" checked={onlyAttention} onChange={e => setAttention(e.target.checked)} />{tab === 'stock' ? 'Tồn âm / không luân chuyển trong kỳ' : tab === 'formula' ? 'Lệch trên 10% / ngoài công thức' : 'Chỉ mục cần chú ý'}</label>}<Button variant="outline" onClick={csv}>{tab === 'plan' ? 'CSV đề xuất nhập NVL' : 'Xuất CSV'}</Button></div>
      {tab === 'plan' && <><div className="tw:mb-4 tw:rounded-md tw:bg-muted tw:p-4 tw:text-sm"><strong>Gợi ý từ hiện trạng và mức xuất của kỳ đã chọn</strong><p>Dự kiến {data.period.horizon} ngày = lượng bán đã thu tiền bình quân × số ngày. Cần chế biến thêm = max(lượng đơn đang giữ, dự kiến) − tổng tồn còn hạn có lô ở kho và cửa hàng − sản lượng đang làm/chờ nghiệm thu, tối thiểu 0. Sản lượng đang làm chưa chắc đạt; kiểm tra rủi ro trước khi quyết định.</p></div><div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3"><h2 className="tw:mt-6 tw:mb-3 tw:text-heading-md">Nên chuẩn bị món nào?</h2><Button variant="outline" onClick={productionCsv}>CSV gợi ý chế biến</Button></div><Table reset={reset + ':products'} headers={['Thành phẩm', 'Tồn kho / cửa hàng', 'Đơn đang giữ', 'Dự kiến ' + data.period.horizon + ' ngày', 'Đang làm / chờ nghiệm thu', 'Gợi ý làm thêm']} rows={production.map(p => ({ id: p.id, cells: [identity(p), <Fragment key="cell-0">{fmt(p.stock)} / {fmt(p.storeStock)}</Fragment>, fmt(p.demand), fmt(p.forecast), <Fragment key="cell-1">{fmt(p.inProduction)} / {fmt(p.awaitingInspection)}</Fragment>, <Fragment key="cell-2"><strong key="cell-3" className={num(p.suggested) > 0 ? 'tw:text-warning-foreground' : ''}>{fmt(p.suggested)} {p.unit}</strong>{!p.hasBom && <small className="tw:text-warning-foreground">Công thức chưa sẵn sàng</small>}</Fragment>] }))} /><h2 className="tw:mt-6 tw:mb-3 tw:text-heading-md">Nguyên liệu cần bổ sung</h2><p className="tw:mb-4 tw:max-w-5xl tw:text-sm tw:text-muted-foreground">Gợi ý nhập = nhu cầu còn cấp cho lệnh mở + định mức cho món gợi ý làm thêm + tồn tối thiểu − tồn còn hạn. Không tính hàng chưa ghi sổ là đã có. Món chưa có công thức khả dụng chưa được quy đổi vào nhu cầu NVL; cần xử lý công thức trước.</p><Table reset={reset + ':materials'} headers={['Nguyên liệu', 'Còn hạn hiện tại', 'Cần lệnh mở', 'Theo món gợi ý', 'Tối thiểu', 'Gợi ý nhập', 'Cảnh báo']} rows={purchases.map(m => ({ id: m.id, cells: [identity(m), fmt(m.usable), fmt(m.openNeed), fmt(m.proposedNeed), fmt(m.minimum), <strong key="cell-0" className={num(m.suggestedPurchase) > 0 ? 'tw:text-warning-foreground' : ''}>{fmt(m.suggestedPurchase)} {m.unit}</strong>, <Fragment key="cell-1">{num(m.expired) > 0 && <small className="danger">Hết hạn: {fmt(m.expired)} {m.unit}</small>}{m.expiring.length > 0 && <small>{m.expiring.length} lô hết hạn trong 7 ngày</small>}<small>{m.coverageDays === null ? 'Chưa có mức tiêu hao để ước tính' : 'Còn khoảng ' + fmt(m.coverageDays) + ' ngày theo tiêu hao của kỳ'}</small>{stockLink(m, 'materials')}</Fragment>] }))} /></>}
      {tab === 'stock' && <><h2 className="tw:mt-6 tw:mb-3 tw:text-heading-md">Nhập–xuất–tồn trong kỳ</h2><p className="tw:mb-4 tw:max-w-5xl tw:text-sm tw:text-muted-foreground">Tồn cuối = tồn đầu + nhập − xuất. Kho NVL: hoàn từ bếp là nhập; cấp cho bếp là xuất. Kho TP: bàn giao cửa hàng là xuất, hoàn từ cửa hàng là nhập. Tiêu hao tại bếp không trừ kho lần nữa. {data.period.observedDays > 0 ? <>So sánh xuất với {data.period.previousStart} → {data.period.previousEnd} (cùng {data.period.observedDays} ngày đã quan sát).</> : <>Kỳ tương lai chưa có cơ sở so sánh xuất.</>}</p><Table reset={reset} headers={['Mặt hàng', 'Tồn đầu', 'Nhập', 'Xuất', 'Tồn cuối', 'Xuất kỳ trước', 'Thay đổi', 'Chi tiết']} rows={stockRows.map(r => ({ id: r.id, cells: [identity(r), fmt(r.opening), fmt(r.incoming), fmt(r.outgoing), <strong key="cell-0" className={num(r.closing) < 0 ? 'danger' : ''}>{fmt(r.closing)}</strong>, fmt(r.previousOut), pct(r.outChange), stockLink(r, kind)] }))} /></>}
      {tab === 'production' && <><h2 className="tw:mt-6 tw:mb-3 tw:text-heading-md">Đã làm được gì trong kỳ?</h2><p className="tw:mb-4 tw:max-w-5xl tw:text-sm tw:text-muted-foreground">Theo các lần ghi sản lượng trong kỳ. Đạt/không đạt tính trên phần đã nghiệm thu tại lúc xem báo cáo; lần còn chờ không bị coi là không đạt. Đã bán tính từ lượng cửa hàng ghi giảm khi thu tiền. Chuyển từ kho sang cửa hàng không được tính là bán.</p><Table reset={reset} headers={['Thành phẩm', 'Số lần', 'Đã làm', 'Đạt', 'Không đạt', 'Chờ nghiệm thu', 'Tỷ lệ đạt', 'Đã bán (thu tiền)', 'Tồn kho cuối kỳ']} rows={products.map(p => ({ id: p.id, cells: [identity(p), p.runCount, fmt(p.actual), fmt(p.accepted), <span key="cell-0" className={num(p.rejected) > 0 ? 'tw:text-warning-foreground' : ''}>{fmt(p.rejected)}</span>, fmt(num(p.actual) - num(p.accepted) - num(p.rejected)), pct(p.yieldPercent), fmt(p.exported), fmt(p.closing)] }))} /></>}
      {tab === 'formula' && <><h2 className="tw:mt-6 tw:mb-3 tw:text-heading-md">Công thức nào cần xem lại?</h2><p className="tw:mb-4 tw:max-w-5xl tw:text-sm tw:text-muted-foreground">So sánh tiêu hao thực tế với định mức × sản lượng thực tế, theo đúng phiên bản BOM của từng lần chế biến trong kỳ. Lệch dương là dùng nhiều hơn. Hao hụt ghi riêng, không tự cộng vào tiêu hao. Chênh lệch là dấu hiệu cần kiểm tra, không tự động kết luận công thức sai.</p><Table reset={reset} headers={['Món / Công thức', 'Nguyên liệu', 'Định mức dự kiến', 'Thực dùng', 'Chênh lệch', 'Lệch %', 'Cỡ mẫu / Tra cứu']} rows={formulaRows.map(f => ({ id: f.id, cells: [<Fragment key="cell-0"><strong key="cell-1">{f.product}</strong><small>Phiên bản {f.version}</small></Fragment>, <Fragment key="cell-2">{f.material}<small>{f.unit}</small></Fragment>, fmt(f.expected), fmt(f.actual), <strong key="cell-3" className={num(f.delta) > 0 ? 'tw:text-warning-foreground' : ''}>{fmt(f.delta)}</strong>, pct(f.deltaPercent), <Fragment key="cell-4">{f.runCount} lần<small>{f.runCount < 3 ? 'Ít dữ liệu, cần theo dõi thêm' : 'Đối chiếu nguyên nhân trước khi đổi BOM'}</small><details><summary>Lệnh liên quan</summary>{f.orderIds.map(id => <small key={id} title={id}>{id.slice(0, 8)}</small>)}</details></Fragment>] }))} /></>}
      {tab === 'waste' && <><h2 className="tw:mt-6 tw:mb-3 tw:text-heading-md">Hao hụt phát sinh ở đâu?</h2><p className="tw:mb-4 tw:max-w-5xl tw:text-sm tw:text-muted-foreground">Chỉ phiếu đã duyệt trong kỳ. Hủy tại kho làm giảm kho; hao hụt NVL đã cấp làm giảm phần ở bếp; hao hụt cửa hàng chỉ giảm tồn tại cửa hàng. Không cộng gộp các mặt hàng khác đơn vị.</p><Table reset={reset} headers={['Mặt hàng / Lô', 'Nguồn', 'Số lượng', 'Lý do', 'Duyệt lúc / Người duyệt', 'Phiếu']} rows={wastes.map(w => ({ id: w.id, cells: [<Fragment key="cell-0"><strong key="cell-1">{w.name}</strong><small>{w.lot || 'Không theo lô'}</small></Fragment>, wasteSource(w.source), <Fragment key="cell-2">{fmt(w.quantity)} {w.unit}</Fragment>, w.reason, <Fragment key="cell-3">{new Date(w.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}<small>{w.by}</small></Fragment>, <span key="cell-4" title={w.documentId}>{w.documentId.slice(0, 8)}</span>] }))} /></>}
      </Card>
      <div className="tw:min-w-0">
        <WarehouseTabCharts tab={tab} data={data} kind={kind} />
      </div>
      </div>
        </TabsContent>
      </Tabs>
      <details className="tw:my-5 tw:text-sm tw:text-muted-foreground tw:[&_summary]:cursor-pointer"><summary>Cách tính, giới hạn và cách dùng báo cáo</summary><p>Dữ liệu kho dựa trên biến động đã ghi sổ, ngày Việt Nam. Các số “hiện tại” không phải tồn lịch sử cuối kỳ. Bình quân bao gồm cả ngày không có phát sinh, không dự báo mùa vụ; kỳ chưa có dữ liệu không đủ cơ sở dự kiến. Gợi ý chỉ để cân nhắc, không giữ hàng, không tự tạo phiếu/lệnh hoặc sửa công thức. Chưa có giá vốn/FIFO và chi phí đầy đủ nên không suy ra lợi nhuận.</p></details>
    </>}{detail && data && !loading && !error && <Drawer title={`${detail.name} · Biến động trong kỳ`} onClose={() => setSelected(undefined)}><div className="tw:font-sans tw:tabular-nums"><p>{detail.code} · {detail.unit} · {data.period.start} → {data.period.end}</p><div className="tw:my-5 tw:grid tw:grid-cols-2 tw:gap-2 tw:font-sans tw:tabular-nums tw:sm:grid-cols-4 tw:[&>span]:rounded-md tw:[&>span]:bg-muted tw:[&>span]:p-3 tw:[&_strong]:mt-1 tw:[&_strong]:block"><span>Đầu kỳ <strong>{fmt(detail.opening)}</strong></span><span>Nhập <strong>{fmt(detail.incoming)}</strong></span><span>Xuất <strong>{fmt(detail.outgoing)}</strong></span><span>Cuối kỳ <strong>{fmt(detail.closing)}</strong></span></div><h3>Nhập / xuất theo thời gian</h3><Trend row={detail} start={data.period.start} end={data.period.end} /><h3>Nguồn phát sinh trong kỳ</h3>{detail.breakdown.map(b => <p key={b.label}>{b.label}: <strong>{fmt(b.quantity)} {detail.unit}</strong></p>)}{!detail.breakdown.length && <p>Không phát sinh nhập/xuất trong kỳ; số tồn được chuyển từ kỳ trước.</p>}</div></Drawer>}</div>;
}
/** Biểu đồ cột Nhập/Xuất theo ngày (hoặc gom theo tháng nếu kỳ dài > 62 ngày) trong ngăn kéo xem biến động của 1 mặt hàng. */
function Trend({ row, start, end }: { row: StockRow; start: string; end: string }) {
  // Nếu khoảng thời gian dài hơn 62 ngày thì gom trục X theo tháng (YYYY-MM), ngược lại giữ chi tiết từng ngày (YYYY-MM-DD)
  const monthly = (Date.parse(end) - Date.parse(start)) / 86400000 > 62;
  const buckets = new Map<string, { label: string; incoming: number; outgoing: number }>();
  // Bước 1: Tạo đầy đủ các mốc ngày/tháng liên tiếp trong kỳ (giá trị 0) để biểu đồ không bị khuyết ngày
  for (let t = Date.parse(start + 'T00:00:00Z'); t <= Date.parse(end + 'T00:00:00Z'); t += 86400000) {
    const key = new Date(t).toISOString().slice(0, monthly ? 7 : 10);
    if (!buckets.has(key)) buckets.set(key, { label: key.slice(monthly ? 2 : 5), incoming: 0, outgoing: 0 });
  }
  // Bước 2: Cộng dồn số lượng nhập/xuất thực tế từ row.trend vào đúng mốc thời gian tương ứng (gọi num từ report-api.ts)
  for (const d of row.trend) {
    const key = d.date.slice(0, monthly ? 7 : 10);
    const b = buckets.get(key);
    if (b) { b.incoming += num(d.incoming); b.outgoing += num(d.outgoing); }
  }
  const chartData = [...buckets.values()];
  return (
    <div style={{ width: '100%', height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 10, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ebebeb" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
          <YAxis tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip formatter={(v: unknown, name: unknown) => [`${fmt(Number(v || 0))} ${row.unit}`, String(name)]} contentStyle={{ borderRadius: 8, border: '1px solid #ebebeb', fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="incoming" name="Nhập" fill="#171717" radius={[4, 4, 0, 0]} maxBarSize={18} />
          <Bar dataKey="outgoing" name="Xuất" fill="#8f8f8f" radius={[4, 4, 0, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}


const chartCard = 'tw:col-span-12 tw:min-w-0 tw:gap-1 tw:p-5 tw:[&_h3]:m-0 tw:[&_h3]:text-label-sm tw:[&_p]:mt-0 tw:[&_p]:mb-2 tw:[&_p]:text-xs tw:[&_p]:text-muted-foreground';

/** Bộ biểu đồ trực quan (BarChart, ComposedChart, PieChart) thay đổi tương ứng theo từng tab báo cáo đang xem. */
function WarehouseTabCharts({ tab, data, kind }: { tab: Tab; data: WarehouseReport; kind: string }) {
  const box = { borderRadius: 10, border: '1px solid #ebebeb', fontSize: 12 };
  const palette = ['#171717', '#8f8f8f', '#666666', '#a1a1a1', '#c50000'];

  if (tab === 'plan') {
    const topConsumed = [...data.materials].sort((a, b) => num(b.consumed) - num(a.consumed)).slice(0, 8).map(m => ({ name: m.name.slice(0, 14), consumed: num(m.consumed), usable: num(m.usable) }));
    const topNeed = [...data.materials].filter(m => num(m.suggestedPurchase) > 0).sort((a, b) => num(b.suggestedPurchase) - num(a.suggestedPurchase)).slice(0, 6).map(m => ({ name: m.name.slice(0, 14), need: num(m.suggestedPurchase) }));
    return (
      <div className="tw:mb-5 tw:grid tw:grid-cols-12 tw:gap-4">
        <Card className={chartCard + " tw:lg:col-span-8"}>
          <h3>Top Nguyên liệu Tiêu hao vs Tồn còn hạn</h3>
          <p>Nhận diện nguyên liệu dùng mạnh nhưng tồn kho đang mỏng</p>
          <div style={{ width: '100%', height: 230 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topConsumed} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f2f2f2" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
                <YAxis tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={box} /><Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="consumed" name="Tiêu hao" fill="#171717" radius={[4, 4, 0, 0]} maxBarSize={20} />
                <Bar dataKey="usable" name="Tồn còn hạn" fill="#a1a1a1" radius={[4, 4, 0, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className={chartCard + " tw:lg:col-span-4"}>
          <h3>Ưu tiên Nhập bổ sung NVL</h3>
          <p>Top mặt hàng có lượng gợi ý mua cao nhất</p>
          <div style={{ width: '100%', height: 230 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topNeed} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f2f2f2" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
                <YAxis type="category" dataKey="name" width={95} tick={{ fill: '#171717', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={box} />
                <Bar dataKey="need" name="Gợi ý nhập" fill="#ab570a" radius={[0, 5, 5, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    );
  }

  if (tab === 'stock') {
    const rows = (kind === 'materials' ? data.materials : data.products).slice(0, 8).map(r => ({
      name: r.name.slice(0, 14), incoming: num(r.incoming), outgoing: num(r.outgoing), closing: num(r.closing),
    }));
    return (
      <div className="tw:mb-5 tw:grid tw:grid-cols-12 tw:gap-4">
        <Card className={chartCard}>
          <h3>Cân đối Nhập – Xuất – Tồn cuối ({kind === 'materials' ? 'Nguyên vật liệu' : 'Thành phẩm'})</h3>
          <p>Cột Nhập/Xuất kết hợp đường Tồn cuối kỳ của nhóm mặt hàng chính</p>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 8, right: 14, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f2f2f2" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
                <YAxis tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={box} /><Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="incoming" name="Nhập" fill="#171717" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="outgoing" name="Xuất" fill="#8f8f8f" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Line type="monotone" dataKey="closing" name="Tồn cuối" stroke="#0070f3" strokeWidth={2.2} dot={{ r: 3.5, fill: '#fff', strokeWidth: 2 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    );
  }

  if (tab === 'production') {
    const prodData = [...data.products].filter(p => num(p.actual) > 0).slice(0, 8).map(p => ({
      name: p.name.slice(0, 14),
      accepted: num(p.accepted),
      rejected: num(p.rejected),
      pending: Math.max(0, num(p.actual) - num(p.accepted) - num(p.rejected)),
    }));
    return (
      <div className="tw:mb-5 tw:grid tw:grid-cols-12 tw:gap-4">
        <Card className={chartCard}>
          <h3>Chất lượng Chế biến theo Món (Cột chồng)</h3>
          <p>Tỷ lệ sản lượng Đạt · Không đạt · Chờ nghiệm thu</p>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={prodData} margin={{ top: 8, right: 14, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f2f2f2" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
                <YAxis tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={box} /><Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="accepted" stackId="q" name="Đạt" fill="#171717" maxBarSize={26} />
                <Bar dataKey="pending" stackId="q" name="Chờ nghiệm thu" fill="#8f8f8f" maxBarSize={26} />
                <Bar dataKey="rejected" stackId="q" name="Không đạt" fill="#c50000" radius={[4, 4, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    );
  }

  if (tab === 'formula') {
    const formData = [...data.formulas].sort((a, b) => Math.abs(num(b.delta)) - Math.abs(num(a.delta))).slice(0, 8).map(f => ({
      name: `${f.material.slice(0, 12)} (${f.product.slice(0, 8)})`,
      expected: num(f.expected),
      actual: num(f.actual),
    }));
    return (
      <div className="tw:mb-5 tw:grid tw:grid-cols-12 tw:gap-4">
        <Card className={chartCard}>
          <h3>Đối chiếu Định mức BOM vs Thực dùng</h3>
          <p>Top 8 cặp Món – Nguyên liệu có độ lệch lớn nhất trong kỳ</p>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={formData} margin={{ top: 8, right: 14, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f2f2f2" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
                <YAxis tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={box} /><Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="expected" name="Định mức dự kiến" fill="#8f8f8f" radius={[4, 4, 0, 0]} maxBarSize={20} />
                <Bar dataKey="actual" name="Thực dùng" fill="#171717" radius={[4, 4, 0, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    );
  }

  const wasteBySource = Object.entries(data.wastes.reduce<Record<string, number>>((acc, w) => { const k = wasteSource(w.source); acc[k] = (acc[k] || 0) + num(w.quantity); return acc; }, {})).map(([name, value]) => ({ name, value }));
  const wasteByItem = Object.entries(data.wastes.reduce<Record<string, number>>((acc, w) => { acc[w.name] = (acc[w.name] || 0) + num(w.quantity); return acc; }, {})).map(([name, value]) => ({ name: name.slice(0, 15), value })).sort((a, b) => b.value - a.value).slice(0, 6);
  return (
    <div className="tw:mb-5 tw:grid tw:grid-cols-12 tw:gap-4">
      <Card className={chartCard + " tw:lg:col-span-4"}>
        <h3>Cơ cấu Hao hụt theo Nguồn</h3>
        <p>Tỷ trọng tại kho · bếp · cửa hàng</p>
        <div style={{ width: '100%', height: 230 }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={wasteBySource} dataKey="value" nameKey="name" cx="50%" cy="45%" innerRadius={46} outerRadius={76} paddingAngle={3}>
                {wasteBySource.map((_, idx) => <Cell key={idx} fill={palette[idx % palette.length]} />)}
              </Pie>
              <Tooltip contentStyle={box} /><Legend wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card className={chartCard + " tw:lg:col-span-8"}>
        <h3>Top Mặt hàng Hao hụt nhiều nhất</h3>
        <p>Xếp hạng số lượng hao hụt đã duyệt trong kỳ</p>
        <div style={{ width: '100%', height: 230 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={wasteByItem} layout="vertical" margin={{ top: 4, right: 18, left: 10, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f2f2f2" horizontal={false} />
              <XAxis type="number" tick={{ fill: '#4d4d4d', fontSize: 11 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
              <YAxis type="category" dataKey="name" width={115} tick={{ fill: '#171717', fontSize: 11.5 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={box} />
              <Bar dataKey="value" name="Số lượng hao hụt" fill="#c50000" radius={[0, 5, 5, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}
