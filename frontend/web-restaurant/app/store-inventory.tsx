'use client';
/**
 * FILE: store-inventory.tsx
 * VAI TRÒ: Màn hình Quản lý Tồn cửa hàng — theo dõi lượng còn bán được, tồn giữ cho đơn, lô/hạn sử dụng (FEFO), phiếu chuyển từ kho và lập đề nghị hoàn/hao hụt.
 * LUỒNG NGHIỆP VỤ: Gọi API `store/stock`, `store/adjustments`, `store/dispatches` (tự làm mới 60 giây/lần); gửi đề nghị hoàn/hủy lô cho bộ phận kho duyệt.
 */
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, fmt } from './sales-api';
import { Drawer } from './document-ui';
import { usePagination } from './list-pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { alertClass, detailClass, fieldClass, hintClass, WorkspacePagination, WorkspaceSelect } from './sales-workspace-ui';
type Lot = { seenInStore: boolean; id: string; code: string; expiryDate: string; expired: boolean; daysRemaining: number; store: string; storeHeld: string; available: string };
type Stock = { lots: Lot[]; expired: string; untracked: string; status: string; sellingPrice: string; id: string; code: string; name: string; unit: { symbol: string }; warehouse: string; stock: string; available: string; held: string; reserved: string; shortage: string };
type Adjustment = { lot: { code: string; expiryDate: string } | null; id: string; kind: string; quantity: string; status: string; reason: string; requestedAt: string; approvedAt: string | null; requestedBy: { name: string }; reviewedBy: { name: string } | null; product: { name: string; unit: { symbol: string } } };
type Dispatch = { id: string; status: string; requestedAt: string; reason: string; requestedBy: { name: string }; reviewedBy: { name: string } | null; lines: { id: string; quantity: string; product: { name: string; unit: { symbol: string } } }[] };
/**
 * Component theo dõi tồn thành phẩm tại cửa hàng theo 4 góc nhìn (Lượng đang có, Phiếu chuyển từ kho, Lô & HSD, Lịch sử hoàn/hao hụt).
 */
export default function StoreInventory() {
  // rows = tồn thành phẩm cửa hàng; docs = lịch sử đề nghị hoàn/hao hụt; incoming = phiếu chuyển từ kho tổng
  const [rows, setRows] = useState<Stock[]>([]), [docs, setDocs] = useState<Adjustment[]>([]), [incoming, setIncoming] = useState<Dispatch[]>([]);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  // editing = sản phẩm đang mở hộp thoại lập đề nghị hoàn/hao hụt kèm loại (RETURN/WASTE), mã lô, số lượng và lý do
  const [editing, setEditing] = useState<Stock>(), [kind, setKind] = useState('RETURN'), [lotId, setLot] = useState(''), [quantity, setQuantity] = useState(''), [reason, setReason] = useState('');
  const [search, setSearch] = useState(''), [view, setView] = useState('stock'), [filter,setFilter] = useState(''), [sort,setSort] = useState('available');
  // Bước 1: Gọi api() từ sales-api.ts chạy song song 3 endpoint lấy tồn cửa hàng, lịch sử hoàn/hủy và phiếu chuyển từ kho
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const [s, d, i] = await Promise.all([api<Stock[]>('store/stock'), api<Adjustment[]>('store/adjustments'), api<Dispatch[]>('store/dispatches')]); setRows(s); setDocs(d); setIncoming(i); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không tải được tồn cửa hàng'); } finally { setLoading(false); }
  }, []);
  // Effect tải dữ liệu lần đầu khi vào tab Tồn cửa hàng
  useEffect(() => { void load(); }, [load]);
  // Effect tự động đồng bộ tồn kho mỗi 60 giây khi không bận và không mở form lập đề nghị
  useEffect(() => { if (busy || editing) return; const timer = window.setInterval(() => void load(), 60000); return () => clearInterval(timer); }, [load, busy, editing]);
  // Gửi đề nghị hoàn hàng về kho (RETURN) hoặc hủy hao hụt (WASTE) theo đúng lô đã chọn qua api() từ sales-api.ts
  async function submit(e: FormEvent) {
    e.preventDefault(); if (!editing) return;
    setBusy(true); setError(''); setNotice('');
    // [REALTIME-SYNC]: Ghi đề nghị điều chỉnh vào DB rồi gọi load() tải lại tồn cửa hàng và lịch sử đề nghị
    try { await api('store/adjustments', 'POST', { productId: editing.id, lotId, quantity, kind, reason }); setEditing(undefined); setNotice('Đã gửi quản lý kho. Lượng đề nghị tạm ngừng nhận bán, tồn chỉ giảm sau khi duyệt.'); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không gửi được'); } finally { setBusy(false); }
  }
  // [REUSE-LIST-SEARCH]: Lọc mảng rows trên RAM theo từ khóa tên/mã, tình trạng (hết hàng/chờ hoàn/ngừng bán/còn bán) và sắp xếp theo số lượng/tên
  const shown = rows.filter(r => (r.name + r.code).toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')) && (!filter || (filter==='OUT' ? Number(r.available)<=0 : filter==='HELD' ? Number(r.held)>0 : filter==='BLOCKED' ? r.status!=='ACTIVE'||Number(r.sellingPrice)<=0 : r.status==='ACTIVE'&&Number(r.sellingPrice)>0&&Number(r.available)>0))).sort((a,b) => sort==='name' ? a.name.localeCompare(b.name,'vi') : sort==='high' ? Number(b.available)-Number(a.available) : Number(a.available)-Number(b.available));
  // Dùng hook usePagination() từ list-pagination.tsx phân trang cho từng tab: tồn kho (pager), lịch sử hoàn/hủy (history), phiếu chuyển (receipts), lô HSD (lotsPage)
  const pager = usePagination(shown, search+filter+sort);
  const history = usePagination(docs, 'history'), receipts = usePagination(incoming, 'incoming');
  // Tính số lượng tối đa được phép hoàn/hủy trên lô đang chọn (lô hết hạn tính theo tồn tại cửa hàng trừ lượng đã giữ hoàn; lô còn hạn tính theo available)
  const selectedLot = editing?.lots.find(l => l.id === lotId);
  const lotRoom = selectedLot ? selectedLot.expired ? Math.max(0, Number(selectedLot.store) - Number(selectedLot.storeHeld)) : Number(selectedLot.available) : 0;
  const allLots = rows.flatMap(product => product.lots.map(lot => ({ ...lot, product }))).filter(l => l.seenInStore);
  const lotsPage = usePagination(allLots, 'lots');
  // Ánh xạ mã trạng thái phiếu sang nhãn tiếng Việt
  const state = (v: string) => ({ PENDING: 'Chờ kho duyệt', APPROVED: 'Đã ghi sổ', REJECTED: 'Từ chối' }[v] || v);
  return (
    <section aria-label="Tồn cửa hàng" className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4 tw:font-sans tw:text-foreground tw:tabular-nums">
      <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
        <div className="tw:space-y-2">
          <p className={`${hintClass} tw:max-w-3xl`}>Còn bán được chỉ tính các lô còn hạn, trừ lượng đã giữ cho đơn khách hoặc đề nghị hoàn/hủy. Tồn sổ chỉ giảm khi thu tiền hoặc duyệt hoàn/hủy, nên có thể gồm cả món đã mang ra cho đơn chưa thanh toán.</p>
        </div>
        <Button type="button" variant="outline" disabled={busy || loading} onClick={() => void load()}>Tải lại</Button>
      </div>
      <Tabs value={view} activationMode="manual" onValueChange={setView} className="tw:min-w-0 tw:gap-4">
        <div>
          <div className="tw:overflow-x-auto tw:px-1 tw:pb-1">
            <TabsList variant="line" aria-label="Góc nhìn tồn cửa hàng" className="tw:min-w-full tw:justify-start">
              <TabsTrigger value="stock" className="tw:flex-none tw:px-3">Lượng đang có</TabsTrigger>
              <TabsTrigger value="incoming" className="tw:flex-none tw:px-3">Phiếu chuyển từ kho</TabsTrigger>
              <TabsTrigger value="lots" className="tw:flex-none tw:px-3">Lô &amp; hạn sử dụng</TabsTrigger>
              <TabsTrigger value="history" className="tw:flex-none tw:px-3">Lịch sử hoàn / hao hụt</TabsTrigger>
            </TabsList>
          </div>
          <Separator />
        </div>
        <TabsContent value={view} className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4">
          {view === 'stock' && (
            <Card className="tw:py-0">
              <CardContent className="tw:flex tw:flex-wrap tw:items-center tw:gap-3 tw:p-4">
                <Input type="search" aria-label="Tìm tồn cửa hàng" placeholder="Tìm thành phẩm…" value={search}
                  onChange={e => setSearch(e.target.value)} className="tw:min-w-36 tw:flex-1" />
                <WorkspaceSelect label="Tình trạng hàng cửa hàng" value={filter} onChange={setFilter}
                  options={[[ '', 'Mọi tình trạng' ], [ 'IN', 'Còn bán được' ], [ 'OUT', 'Hết lượng có thể bán' ], [ 'HELD', 'Có lượng chờ hoàn/hủy' ], [ 'BLOCKED', 'Chưa mở bán / ngừng bán' ]]} />
                <WorkspaceSelect label="Sắp xếp tồn cửa hàng" value={sort} onChange={setSort}
                  options={[[ 'available', 'Còn bán được ít nhất' ], [ 'high', 'Còn bán được nhiều nhất' ], [ 'name', 'Tên A–Z' ]]} />
                <span className="tw:text-xs tw:text-muted-foreground tw:tabular-nums">{shown.length} thành phẩm · số lượng theo đơn vị từng món</span>
              </CardContent>
            </Card>
          )}
          {notice && <p className="tw:m-0 tw:rounded-md tw:border tw:border-solid tw:border-border tw:bg-card tw:px-4 tw:py-3 tw:text-sm" role="status">{notice}</p>}
          {error && <p className={alertClass} role="alert">{error}</p>}
          {loading ? (
            <Card role="status"><CardContent className={hintClass}>Đang tải…</CardContent></Card>
          ) : view === 'stock' ? (
            <InventoryTable headers={['Thành phẩm', 'Còn bán được', 'Giữ cho đơn chưa thu tiền', 'Chờ hoàn / hủy', 'Đối chiếu', 'Xử lý']}
              pager={pager} empty={!pager.rows.length ? 'Chưa có thành phẩm.' : undefined} numericColumns={[1, 2, 3]}>
              {pager.rows.map(r => (
                <TableRow key={r.id}>
                  <TableCell className="tw:min-w-36 tw:px-4 tw:whitespace-normal">
                    <strong>{r.name}</strong>
                    {Number(r.expired) > 0 && <small className={warningClass}>Hết hạn: {fmt(r.expired)} {r.unit.symbol} · cần hủy</small>}
                    {Number(r.untracked) !== 0 && <small className={warningClass}>Chưa gán lô: {fmt(r.untracked)} {r.unit.symbol}</small>}
                    <small className={`${detailClass} tw:font-mono`}>{r.code} · {r.unit.symbol}</small>
                  </TableCell>
                  <TableCell className="tw:text-right">
                    <strong className={r.status==='ACTIVE'&&Number(r.sellingPrice)>0&&Number(r.available)>0 ? 'tw:text-foreground' : 'tw:text-warning-foreground'}>
                      {r.status==='ACTIVE'&&Number(r.sellingPrice)>0?fmt(r.available)+' '+r.unit.symbol:'Chưa mở bán'}
                    </strong>
                    {(r.status!=='ACTIVE'||Number(r.sellingPrice)<=0) && (
                      <small className={`${detailClass} tw:ml-auto tw:max-w-44 tw:whitespace-normal`}>
                        {r.status!=='ACTIVE'?'Ngừng sử dụng':'Chưa thiết lập giá'} · {fmt(r.available)} {r.unit.symbol} chưa giữ cho đơn / phiếu.
                      </small>
                    )}
                  </TableCell>
                  <TableCell className="tw:text-right">
                    {fmt(r.reserved)}
                    {Number(r.shortage)>0 && <small className={`${warningClass} tw:ml-auto tw:max-w-40 tw:whitespace-normal`}>Thiếu {fmt(r.shortage)} so với lượng đang giữ; cần đối chiếu.</small>}
                  </TableCell>
                  <TableCell className="tw:text-right">{fmt(r.held)}</TableCell>
                  <TableCell>
                    <details className="tw:rounded-md tw:bg-background tw:px-2 tw:py-1">
                      <summary className="tw:cursor-pointer tw:text-label-sm">Tồn sổ</summary>
                      <strong>{fmt(r.stock)} {r.unit.symbol}</strong>
                      <small className={`${detailClass} tw:max-w-40 tw:whitespace-normal`}>Tồn sổ − giữ cho đơn − chờ hoàn/hủy = còn bán được.</small>
                    </details>
                  </TableCell>
                  <TableCell className="tw:px-4 tw:text-right">
                    <Button type="button" variant="outline" size="sm" disabled={busy || !!error || Number(r.stock) <= 0}
                      onClick={() => { setEditing(r); setQuantity(''); setReason(''); setKind('RETURN'); setLot(''); setError(''); }}>
                      Hoàn / hao hụt
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </InventoryTable>
          ) : view === 'lots' ? (
            <>
              <p className={hintClass}>Lô hết hạn vẫn còn trong tồn sổ nhưng không được bán/hoàn. Đề nghị hủy từ hàng tương ứng ở Lượng đang có.</p>
              <InventoryTable headers={['Thành phẩm / lô', 'HSD', 'Tại cửa hàng', 'Còn bán được']}
                pager={lotsPage} empty={!allLots.length ? 'Chưa có lô thành phẩm.' : undefined} numericColumns={[2, 3]}>
                {lotsPage.rows.map(l => (
                  <TableRow key={l.id}>
                    <TableCell className="tw:px-4">{l.product.name}<small className={`${detailClass} tw:font-mono`}>{l.code}</small></TableCell>
                    <TableCell>{l.expiryDate.slice(0, 10)}<small className={l.expired ? warningClass : detailClass}>{l.expired ? 'Đã hết hạn' : l.daysRemaining === 0 ? 'Hết hạn hôm nay' : 'Còn ' + l.daysRemaining + ' ngày'}</small></TableCell>
                    <TableCell className="tw:text-right">{fmt(l.store)} {l.product.unit.symbol}</TableCell>
                    <TableCell className="tw:px-4 tw:text-right">{fmt(l.available)} {l.product.unit.symbol}</TableCell>
                  </TableRow>
                ))}
              </InventoryTable>
            </>
          ) : view === 'incoming' ? (
            <InventoryTable headers={['Phiếu chuyển', 'Hàng bàn giao', 'Lý do / người lập', 'Trạng thái']}
              pager={receipts} empty={!incoming.length ? 'Kho chưa lập phiếu chuyển.' : undefined}>
              {receipts.rows.map(d => (
                <TableRow key={d.id}>
                  <TableCell className="tw:px-4"><span className="tw:font-mono">{d.id.slice(0, 8)}</span><small className={detailClass}>{new Date(d.requestedAt).toLocaleString('vi-VN')}</small></TableCell>
                  <TableCell>{d.lines.map(l => <div key={l.id}>{l.product.name}: {fmt(l.quantity)} {l.product.unit.symbol}</div>)}</TableCell>
                  <TableCell className="tw:min-w-32 tw:whitespace-normal">{d.reason}<small className={detailClass}>{d.requestedBy.name}</small></TableCell>
                  <TableCell><Badge variant="outline" className="tw:rounded-md">{state(d.status)}</Badge><small className={detailClass}>{d.reviewedBy?.name}</small></TableCell>
                </TableRow>
              ))}
            </InventoryTable>
          ) : (
            <InventoryTable headers={['Đề nghị', 'Thành phẩm', 'Lý do / người lập', 'Trạng thái']}
              pager={history} empty={!docs.length ? 'Chưa có đề nghị hoàn / hao hụt.' : undefined}>
              {history.rows.map(d => (
                <TableRow key={d.id}>
                  <TableCell className="tw:px-4">
                    {d.kind === 'RETURN' ? 'Hoàn về kho' : 'Hao hụt / hủy'}
                    <small className={detailClass}><span className="tw:font-mono">{d.id.slice(0, 8)}</span> · {new Date(d.requestedAt).toLocaleString('vi-VN')}</small>
                  </TableCell>
                  <TableCell>
                    {d.product.name}
                    {d.lot && <small className={detailClass}>Lô {d.lot.code} · HSD {d.lot.expiryDate.slice(0, 10)}</small>}
                    <small className={detailClass}>{fmt(d.quantity)} {d.product.unit.symbol}</small>
                  </TableCell>
                  <TableCell className="tw:min-w-32 tw:whitespace-normal">{d.reason}<small className={detailClass}>{d.requestedBy.name}</small></TableCell>
                  <TableCell>
                    <Badge variant="outline" className="tw:rounded-md">{state(d.status)}</Badge>
                    <small className={detailClass}>{d.reviewedBy?.name} · {d.approvedAt && new Date(d.approvedAt).toLocaleString('vi-VN')}</small>
                  </TableCell>
                </TableRow>
              ))}
            </InventoryTable>
          )}
        </TabsContent>
      </Tabs>

      {editing && (
        <Drawer title={'Hoàn / hao hụt · ' + editing.name} locked={busy} onClose={() => setEditing(undefined)} form>
          <Card className="tw:gap-0 tw:py-0">
            <CardContent className="tw:p-4">
              <form onSubmit={submit} aria-busy={busy} className="tw:flex tw:flex-col tw:gap-4 tw:tabular-nums">
                <p className={hintClass}>Chọn đúng lô thực tế cần hoàn/hủy. Không lấy lượng đã giữ cho đơn khách.</p>
                {Number(editing.untracked) !== 0 && <p className={alertClass}>Có tồn cũ chưa gán lô; không tự đặt HSD cho dữ liệu này.</p>}
                <div className={fieldClass}>
                  <span>Lô thành phẩm</span>
                  <WorkspaceSelect label="Lô thành phẩm" required disabled={busy} value={lotId} placeholder="Chọn lô"
                    onEscapeKeyDown={event => event.stopPropagation()}
                    onChange={value => {
                      const lot = editing.lots.find(l => l.id === value);
                      setLot(value); setQuantity('');
                      if (lot?.expired) { setKind('WASTE'); setReason('Thành phẩm hết hạn'); }
                    }}
                    options={editing.lots.filter(l => Number(l.store) > 0).map(l => [
                      l.id, `${l.code} · HSD ${l.expiryDate.slice(0, 10)} · ${l.expired ? 'Hết hạn, chỉ hủy' : 'Còn hạn'}`,
                    ])} className="tw:w-full tw:tabular-nums" />
                  <small className={detailClass}>Còn xử lý được {fmt(lotRoom)} {editing.unit.symbol} ở lô đã chọn.</small>
                </div>
                <div className={fieldClass}>
                  <span>Hình thức</span>
                  <WorkspaceSelect label="Hình thức" disabled={busy} value={kind} onChange={setKind}
                    onEscapeKeyDown={event => event.stopPropagation()}
                    options={[
                      ['RETURN', 'Hoàn hàng còn sử dụng được về kho', selectedLot?.expired],
                      ['WASTE', 'Hao hụt / hủy hàng không sử dụng được'],
                    ]} className="tw:w-full" />
                </div>
                <label className={fieldClass}>
                  Số lượng ({editing.unit.symbol})
                  <Input required disabled={busy} type="number" min="0.001" max={lotRoom} step="0.001"
                    value={quantity} onChange={e => setQuantity(e.target.value)} />
                </label>
                <label className={fieldClass}>
                  Lý do
                  <textarea required disabled={busy} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)}
                    className="tw:mt-0 tw:min-h-24 tw:w-full tw:resize-y tw:rounded-md tw:border tw:border-solid tw:border-input tw:bg-card tw:px-3 tw:py-2 tw:font-sans tw:text-sm tw:text-foreground tw:focus-visible:outline-none tw:focus-visible:ring-3 tw:focus-visible:ring-ring/50 tw:disabled:opacity-50" />
                </label>
                <p className="tw:m-0 tw:rounded-md tw:bg-background tw:p-3 tw:text-sm tw:text-muted-foreground">
                  {kind === 'RETURN' ? 'Quản lý kho kiểm tra chất lượng và nhận hàng trước khi duyệt hoàn.' : 'Duyệt hao hụt chỉ giảm cửa hàng, không nhập lại kho và không tạo doanh thu.'}
                </p>
                {error && <p className={alertClass} role="alert">{error}</p>}
                <Separator />
                <div className="tw:flex tw:justify-end tw:gap-2">
                  <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(undefined)}>Hủy</Button>
                  <Button type="submit" disabled={busy || !selectedLot || lotRoom <= 0}>Gửi quản lý kho</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </Drawer>
      )}
    </section>
  );
}

const warningClass = 'tw:mt-1 tw:block tw:text-xs tw:text-warning-foreground';

// Bảng dữ liệu dùng chung cho 4 tab trong màn hình Tồn cửa hàng (kèm thanh phân trang ở cuối)
function InventoryTable({ headers, numericColumns = [], pager, empty, children }: {
  headers: string[];
  numericColumns?: number[];
  pager: ReturnType<typeof usePagination>;
  empty?: string;
  children: ReactNode;
}) {
  return (
    <Card className="tw:min-w-0 tw:gap-0 tw:overflow-hidden tw:py-0">
      <Table className="tw:tabular-nums">
        <TableHeader className="tw:bg-background tw:[&_th]:bg-background">
          <TableRow>
            {headers.map((header, index) => (
              <TableHead key={header} scope="col"
                className={`${index === 0 || index === headers.length - 1 ? 'tw:px-4' : ''} ${numericColumns.includes(index) ? 'tw:text-right' : ''}`}>
                {header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
      {empty && <p className="tw:m-0 tw:px-4 tw:py-6 tw:text-center tw:text-sm tw:text-muted-foreground">{empty}</p>}
      <Separator />
      <WorkspacePagination pager={pager} />
    </Card>
  );
}

