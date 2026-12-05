'use client';
/**
 * FILE: sales-orders.tsx
 * VAI TRÒ: Trang Quản lý & Tra cứu Hóa đơn dạng Master–Detail (bảng danh sách hóa đơn bên trái + ngăn xem chi tiết Side Peek bên phải).
 * LUỒNG NGHIỆP VỤ: Gọi API `sales/paged` (phân trang & lọc trên PostgreSQL) cho đơn đã thanh toán/đã hủy; lọc trực tiếp trên RAM cho đơn đang mở;
 *   nhúng `SaleSidePeek` và hỗ trợ xuất danh sách ra Excel (.xlsx) qua `excel-utils.ts`.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePagination } from './list-pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { alertClass, detailClass, fieldClass, WorkspacePagination, WorkspaceSelect } from './sales-workspace-ui';
import SaleSidePeek, { saleStatusBadgeClass } from './sale-side-peek';
import { api, can, money, statuses, type Sale, type User } from './sales-api';
import { datePreset, dateVN, dayVN, todayVN } from './sales-dates';
import { exportRowsToXlsx } from './excel-utils';
import { normalizeVi } from './lookup-picker-modal';
import InvoiceEmployeeFilter, { type InvoiceEmployee } from './invoice-employee-filter';

interface SalesOrdersProps {
  sales: Sale[];
  user: User;
  open: (sale: Sale) => void;
}

interface PagedSalesResponse {
  items: Sale[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  filterOptions?: {
    tables: string[];
  };
}

const comparators = {
  '>': (left: number, right: number) => left > right,
  '<': (left: number, right: number) => left < right,
  '>=': (left: number, right: number) => left >= right,
  '<=': (left: number, right: number) => left <= right,
  '=': (left: number, right: number) => left === right,
};
type Comparator = keyof typeof comparators;
const givenName = (name: string) => name.trim().split(/\s+/).at(-1) ?? '';

function highlightMatch(value: string, keyword: string) {
  if (!keyword) return value;
  const index = normalizeVi(value).indexOf(keyword);
  if (index < 0) return value;

  let offset = 0;
  let start = 0;
  for (const match of value.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const end = match.index + match[0].length;
    const next = offset + normalizeVi(match[0]).length;
    if (offset <= index && index < next) start = match.index;
    if (next >= index + keyword.length) {
      return <>{value.slice(0, start)}<mark className="tw:rounded-sm tw:bg-yellow-200 tw:text-black">{value.slice(start, end)}</mark>{value.slice(end)}</>;
    }
    offset = next;
  }
  return value;
}

/**
 * Trang Quản lý Hóa đơn dạng Main-Subform (Master–Detail):
 * - Bên trái (Main): Thanh tìm kiếm nâng cao + bảng danh sách hóa đơn.
 * - Bên phải (Subform Side Peek): Trượt mở chi tiết hóa đơn đang chọn mà không khóa bảng bên trái.
 */
export default function SalesOrders({ sales: openSales, user, open }: SalesOrdersProps) {
  const [tab, setTab] = useState<'COMPLETED' | 'CANCELLED' | 'OPEN'>('COMPLETED');
  const [selectedId, setSelectedId] = useState<string>('');
  const [historySales, setHistorySales] = useState<Sale[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [serverPage, setServerPage] = useState(1);
  const [serverPageSize, setServerPageSize] = useState(20);
  const [serverTotal, setServerTotal] = useState(0);
  const [serverTotalPages, setServerTotalPages] = useState(1);
  const [serverTables, setServerTables] = useState<string[]>([]);

  // Bộ lọc tìm kiếm cơ bản & nâng cao (mặc định mở sẵn ngoài)
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [start, setStart] = useState(() => datePreset('week').start);
  const [end, setEnd] = useState(todayVN);
  const [openStart, setOpenStart] = useState('');
  const [openEnd, setOpenEnd] = useState('');
  const visibleStart = tab === 'OPEN' ? openStart : start;
  const visibleEnd = tab === 'OPEN' ? openEnd : end;
  const setVisibleStart = tab === 'OPEN' ? setOpenStart : setStart;
  const setVisibleEnd = tab === 'OPEN' ? setOpenEnd : setEnd;
  const [sort, setSort] = useState<'oldest' | 'newest' | 'amount_desc' | 'amount_asc' | 'employee_name_asc'>('newest');
  const [kind, setKind] = useState<'' | 'TABLE' | 'TAKEAWAY'>('');
  const [tableFilter, setTableFilter] = useState('');
  const [chosenEmployee, setChosenEmployee] = useState<InvoiceEmployee | null>(null);
  const employee = chosenEmployee?.id ?? '';
  const [status, setStatus] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'' | 'CASH' | 'TRANSFER'>('');
  const [operator, setOperator] = useState<Comparator>('>=');
  const [amount, setAmount] = useState('');
  const [debouncedAmount, setDebouncedAmount] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const resultsTable = useRef<HTMLDivElement>(null);

  // Debounce 300ms khi gõ từ khóa / số tiền để không spam query xuống DB
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setDebouncedAmount(amount);
    }, 300);
    return () => clearTimeout(t);
  }, [search, amount]);

  // Reset về trang 1 mỗi khi đổi bất kỳ tiêu chí lọc nào
  useEffect(() => {
    setServerPage(1);
  }, [tab, debouncedSearch, start, end, sort, kind, tableFilter, employee, paymentMethod, operator, debouncedAmount, serverPageSize]);

  // Bước 1: Effect gọi API phân trang trên PostgreSQL cho tab lịch sử (COMPLETED / CANCELLED); bỏ qua nếu đang ở tab OPEN
  useEffect(() => {
    if (tab === 'OPEN') return;
    let active = true;
    // Gom toàn bộ tiêu chí lọc (khoảng ngày, từ khóa, loại đơn, bàn, nhân viên, PTTT, điều kiện tổng tiền) vào URLSearchParams
    const params = new URLSearchParams({
      status: tab,
      page: String(serverPage),
      pageSize: String(serverPageSize),
      includeEmployees: 'false',
      sort,
    });
    if (start) params.set('from', start);
    if (end) params.set('to', end);
    if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
    if (kind) params.set('kind', kind);
    if (tableFilter) params.set('table', tableFilter);
    if (employee) params.set('employeeId', employee);
    if (paymentMethod) params.set('paymentMethod', paymentMethod);
    if (debouncedAmount.trim()) {
      params.set('op', operator);
      params.set('amount', debouncedAmount.trim());
    }

    setLoadingHistory(true);
    setHistoryError('');
    // Gọi api('sales/paged') từ sales-api.ts để lấy trang dữ liệu hiện tại kèm danh sách bộ lọc nhân viên/bàn từ server
    api<PagedSalesResponse>(`sales/paged?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setHistorySales(res.items);
        setServerTotal(res.total);
        setServerTotalPages(res.totalPages);
        if (res.filterOptions) {
          setServerTables(res.filterOptions.tables);
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setHistorySales([]);
        setServerTotal(0);
        setServerTotalPages(1);
        setHistoryError(error instanceof Error ? error.message : 'Vui lòng thử lại.');
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [tab, serverPage, serverPageSize, sort, start, end, debouncedSearch, kind, tableFilter, employee, paymentMethod, operator, debouncedAmount]);

  // Nguồn dữ liệu hiện hành: tab OPEN dùng prop openSales từ sales-app.tsx; tab lịch sử dùng historySales từ API
  const sales = tab === 'OPEN' ? openSales : historySales;

  // Effect lắng nghe phím tắt toàn cục: Esc đóng Side Peek; Ctrl+K hoặc '/' đưa con trỏ vào ô tìm kiếm (bỏ qua nếu đang mở modal)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('[aria-modal="true"], dialog[open]')) return;
      if (e.key === 'Escape') setSelectedId('');
      const typing = e.target instanceof HTMLElement && e.target.matches('input, textarea, select, [contenteditable]');
      if ((e.ctrlKey && e.key.toLowerCase() === 'k') || (!typing && e.key === '/')) {
        e.preventDefault();
        searchInput.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const validDateRange = !visibleStart || !visibleEnd || visibleStart <= visibleEnd;
  const amountValue = amount === '' ? null : Number(amount);
  // Danh sách nhân viên & bàn lấy động từ dữ liệu hóa đơn
  const tableOptions = useMemo(() => {
    if (tab !== 'OPEN' && serverTables.length > 0) return serverTables;
    return [...new Set(sales.map((s) => s.table?.name).filter((n): n is string => Boolean(n)))].sort(
      (a, b) => a.localeCompare(b, 'vi'),
    );
  }, [tab, serverTables, sales]);

  const eventTime = (s: Sale) =>
    tab === 'COMPLETED'
      ? s.payment?.paidAt || s.createdAt
      : tab === 'CANCELLED'
        ? s.closedAt || s.createdAt
        : s.createdAt;

  // [REUSE-LIST-SEARCH]: Đơn đang mở (OPEN) lọc trực tiếp trên RAM bằng normalizeVi() (lookup-picker-modal.tsx) và dayVN() (sales-dates.ts); đơn lịch sử trả thẳng historySales từ PostgreSQL.
  const shown = useMemo(() => {
    // Nếu không phải tab OPEN thì dữ liệu đã được lọc & sắp xếp từ server
    if (tab !== 'OPEN') return historySales;
    const query = normalizeVi(search.trim());
    return openSales
      .filter((s) => {
        // Chỉ giữ đơn Nháp hoặc Đang phục vụ
        if (!['DRAFT', 'CONFIRMED'].includes(s.status)) {
          return false;
        }
        if (!validDateRange) return false;
        // Lọc theo ngày tạo đơn (chuyển về YYYY-MM-DD múi giờ VN qua dayVN() từ sales-dates.ts)
        const createdDay = dayVN(s.createdAt);
        if ((openStart && createdDay < openStart) || (openEnd && createdDay > openEnd)) return false;
        if (status && s.status !== status) return false;
        if (kind === 'TABLE' && !s.tableId) return false;
        if (kind === 'TAKEAWAY' && s.tableId) return false;
        if (tableFilter && s.table?.name !== tableFilter) return false;
        if (employee && s.createdBy.id !== employee) return false;
        if (paymentMethod && s.payment?.method !== paymentMethod) return false;

        // So sánh tổng tiền theo toán tử đã chọn (>, <, >=, <=, =) trong bảng comparators
        if (amountValue !== null && !comparators[operator](Number(s.total), amountValue)) return false;

        // Nếu có từ khóa tìm kiếm, ghép mã đơn + bàn + nhân viên + khách + voucher + tên món rồi khớp không dấu
        if (query) {
          const fields = [s.code, s.table?.name || 'Mang đi', s.createdBy.name, s.customer?.name, s.customer?.phone, s.voucherCode];
          if (!fields.some(value => value && normalizeVi(value).includes(query))) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Sắp xếp theo giá trị đơn, tên nhân viên (ưu tiên tên riêng givenName) hoặc mốc thời gian eventTime
        if (sort === 'amount_desc') return Number(b.total) - Number(a.total);
        if (sort === 'amount_asc') return Number(a.total) - Number(b.total);
        if (sort === 'employee_name_asc') {
          const aName = a.createdBy.name.trim();
          const bName = b.createdBy.name.trim();
          return Number(!aName) - Number(!bName)
            || givenName(aName).localeCompare(givenName(bName), 'vi')
            || aName.localeCompare(bName, 'vi')
            || b.createdAt.localeCompare(a.createdAt)
            || b.id.localeCompare(a.id);
        }
        if (sort === 'oldest') return eventTime(a).localeCompare(eventTime(b));
        return eventTime(b).localeCompare(eventTime(a));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sales,
    tab,
    search,
    openStart,
    openEnd,
    validDateRange,
    status,
    kind,
    tableFilter,
    employee,
    paymentMethod,
    amountValue,
    operator,
    sort,
  ]);

  // Gọi hook usePagination() từ list-pagination.tsx để phân trang client-side cho tab OPEN; tự reset về trang 1 khi bộ lọc đổi
  const pager = usePagination(
    shown,
    JSON.stringify([
      tab,
      search,
      start,
      end,
      sort,
      kind,
      tableFilter,
      employee,
      status,
      paymentMethod,
      amount,
      operator,
    ]),
  );

  const visibleRows = tab === 'OPEN' ? pager.rows : loadingHistory ? [] : historySales;
  const keyword = normalizeVi((tab === 'OPEN' ? search : debouncedSearch).trim());

  // Hóa đơn đang mở ở Subform bên phải (tự đồng bộ khi `sales` reload)
  const selectedSale = useMemo(
    () => shown.find((s) => s.id === selectedId) || null,
    [shown, selectedId],
  );

  const filteredTotalAmount = useMemo(
    () => shown.reduce((sum, s) => sum + Number(s.total), 0),
    [shown],
  );

  const kpiStats = useMemo(() => {
    const count = shown.length;
    const avg = count ? filteredTotalAmount / count : 0;
    const discountTotal = shown.reduce((sum, s) => sum + Number(s.discountAmount || 0), 0);
    const dineInCount = shown.filter((s) => Boolean(s.tableId)).length;
    const takeawayCount = count - dineInCount;
    const cashCount = shown.filter((s) => s.payment?.method === 'CASH').length;
    const transferCount = shown.filter((s) => s.payment?.method === 'TRANSFER').length;
    const paidCount = cashCount + transferCount;
    const cashPct = paidCount ? Math.round((cashCount / paidCount) * 100) : 0;
    return { count, avg, discountTotal, dineInCount, takeawayCount, cashCount, transferCount, paidCount, cashPct };
  }, [shown, filteredTotalAmount]);

  // Tập hợp các chip bộ lọc đang kích hoạt để người dùng dễ thấy & gỡ nhanh
  const activeChips: { key: string; label: string; clear: () => void }[] = [];
  if (kind) {
    activeChips.push({
      key: 'kind',
      label: `Loại: ${kind === 'TABLE' ? 'Tại bàn' : 'Mang đi'}`,
      clear: () => setKind(''),
    });
  }
  if (tableFilter) {
    activeChips.push({
      key: 'table',
      label: `Bàn: ${tableFilter}`,
      clear: () => setTableFilter(''),
    });
  }
  if (status) {
    activeChips.push({
      key: 'status',
      label: `Trạng thái: ${statuses[status]}`,
      clear: () => setStatus(''),
    });
  }
  if (chosenEmployee) {
    activeChips.push({
      key: 'employee',
      label: `Người lập: ${chosenEmployee.name}`,
      clear: () => setChosenEmployee(null),
    });
  }
  if (paymentMethod) {
    activeChips.push({
      key: 'method',
      label: `Thanh toán: ${paymentMethod === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}`,
      clear: () => setPaymentMethod(''),
    });
  }
  if (amountValue !== null) {
    activeChips.push({
      key: 'amount',
      label: `Tổng tiền ${operator} ${money(amountValue)}`,
      clear: () => setAmount(''),
    });
  }
  // Chuyển giữa 3 tab trạng thái (Đang mở / Đã thanh toán / Đã hủy), xóa lọc trạng thái con và đặt lại kiểu sắp xếp mặc định
  function switchTab(value: 'OPEN' | 'COMPLETED' | 'CANCELLED') {
    setTab(value);
    setStatus('');
    if (value !== 'COMPLETED') setPaymentMethod('');
    setSort(value === 'OPEN' ? 'oldest' : 'newest');
  }

  // Áp nhanh khoảng ngày (Hôm nay, 7 ngày, Tháng này, Tất cả ngày) bằng datePreset() từ sales-dates.ts
  function applyQuickDate(preset: string) {
    // Nhánh "Tất cả ngày": xóa cả ngày bắt đầu lẫn kết thúc
    if (preset === 'all') {
      setVisibleStart('');
      setVisibleEnd('');
      return;
    }
    const range = datePreset(preset);
    setVisibleStart(range.start);
    setVisibleEnd(range.end);
  }

  // Xóa toàn bộ tiêu chí tìm kiếm và bộ lọc nâng cao về mặc định (dùng todayVN() từ sales-dates.ts cho tab lịch sử)
  function resetAllFilters() {
    setSearch('');
    setKind('');
    setTableFilter('');
    setChosenEmployee(null);
    setStatus('');
    setPaymentMethod('');
    setAmount('');
    if (tab === 'OPEN') {
      setOpenStart('');
      setOpenEnd('');
    } else {
      setStart(todayVN());
      setEnd(todayVN());
    }
  }

  // Di chuyển dòng đang chọn (selectedId) lên/xuống trong mảng shown bằng phím mũi tên; tự chuyển trang pager nếu đang ở tab OPEN
  function selectRelative(offset: number) {
    const index = visibleRows.findIndex(row => row.id === selectedId);
    const next = Math.max(0, Math.min(visibleRows.length - 1, index < 0 ? 0 : index + offset));
    if (visibleRows[next]) {
      setSelectedId(visibleRows[next].id);
      resultsTable.current?.querySelectorAll('tbody tr')[next]?.scrollIntoView({ block: 'nearest' });
    }
  }

  // Xuất danh sách hóa đơn đang hiển thị (shown) kèm dòng Tổng cộng ra file Excel (.xlsx) bằng exportRowsToXlsx() từ excel-utils.ts và dateVN() từ sales-dates.ts
  function exportSales() {
    exportRowsToXlsx('hoa-don-ban-hang', 'Hóa đơn', [
      'Mã đơn', 'Ngày lập', 'Nhân viên', 'Khách thành viên', 'SĐT', 'Tỉnh/TP',
      'Trạng thái', 'Tiền hàng (₫)', 'Mã khuyến mãi', 'Giảm giá (₫)', 'Tổng tiền (₫)',
    ], [
      ...shown.map(sale => [
        sale.code, dateVN(sale.createdAt), sale.createdBy.name, sale.customer?.name || '',
        sale.customer?.phone || '', sale.customer?.city || '', statuses[sale.status] || sale.status,
        Number(sale.subtotalAmount), sale.voucherCode || '', Number(sale.discountAmount), Number(sale.total),
      ]),
      [
        'Tổng cộng', '', '', '', '', '', '',
        shown.reduce((sum, sale) => sum + Number(sale.subtotalAmount), 0), '',
        shown.reduce((sum, sale) => sum + Number(sale.discountAmount), 0), filteredTotalAmount,
      ],
    ]);
  }

  return (
    <div className={`tw:grid tw:min-w-0 tw:items-start tw:gap-4 ${selectedSale ? 'tw:min-[1121px]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]' : ''}`}>
      <section aria-label="Lịch sử hóa đơn" className="tw:flex tw:min-w-0 tw:flex-col tw:gap-3 tw:font-sans tw:text-foreground">
        <Card className="tw:gap-0 tw:py-0">
          {/* Hàng 1: Tìm kiếm + Trạng thái + Sắp xếp + Xuất Excel */}
          <CardContent className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:px-3 tw:py-2.5">
            <div className="tw:min-w-52 tw:flex-1">
              <Input
                ref={searchInput}
                type="search"
                aria-label="Tìm kiếm hóa đơn"
                aria-describedby="invoice-search-fields"
                placeholder="Nhập từ khóa, có thể gõ không dấu"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="tw:h-8 tw:w-full tw:text-sm"
              />
              <small id="invoice-search-fields" className={detailClass}>Tìm theo mã đơn, bàn, người lập, tên hoặc SĐT khách, mã voucher.</small>
            </div>
            <WorkspaceSelect
              label="Trạng thái hóa đơn"
              value={tab}
              onChange={(value) => switchTab(value as typeof tab)}
              options={[
                ['COMPLETED', 'Đã thanh toán'],
                ['OPEN', `Đang mở (${openSales.filter((s) => ['DRAFT', 'CONFIRMED'].includes(s.status)).length})`],
                ['CANCELLED', 'Đã hủy'],
              ]}
            />
            <WorkspaceSelect
              label="Sắp xếp hóa đơn"
              value={sort}
              onChange={(value) => setSort(value as typeof sort)}
              options={[
                ['newest', 'Mới nhất'],
                ['oldest', tab === 'OPEN' ? 'Mở lâu nhất' : 'Cũ nhất'],
                ['amount_desc', 'Giá cao → thấp'],
                ['amount_asc', 'Giá thấp → cao'],
                ['employee_name_asc', 'Tên nhân viên lập A → Z'],
              ]}
            />
            <Button type="button" size="sm" onClick={exportSales}>Xuất Excel</Button>
            {(activeChips.length > 0 || search.trim()) && (
              <Button type="button" size="sm" variant="ghost" onClick={resetAllFilters}>Xóa lọc</Button>
            )}
          </CardContent>

          <Separator />

          {/* Hàng 2 & 3: Bộ lọc nâng cao luôn hiển thị, bố trí gọn trên 2 dòng */}
          <CardContent className="tw:flex tw:flex-col tw:gap-2.5 tw:px-3 tw:py-2.5">
            <div className="tw:grid tw:grid-cols-2 tw:gap-2 tw:sm:grid-cols-3 tw:lg:grid-cols-6">
              <WorkspaceSelect label="Loại đơn" value={kind} onChange={value => setKind(value as typeof kind)}
                options={[[ '', 'Mọi loại đơn' ], [ 'TABLE', 'Tại bàn' ], [ 'TAKEAWAY', 'Mang đi' ]]} className="tw:w-full" />
              <WorkspaceSelect label="Bàn phục vụ" value={tableFilter} onChange={setTableFilter}
                options={[[ '', 'Tất cả bàn' ], ...tableOptions.map(name => [name, name] as const)]} className="tw:w-full tw:tabular-nums" />
              <InvoiceEmployeeFilter value={chosenEmployee} onChange={setChosenEmployee} />
              {tab === 'OPEN' ? (
                <WorkspaceSelect label="Trạng thái đơn mở" value={status} onChange={setStatus}
                  options={[[ '', 'Mọi đơn mở' ], [ 'DRAFT', 'Nháp' ], [ 'CONFIRMED', 'Đang phục vụ' ]]} className="tw:w-full" />
              ) : (
                <WorkspaceSelect label="Phương thức thanh toán" value={paymentMethod}
                  onChange={value => setPaymentMethod(value as typeof paymentMethod)}
                  options={[[ '', 'Mọi PTTT' ], [ 'CASH', 'Tiền mặt' ], [ 'TRANSFER', 'Chuyển khoản' ]]} className="tw:w-full" />
              )}
              <div className="tw:col-span-2 tw:flex tw:items-center tw:gap-1.5">
                <WorkspaceSelect label="Toán tử tổng tiền" value={operator} onChange={value => setOperator(value as Comparator)}
                  options={Object.keys(comparators).map(value => [value, value])} className="tw:w-16 tw:shrink-0" />
                <Input type="number" min={0} step="0.01" placeholder="Tổng tiền (₫)…"
                  className="tw:h-8 tw:min-w-0 tw:flex-1 tw:text-xs"
                  value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
            </div>

            <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-end tw:gap-2 tw:text-xs">
              <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-1.5 tw:text-muted-foreground tw:tabular-nums">
                <Button type="button" variant="outline" size="sm" className="tw:h-7 tw:px-2 tw:text-xs" onClick={() => { setOperator('>='); setAmount('500000'); }}>≥ 500k</Button>
                <Button type="button" variant="outline" size="sm" className="tw:h-7 tw:px-2 tw:text-xs" onClick={() => { setOperator('>='); setAmount('1000000'); }}>≥ 1tr</Button>
                <Button type="button" variant="outline" size="sm" className="tw:h-7 tw:px-2 tw:text-xs" onClick={() => { setOperator('<='); setAmount('300000'); }}>≤ 300k</Button>
              </div>
            </div>
          </CardContent>

              <Separator />
              <CardContent className="tw:flex tw:flex-wrap tw:items-end tw:gap-2 tw:p-4">
                <label className={fieldClass}>
                  Từ ngày
                  <Input type="date" value={visibleStart} onChange={e => setVisibleStart(e.target.value)} />
                </label>
                <label className={fieldClass}>
                  Đến ngày
                  <Input type="date" value={visibleEnd} onChange={e => setVisibleEnd(e.target.value)} />
                </label>
                <Button type="button" variant="ghost" onClick={() => applyQuickDate('today')}>Hôm nay</Button>
                <Button type="button" variant="ghost" onClick={() => applyQuickDate('week')}>7 ngày</Button>
                <Button type="button" variant="ghost" onClick={() => applyQuickDate('month')}>Tháng này</Button>
                <Button type="button" variant="ghost" onClick={() => applyQuickDate('all')}>Tất cả ngày</Button>
              </CardContent>
            </Card>
            {!validDateRange && (
              <p className={alertClass}>Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p>
            )}

            <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:text-sm tw:text-muted-foreground tw:tabular-nums">
              <span>Tìm thấy <strong className="tw:text-foreground">{shown.length}</strong> hóa đơn · Tổng giá trị: <strong className="tw:text-foreground">{money(filteredTotalAmount)}</strong></span>
              {activeChips.length > 0 && (
                <div className="tw:flex tw:flex-wrap tw:gap-2">
                  {activeChips.map(chip => (
                    <Button key={chip.key} type="button" variant="outline" size="xs" onClick={chip.clear} title="Bấm để bỏ tiêu chí này">
                      {chip.label} <span aria-hidden="true">×</span>
                    </Button>
                  ))}
                </div>
              )}
            </div>

            <Card className="tw:min-w-0 tw:gap-0 tw:py-0">
              <div
                className="tw:min-w-0 tw:rounded-t-lg tw:outline-none tw:focus-visible:ring-2 tw:focus-visible:ring-ring"
                ref={resultsTable}
                tabIndex={0}
                aria-label="Danh sách hóa đơn. Dùng phím mũi tên để chọn, Enter để mở."
                onKeyDown={event => {
                  if (event.target !== event.currentTarget || !visibleRows.length) return;
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    selectRelative(event.key === 'ArrowDown' ? 1 : -1);
                  }
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    const focusedSale = visibleRows.find(row => row.id === selectedId) ?? visibleRows[0];
                    setSelectedId(focusedSale.id);
                  }
                }}
              >
                <Table className="tw:tabular-nums">
                  <TableHeader className="tw:bg-background tw:[&_th]:bg-background">
                    <TableRow>
                      <TableHead>Mã đơn / mở lúc</TableHead>
                      <TableHead className="tw:text-right tw:tabular-nums">Tổng tiền</TableHead>
                      <TableHead>Voucher / Giảm giá</TableHead>
                      <TableHead>Trạng thái</TableHead>
                      <TableHead>Bàn / Khách hàng</TableHead>
                      <TableHead>Người lập</TableHead>
                      {tab !== 'OPEN' && (
                        <TableHead>{tab === 'COMPLETED' ? 'Thanh toán' : 'Hủy lúc'}</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleRows.map((s) => {
                      const isSelected = s.id === selectedId;
                      const discountNum = Number(s.discountAmount || 0);
                      return (
                        <TableRow
                          key={s.id}
                          className="tw:cursor-pointer tw:data-[state=selected]:bg-muted"
                          data-state={isSelected ? 'selected' : undefined}
                          onClick={() => {
                            setSelectedId(s.id);
                            resultsTable.current?.focus({ preventScroll: true });
                          }}
                          aria-selected={isSelected}
                        >
                          <TableCell className="tw:whitespace-normal tw:wrap-anywhere">
                            <strong className="tw:font-mono tw:font-medium tw:tabular-nums">
                              {highlightMatch(s.code, keyword)}
                            </strong>
                            <small className={detailClass}>{dateVN(s.createdAt)}</small>
                          </TableCell>
                          <TableCell className="tw:text-right tw:tabular-nums">
                            <strong>{money(s.total)}</strong>
                          </TableCell>
                          <TableCell className="tw:tabular-nums">
                            {s.voucherCode || discountNum > 0 ? (
                              <>
                                <strong className="tw:font-mono tw:text-xs">{s.voucherCode ? highlightMatch(s.voucherCode, keyword) : 'Giảm giá'}</strong>
                                {discountNum > 0 && (
                                  <small className={detailClass}>−{money(discountNum)}</small>
                                )}
                              </>
                            ) : (
                              <span className="tw:text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={`tw:rounded-md ${saleStatusBadgeClass(s.status)}`}>
                              {statuses[s.status]}
                            </Badge>
                            {s.status === 'CONFIRMED' && s.lines.some((l) => !l.sentAt) && (
                              <small className={detailClass}>Có món nháp</small>
                            )}
                          </TableCell>
                          <TableCell className="tw:whitespace-normal tw:wrap-anywhere">
                            <div>{highlightMatch(s.table?.name || 'Mang đi', keyword)}</div>
                            <small className={detailClass}>{s.customer ? highlightMatch(s.customer.name, keyword) : 'Khách lẻ'}</small>
                            {s.customer?.phone && <small className={detailClass}>{highlightMatch(s.customer.phone, keyword)}</small>}
                          </TableCell>
                          <TableCell>{highlightMatch(s.createdBy.name, keyword)}</TableCell>
                          {tab !== 'OPEN' && (
                            <TableCell className="tw:tabular-nums">
                              {dateVN(
                                tab === 'COMPLETED'
                                  ? s.payment?.paidAt || s.createdAt
                                  : s.closedAt || s.createdAt,
                              )}
                              {s.payment && (
                                <small className={detailClass}>
                                  {s.payment.method === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}
                                </small>
                              )}
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {loadingHistory && tab !== 'OPEN' && (
                <p className="tw:m-0 tw:px-4 tw:py-6 tw:text-center tw:text-sm tw:text-muted-foreground">
                  Đang tải hóa đơn…
                </p>
              )}
              {tab !== 'OPEN' && historyError && (
                <p className={alertClass} role="alert">Không tải được danh sách hóa đơn. {historyError}</p>
              )}
              {(tab === 'OPEN' || (!loadingHistory && !historyError)) && !shown.length && (
                <p className="tw:m-0 tw:px-4 tw:py-6 tw:text-center tw:text-sm tw:text-muted-foreground">
                  Không có hóa đơn phù hợp điều kiện lọc.
                </p>
              )}
              <Separator />
              {tab === 'OPEN' ? (
                <WorkspacePagination pager={pager} />
              ) : (
                <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3 tw:px-4 tw:py-3 tw:text-xs tw:text-muted-foreground tw:tabular-nums">
                  <span>
                    Hiển thị <strong>{visibleRows.length}</strong> / <strong>{serverTotal.toLocaleString('vi-VN')}</strong> hóa đơn · Trang <strong>{serverPage}</strong> / <strong>{serverTotalPages}</strong>
                  </span>
                  <div className="tw:flex tw:items-center tw:gap-2">
                    <select
                      aria-label="Số dòng mỗi trang"
                      className="tw:h-8 tw:rounded-md tw:border tw:border-input tw:bg-background tw:px-2 tw:text-xs"
                      value={serverPageSize}
                      onChange={(e) => setServerPageSize(Number(e.target.value))}
                    >
                      <option value={20}>20 / trang</option>
                      <option value={50}>50 / trang</option>
                      <option value={100}>100 / trang</option>
                    </select>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={serverPage <= 1 || loadingHistory}
                      onClick={() => setServerPage((p) => Math.max(1, p - 1))}
                    >
                      Trước
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={serverPage >= serverTotalPages || loadingHistory}
                      onClick={() => setServerPage((p) => Math.min(serverTotalPages, p + 1))}
                    >
                      Sau
                    </Button>
                  </div>
                </div>
              )}
            </Card>
      </section>

      {selectedSale && (
        <SaleSidePeek
          key={selectedSale.id}
          sale={selectedSale}
          user={user}
          onClose={() => setSelectedId('')}
          onOpenEditor={(sale) => open(sale)}
        />
      )}
    </div>
  );
}
