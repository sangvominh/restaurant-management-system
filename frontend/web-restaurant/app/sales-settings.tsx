'use client';
/**
 * FILE: sales-settings.tsx
 * VAI TRÒ: Màn hình Cài đặt Nhà hàng gồm 2 mục: Thiết lập giá bán món ăn (`product:price`) và Tùy chỉnh Sơ đồ bàn & Khu vực (`dining:manage`).
 * LUỒNG NGHIỆP VỤ: Gọi API `GET settings/products`, `PUT products/:id/price` để cập nhật giá bán chung; nhúng `TablesPanel` ở chế độ `editMode` cho mục sơ đồ bàn.
 */
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { api, can, money, resolveAssetUrl, uploadProductImage, type DiningTable, type Product, type Sale, type User } from './sales-api';
import { Drawer } from './document-ui';
import { Pagination, usePagination } from './list-pagination';
import TablesPanel from './tables-panel';
import { TableQrModal } from './table-qr-modal';
type Item = Pick<Product, 'id' | 'code' | 'name' | 'sellingPrice' | 'unit' | 'category'> & {
  status: string;
  imageUrl?: string | null;
  description?: string | null;
};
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
 const [subTab, setSubTab] = useState<'prices' | 'floor' | 'qr'>(canPrice ? 'prices' : 'floor');
 const [rows,setRows]=useState<Item[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [search,setSearch]=useState(''),[category,setCategory]=useState(''),[filter,setFilter]=useState('ACTIVE'),[selected,setSelected]=useState<Item>(),[price,setPrice]=useState('');
 const [mediaItem,setMediaItem]=useState<Item>(),[imageUrlInput,setImageUrlInput]=useState(''),[descriptionInput,setDescriptionInput]=useState(''),[uploading,setUploading]=useState(false);
 // Tải danh sách sản phẩm và giá bán chung hiện tại từ Backend
 const load=useCallback(async()=>{if(!canPrice){setLoading(false);return;}setLoading(true);setError('');try{setRows(await api<Item[]>('settings/products'));}catch(e){setError(e instanceof Error?e.message:'Không tải được giá bán');}finally{setLoading(false);}},[canPrice]);
 useEffect(()=>{void load();},[load]);
 // Gửi cập nhật giá bán mới cho món đang chọn rồi đồng bộ lại cả bảng giá lẫn dữ liệu bán hàng ngoài POS
 async function submit(e:FormEvent){e.preventDefault();if(!selected)return;setBusy(true);setError('');try{await api('products/'+selected.id+'/price','PUT',{price});setSelected(undefined);setNotice('Đã cập nhật giá chung cho dòng món tạo mới. Dòng đơn đã lưu giữ giá cũ.');/* [REALTIME-SYNC]: Tải lại bảng giá và đồng bộ dữ liệu bán hàng mới nhất từ DB */ await load();try{await saved();}catch{setError('Giá đã lưu, nhưng chưa tải lại được dữ liệu bán hàng.');}}catch(e){setError(e instanceof Error?e.message:'Không lưu được giá');}finally{setBusy(false);}}
 // Mở drawer cập nhật ảnh và mô tả hiển thị trên thực đơn khách (mobile + web)
 function openMedia(item: Item) {
   setMediaItem(item);
   setImageUrlInput(item.imageUrl ?? '');
   setDescriptionInput(item.description ?? '');
   setError('');
 }
 // Tải tệp ảnh từ máy lên Backend (/uploads/products/...)
 async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
   const file = e.target.files?.[0];
   e.target.value = '';
   if (!file || !mediaItem) return;
   setUploading(true);
   setError('');
   try {
     const updated = await uploadProductImage(mediaItem.id, file);
     setImageUrlInput(updated.imageUrl ?? '');
     setMediaItem(prev => prev ? { ...prev, imageUrl: updated.imageUrl } : prev);
     setNotice(`Đã tải ảnh lên cho món "${updated.name}". Ảnh sẽ hiển thị ngay trên app khách hàng.`);
     await load();
   } catch (err) {
     setError(err instanceof Error ? err.message : 'Không tải lên được ảnh');
   } finally {
     setUploading(false);
   }
 }
 // Lưu mô tả món và đường dẫn ảnh (hỗ trợ cả URL ngoài hoặc xóa ảnh)
 async function submitMedia(e: FormEvent) {
   e.preventDefault();
   if (!mediaItem) return;
   setBusy(true);
   setError('');
   try {
     await api('products/' + mediaItem.id + '/menu-info', 'PUT', {
       imageUrl: imageUrlInput.trim() || null,
       description: descriptionInput.trim() || null,
     });
     setMediaItem(undefined);
     setNotice('Đã cập nhật ảnh và mô tả hiển thị trên thực đơn khách.');
     await load();
   } catch (err) {
     setError(err instanceof Error ? err.message : 'Không lưu được thông tin món');
   } finally {
     setBusy(false);
   }
 }
 // [REUSE-LIST-SEARCH]: Lọc danh sách món thiết lập giá trực tiếp trên RAM theo trạng thái, nhóm món và từ khóa tên/mã
 const shown=rows.filter(p=>(!filter || (filter==='UNPRICED' ? Number(p.sellingPrice)<=0 : p.status===filter))&&(!category||p.category.name===category)&&(p.name+' '+p.code).toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')));
 const pager=usePagination(shown,search+category+filter);
 return <section className="panel"><div className="tw:mb-4"><div className="apple-segmented tw:flex-wrap" role="group" aria-label="Mục cài đặt">{canPrice && <button type="button" aria-pressed={subTab === 'prices'} className={subTab === 'prices' ? 'active' : ''} onClick={() => setSubTab('prices')}>Giá bán &amp; Ảnh món</button>}{canFloor && <button type="button" aria-pressed={subTab === 'floor'} className={subTab === 'floor' ? 'active' : ''} onClick={() => setSubTab('floor')}>Sơ đồ bàn &amp; Khu vực</button>}{canFloor && <button type="button" aria-pressed={subTab === 'qr'} className={subTab === 'qr' ? 'active' : ''} onClick={() => setSubTab('qr')}>Mã QR bàn</button>}</div></div>
 {subTab === 'floor' && canFloor ? (
   <TablesPanel tables={tables} sales={sales} user={user} loading={loadingTables} saved={saved} open={open} create={create} editMode />
 ) : subTab === 'qr' && canFloor ? (
   <TableQrModal tables={tables} embedded onClose={() => {}} />
 ) : (
 <>
 <div className="sales-controls tw:flex-wrap tw:[&_input]:min-w-0 tw:[&_select]:max-w-full"><input aria-label="Tìm món thiết lập giá" placeholder="Tên hoặc mã món…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Nhóm món" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Mọi nhóm món</option>{[...new Set(rows.map(p=>p.category.name))].sort().map(n=><option key={n}>{n}</option>)}</select><select aria-label="Lọc thiết lập giá" value={filter} onChange={e=>setFilter(e.target.value)}><option value="ACTIVE">Đang sử dụng</option><option value="UNPRICED">Chưa thiết lập giá</option><option value="INACTIVE">Ngừng sử dụng</option><option value="">Tất cả</option></select><button disabled={busy||loading} onClick={()=>void load()}>Tải lại</button></div>
 {notice&&<p className="sales-notice" role="status">{notice}</p>}{error&&<p className="error" role="alert">{error}</p>}{loading?<p>Đang tải…</p>:<><div className="table-wrap"><table><thead><tr><th>Món</th><th>Nhóm / đơn vị</th><th>Giá bán chung</th><th>Trạng thái</th><th>Thiết lập</th></tr></thead><tbody>{pager.rows.map(p=>{const thumb=resolveAssetUrl(p.imageUrl);return <tr key={p.id}><td><div className="tw:flex tw:items-center tw:gap-3">{thumb?<img src={thumb} alt={p.name} className="tw:size-10 tw:rounded-md tw:object-cover tw:border tw:border-border tw:shrink-0"/>:<div className="tw:size-10 tw:rounded-md tw:bg-muted tw:text-[10px] tw:text-muted-foreground tw:flex tw:items-center tw:justify-center tw:shrink-0">Chưa có</div>}<div><strong>{p.name}</strong><small>{p.code}</small></div></div></td><td>{p.category.name}<small>{p.unit.symbol}</small></td><td>{Number(p.sellingPrice)>0?money(p.sellingPrice):<span className="sales-warning">Chưa thiết lập</span>}</td><td>{p.status==='ACTIVE'?'Đang sử dụng':'Ngừng sử dụng'}</td><td><div className="tw:flex tw:flex-wrap tw:gap-2"><button disabled={busy} onClick={()=>{setSelected(p);setPrice(Number(p.sellingPrice)>0?p.sellingPrice:'');setError('');}}>Thiết lập giá</button><button disabled={busy} onClick={()=>openMedia(p)}>Ảnh &amp; Mô tả</button></div></td></tr>;})}</tbody></table></div>{!shown.length&&<p className="empty">Không có món phù hợp.</p>}<Pagination pager={pager}/></>}
 </>
 )}
 {selected&&<Drawer title={'Giá bán · '+selected.name} locked={busy} onClose={()=>setSelected(undefined)} form><form onSubmit={submit}><fieldset disabled={busy}><p>Giá hiện tại: {Number(selected.sellingPrice)>0?money(selected.sellingPrice):'Chưa thiết lập'} / {selected.unit.symbol}</p><label>Giá bán mới (VND / {selected.unit.symbol})<input required type="number" min="0.01" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label><p className="sales-caption">Áp dụng cho dòng món tạo mới. Không sửa giá trên các dòng đơn đã lưu, kể cả đơn nháp.</p>{error&&<p className="error">{error}</p>}<div className="dialog-actions"><button type="button" onClick={()=>setSelected(undefined)}>Hủy</button><button className="primary" disabled={Number(price)<=0||Number(price)===Number(selected.sellingPrice)}>Lưu giá bán</button></div></fieldset></form></Drawer>}
 {mediaItem&&<Drawer title={'Ảnh & Mô tả · '+mediaItem.name} locked={busy||uploading} onClose={()=>setMediaItem(undefined)} form><form onSubmit={submitMedia}><fieldset disabled={busy||uploading}><div className="tw:mb-3">{resolveAssetUrl(imageUrlInput)?<img src={resolveAssetUrl(imageUrlInput)!} alt={mediaItem.name} className="tw:w-full tw:h-44 tw:object-cover tw:rounded-lg tw:border tw:border-border"/>:<div className="tw:w-full tw:h-32 tw:rounded-lg tw:border tw:border-dashed tw:border-border tw:flex tw:items-center tw:justify-center tw:text-sm tw:text-muted-foreground">Chưa có ảnh món ăn</div>}</div><label>Tải ảnh từ máy (JPG, PNG, WebP, GIF · tối đa 5MB)<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleFileChange}/></label>{uploading&&<p className="sales-caption">Đang tải ảnh lên máy chủ…</p>}<label>Hoặc đường dẫn ảnh (tự động điền sau khi tải lên)<input type="text" placeholder="/uploads/products/... hoặc https://..." value={imageUrlInput} onChange={e=>setImageUrlInput(e.target.value)}/></label><label>Mô tả món hiển thị trên app khách<textarea rows={3} placeholder="Mô tả thành phần, hương vị, khẩu phần…" value={descriptionInput} onChange={e=>setDescriptionInput(e.target.value)}/></label>{error&&<p className="error">{error}</p>}<div className="dialog-actions"><button type="button" onClick={()=>setMediaItem(undefined)}>Đóng</button><button className="primary" type="submit">Lưu thông tin</button></div></fieldset></form></Drawer>}
 </section>;
}

