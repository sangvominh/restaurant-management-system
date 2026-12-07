'use client';
/**
 * FILE: store-inventory.tsx
 * VAI TRÒ: Màn hình Quản lý Tồn cửa hàng — theo dõi lượng còn bán được, tồn giữ cho đơn, lô/hạn sử dụng (FEFO), phiếu chuyển từ kho và lập đề nghị hoàn/hao hụt.
 * LUỒNG NGHIỆP VỤ: Gọi API `store/stock`, `store/adjustments`, `store/dispatches` (tự làm mới 60 giây/lần); gửi đề nghị hoàn/hủy lô cho bộ phận kho duyệt.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { PackageMinus, RefreshCw, Search, X } from 'lucide-react';
import { api, fmt } from './sales-api';
import { dateVN, formatDayVN } from './sales-dates';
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
  const [selectedId, setSelectedId] = useState('');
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
  const selectedStock = useMemo(() => rows.find(r => r.id === selectedId) ?? null, [rows, selectedId]);
  // Mở form lập đề nghị hoàn / hao hụt (tùy chọn chọn sẵn 1 lô cụ thể)
  function openAdjustment(stock: Stock, preselectLotId = '') {
    const lot = stock.lots.find(l => l.id === preselectLotId);
    setEditing(stock);
    setLot(preselectLotId);
    setQuantity('');
    setKind(lot?.expired ? 'WASTE' : 'RETURN');
    setReason(lot?.expired ? 'Thành phẩm hết hạn' : '');
    setError('');
  }
  // Ánh xạ mã trạng thái phiếu sang nhãn tiếng Việt
  const state = (v: string) => ({ PENDING: 'Chờ kho duyệt', APPROVED: 'Đã ghi sổ', REJECTED: 'Từ chối' }[v] || v);
  return (
    <section aria-label="Tồn cửa hàng" className="tw:flex tw:min-w-0 tw:flex-col tw:gap-3 tw:font-sans tw:text-foreground tw:tabular-nums">
      <Tabs value={view} activationMode="manual" onValueChange={setView} className="tw:min-w-0 tw:gap-3">
        <div>
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:pb-1">
            <div className="tw:min-w-0 tw:overflow-x-auto">
              <TabsList variant="line" aria-label="Góc nhìn tồn cửa hàng" className="tw:justify-start">
                <TabsTrigger value="stock" className="tw:flex-none tw:px-3">Lượng đang có ({rows.length})</TabsTrigger>
                <TabsTrigger value="incoming" className="tw:flex-none tw:px-3">Phiếu chuyển từ kho ({incoming.length})</TabsTrigger>
                <TabsTrigger value="lots" className="tw:flex-none tw:px-3">Lô &amp; hạn sử dụng ({allLots.length})</TabsTrigger>
                <TabsTrigger value="history" className="tw:flex-none tw:px-3">Lịch sử hoàn / hao hụt ({docs.length})</TabsTrigger>
              </TabsList>
            </div>
            <Button type="button" variant="outline" size="sm" disabled={busy || loading} onClick={() => void load()}>
              <RefreshCw className={`tw:size-3.5 ${loading ? 'tw:animate-spin' : ''}`} aria-hidden="true" />
              Tải lại
            </Button>
          </div>
          <Separator />
        </div>
        <TabsContent value={view} className="tw:flex tw:min-w-0 tw:flex-col tw:gap-3">
          {view === 'stock' && (
            <>
              <Card className="tw:gap-0 tw:py-0">
                <CardContent className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:px-3 tw:py-2.5">
                  <div className="tw:relative tw:min-w-52 tw:flex-1">
                    <Search
                      aria-hidden="true"
                      className="tw:pointer-events-none tw:absolute tw:top-1/2 tw:left-2.5 tw:size-3.5 tw:-translate-y-1/2 tw:text-muted-foreground"
                    />
                    <Input
                      type="text"
                      aria-label="Tìm tồn cửa hàng"
                      placeholder="Tìm theo tên hoặc mã thành phẩm…"
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      className="tw:h-8 tw:w-full tw:pr-7 tw:pl-8 tw:text-sm"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch('')}
                        aria-label="Xóa từ khóa tìm kiếm"
                        className="tw:absolute tw:top-1/2 tw:right-1.5 tw:flex tw:size-5 tw:-translate-y-1/2 tw:items-center tw:justify-center tw:rounded-sm tw:border-0 tw:bg-transparent tw:p-0 tw:text-muted-foreground hover:tw:bg-muted hover:tw:text-foreground"
                      >
                        <X className="tw:size-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <WorkspaceSelect label="Tình trạng hàng cửa hàng" value={filter} onChange={setFilter}
                    options={[[ '', 'Mọi tình trạng' ], [ 'IN', 'Còn bán được' ], [ 'OUT', 'Hết lượng có thể bán' ], [ 'HELD', 'Có lượng chờ hoàn/hủy' ], [ 'BLOCKED', 'Chưa mở bán / ngừng bán' ]]} />
                  <WorkspaceSelect label="Sắp xếp tồn cửa hàng" value={sort} onChange={setSort}
                    options={[[ 'available', 'Còn bán được ít nhất' ], [ 'high', 'Còn bán được nhiều nhất' ], [ 'name', 'Tên A–Z' ]]} />
                </CardContent>
              </Card>
              <div className="tw:flex tw:flex-wrap items-center tw:justify-between tw:gap-2 tw:text-xs tw:text-muted-foreground tw:tabular-nums">
                <span>
                  Hiển thị <strong className="tw:text-foreground">{shown.length}</strong> thành phẩm
                </span>
                <span>Còn bán = Tồn sổ (lô còn hạn) − Giữ đơn − Chờ hoàn/hủy</span>
              </div>
            </>
          )}
          {notice && <p className="tw:m-0 tw:rounded-md tw:border tw:border-solid tw:border-border tw:bg-card tw:px-4 tw:py-3 tw:text-sm" role="status">{notice}</p>}
          {error && <p className={alertClass} role="alert">{error}</p>}
          {loading ? (
            <Card role="status"><CardContent className={hintClass}>Đang tải…</CardContent></Card>
          ) : view === 'stock' ? (
            <div className={`tw:grid tw:min-w-0 tw:items-start tw:gap-4 ${selectedStock ? 'tw:min-[1121px]:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]' : ''}`}>
              <InventoryTable
                headers={
                  selectedStock
                    ? ['Thành phẩm', 'Còn bán được', 'Tồn sổ']
                    : ['Thành phẩm', 'Còn bán được', 'Giữ đơn', 'Chờ hoàn / hủy', 'Tồn sổ']
                }
                pager={pager}
                empty={!pager.rows.length ? 'Chưa có thành phẩm.' : undefined}
                numericColumns={selectedStock ? [1, 2] : [1, 2, 3, 4]}
              >
                {pager.rows.map(r => {
                  const isBlocked = r.status !== 'ACTIVE' || Number(r.sellingPrice) <= 0;
                  const availNum = Number(r.available);
                  const reservedNum = Number(r.reserved);
                  const heldNum = Number(r.held);
                  const stockNum = Number(r.stock);
                  const isSelected = r.id === selectedId;
                  return (
                    <TableRow
                      key={r.id}
                      data-state={isSelected ? 'selected' : undefined}
                      aria-selected={isSelected}
                      onClick={() => setSelectedId(isSelected ? '' : r.id)}
                      className="tw:cursor-pointer tw:data-[state=selected]:bg-muted/70 tw:data-[state=selected]:shadow-[inset_3px_0_0_0_#171717]"
                    >
                      <TableCell className="tw:min-w-44 tw:px-4 tw:whitespace-normal">
                        <strong className="tw:font-medium">{r.name}</strong>
                        <small className={`${detailClass} tw:font-mono`}>{r.code} · {r.unit.symbol}</small>
                        {Number(r.expired) > 0 && <small className={warningClass}>Hết hạn: {fmt(r.expired)} {r.unit.symbol} · cần hủy</small>}
                        {Number(r.untracked) !== 0 && <small className={warningClass}>Chưa gán lô: {fmt(r.untracked)} {r.unit.symbol}</small>}
                      </TableCell>
                      <TableCell className="tw:whitespace-nowrap tw:text-right">
                        {isBlocked ? (
                          <Badge variant="outline" className="tw:rounded-md tw:border-border tw:bg-muted tw:text-muted-foreground">
                            {r.status !== 'ACTIVE' ? 'Ngừng bán' : 'Chưa có giá'}
                          </Badge>
                        ) : (
                          <strong className={availNum > 0 ? 'tw:text-foreground' : 'tw:text-warning-foreground'}>
                            {fmt(r.available)} {r.unit.symbol}
                          </strong>
                        )}
                      </TableCell>
                      {!selectedStock && (
                        <>
                          <TableCell className="tw:whitespace-nowrap tw:text-right">
                            {reservedNum > 0 ? <span>{fmt(r.reserved)}</span> : <span className="tw:text-muted-foreground/60">—</span>}
                            {Number(r.shortage) > 0 && <small className={`${warningClass} tw:ml-auto tw:max-w-36 tw:whitespace-normal`}>Thiếu {fmt(r.shortage)} cần đối chiếu</small>}
                          </TableCell>
                          <TableCell className="tw:whitespace-nowrap tw:text-right">
                            {heldNum > 0 ? <span>{fmt(r.held)}</span> : <span className="tw:text-muted-foreground/60">—</span>}
                          </TableCell>
                        </>
                      )}
                      <TableCell className="tw:whitespace-nowrap tw:px-4 tw:text-right tw:text-muted-foreground">
                        {stockNum > 0 ? `${fmt(r.stock)} ${r.unit.symbol}` : <span className="tw:text-muted-foreground/60">0 {r.unit.symbol}</span>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </InventoryTable>

              {selectedStock && (
                <aside
                  aria-label={`Chi tiết tồn ${selectedStock.name}`}
                  className="tw:fixed tw:inset-y-3 tw:right-3 tw:z-[44] tw:flex tw:w-[min(500px,calc(100vw-1.5rem))] tw:min-w-0 tw:flex-col tw:border-0 tw:bg-transparent tw:p-0 tw:min-[1121px]:sticky tw:min-[1121px]:top-20 tw:min-[1121px]:right-auto tw:min-[1121px]:bottom-auto tw:min-[1121px]:z-auto tw:min-[1121px]:w-full"
                >
                  <Card className="tw:min-h-0 tw:min-w-0 tw:flex-1 tw:gap-0 tw:overflow-hidden tw:py-0 tw:shadow-floating tw:tabular-nums tw:min-[1121px]:max-h-[calc(100dvh-6.5rem)] tw:min-[1121px]:shadow-none">
                    <div className="tw:flex tw:items-start tw:justify-between tw:gap-3 tw:px-5 tw:py-4">
                      <div className="tw:min-w-0 tw:space-y-1">
                        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
                          <h3 className="tw:m-0 tw:text-base tw:font-semibold tw:text-foreground">{selectedStock.name}</h3>
                          {(selectedStock.status !== 'ACTIVE' || Number(selectedStock.sellingPrice) <= 0) && (
                            <Badge variant="outline" className="tw:rounded-md tw:bg-muted tw:text-muted-foreground">
                              {selectedStock.status !== 'ACTIVE' ? 'Ngừng bán' : 'Chưa có giá'}
                            </Badge>
                          )}
                        </div>
                        <small className={`${detailClass} tw:font-mono`}>
                          {selectedStock.code} · Đơn vị: {selectedStock.unit.symbol}
                        </small>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="tw:size-8 tw:shrink-0 tw:px-0"
                        onClick={() => setSelectedId('')}
                        aria-label="Đóng chi tiết tồn"
                      >
                        <X className="tw:size-4" aria-hidden="true" />
                      </Button>
                    </div>

                    <Separator />
                    <div className="tw:min-h-0 tw:flex-1 tw:overflow-y-auto">
                      <CardContent className="tw:flex tw:flex-col tw:gap-4 tw:p-5">
                        {/* 4 chỉ số tồn kho */}
                        <div className="tw:grid tw:grid-cols-2 tw:gap-2.5">
                          <div className="tw:rounded-lg tw:border tw:border-solid tw:border-border tw:bg-muted/25 tw:p-3">
                            <div className="tw:text-xs tw:text-muted-foreground">Còn bán được</div>
                            <strong className={`tw:mt-1 tw:block tw:text-lg tw:font-semibold ${Number(selectedStock.available) > 0 ? 'tw:text-foreground' : 'tw:text-warning-foreground'}`}>
                              {fmt(selectedStock.available)} {selectedStock.unit.symbol}
                            </strong>
                          </div>
                          <div className="tw:rounded-lg tw:border tw:border-solid tw:border-border tw:bg-muted/25 tw:p-3">
                            <div className="tw:text-xs tw:text-muted-foreground">Tồn sổ</div>
                            <strong className="tw:mt-1 tw:block tw:text-lg tw:font-semibold tw:text-foreground">
                              {fmt(selectedStock.stock)} {selectedStock.unit.symbol}
                            </strong>
                          </div>
                          <div className="tw:rounded-lg tw:border tw:border-solid tw:border-border tw:p-3">
                            <div className="tw:text-xs tw:text-muted-foreground">Giữ cho đơn</div>
                            <strong className="tw:mt-1 tw:block tw:text-sm tw:font-semibold tw:text-foreground">
                              {fmt(selectedStock.reserved)} {selectedStock.unit.symbol}
                            </strong>
                          </div>
                          <div className="tw:rounded-lg tw:border tw:border-solid tw:border-border tw:p-3">
                            <div className="tw:text-xs tw:text-muted-foreground">Chờ hoàn / hủy</div>
                            <strong className="tw:mt-1 tw:block tw:text-sm tw:font-semibold tw:text-foreground">
                              {fmt(selectedStock.held)} {selectedStock.unit.symbol}
                            </strong>
                          </div>
                        </div>

                        {Number(selectedStock.shortage) > 0 && (
                          <p className={alertClass}>Thiếu {fmt(selectedStock.shortage)} {selectedStock.unit.symbol} so với lượng đang giữ cho đơn; cần đối chiếu.</p>
                        )}
                        {Number(selectedStock.expired) > 0 && (
                          <p className="tw:m-0 tw:rounded-md tw:bg-warning-background tw:px-3 tw:py-2 tw:text-xs tw:text-warning-foreground">
                            Có {fmt(selectedStock.expired)} {selectedStock.unit.symbol} đã hết hạn cần lập đề nghị hủy.
                          </p>
                        )}

                        {/* Danh sách lô tại cửa hàng (FEFO) */}
                        <div className="tw:space-y-2">
                          <h4 className="tw:m-0 tw:text-label-sm">
                            Lô tại cửa hàng ({selectedStock.lots.filter(l => Number(l.store) > 0).length})
                          </h4>
                          {selectedStock.lots.filter(l => Number(l.store) > 0).length === 0 ? (
                            <p className={hintClass}>Hiện không còn lô nào tồn tại cửa hàng.</p>
                          ) : (
                            <div className="tw:rounded-md tw:border tw:border-solid tw:border-border">
                              <Table className="tw:tabular-nums">
                                <TableHeader className="tw:bg-muted/40 tw:[&_th]:bg-muted/40">
                                  <TableRow>
                                    <TableHead>Lô / HSD</TableHead>
                                    <TableHead className="tw:text-right">Tồn</TableHead>
                                    <TableHead className="tw:text-right">Xử lý</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {selectedStock.lots
                                    .filter(l => Number(l.store) > 0)
                                    .map(lot => (
                                      <TableRow key={lot.id}>
                                        <TableCell className="tw:whitespace-normal">
                                          <strong className="tw:font-mono tw:text-xs tw:font-medium">{lot.code}</strong>
                                          <small className={lot.expired ? warningClass : detailClass}>
                                            HSD {formatDayVN(lot.expiryDate.slice(0, 10))} · {lot.expired ? 'Đã hết hạn' : lot.daysRemaining === 0 ? 'Hết hạn hôm nay' : `Còn ${lot.daysRemaining} ngày`}
                                          </small>
                                        </TableCell>
                                        <TableCell className="tw:whitespace-nowrap tw:text-right">
                                          <strong>{fmt(lot.store)}</strong>
                                          <small className={detailClass}>Bán: {fmt(lot.available)}</small>
                                        </TableCell>
                                        <TableCell className="tw:text-right">
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="tw:h-7 tw:px-2 tw:text-xs"
                                            disabled={busy || !!error}
                                            onClick={() => openAdjustment(selectedStock, lot.id)}
                                          >
                                            {lot.expired ? 'Hủy lô' : 'Hoàn / hủy'}
                                          </Button>
                                        </TableCell>
                                      </TableRow>
                                    ))}
                                </TableBody>
                              </Table>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </div>

                    <Separator />
                    <div className="tw:flex tw:items-center tw:justify-end tw:gap-2 tw:bg-card tw:px-5 tw:py-3">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || !!error || Number(selectedStock.stock) <= 0}
                        onClick={() => openAdjustment(selectedStock)}
                      >
                        <PackageMinus className="tw:size-3.5" aria-hidden="true" />
                        Lập đề nghị hoàn / hao hụt
                      </Button>
                    </div>
                  </Card>
                </aside>
              )}
            </div>
          ) : view === 'lots' ? (
            <>
              <p className="tw:m-0 tw:text-xs tw:text-muted-foreground">Lô hết hạn vẫn còn trong tồn sổ nhưng không được bán/hoàn. Đề nghị hủy từ hàng tương ứng ở tab Lượng đang có.</p>
              <InventoryTable headers={['Thành phẩm / lô', 'HSD', 'Tại cửa hàng', 'Còn bán được']}
                pager={lotsPage} empty={!allLots.length ? 'Chưa có lô thành phẩm.' : undefined} numericColumns={[2, 3]}>
                {lotsPage.rows.map(l => (
                  <TableRow key={l.id}>
                    <TableCell className="tw:px-4"><strong className="tw:font-medium">{l.product.name}</strong><small className={`${detailClass} tw:font-mono`}>{l.code}</small></TableCell>
                    <TableCell className="tw:whitespace-nowrap">{formatDayVN(l.expiryDate.slice(0, 10))}<small className={l.expired ? warningClass : detailClass}>{l.expired ? 'Đã hết hạn' : l.daysRemaining === 0 ? 'Hết hạn hôm nay' : 'Còn ' + l.daysRemaining + ' ngày'}</small></TableCell>
                    <TableCell className="tw:text-right">{fmt(l.store)} {l.product.unit.symbol}</TableCell>
                    <TableCell className="tw:px-4 tw:text-right"><strong>{fmt(l.available)} {l.product.unit.symbol}</strong></TableCell>
                  </TableRow>
                ))}
              </InventoryTable>
            </>
          ) : view === 'incoming' ? (
            <InventoryTable headers={['Phiếu chuyển', 'Hàng bàn giao', 'Lý do / người lập', 'Trạng thái']}
              pager={receipts} empty={!incoming.length ? 'Kho chưa lập phiếu chuyển.' : undefined}>
              {receipts.rows.map(d => (
                <TableRow key={d.id}>
                  <TableCell className="tw:px-4"><span className="tw:font-mono">{d.id.slice(0, 8)}</span><small className={detailClass}>{dateVN(d.requestedAt)}</small></TableCell>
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
                    <small className={detailClass}><span className="tw:font-mono">{d.id.slice(0, 8)}</span> · {dateVN(d.requestedAt)}</small>
                  </TableCell>
                  <TableCell>
                    {d.product.name}
                    {d.lot && <small className={detailClass}>Lô {d.lot.code} · HSD {formatDayVN(d.lot.expiryDate.slice(0, 10))}</small>}
                    <small className={detailClass}>{fmt(d.quantity)} {d.product.unit.symbol}</small>
                  </TableCell>
                  <TableCell className="tw:min-w-32 tw:whitespace-normal">{d.reason}<small className={detailClass}>{d.requestedBy.name}</small></TableCell>
                  <TableCell>
                    <Badge variant="outline" className="tw:rounded-md">{state(d.status)}</Badge>
                    <small className={detailClass}>{d.reviewedBy?.name} · {d.approvedAt && dateVN(d.approvedAt)}</small>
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

