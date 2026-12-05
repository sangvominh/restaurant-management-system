'use client';
/**
 * FILE: sales-settings.tsx
 * VAI TRÒ: Màn hình Cài đặt Nhà hàng gồm 2 mục: Thiết lập giá bán món ăn (`product:price`) và Tùy chỉnh Sơ đồ bàn & Khu vực (`dining:manage`).
 * LUỒNG NGHIỆP VỤ: Gọi API `GET settings/products`, `PUT products/:id/price` để cập nhật giá bán chung; nhúng `TablesPanel` ở chế độ `editMode` cho mục sơ đồ bàn.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, can, money, type DiningTable, type Product, type Sale, type User } from './sales-api';
import { Drawer } from './document-ui';
import { Pagination, usePagination } from './list-pagination';
import TablesPanel from './tables-panel';
type Item = Pick<Product, 'id' | 'code' | 'name' | 'sellingPrice' | 'unit' | 'category'> & { status: string };
/**
 * Component cài đặt giá bán thực đơn và chuyển sang chế độ chỉnh sửa sơ đồ mặt bằng nhà hàng.
 */
export default function SalesSettings({
  saved,
  tables,
  sales,
  user,
  loadingTables,
  open,
  create,
}: {
  saved: () => Promise<void>;
  tables: DiningTable[];
  sales: Sale[];
  user: User;
  loadingTables: boolean;
  open: (sale: Sale) => void;
  create: (id: string) => void;
}) {
 const canPrice = can(user, 'product:price');
 const canFloor = can(user, 'dining:manage');
 const [subTab, setSubTab] = useState<'prices' | 'floor'>(canPrice ? 'prices' : 'floor');
 const [rows,setRows]=useState<Item[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [search,setSearch]=useState(''),[category,setCategory]=useState(''),[filter,setFilter]=useState('ACTIVE'),[selected,setSelected]=useState<Item>(),[price,setPrice]=useState('');
 // Tải danh sách sản phẩm và giá bán chung hiện tại từ Backend
 const load=useCallback(async()=>{if(!canPrice){setLoading(false);return;}setLoading(true);setError('');try{setRows(await api<Item[]>('settings/products'));}catch(e){setError(e instanceof Error?e.message:'Không tải được giá bán');}finally{setLoading(false);}},[canPrice]);
 useEffect(()=>{void load();},[load]);
 // Gửi cập nhật giá bán mới cho món đang chọn rồi đồng bộ lại cả bảng giá lẫn dữ liệu bán hàng ngoài POS
 async function submit(e:FormEvent){e.preventDefault();if(!selected)return;setBusy(true);setError('');try{await api('products/'+selected.id+'/price','PUT',{price});setSelected(undefined);setNotice('Đã cập nhật giá chung cho dòng món tạo mới. Dòng đơn đã lưu giữ giá cũ.');/* [REALTIME-SYNC]: Tải lại bảng giá và đồng bộ dữ liệu bán hàng mới nhất từ DB */ await load();try{await saved();}catch{setError('Giá đã lưu, nhưng chưa tải lại được dữ liệu bán hàng.');}}catch(e){setError(e instanceof Error?e.message:'Không lưu được giá');}finally{setBusy(false);}}
 // [REUSE-LIST-SEARCH]: Lọc danh sách món thiết lập giá trực tiếp trên RAM theo trạng thái, nhóm món và từ khóa tên/mã
 const shown=rows.filter(p=>(!filter || (filter==='UNPRICED' ? Number(p.sellingPrice)<=0 : p.status===filter))&&(!category||p.category.name===category)&&(p.name+' '+p.code).toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')));
 const pager=usePagination(shown,search+category+filter);
 return <section className="panel"><div className="tw:mb-4"><div className="apple-segmented tw:flex-wrap" role="group" aria-label="Mục cài đặt">{canPrice && <button type="button" aria-pressed={subTab === 'prices'} className={subTab === 'prices' ? 'active' : ''} onClick={() => setSubTab('prices')}>Giá bán món</button>}{canFloor && <button type="button" aria-pressed={subTab === 'floor'} className={subTab === 'floor' ? 'active' : ''} onClick={() => setSubTab('floor')}>Sơ đồ bàn &amp; Khu vực</button>}</div></div>
 {subTab === 'floor' && canFloor ? (
   <TablesPanel tables={tables} sales={sales} user={user} loading={loadingTables} saved={saved} open={open} create={create} editMode />
 ) : (
 <>
 <div className="sales-controls tw:flex-wrap tw:[&_input]:min-w-0 tw:[&_select]:max-w-full"><input aria-label="Tìm món thiết lập giá" placeholder="Tên hoặc mã món…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Nhóm món" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Mọi nhóm món</option>{[...new Set(rows.map(p=>p.category.name))].sort().map(n=><option key={n}>{n}</option>)}</select><select aria-label="Lọc thiết lập giá" value={filter} onChange={e=>setFilter(e.target.value)}><option value="ACTIVE">Đang sử dụng</option><option value="UNPRICED">Chưa thiết lập giá</option><option value="INACTIVE">Ngừng sử dụng</option><option value="">Tất cả</option></select><button disabled={busy||loading} onClick={()=>void load()}>Tải lại</button></div>
 {notice&&<p className="sales-notice" role="status">{notice}</p>}{error&&<p className="error" role="alert">{error}</p>}{loading?<p>Đang tải…</p>:<><div className="table-wrap"><table><thead><tr><th>Món</th><th>Nhóm / đơn vị</th><th>Giá bán chung</th><th>Trạng thái</th><th>Thiết lập</th></tr></thead><tbody>{pager.rows.map(p=><tr key={p.id}><td><strong>{p.name}</strong><small>{p.code}</small></td><td>{p.category.name}<small>{p.unit.symbol}</small></td><td>{Number(p.sellingPrice)>0?money(p.sellingPrice):<span className="sales-warning">Chưa thiết lập</span>}</td><td>{p.status==='ACTIVE'?'Đang sử dụng':'Ngừng sử dụng'}</td><td><button disabled={busy} onClick={()=>{setSelected(p);setPrice(Number(p.sellingPrice)>0?p.sellingPrice:'');setError('');}}>Thiết lập giá</button></td></tr>)}</tbody></table></div>{!shown.length&&<p className="empty">Không có món phù hợp.</p>}<Pagination pager={pager}/></>}
 </>
 )}
 {selected&&<Drawer title={'Giá bán · '+selected.name} locked={busy} onClose={()=>setSelected(undefined)} form><form onSubmit={submit}><fieldset disabled={busy}><p>Giá hiện tại: {Number(selected.sellingPrice)>0?money(selected.sellingPrice):'Chưa thiết lập'} / {selected.unit.symbol}</p><label>Giá bán mới (VND / {selected.unit.symbol})<input required type="number" min="0.01" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label><p className="sales-caption">Áp dụng cho dòng món tạo mới. Không sửa giá trên các dòng đơn đã lưu, kể cả đơn nháp.</p>{error&&<p className="error">{error}</p>}<div className="dialog-actions"><button type="button" onClick={()=>setSelected(undefined)}>Hủy</button><button className="primary" disabled={Number(price)<=0||Number(price)===Number(selected.sellingPrice)}>Lưu giá bán</button></div></fieldset></form></Drawer>}
 </section>;
}

