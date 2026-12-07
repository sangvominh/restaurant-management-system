'use client';
import { confirmDialog } from './confirm-dialog';
/**
 * FILE: warehouse-app.tsx
 * VAI TRÒ: Khung ứng dụng chính của cổng Kho & Chế biến: thanh điều hướng theo quyền, chuyển đổi giữa các phân hệ nghiệp vụ và màn hình quản lý Danh mục (đơn vị, phân loại, NVL, NCC, thành phẩm).
 * LUỒNG NGHIỆP VỤ: Được gọi từ `warehouse-session.tsx` sau khi đăng nhập; điều phối sang `inventory-app.tsx`, `production-app.tsx`, `finished-app.tsx`, `product-receipts.tsx` và gọi API `catalog/*`.
 */
import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, can, readRights, type Kind, type CatalogItem, type User } from './catalog-api';
import InventoryApp from './inventory-app';
import ProductionApp from './production-app';
import FinishedApp from './finished-app';
import ProductReceipts from './product-receipts';
import { NavIcon, Drawer, Modal } from './workspace-ui';
import { usePagination, Pagination } from './list-pagination';
import { StatusBadge } from './status-ui';
import LabelPrint, { type StockLabel } from './label-print';
const titles: Record<Kind, string> = { units: 'Đơn vị tính', categories: 'Phân loại', materials: 'Nguyên vật liệu', suppliers: 'Nhà cung cấp', products: 'Thành phẩm' };
type Data = Record<Kind, CatalogItem[]>;
const workspaceContainer = 'tw:w-full tw:max-w-[1440px] tw:mx-auto tw:px-6';
const initialData: Data = { units: [], categories: [], materials: [], suppliers: [], products: [] };
const format = (value?: string) => Number(value || 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 });
/** Component vỏ ứng dụng Kho & Chế biến: phân quyền menu, tải danh mục và render module nghiệp vụ đang chọn. */
export default function WarehouseApp({ user, logout, busy }: { user: User; logout: () => Promise<void>; busy: boolean }) {
  // Bước 1: Xác định các tab danh mục được phép truy cập (gọi can và readRights từ catalog-api.ts) và màn hình mặc định phù hợp vai trò
  const pages = (Object.keys(titles) as Kind[]).filter(key => can(user, 'catalog:manage', 'product:manage') && can(user, ...readRights[key]));
  // operation: phân hệ đang mở (catalog/receipts/inventory/orders/boms/exports/finished/report); section: tab danh mục đang mở
  const [operation, setOperation] = useState<'catalog' | 'productReceipts' | 'receipts' | 'inventory' | 'boms' | 'orders' | 'exports' | 'finished' | 'report'>(can(user, 'production:manage') && !can(user, 'catalog:manage') ? 'orders' : can(user, 'production:perform') && !can(user, 'production:manage', 'catalog:manage') ? 'orders' : can(user, 'receipt:create', 'receipt:post') ? 'receipts' : can(user, 'bom:manage') ? 'boms' : can(user, 'production:manage', 'material:approve', 'production:inspect', 'waste:approve', 'material:request', 'waste:request') ? 'orders' : can(user, 'receipt:create', 'receipt:post') ? 'receipts' : can(user, 'inventory:view') ? 'inventory' : can(user, 'export:request', 'export:approve') ? 'exports' : can(user, 'report:stock') ? 'report' : can(user, 'material:view') ? 'orders' : 'catalog');
  const [section, setSection] = useState<Kind>(can(user, 'product:manage') && !can(user, 'catalog:manage') ? 'products' : pages[0] || 'units');
  // data: kho lưu 5 mảng danh mục; label: tem đang mở in; formulaProductId: thành phẩm đang mở xem công thức; editing/deleting: bản ghi đang sửa/xóa
  const [data, setData] = useState<Data>(initialData);
  const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [search, setSearch] = useState(''); const [filter, setFilter] = useState('');
  const [label, setLabel] = useState<StockLabel>();
  const [formulaProductId, setFormulaProductId] = useState<string>();
  const [editing, setEditing] = useState<CatalogItem | null | undefined>(); const [deleting, setDeleting] = useState<string>();
  const pageKey = pages.join(',');
  // sequence: bộ đếm chống race-condition để phản hồi API cũ không ghi đè phản hồi mới hơn
  const sequence = useRef(0);
  /** Tải song song tất cả các bảng danh mục người dùng có quyền xem, có bảo vệ race-condition bằng biến sequence. */
  const load = useCallback(async () => {
    const request = ++sequence.current; setLoading(true); setError('');
    try {
      // Gọi api (từ catalog-api.ts) song song cho từng loại danh mục có trong pageKey
      const entries = await Promise.all(pageKey.split(',').filter(Boolean).map(async key => [key, await api<CatalogItem[]>(`catalog/${key}`)] as const));
      if (request === sequence.current) setData({ ...initialData, ...Object.fromEntries(entries) });
    } catch (err) { if (request === sequence.current) setError(err instanceof Error ? err.message : 'Không tải được dữ liệu'); }
    finally { if (request === sequence.current) setLoading(false); }
  }, [pageKey]);
  // Bước 2: Tự động tải lại danh mục mỗi khi người dùng mở màn hình Danh mục (hủy request cũ khi rời tab)
  useEffect(() => { const pending = sequence; const initial = window.setTimeout(() => { if (operation === 'catalog') void load(); }, 0); return () => { window.clearTimeout(initial); pending.current++; }; }, [load, operation]);
  // editable: kiểm tra bằng can (từ catalog-api.ts) xem người dùng có quyền thêm/sửa/xóa ở tab danh mục hiện tại không
  const editable = section === 'products' ? can(user, 'catalog:manage', 'product:manage') : can(user, 'catalog:manage');
  // [REUSE-LIST-SEARCH]: Lọc danh sách danh mục ngay trên RAM theo từ khóa mã/tên/ký hiệu/phân loại và bộ lọc trạng thái
  const rows = data[section].filter(row => `${row.code || ''} ${row.name} ${row.symbol || ''} ${row.category?.name || ''}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')) && (!filter || (section === 'categories' ? row.objectType : row.status) === filter));
  // Gọi usePagination (từ list-pagination.tsx) cắt trang danh sách danh mục đã lọc
  const pager = usePagination(rows, `${section}:${search}:${filter}`);
  /** Xóa một bản ghi danh mục sau khi người dùng xác nhận và tải lại danh sách mới. */
  async function remove(row: CatalogItem) {
    if (!(await confirmDialog(`Xóa ${row.name}? Bản ghi đã được sử dụng trong nghiệp vụ sẽ không xóa được.`))) return;
    setDeleting(row.id); setError('');
    try {
      // Gọi api (từ catalog-api.ts) gửi DELETE xóa bản ghi danh mục theo loại section và id
      await api(`catalog/${section}/${row.id}`, 'DELETE');
      // [REALTIME-SYNC]: Tải lại danh mục mới nhất từ DB sau khi xóa thành công
      await load();
    }
    catch (err) { setError(err instanceof Error ? err.message : 'Không xóa được'); }
    finally { setDeleting(undefined); }
  }
  /** Chuyển sang một tab danh mục cụ thể và xóa trắng ô tìm kiếm/bộ lọc. */
  function navigate(key: Kind) { setOperation('catalog'); setSection(key); setSearch(''); setFilter(''); }
  const formulaProduct = data.products.find(p => p.id === formulaProductId);
  const hasState = ['materials', 'suppliers', 'products'].includes(section);
  // Bước 3: Xây dựng cây menu 2 tầng (nhóm lớn trên header + tab con bên dưới) lọc theo quyền (hàm can từ catalog-api.ts)
  const groups = [
    { id: 'stock' as const, title: 'Kho hàng', items: [
      { key: 'orders', label: 'Phiếu cấp / hoàn NVL', show: can(user, 'material:view') && !can(user, 'production:manage', 'production:perform', 'production:inspect', 'material:approve', 'waste:approve', 'material:request', 'waste:request') },
      { key: 'productReceipts', label: 'Nhập thành phẩm trực tiếp', show: can(user, 'receipt:create', 'receipt:post') },
      { key: 'receipts', label: 'Nhập nguyên liệu', show: can(user, 'receipt:create', 'receipt:post') },
      { key: 'inventory', label: 'Tồn nguyên liệu', show: can(user, 'inventory:view') },
      { key: 'finished', label: 'Tồn thành phẩm', show: can(user, 'inventory:view') },
      { key: 'exports', label: 'Xuất TP sang cửa hàng', show: can(user, 'export:request', 'export:approve') },
    ] },
    { id: 'kitchen' as const, title: 'Khu làm việc chế biến', items: [
      { key: 'orders', label: 'Lệnh chế biến', show: can(user, 'production:manage', 'production:perform', 'material:approve', 'production:inspect', 'waste:approve', 'material:request', 'waste:request') },
      { key: 'boms', label: 'Công thức', show: can(user, 'bom:manage', 'production:manage') },
    ] },
    { id: 'catalog' as const, title: 'Danh mục', items: pages.map(key => ({ key, label: titles[key], show: true })) },
    { id: 'report' as const, title: 'Báo cáo', items: [{ key: 'report', label: 'Thống kê & kế hoạch', show: can(user, 'report:stock') }] },
  ].map(g => ({ ...g, items: g.items.filter(i => i.show) })).filter(g => g.items.length);
  const activeGroup = groups.find(g => operation === 'catalog' ? g.id === 'catalog' : g.items.some(i => i.key === operation)) || groups[0];
  /** Điều hướng tới mục chức năng (nếu key thuộc danh mục titles thì mở tab danh mục, ngược lại chuyển sang phân hệ nghiệp vụ). */
  function openItem(key: string) {
    if (key in titles) navigate(key as Kind);
    else setOperation(key as Exclude<typeof operation, 'catalog'>);
  }

  return <div className="warehouse-shell tw:min-h-screen tw:bg-[#fafafa]">
    <header className="tw:sticky tw:top-0 tw:z-10 tw:m-0 tw:block tw:border-b tw:border-solid tw:border-neutral-200 tw:h-14 tw:bg-white/90 tw:backdrop-blur-md tw:font-sans tw:text-neutral-950">
      <div className={`${workspaceContainer} tw:flex tw:h-full tw:items-center tw:max-sm:px-2`}>
        <div className="tw:flex tw:shrink-0 tw:items-center">
          <span className="tw:mr-2 tw:flex tw:h-[26px] tw:w-[26px] tw:shrink-0 tw:items-center tw:justify-center tw:rounded-[7px] tw:bg-neutral-950 tw:text-white tw:shadow-xs">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
              <path d="M7.1 1c.4 2.2 1.7 3.1 2.8 4.4.9 1 1.5 2 1.5 3.3a4.4 4.4 0 0 1-8.8 0c0-1.6.8-3 2.1-4.1-.1 1 .3 1.5.8 1.8 1.2-1.4 1.7-3.2 1.6-5.4Z" />
              <path fill="#f97316" d="M7.4 7.5c.2 1.2 1.4 1.7 1.4 2.8a1.8 1.8 0 0 1-3.6 0c0-.9.8-1.4 1.3-2 .1.4.2.6.4.8.3-.5.5-1 .5-1.6Z" />
            </svg>
          </span>
          <span className="tw:text-[15px] tw:leading-none tw:font-semibold tw:tracking-[-0.03em] tw:whitespace-nowrap tw:text-neutral-950">bbqHouse</span>
          <span aria-hidden="true" className="tw:mx-1.5 tw:max-sm:hidden tw:text-base tw:font-light tw:text-neutral-300 tw:select-none">/</span>
          <span className="tw:rounded-md tw:border tw:border-solid tw:border-neutral-200/80 tw:max-sm:hidden tw:bg-neutral-100 tw:px-2 tw:py-0.5 tw:text-xs tw:font-medium tw:whitespace-nowrap tw:text-neutral-600">Kho &amp; Chế biến</span>
        </div>
        <span aria-hidden="true" className="tw:mx-3 tw:h-5 tw:w-px tw:shrink-0 tw:bg-neutral-200 tw:max-sm:mx-2" />
        <nav className="tw:flex tw:h-full tw:min-w-0 tw:flex-1 tw:gap-4 tw:overflow-x-auto tw:[scrollbar-width:none]" aria-label="Nhóm công việc">
          {groups.map(g => (
            <Button
              key={g.id}
              type="button"
              variant="ghost"
              size="sm"
              aria-current={activeGroup?.id === g.id ? 'page' : undefined}
              className="tw:h-full tw:rounded-none tw:border-b-2 tw:border-solid tw:border-transparent tw:bg-transparent tw:px-3 tw:text-muted-foreground tw:hover:bg-transparent tw:hover:text-neutral-950 tw:focus-visible:ring-inset tw:aria-[current=page]:border-neutral-950 tw:aria-[current=page]:text-neutral-950"
              onClick={() => openItem(g.items[0].key)}
            >
              <NavIcon name={g.id} />
              {g.title}
            </Button>
          ))}
        </nav>
        <div className="tw:flex tw:ml-2 tw:shrink-0 tw:items-center tw:gap-3">
          <div className="tw:hidden tw:max-w-36 tw:text-right tw:lg:block">
            <strong className="tw:block tw:truncate tw:text-label-sm" title={user.name}>{user.name}</strong>
            <small className="tw:m-0 tw:block tw:truncate tw:text-xs tw:text-muted-foreground" title={user.username}>{user.username}</small>
          </div>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void logout()}>Đăng xuất</Button>
        </div>
      </div>
    </header>
    <main className={`${workspaceContainer} tw:py-6 tw:[&_.table-wrap]:rounded-lg tw:[&_.table-wrap]:border tw:[&_.table-wrap]:border-solid tw:[&_.table-wrap]:border-neutral-200 tw:[&_.table-wrap]:bg-white`}>
      {activeGroup && (
        <nav className="tw:mb-4 tw:flex tw:gap-1 tw:overflow-x-auto tw:rounded-lg tw:border tw:border-solid tw:border-neutral-200 tw:bg-white tw:p-1" aria-label="Chức năng">
          {activeGroup.items.map(i => (
            <Button
              key={i.key}
              type="button"
              variant="ghost"
              aria-current={(operation === 'catalog' ? section === i.key : operation === i.key) ? 'page' : undefined}
              className="tw:text-muted-foreground tw:aria-[current=page]:bg-muted tw:aria-[current=page]:text-neutral-950"
              onClick={() => openItem(i.key)}
            >
              {i.label}
            </Button>
          ))}
        </nav>
      )}
      {operation === 'catalog' ? <><h1 className="sr-only">{titles[section]}</h1>
    <section className="panel">
    {['materials', 'products'].includes(section) && (!data.units.length || !data.categories.some(c => c.objectType === (section === 'materials' ? 'MATERIAL' : 'PRODUCT'))) && !loading && !error && <p className="hint">Cần tạo đơn vị tính và phân loại phù hợp trước khi thêm {section === 'materials' ? 'NVL' : 'thành phẩm'}.</p>}
    <div className="list-controls"><div className="filters"><button type="button" disabled={loading || !!deleting} onClick={() => void load()}>Tải lại</button><input aria-label="Tìm kiếm" placeholder="Tìm mã, tên hoặc phân loại…" value={search} onChange={e => setSearch(e.target.value)} />{section !== 'units' && <select aria-label="Bộ lọc" value={filter} onChange={e => setFilter(e.target.value)}><option value="">{section === 'categories' ? 'Mọi loại đối tượng' : 'Mọi trạng thái'}</option>{section === 'categories' ? <><option value="MATERIAL">Nguyên vật liệu</option><option value="PRODUCT">Thành phẩm</option></> : <><option value="ACTIVE">Hoạt động</option><option value="INACTIVE">Ngừng sử dụng</option></>}</select>}</div>{editable && <button className="primary" disabled={loading || !!error || (['materials', 'products'].includes(section) && (!data.units.length || !data.categories.some(c => c.objectType === (section === 'materials' ? 'MATERIAL' : 'PRODUCT'))))} onClick={() => setEditing(null)}>+ Thêm mới</button>}</div>
    {error && <p className="error" role="alert">{error}</p>}{loading ? <p className="empty" role="status">Đang tải dữ liệu…</p> : <div className="table-wrap"><table><thead><tr><th>{section === 'units' ? 'Ký hiệu' : section === 'categories' ? 'Loại đối tượng' : 'Mã'}</th><th>Tên</th>{['materials', 'products'].includes(section) && <><th>Đơn vị / Phân loại</th></>}{section === 'products' && <th>Công thức hiện hành</th>}{section === 'suppliers' && <th>Liên hệ</th>}{hasState && <th>Trạng thái</th>}{(editable || ['materials', 'products'].includes(section)) && <th className="row-actions-cell">Thao tác</th>}</tr></thead><tbody>{pager.rows.map(row => <tr key={row.id}><td>{section === 'units' ? row.symbol : section === 'categories' ? row.objectType === 'MATERIAL' ? 'Nguyên vật liệu' : 'Thành phẩm' : row.code}</td><td><strong>{row.name}</strong></td>{['materials', 'products'].includes(section) && <><td>{row.unit?.name}<small>{row.category?.name}</small></td></>}{section === 'products' && <td>{row.supplyType === 'PURCHASED' ? <small>Nhập trực tiếp<small>Không dùng công thức</small></small> : row.currentBom ? <><button className="formula-link" onClick={() => setFormulaProductId(row.id)}>Công thức v{row.currentBom.version} →</button>{row.currentBom.lines.some(l => l.material.status !== 'ACTIVE') && <small className="danger">Có nguyên liệu ngừng sử dụng</small>}</> : <small className="formula-missing">Chưa có công thức hiệu lực<small>Chưa thể giao chế biến</small></small>}</td>}{section === 'suppliers' && <td>{row.phone || '—'}<small>{row.address}</small></td>}{hasState && <td><StatusBadge area="catalog" code={row.status || 'INACTIVE'} /></td>}{(editable || ['materials', 'products'].includes(section)) && <td className="row-actions-cell"><div className="row-actions">{['materials', 'products'].includes(section) && <button className="row-primary" onClick={() => setLabel({ reference: row.id, name: row.name, code: row.code || row.id, kind: section === 'materials' ? 'Nguyên liệu' : 'Thành phẩm' })}>In tem</button>}{editable && <>{row.canEdit !== false && <button className="row-primary" disabled={!!deleting} onClick={() => setEditing(row)}>{'Sửa thông tin'}</button>}{row.canDelete !== false && <button className="row-delete" title={`Xóa ${row.name}`} aria-label={`Xóa ${row.name}`} disabled={!!deleting} onClick={() => void remove(row)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7" /></svg></button>}{row.canEdit === false && row.canDelete === false && <small>Đã sử dụng · chỉ xem</small>}</>}</div></td>}</tr>)}{!rows.length && <tr><td colSpan={8} className="empty">{error ? 'Không tải được dữ liệu.' : 'Chưa có dữ liệu phù hợp.'}</td></tr>}</tbody></table></div>}<Pagination pager={pager} disabled={loading || !!deleting} /></section>
      </> : <><h1 className="sr-only">{activeGroup?.items.find(i => i.key === operation)?.label}</h1>{operation === 'productReceipts' ? <ProductReceipts user={user} /> : operation === 'exports' || operation === 'finished' || operation === 'report' ? <FinishedApp key={operation} mode={operation} user={user} /> : operation === 'boms' || operation === 'orders' ? <ProductionApp key={operation} user={user} mode={operation} /> : <InventoryApp key={operation} user={user} mode={operation} />}</>}
    </main>
    {label && <Drawer title="In tem mặt hàng" onClose={() => setLabel(undefined)}><LabelPrint label={label} /></Drawer>}{formulaProduct?.currentBom && <Drawer title={`Công thức hiện hành · ${formulaProduct.name}`} onClose={() => setFormulaProductId(undefined)}><div className="formula-meta"><strong>Phiên bản v{formulaProduct.currentBom.version} · Định mức cho {format(formulaProduct.currentBom.outputQuantity)} {formulaProduct.unit?.symbol}</strong><span>Hiệu lực từ {new Date(formulaProduct.currentBom.effectiveAt).toLocaleString('vi-VN')}</span></div><div className="table-wrap"><table><thead><tr><th>Nguyên liệu</th><th>Định mức</th></tr></thead><tbody>{formulaProduct.currentBom.lines.map(l => <tr key={l.id}><td>{l.material.name}{l.material.status !== 'ACTIVE' && <small className="danger">Ngừng sử dụng</small>}</td><td>{format(l.quantity)} {l.material.unit.symbol}</td></tr>)}</tbody></table></div></Drawer>}{editing !== undefined && <Editor key={section + ':' + (editing?.id || 'new')} kind={section} item={editing} data={data} close={() => setEditing(undefined)} saved={load} />}</div>;
}

/** Hộp thoại thêm mới hoặc cập nhật một bản ghi danh mục, tự ẩn các trường bị khóa khi sửa. */
function Editor({ kind, item, data, close, saved }: { kind: Kind; item: CatalogItem | null; data: Data; close: () => void; saved: () => Promise<void> }) {
  // values: bộ giá trị form khởi tạo từ bản ghi item (khi sửa) hoặc giá trị mặc định (khi thêm mới)
  const [values, setValues] = useState<Record<string, string>>({ supplyType: item?.supplyType || 'PRODUCED', name: item?.name || '', code: item?.code || '', symbol: item?.symbol || '', objectType: item?.objectType || 'MATERIAL', unitId: item?.unitId || '', categoryId: item?.categoryId || '', status: item?.status || 'ACTIVE', phone: item?.phone || '', address: item?.address || '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  /** Render một trường nhập liệu hoặc dropdown, tự động ẩn nếu trường đó không được phép sửa sau khi tạo. */
  function field(name: string, label: string, options?: { value: string; label: string }[], optional = false, step?: string) {
    // Khóa các trường định danh cốt lõi khi sửa (VD: mã/tên/đơn vị/nguồn của NVL-TP, mã/tên NCC, loại đối tượng của phân loại đã dùng)
    const locked = !!item && ((['materials', 'products'].includes(kind) && ['code', 'name', 'unitId', 'supplyType'].includes(name)) || (kind === 'suppliers' && ['code', 'name'].includes(name)) || (kind === 'categories' && name === 'objectType' && item.canDelete === false));
    if (locked) return null;
    // Nếu có options thì render <select>, ngược lại render <input> với giới hạn maxLength theo loại trường
    return <div className={`field field-${name}`} key={name}><label htmlFor={`field-${name}`}>{label}{optional ? ' (không bắt buộc)' : ''}</label>{options ? <select id={`field-${name}`} disabled={locked} required={!optional} value={values[name]} onChange={e => setValues({ ...values, [name]: e.target.value })}><option value="">Chọn…</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select> : <input id={`field-${name}`} readOnly={locked} required={!optional} maxLength={name === 'symbol' || name === 'phone' ? 20 : name === 'address' ? 500 : 200} value={values[name]} type={step ? 'number' : 'text'} min={step ? '0' : undefined} step={step} onChange={e => setValues({ ...values, [name]: e.target.value })} />}</div>;
  }
  /** Đóng gói payload theo loại danh mục, gửi POST/PUT tới API và tải lại dữ liệu mới. */
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    // Tùy loại danh mục (kind) chỉ gửi đúng các trường hợp lệ để khớp DTO phía backend
    const body = kind === 'units' ? { name: values.name, symbol: values.symbol } : kind === 'categories' ? { name: values.name, objectType: values.objectType } : kind === 'suppliers' ? { ...(item ? { code: values.code } : {}), name: values.name, phone: values.phone, address: values.address, status: values.status } : { ...(!item && ['materials', 'products'].includes(kind) ? {} : { code: values.code }), name: values.name, unitId: values.unitId, categoryId: values.categoryId, status: values.status, ...(kind === 'products' ? { supplyType: values.supplyType } : {}) };
    try {
      // Gọi api (từ catalog-api.ts): PUT nếu đang sửa bản ghi item, POST nếu tạo mới
      await api(item ? `catalog/${kind}/${item.id}` : `catalog/${kind}`, item ? 'PUT' : 'POST', body);
      // [REALTIME-SYNC]: Đồng bộ lại danh sách danh mục sau khi thêm/cập nhật thành công
      await saved();
      close();
    }
    catch (err) { setError(err instanceof Error ? err.message : 'Không lưu được dữ liệu'); }
    finally { setBusy(false); }
  }
  return <Modal title={`${item ? 'Cập nhật' : 'Thêm mới'} · ${titles[kind]}`} onClose={close} locked={busy}><form onSubmit={submit}><fieldset disabled={busy}>{!item && kind === 'products' && <p className="auto-meta"><span>Mã thành phẩm tự cấp khi lưu. Chọn nguồn đúng ngay khi tạo; nguồn không đổi sau khi lưu. Giá bán được quản lý nhà hàng thiết lập tại web nhà hàng.</span></p>}{item && ['materials', 'products', 'suppliers'].includes(kind) && <p className="auto-meta"><strong>{item.name}</strong><span>{item.code}{item.unit ? ` · ${item.unit.name}` : ''}{kind === 'products' ? item.supplyType === 'PURCHASED' ? ' · Nhập trực tiếp' : ' · Tự chế biến' : ''}</span></p>}<div className={`form-grid catalog-fields catalog-${kind}`}>{!['units', 'categories'].includes(kind) && !!item && field('code', 'Mã')}{field('name', kind === 'products' ? 'Tên thành phẩm' : 'Tên')}{kind === 'units' && field('symbol', 'Ký hiệu')}{kind === 'categories' && field('objectType', 'Dành cho', [{ value: 'MATERIAL', label: 'Nguyên vật liệu' }, { value: 'PRODUCT', label: 'Thành phẩm' }])}{['materials', 'products'].includes(kind) && <>{field('unitId', 'Đơn vị cơ sở', data.units.map(u => ({ value: u.id, label: `${u.name} (${u.symbol})` })))}{field('categoryId', 'Phân loại', data.categories.filter(c => c.objectType === (kind === 'materials' ? 'MATERIAL' : 'PRODUCT')).map(c => ({ value: c.id, label: c.name })))}</>}{kind === 'products' && field('supplyType', 'Nguồn thành phẩm', [{ value: 'PRODUCED', label: 'Tự chế biến: cần công thức và nghiệm thu' }, { value: 'PURCHASED', label: 'Nhập trực tiếp: không qua chế biến' }])}{kind === 'suppliers' && <>{field('phone', 'Điện thoại', undefined, true)}{field('address', 'Địa chỉ', undefined, true)}</>}{!['units', 'categories'].includes(kind) && field('status', 'Trạng thái', [{ value: 'ACTIVE', label: 'Hoạt động' }, { value: 'INACTIVE', label: 'Ngừng sử dụng' }])}</div>{error && <p className="error" role="alert">{error}</p>}<div className="dialog-actions"><button type="button" onClick={close}>Hủy</button><button className="primary">{busy ? 'Đang lưu…' : 'Lưu'}</button></div></fieldset></form></Modal>;
}
