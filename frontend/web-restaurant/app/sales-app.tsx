'use client';
/**
 * FILE: sales-app.tsx
 * VAI TRÒ: Khung ứng dụng chính (shell + điều hướng tab) của phân hệ Nhà hàng sau khi đăng nhập thành công.
 * LUỒNG NGHIỆP VỤ: Quản lý trạng thái chung (products, sales đang mở, tables), tự động đồng bộ 30s/lần và điều phối các màn hình con:
 *   `TablesPanel`, `SalesOrders`, `StoreInventory`, `SalesReport`, `PromotionsManager`, `SalesSettings` và modal `SaleEditor`.
 */
import { useCallback, useEffect, useState } from 'react';
import { api, can, money, type CustomerOrder, type Product, type Sale, type User, type DiningTable } from './sales-api';
import TablesPanel from './tables-panel';
import SalesOrders from './sales-orders';
import SalesReport from './sales-report';
import PromotionsManager from './promotions-manager';
import SalesSettings from './sales-settings';
import StoreInventory from './store-inventory';
import SaleEditor from './sale-editor';
import { AppIcon, Drawer } from './document-ui';
import { Button } from '@/components/ui/button';
import './sales-management.css';
type Tab = 'tables' | 'sales' | 'store' | 'reports' | 'settings' | 'promotions';
const workspaceContainer = 'tw:w-full tw:max-w-[1440px] tw:mx-auto tw:px-6';
/**
 * Component không gian làm việc chính của web-restaurant: hiển thị thanh điều hướng theo quyền và nội dung từng tab.
 */
export default function SalesApp({ user, logout, logoutBusy }: { user: User; logout: () => Promise<void>; logoutBusy: boolean }) {
 // State tab đang chọn ('tables' | 'sales' | 'store' | 'reports' | 'settings' | 'promotions')
 const [tab,setTab]=useState<Tab>('tables');
 // State lưu dữ liệu dùng chung toàn ứng dụng: danh sách món (products), đơn đang mở (sales), sơ đồ bàn (tables), đơn khách từ mobile chờ duyệt (pendingOrders)
 const [products,setProducts]=useState<Product[]>([]),[sales,setSales]=useState<Sale[]>([]),[tables,setTables]=useState<DiningTable[]>([]),[pendingOrders,setPendingOrders]=useState<CustomerOrder[]>([]);
 const [orderActionBusy,setOrderActionBusy]=useState<string>('');
 const [showPendingDrawer,setShowPendingDrawer]=useState(false);
 // State loading lần đầu và thông báo lỗi tải dữ liệu
 const [loading,setLoading]=useState(true),[error,setError]=useState('');
 // State điều khiển mở hộp thoại POS: undefined = đóng, null = tạo đơn mới, Sale = mở đơn đã có; initialTableId = bàn gắn sẵn khi tạo đơn
 const [editing,setEditing]=useState<Sale|null|undefined>(),[initialTableId,setInitialTable]=useState('');
 // Bước 1: Hàm tải đồng thời danh sách sản phẩm, đơn đang mở, sơ đồ bàn và đơn khách từ mobile chờ duyệt
 const load=useCallback(async(quiet=false)=>{
  // Nếu không phải tải ngầm (quiet=false) thì bật trạng thái loading và xóa lỗi cũ
  if(!quiet)setLoading(true);setError('');
  // [REALTIME-SYNC]: Chạy song song 4 request GET để đồng bộ tồn món, đơn đang mở, sơ đồ bàn và đơn khách từ app mobile
  try{
    const [p,s,t,co]=await Promise.all([
      api<Product[]>('products'),
      api<Sale[]>('sales?status=OPEN'),
      api<DiningTable[]>('tables'),
      api<CustomerOrder[]>('customer-orders?status=PENDING').catch(() => [] as CustomerOrder[]),
    ]);
    setProducts(p);setSales(s);setTables(t);setPendingOrders(co);
  }
  // Nếu gọi API lỗi thì lưu thông báo lỗi vào state error để hiển thị thanh cảnh báo kèm nút "Tải lại"
  catch(e){setError(e instanceof Error?e.message:'Không tải được dữ liệu');throw e;}finally{if(!quiet)setLoading(false);}
 },[]);
 // Bước 2: Effect chạy 1 lần khi mount component để tải toàn bộ dữ liệu khởi tạo
 useEffect(()=>{void load().catch(()=>{});},[load]);
 // Bước 3: Tự động đồng bộ mỗi 6 giây khi tab đang mở để nhận đơn khách từ mobile gần như tức thì
 useEffect(()=>{if(editing!==undefined)return;const timer=setInterval(()=>{if(document.visibilityState==='visible')void load(true).catch(()=>{});},6000);return()=>clearInterval(timer);},[load,editing]);
 // Duyệt đơn khách từ mobile -> tạo/gộp hóa đơn CONFIRMED trên bàn tương ứng và giữ tồn kho
 async function approveCustomerOrder(order: CustomerOrder) {
   setOrderActionBusy(order.id);
   setError('');
   try {
     await api(`customer-orders/${order.id}/approve`, 'POST');
     await load(true);
   } catch (e) {
     setError(e instanceof Error ? e.message : 'Không duyệt được đơn khách');
   } finally {
     setOrderActionBusy('');
   }
 }
 // Từ chối đơn khách từ mobile kèm lý do
 async function rejectCustomerOrder(order: CustomerOrder) {
   const reason = window.prompt('Nhập lý do từ chối đơn khách:', 'Món tạm hết hoặc bàn chưa sẵn sàng');
   if (reason === null) return;
   setOrderActionBusy(order.id);
   setError('');
   try {
     await api(`customer-orders/${order.id}/reject`, 'POST', { reason: reason.trim() || 'Nhà hàng chưa thể phục vụ đơn này' });
     await load(true);
   } catch (e) {
     setError(e instanceof Error ? e.message : 'Không từ chối được đơn khách');
   } finally {
     setOrderActionBusy('');
   }
 }
 // [REALTIME-SYNC]: Callback truyền cho các màn hình con để đồng bộ lại dữ liệu ngầm (quiet=true) ngay sau khi ghi thay đổi
 const saved=()=>load(true);
 // Bảng ánh xạ mã tab sang tên tiếng Việt hiển thị trên thanh điều hướng
 const labels:Record<Tab,string>={tables:'Phục vụ',sales:'Hóa đơn',reports:'Báo cáo bán hàng',store:'Tồn cửa hàng',settings:'Cài đặt',promotions:'Khuyến mãi'};
 // Mở modal tạo đơn hàng mới: lưu bàn được bấm (nếu có) vào initialTableId rồi đặt editing = null để render SaleEditor
 function create(tableId=''){setInitialTable(tableId);setEditing(null);}
 // Lọc danh sách tab điều hướng: ẩn tab Khuyến mãi nếu user không có quyền promotion:manage / product:price (dùng hàm can() từ sales-api.ts)
 const nav=(Object.keys(labels) as Tab[]).filter(key =>
   key !== 'promotions' || can(user, 'promotion:manage', 'product:price'),
 );
 return <div className="shell tw:min-h-screen tw:bg-[#fafafa] tw:[&_.drawer-backdrop]:z-[45]">
 <header className="tw:sticky tw:top-0 tw:z-40 tw:m-0 tw:block tw:border-b tw:border-solid tw:border-neutral-200 tw:h-14 tw:bg-white/90 tw:backdrop-blur-md tw:font-sans tw:text-neutral-950">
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
       <span className="tw:rounded-md tw:border tw:border-solid tw:border-neutral-200/80 tw:max-sm:hidden tw:bg-neutral-100 tw:px-2 tw:py-0.5 tw:text-xs tw:font-medium tw:whitespace-nowrap tw:text-neutral-600">Nhà hàng</span>
     </div>
     <span aria-hidden="true" className="tw:mx-3 tw:h-5 tw:w-px tw:shrink-0 tw:bg-neutral-200 tw:max-sm:mx-2" />
     <nav aria-label="Khu vực làm việc" className="tw:flex tw:h-full tw:min-w-0 tw:flex-1 tw:gap-4 tw:overflow-x-auto tw:[scrollbar-width:none]">
       {nav.filter(t=>(t!=='reports'||can(user,'report:sales'))&&(t!=='store'||can(user,'store:manage'))&&(t!=='settings'||can(user,'product:price','dining:manage'))).map(t => (
         <button
           key={t}
           type="button"
           aria-current={tab===t?'page':undefined}
           className="tw:inline-flex tw:shrink-0 tw:items-center tw:gap-2 tw:rounded-none tw:border-0 tw:border-b-2 tw:border-solid tw:border-transparent tw:bg-transparent tw:p-0 tw:text-sm tw:font-medium tw:whitespace-nowrap tw:text-muted-foreground tw:hover:bg-transparent tw:hover:text-neutral-950 tw:focus-visible:outline-offset-[-2px] tw:focus-visible:outline-ring tw:aria-[current=page]:border-neutral-950 tw:aria-[current=page]:text-neutral-950 tw:[&_svg]:size-4 tw:[&_svg]:shrink-0"
           onClick={()=>setTab(t)}
         >
           <AppIcon name={t==='tables'?'tables':t==='store'||t==='settings'?'products':'sales'}/>
           {labels[t]}
         </button>
       ))}
     </nav>
     <div className="tw:flex tw:ml-2 tw:shrink-0 tw:items-center tw:gap-2">
       <div className="tw:hidden tw:max-w-40 tw:text-right tw:lg:block">
         <strong className="tw:block tw:truncate tw:text-label-sm" title={user.name}>{user.name}</strong>
         <small className="tw:m-0 tw:block tw:truncate tw:text-xs tw:text-muted-foreground tw:tabular-nums" title={user.username}>
           {user.name.trim().toLowerCase() === user.username.trim().toLowerCase()
             ? (user.roleName || 'Quản trị viên')
             : `@${user.username}`}
         </small>
       </div>
       <Button type="button" variant="outline" size="sm" disabled={logoutBusy} onClick={()=>void logout()}>Đăng xuất</Button>
     </div>
   </div>
 </header>
 <main className={`${workspaceContainer} tw:py-6`}>
   <h1 className="sr-only">{labels[tab]}</h1>
   {error && <div className="error" role="alert">{error} <button onClick={() => void load().catch(() => {})}>Tải lại</button></div>}
   {!loading && pendingOrders.length > 0 && (
     <div className="tw:mb-4 tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-lg tw:border tw:border-orange-200 tw:bg-orange-50 tw:px-3.5 tw:py-2.5">
       <div className="tw:flex tw:items-center tw:gap-2.5">
         <span className="tw:inline-flex tw:h-2.5 tw:w-2.5 tw:rounded-full tw:bg-orange-500" />
         <span className="tw:text-sm tw:font-semibold tw:text-orange-950">
           Có <strong>{pendingOrders.length}</strong> đơn khách đặt từ Mobile chờ duyệt
         </span>
         <span className="tw:hidden tw:text-xs tw:text-orange-700 sm:tw:inline">
           (Mới nhất: {pendingOrders[0].table ? `Bàn ${pendingOrders[0].table.name}` : 'Mang đi'} · {money(pendingOrders[0].total)})
         </span>
       </div>
       <Button type="button" size="sm" onClick={() => setShowPendingDrawer(true)}>
         Xem &amp; duyệt ({pendingOrders.length})
       </Button>
     </div>
   )}
   {loading && <p className="empty">Đang tải…</p>}
   {!loading && tab === 'store' && <StoreInventory />}
   {!loading && tab === 'settings' && <SalesSettings saved={saved} tables={tables} sales={sales} user={user} loadingTables={loading} open={setEditing} create={create} />}
   {!loading && tab === 'reports' && <SalesReport />}
   {!loading && tab === 'promotions' && <PromotionsManager products={products} />}
   {!loading && tab === 'sales' && <SalesOrders sales={sales} user={user} open={setEditing} />}
   {!loading && tab === 'tables' && <TablesPanel tables={tables} sales={sales} user={user} loading={loading} saved={saved} open={setEditing} create={create} />}
 </main>
 {editing!==undefined&&<SaleEditor user={user} sale={editing} products={products} tables={tables.filter(t=>!sales.some(s=>s.tableId===t.id&&['DRAFT','CONFIRMED'].includes(s.status))||t.id===editing?.tableId)} initialTableId={initialTableId} close={()=>setEditing(undefined)} saved={saved}/>}
 {showPendingDrawer && (
   <Drawer title={`Đơn khách Mobile chờ duyệt (${pendingOrders.length})`} locked={Boolean(orderActionBusy)} onClose={() => setShowPendingDrawer(false)}>
     <div className="tw:space-y-3">
       {pendingOrders.length === 0 ? (
         <p className="empty">Không còn đơn chờ duyệt.</p>
       ) : (
         pendingOrders.map(order => {
           const busy = orderActionBusy === order.id;
           return (
             <div key={order.id} className="tw:rounded-lg tw:border tw:border-neutral-200 tw:bg-white tw:p-3.5 tw:space-y-2">
               <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
                 <span className="tw:rounded-md tw:bg-orange-100 tw:px-2 tw:py-0.5 tw:text-xs tw:font-bold tw:text-orange-800">
                   {order.table ? `Bàn ${order.table.name}${order.table.area ? ` · ${order.table.area}` : ''}` : 'Đặt mang đi'}
                 </span>
                 <span className="tw:text-xs tw:text-neutral-500">{order.code}</span>
               </div>
               {(order.customerName || order.customerPhone) && (
                 <p className="tw:m-0 tw:text-xs tw:text-neutral-600">
                   Khách: <strong>{order.customerName || 'Khách lẻ'}</strong>{order.customerPhone ? ` · ${order.customerPhone}` : ''}
                 </p>
               )}
               <ul className="tw:m-0 tw:list-none tw:space-y-0.5 tw:p-0 tw:text-xs tw:text-neutral-800">
                 {order.lines.map(line => (
                   <li key={line.id}>
                     <strong>{Number(line.quantity)} {line.unitSymbol}</strong> × {line.productName}
                     {line.note ? <span className="tw:text-neutral-500"> ({line.note})</span> : null}
                   </li>
                 ))}
               </ul>
               {order.note && <p className="tw:m-0 tw:text-xs tw:italic tw:text-neutral-600">Ghi chú: {order.note}</p>}
               <div className="tw:flex tw:items-center tw:justify-between tw:pt-1">
                 <strong className="tw:text-sm tw:text-neutral-950">{money(order.total)}</strong>
                 {can(user, 'sale:create') && (
                   <div className="tw:flex tw:items-center tw:gap-2">
                     <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void rejectCustomerOrder(order)}>
                       Từ chối
                     </Button>
                     <Button type="button" size="sm" disabled={busy} onClick={() => void approveCustomerOrder(order)}>
                       {busy ? 'Đang duyệt…' : 'Duyệt & Mở bàn'}
                     </Button>
                   </div>
                 )}
               </div>
             </div>
           );
         })
       )}
     </div>
   </Drawer>
 )}
 </div>;
}


