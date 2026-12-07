'use client';
import { confirmDialog } from './confirm-dialog';
/**
 * FILE: product-lots.tsx
 * VAI TRÒ: Hiển thị và quản lý danh sách lô thành phẩm (NSX, HSD, tồn tại kho, lượng chờ chuyển, tồn tại cửa hàng) và cho phép hủy lô hết hạn/hỏng tại kho.
 * LUỒNG NGHIỆP VỤ: Được nhúng trong ngăn kéo chi tiết thành phẩm của `stock-dashboard.tsx`; gọi API `product-lots/:productId` và `product-lots/:id/discard`.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, can, type User } from './catalog-api';
import { Pagination, usePagination } from './list-pagination';
type Lot = { runId: string | null; receiptLineId: string | null; id: string; code: string; manufacturedAt: string; expiryDate: string; expired: boolean; daysRemaining: number; warehouse: string; store: string; warehouseHeld: string; warehouseAvailable: string; disposals: { id: string; quantity: string; reason: string; postedAt: string; createdBy: { name: string } }[] };
const fmt = (v: string | number) => Number(v).toLocaleString('vi-VN', { maximumFractionDigits: 3 });
/** Bảng quản lý lô thành phẩm theo thứ tự FEFO, tự động làm mới định kỳ 60s và hỗ trợ hủy lô tại kho. */
export default function ProductLots({ productId, unit, user, saved, locked, onBusyChange }: { productId: string; unit: string; user: User; saved: () => Promise<void>; locked: boolean; onBusyChange: (busy: boolean) => void }) {
  const [lots, setLots] = useState<Lot[]>([]), [search, setSearch] = useState(''), [filter, setFilter] = useState(''), [sort, setSort] = useState('FEFO');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [selected, setSelected] = useState<Lot>(), [quantity, setQuantity] = useState(''), [reason, setReason] = useState('');
  /** Tải danh sách lô thành phẩm mới nhất từ backend theo productId. */
  const load = useCallback(async () => { try { setLots(await api<Lot[]>('product-lots/' + productId)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Không tải được lô'); } }, [productId]);
  useEffect(() => { const initial = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(initial); }, [load]);
  // Bước 1: Tự động làm mới danh sách lô mỗi 60 giây khi người dùng không đang thao tác hủy
  useEffect(() => { if (busy || locked || selected) return; const timer = window.setInterval(() => void load(), 60000); return () => clearInterval(timer); }, [busy, locked, selected, load]);
  // [REUSE-LIST-SEARCH]: Lọc và sắp xếp lô thành phẩm ngay trên RAM theo mã lô, trạng thái và FEFO
  const rows = lots.filter(l => l.code.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')) && (filter === 'EXPIRED' ? l.expired && Number(l.warehouse) > 0 : filter === 'READY' ? Number(l.warehouseAvailable) > 0 : filter === 'DISCARDED' ? l.disposals.length > 0 : true)).sort((a, b) => sort === 'CODE' ? a.code.localeCompare(b.code) : sort === 'STOCK' ? Number(b.warehouse) - Number(a.warehouse) : Number(a.expired) - Number(b.expired) || a.expiryDate.localeCompare(b.expiryDate));
  const pager = usePagination(rows, search + filter + sort);
  /** Gửi yêu cầu hủy lô thành phẩm tại kho và đồng bộ lại cả bảng tổng tồn lẫn bảng lô. */
  async function submit(e: FormEvent) {
    e.preventDefault(); if (!selected || !(await confirmDialog('Xác nhận hủy lô TP tại kho? Không thay đổi phần đã bàn giao cho cửa hàng.'))) return;
    setBusy(true); onBusyChange(true); setError('');
    // [REALTIME-SYNC]: Ghi sổ hủy lô TP rồi tải lại số liệu tổng tồn kho và danh sách lô
    try { await api('product-lots/' + selected.id + '/discard', 'POST', { quantity, reason }); setSelected(undefined); await saved(); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Không hủy được'); } finally { setBusy(false); onBusyChange(false); }
  }
  return <section><h3>Lô thành phẩm và hạn sử dụng</h3><div className="filters"><input aria-label="Tìm mã lô TP" placeholder="Tìm mã lô…" value={search} onChange={e => setSearch(e.target.value)} /><select aria-label="Lọc lô TP" value={filter} onChange={e => setFilter(e.target.value)}><option value="">Tất cả, gồm lô hết tồn</option><option value="READY">Còn chuyển được</option><option value="EXPIRED">Hết hạn còn tại kho</option><option value="DISCARDED">Có lịch sử hủy</option></select><select aria-label="Sắp xếp lô TP" value={sort} onChange={e => setSort(e.target.value)}><option value="FEFO">Còn hạn gần nhất trước</option><option value="STOCK">Tồn kho nhiều nhất</option><option value="CODE">Mã lô</option></select><button disabled={busy || locked} onClick={() => void load()}>Tải lại</button></div>{error && <p className="error">{error}</p>}
    <div className="table-wrap"><table><thead><tr><th>Lô / NSX</th><th>HSD</th><th>Tại kho</th><th>Chờ chuyển</th><th>Tại cửa hàng</th><th>Xử lý</th></tr></thead><tbody>{pager.rows.map(l => <tr key={l.id}><td><strong>{l.code}</strong><small>{l.manufacturedAt.slice(0, 10)} · {l.runId ? 'Từ nghiệm thu' : 'Nhập trực tiếp'}</small>{l.disposals.length > 0 && <details><summary>Lịch sử hủy</summary>{l.disposals.map(d => <p key={d.id}>{fmt(d.quantity)} {unit} · {d.reason}<small>{d.createdBy.name} · {new Date(d.postedAt).toLocaleString('vi-VN')}</small></p>)}</details>}</td><td>{l.expiryDate.slice(0, 10)}<small className={l.expired ? 'danger' : ''}>{l.expired ? 'Hết hạn ' + Math.abs(l.daysRemaining) + ' ngày' : l.daysRemaining === 0 ? 'Hết hạn hôm nay' : 'Còn ' + l.daysRemaining + ' ngày'}</small></td><td>{fmt(l.warehouse)} {unit}</td><td>{fmt(l.warehouseHeld)}</td><td>{fmt(l.store)} {unit}</td><td>{can(user, 'waste:approve') && Number(l.warehouse) > Number(l.warehouseHeld) && <button disabled={busy || locked} className="danger" onClick={() => { setSelected(l); setQuantity(String(Number(l.warehouse) - Number(l.warehouseHeld))); setReason(l.expired ? 'Thành phẩm hết hạn' : ''); }}>Hủy tại kho</button>}</td></tr>)}</tbody></table></div>{!rows.length && <p>Không có lô phù hợp. Tồn cũ chưa gán lô không được coi là hàng còn hạn.</p>}<Pagination pager={pager} />
    {selected && <form className="lot-discard-form" onSubmit={submit}><fieldset disabled={busy || locked}><h3>Hủy lô {selected.code}</h3><label>Số lượng ({unit})<input required type="number" min="0.001" max={Number(selected.warehouse) - Number(selected.warehouseHeld)} step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)} /></label><label>Lý do<input required maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label><div className="dialog-actions"><button type="button" onClick={() => setSelected(undefined)}>Bỏ thao tác</button><button className="danger">Hủy và ghi sổ</button></div></fieldset></form>}<p className="footnote">HSD tính đến hết ngày Việt Nam. Lô hết hạn vẫn hiện trong lịch sử nhưng không được chuyển/bán/hoàn. Phần ở cửa hàng phải lập đề nghị hủy từ web nhà hàng.</p>
  </section>;
}

