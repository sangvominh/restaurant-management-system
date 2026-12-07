'use client';
import { confirmDialog } from './confirm-dialog';
/**
 * FILE: receipt-workspace.tsx
 * VAI TRÒ: Không gian làm việc quản lý phiếu nhập kho (dùng chung cho cả Phiếu nhập nguyên liệu và Phiếu nhập thành phẩm mua sẵn) gồm danh sách, lọc nâng cao, xem nhanh, ghi sổ và xuất Excel.
 * LUỒNG NGHIỆP VỤ: Được gọi từ `inventory-app.tsx` (NVL) và `product-receipts.tsx` (TP mua sẵn); kết nối `receipt-editor.tsx`, `receipt-detail.tsx`, `warehouse-excel.ts`.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { api, can, type User } from './catalog-api';
import { Pagination, usePagination } from './list-pagination';
import ReceiptDetail from './receipt-detail';
import ReceiptEditor from './receipt-editor';
import { adaptReceipt, dateTime, money, receiptCatalog, receiptExport, receiptTotal, statusLabel, type ApiReferences, type Receipt, type ReceiptKind } from './receipt-model';
import { exportReceiptsListExcel } from './warehouse-excel';
import { normalizeVi } from './warehouse-values';
import './warehouse-subform.css';

type StockData = { rows: { id: string; stock: string }[] };

/** Màn hình quản lý danh sách phiếu nhập kho theo dạng chia 2 cột (danh sách + khung xem nhanh). */
export default function ReceiptWorkspace({ kind, user }: { kind: ReceiptKind; user: User }) {
  // material: cờ phân biệt NVL vs thành phẩm; endpoint: đường dẫn API tương ứng; canCreate/canPost/canReadStock: kiểm tra quyền bằng hàm can (từ catalog-api.ts)
  const material = kind === 'material';
  const endpoint = material ? 'receipts' : 'product-receipts';
  const title = material ? 'Phiếu nhập nguyên vật liệu' : 'Phiếu nhập thành phẩm mua sẵn';
  const canCreate = can(user, 'receipt:create');
  const canPost = can(user, 'receipt:post');
  const canReadStock = can(user, 'inventory:view');
  // receipts: danh sách phiếu đã chuẩn hóa; refs: danh mục NCC & hàng hóa; stock: tồn kho hiện tại để đối chiếu ở khung chi tiết
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [refs, setRefs] = useState<ApiReferences>({ suppliers: [] });
  const [stock, setStock] = useState<StockData>();
  // loading/busy/error: trạng thái tải/xử lý/lỗi; search/filter/totalOp/totalValue/dateFrom/dateTo/sortBy: các state bộ lọc nâng cao
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [totalOp, setTotalOp] = useState<'gte' | 'gt' | 'lte' | 'lt' | 'eq'>('gte');
  const [totalValue, setTotalValue] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'total_desc' | 'total_asc' | 'supplier_az'>('newest');
  // selected: id phiếu đang mở xem nhanh bên phải; editing: phiếu đang sửa (null = lập mới, undefined = đóng modal)
  const [selected, setSelected] = useState<string>();
  const [editing, setEditing] = useState<Receipt | null | undefined>();
  const searchInput = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLTableElement>(null);

  /** Tải song song danh sách phiếu nhập, danh mục tham chiếu (NCC/mặt hàng) và tồn kho hiện tại để đối chiếu. */
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // Gọi api (từ catalog-api.ts) song song 3 luồng: danh sách phiếu, danh mục tham chiếu (nếu có quyền tạo) và tồn kho (nếu có quyền xem tồn)
      const [documents, references, latestStock] = await Promise.all([
        api<Parameters<typeof adaptReceipt>[0][]>(endpoint),
        canCreate ? api<ApiReferences>(`${endpoint}/references`) : Promise.resolve({ suppliers: [] }),
        canReadStock
          ? api<StockData>(`stock-insights?kind=${material ? 'materials' : 'products'}`).catch(() => undefined)
          : Promise.resolve(undefined),
      ]);
      // Gọi adaptReceipt (từ receipt-model.ts) chuyển dữ liệu API thô về kiểu Receipt thống nhất
      setReceipts(documents.map(adaptReceipt));
      setRefs(references);
      setStock(latestStock);
      // Nếu có quyền xem tồn nhưng API tồn kho bị lỗi nhẹ thì báo nhắc tải lại (không chặn xem danh sách phiếu)
      if (canReadStock && !latestStock) setError('Chưa tải được tồn hiện tại. Bấm Tải lại để đối chiếu.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không tải được phiếu nhập');
    } finally {
      setLoading(false);
    }
  }, [endpoint, canCreate, canReadStock, material]);

  // useEffect chạy ngay khi màn hình mở hoặc đổi loại phiếu (NVL/TP) để gọi load() nạp dữ liệu ban đầu
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Bước 1: Đăng ký phím tắt Ctrl+K hoặc "/" để đưa nhanh con trỏ vào ô tìm kiếm phiếu (tạm tắt khi đang mở modal editing)
  useEffect(() => {
    if (editing !== undefined) return;
    function focusSearch(event: globalThis.KeyboardEvent) {
      // Kiểm tra xem người dùng có đang gõ trong ô input/textarea/select hay không để tránh cướp phím "/"
      const editingText = event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable="true"]');
      if ((event.ctrlKey && event.key.toLowerCase() === 'k') || (!editingText && event.key === '/')) {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, [editing]);

  // [REUSE-LIST-SEARCH]: Lọc nâng cao trực tiếp trên danh sách đã tải trong RAM, KHÔNG gọi lại SQL mỗi lần gõ phím
  // useMemo chỉ tính lại khi danh sách receipts hoặc bất kỳ tiêu chí lọc/sắp xếp nào thay đổi
  const shown = useMemo(() => {
    // Gọi normalizeVi (từ warehouse-values.ts) chuẩn hóa từ khóa tìm kiếm không dấu
    const keyword = normalizeVi(search);
    const numTarget = totalValue.trim() === '' ? null : Number(totalValue);
    const filtered = receipts.filter(doc => {
      // Lọc theo trạng thái phiếu (DRAFT / POSTED)
      if (filter && doc.status !== filter) return false;
      // Lọc theo từ khóa trên số phiếu, tên NCC, người lập và toàn bộ mã/tên/lô dòng hàng
      if (keyword && !normalizeVi([
        doc.code, doc.supplier.name, doc.createdBy.name,
        ...doc.lines.map(line => `${line.item.code ?? ''} ${line.item.name} ${line.lotCode}`),
      ].join(' ')).includes(keyword)) return false;

      // Lọc theo ngưỡng tổng tiền: gọi receiptTotal (từ receipt-model.ts) rồi so sánh theo toán tử totalOp (>=, >, <=, <, =)
      if (numTarget !== null && !Number.isNaN(numTarget)) {
        const total = receiptTotal(doc.lines);
        if (totalOp === 'gte' && !(total >= numTarget)) return false;
        if (totalOp === 'gt' && !(total > numTarget)) return false;
        if (totalOp === 'lte' && !(total <= numTarget)) return false;
        if (totalOp === 'lt' && !(total < numTarget)) return false;
        if (totalOp === 'eq' && !(total === numTarget)) return false;
      }

      // Lọc theo khoảng ngày lập/nhập (so sánh chuỗi YYYY-MM-DD)
      if (dateFrom) {
        const docDay = doc.receivedAt.slice(0, 10);
        if (docDay < dateFrom) return false;
      }
      if (dateTo) {
        const docDay = doc.receivedAt.slice(0, 10);
        if (docDay > dateTo) return false;
      }
      return true;
    });

    // Sắp xếp kết quả lọc theo lựa chọn sortBy (mặc định giữ thứ tự mới nhất từ API)
    const sorted = [...filtered];
    if (sortBy === 'total_desc') sorted.sort((a, b) => receiptTotal(b.lines) - receiptTotal(a.lines));
    else if (sortBy === 'total_asc') sorted.sort((a, b) => receiptTotal(a.lines) - receiptTotal(b.lines));
    else if (sortBy === 'supplier_az') sorted.sort((a, b) => a.supplier.name.localeCompare(b.supplier.name, 'vi'));
    return sorted;
  }, [receipts, search, filter, totalOp, totalValue, dateFrom, dateTo, sortBy]);

  // Gọi usePagination (từ list-pagination.tsx) cắt trang danh sách shown; tự reset về trang 1 khi bộ lọc đổi
  const pager = usePagination(shown, `${search}:${filter}:${totalOp}:${totalValue}:${dateFrom}:${dateTo}:${sortBy}`);
  // current: phiếu đang chọn xem chi tiết bên phải; catalog: danh mục mặt hàng kèm giá nhập gần nhất (gọi receiptCatalog từ receipt-model.ts)
  const current = shown.find(doc => doc.id === selected);
  const catalog = useMemo(() => receiptCatalog((material ? refs.materials : refs.products) ?? [], receipts), [material, refs, receipts]);
  // canEdit: cho phép sửa/xóa nháp nếu có quyền tạo và là người lập phiếu (hoặc có quyền ghi sổ / là phiếu thành phẩm)
  const canEdit = current && canCreate && (!material || canPost || current.createdBy.accountId === user.id);

  /** Ghi sổ nhập kho (POST /post) để tăng tồn thực tế hoặc xóa phiếu nháp (DELETE), sau đó tải lại toàn bộ dữ liệu. */
  // [REALTIME-SYNC]: Ghi nghiệp vụ xuống DB và đồng bộ lại dữ liệu thực tế ngay lập tức (không dùng cache cũ trong phiên làm việc)
  async function changeStatus(doc: Receipt, post: boolean) {
    const message = post ? `Xác nhận ghi sổ ${doc.code} và tăng tồn kho?` : `Xóa phiếu nháp ${doc.code}?`;
    if (!(await confirmDialog(message))) return;
    setBusy(true);
    try {
      // Gọi api (từ catalog-api.ts): POST .../post nếu ghi sổ, ngược lại DELETE xóa nháp
      await api(`${endpoint}/${doc.id}${post ? '/post' : ''}`, post ? 'POST' : 'DELETE');
      // Nếu ghi sổ thì bỏ lọc trạng thái để phiếu vẫn hiển thị; nếu xóa thì đóng khung chi tiết bên phải
      if (post) setFilter('');
      else setSelected(undefined);
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không xử lý được phiếu');
    } finally {
      setBusy(false);
    }
  }

  /** Điều hướng danh sách phiếu bằng bàn phím (mũi tên Lên/Xuống chọn dòng, Escape đóng khung chi tiết). */
  function handleKeyboard(event: KeyboardEvent<HTMLElement>) {
    // Bỏ qua nếu đang mở modal sửa/lập phiếu hoặc đang bận gửi API
    if (editing !== undefined || busy || event.defaultPrevented) return;
    const typing = event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable="true"]');
    // Nhấn Escape khi đang mở khung xem nhanh: đóng khung chi tiết và đưa focus về bảng danh sách
    if (event.key === 'Escape' && current) {
      event.preventDefault();
      setSelected(undefined);
      list.current?.focus();
      return;
    }
    // Bỏ qua nếu đang gõ trong ô nhập hoặc phím không thuộc nhóm điều hướng
    if (typing || !['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key) || (event.key === 'Enter' && (event.target as HTMLElement).closest('button'))) return;
    if (!pager.rows.length) return;
    event.preventDefault();
    // Tính chỉ số dòng kế tiếp trong trang hiện tại (pager.rows), chọn phiếu đó và focus nút số phiếu tương ứng
    const index = pager.rows.findIndex(doc => doc.id === selected);
    const offset = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    const nextIndex = index < 0 ? 0 : Math.min(pager.rows.length - 1, Math.max(0, index + offset));
    setSelected(pager.rows[nextIndex].id);
    list.current?.querySelectorAll<HTMLButtonElement>('tbody button')[nextIndex]?.focus();
  }

  return <section className="panel" aria-label={title} onKeyDown={handleKeyboard}>
    <div className="list-controls">
      <div className="filters">
        <button disabled={loading || busy} onClick={() => void load()}>Tải lại</button>
        <input ref={searchInput} aria-label="Tìm phiếu nhập" placeholder="Tìm số phiếu, nhà cung cấp, lô…" value={search} onChange={event => setSearch(event.target.value)} />
        <select aria-label="Lọc trạng thái" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">Mọi trạng thái</option>
          <option value="DRAFT">Nháp</option>
          <option value="POSTED">Đã nhập kho</option>
        </select>
      </div>
      <div className="receipt-toolbar-actions">
        <button disabled={loading || !shown.length} onClick={() => exportReceiptsListExcel(shown.map(receiptExport), kind)}>Xuất Excel (.xlsx)</button>
        {canCreate && <button className="primary" disabled={loading || busy || !catalog.length || !refs.suppliers.length} onClick={() => setEditing(null)}>Lập phiếu nhập</button>}
      </div>
    </div>
    <div className="receipt-advanced-filters tw:mb-3 tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:rounded-lg tw:border tw:border-solid tw:border-border tw:bg-card tw:p-3 tw:text-xs" aria-label="Tìm kiếm nâng cao phiếu nhập">
      <strong className="tw:text-foreground">Lọc nâng cao:</strong>
      <select aria-label="Toán tử tổng tiền" className="tw:h-8 tw:rounded tw:border tw:border-border tw:bg-background tw:px-2" value={totalOp} onChange={e => setTotalOp(e.target.value as typeof totalOp)}>
        <option value="gte">Tổng tiền ≥</option>
        <option value="gt">Tổng tiền &gt;</option>
        <option value="lte">Tổng tiền ≤</option>
        <option value="lt">Tổng tiền &lt;</option>
        <option value="eq">Tổng tiền =</option>
      </select>
      <input type="number" min="0" step="10000" aria-label="Giá trị tổng tiền" placeholder="Nhập số tiền (₫)…" className="tw:h-8 tw:w-36 tw:rounded tw:border tw:border-border tw:bg-background tw:px-2" value={totalValue} onChange={e => setTotalValue(e.target.value)} />
      <label className="tw:flex tw:items-center tw:gap-1">Từ ngày<input type="date" className="tw:h-8 tw:rounded tw:border tw:border-border tw:bg-background tw:px-2" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></label>
      <label className="tw:flex tw:items-center tw:gap-1">Đến ngày<input type="date" min={dateFrom || undefined} className="tw:h-8 tw:rounded tw:border tw:border-border tw:bg-background tw:px-2" value={dateTo} onChange={e => setDateTo(e.target.value)} /></label>
      <select aria-label="Sắp xếp phiếu nhập" className="tw:h-8 tw:rounded tw:border tw:border-border tw:bg-background tw:px-2" value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}>
        <option value="newest">Mới nhất</option>
        <option value="total_desc">Tổng tiền cao → thấp</option>
        <option value="total_asc">Tổng tiền thấp → cao</option>
        <option value="supplier_az">Nhà cung cấp A → Z</option>
      </select>
      {(totalValue || dateFrom || dateTo || sortBy !== 'newest') && (
        <button type="button" onClick={() => { setTotalValue(''); setDateFrom(''); setDateTo(''); setSortBy('newest'); }}>Xóa lọc nâng cao</button>
      )}
    </div>
    {canCreate && !loading && (!catalog.length || !refs.suppliers.length) && <p className="hint">Cần có nhà cung cấp và {material ? 'nguyên vật liệu' : 'thành phẩm nguồn nhập trực tiếp'} đang hoạt động.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {loading && <p role="status">Đang tải dữ liệu…</p>}
    <div className={`receipt-split-layout${current ? ' has-peek' : ''}`}>
      <div className="receipt-main-pane">
        <div className="table-wrap">
          <table className="receipt-main-table" ref={list} tabIndex={0} aria-label="Danh sách phiếu nhập">
            <thead><tr><th>Số phiếu</th><th className="col-money">Tổng tiền</th><th>Nhà cung cấp</th><th>Trạng thái</th></tr></thead>
            <tbody>{pager.rows.map(doc => <tr key={doc.id} className={`receipt-row${doc.id === selected ? ' is-selected' : ''}`} onClick={event => {
              setSelected(doc.id);
              event.currentTarget.querySelector('button')?.focus();
            }}>
              <td><button type="button" className="text-button" aria-pressed={doc.id === selected} onClick={() => setSelected(doc.id)}>{doc.code}</button><small>{dateTime(doc.receivedAt)}</small></td>
              <td className="col-money"><strong>{money(receiptTotal(doc.lines))}</strong></td>
              <td>{doc.supplier.name}</td>
              <td>{statusLabel(doc.status)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {!loading && !shown.length && <p className="empty">Chưa có phiếu phù hợp.</p>}
        {!loading && <Pagination pager={pager} disabled={busy} />}
      </div>
      {current && <ReceiptDetail receipt={current} kind={kind} stock={stock?.rows} busy={busy || loading}
        close={() => setSelected(undefined)}
        edit={canEdit ? () => setEditing(current) : undefined}
        remove={canEdit ? () => void changeStatus(current, false) : undefined}
        post={canPost ? () => void changeStatus(current, true) : undefined} />}
    </div>
    {editing !== undefined && <ReceiptEditor receipt={editing} kind={kind} endpoint={endpoint} items={catalog} suppliers={refs.suppliers}
      otherLots={receipts.filter(doc => doc.id !== editing?.id).flatMap(doc => doc.lines)}
      close={() => setEditing(undefined)} saved={async id => {
        setFilter('');
        setSearch('');
        setSelected(id);
        await load();
      }} />}
  </section>;
}
