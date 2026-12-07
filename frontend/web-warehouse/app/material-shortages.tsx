'use client';
import { confirmDialog } from './confirm-dialog';
/**
 * FILE: material-shortages.tsx
 * VAI TRÒ: Quản lý luồng báo thiếu nguyên liệu giữa bếp và quản lý kho: form gửi báo thiếu (`ShortageReportForm`) và hộp thư tiếp nhận/cập nhật trạng thái xử lý (`MaterialShortages`).
 * LUỒNG NGHIỆP VỤ: Được nhúng trong `production-app.tsx`, `execution-panel.tsx` và `worker-ticket.tsx`; gọi API `production/material-shortages`.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, can, type User } from './catalog-api';
import { usePagination, Pagination } from './list-pagination';
type Report = { id: string; productionOrderId: string; quantity: string; reason: string; status: string; requestedAt: string; reviewNote: string | null; material: { name: string; unit: { symbol: string } }; productionOrder: { bom: { product: { name: string } } }; requestedBy: { name: string }; reviewedBy: { name: string } | null };
const names: Record<string, string> = { PENDING: 'Chờ tiếp nhận', PROCESSING: 'Đang bổ sung', RESOLVED: 'Đã đáp ứng báo thiếu', REJECTED: 'Không đáp ứng', CANCELLED: 'Đã rút' };
/** Phát sự kiện trình duyệt nội bộ để tất cả các widget báo thiếu đang mở tự đồng bộ ngay lập tức. */
const announce = () => window.dispatchEvent(new Event('material-shortage-changed'));
/** Form cho nhân viên bếp gửi báo thiếu một nguyên liệu cụ thể trong lệnh sản xuất tới quản lý kho. */
export function ShortageReportForm({ orderId, materialId, name, unit, stock, disabled = false, onBusyChange }: { orderId: string; materialId: string; name: string; unit: string; stock: number; disabled?: boolean; onBusyChange?: (busy: boolean) => void }) {
  const [quantity, setQuantity] = useState(''), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  /** Gửi phiếu báo thiếu lên backend (POST production/material-shortages) và phát sự kiện đồng bộ danh sách. */
  async function submit(e: FormEvent) {
    e.preventDefault(); if (busy || disabled) return; setBusy(true); onBusyChange?.(true); setMessage('');
    // [REALTIME-SYNC]: Ghi báo thiếu xuống DB rồi phát sự kiện announce() để hộp thư báo thiếu tải lại ngay
    try { await api('production/material-shortages', 'POST', { productionOrderId: orderId, materialId, quantity, reason }); setMessage('Đã gửi báo thiếu đến quản lý. Có thể xử lý NVL khác và quay lại sau khi kho bổ sung.'); setQuantity(''); setReason(''); announce(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Không gửi được'); } finally { setBusy(false); onBusyChange?.(false); }
  }
  return <details className="shortage-report"><summary>Báo thiếu {name} cho quản lý</summary><form onSubmit={submit}><fieldset disabled={busy || disabled}><p>Kho còn hạn: {stock.toLocaleString('vi-VN')} {unit}. Không có lô hoặc chưa đủ hàng thì báo tại đây.</p><label className="field">Số lượng cần kho chuẩn bị để cấp ({unit})<input required type="number" min="0.001" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)} /></label><label className="field">Lý do thiếu<textarea required maxLength={1000} rows={2} value={reason} onChange={e => setReason(e.target.value)} placeholder="Chưa nhập, hết hàng, chỉ còn lô hết hạn hoặc thiếu cho lệnh…" /></label><p className="footnote">Báo thiếu không giữ hàng hoặc trừ tồn. Kho có hàng rồi vẫn phải lập đề nghị cấp theo lô. Quản lý có thể kết thúc báo thiếu khi đủ tồn còn hạn hoặc đã cấp đủ sau lúc báo thiếu.</p>{message && <p role="status">{message}</p>}<button className="primary">{busy ? 'Đang gửi…' : 'Gửi báo thiếu NVL'}</button></fieldset></form></details>;
}
/** Hộp thư theo dõi và xử lý báo thiếu nguyên liệu (tự động đồng bộ mỗi 20 giây và khi có sự kiện `material-shortage-changed`). */
export default function MaterialShortages({ user, orderId, view, onCount, onBusyChange }: { user: User; orderId?: string; view?: 'active' | 'history'; onCount?: (count: number) => void; onBusyChange?: (busy: boolean) => void }) {
  const [rows, setRows] = useState<Report[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false), [all, setAll] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({}), [expanded, setExpanded] = useState(''), [collapsed, setCollapsed] = useState(!orderId);
  const sequence = useRef(0);
  const manager = can(user, 'production:manage', 'material:approve');
  const allowed = manager || can(user, 'material:request');
  /** Tải danh sách báo thiếu nguyên liệu từ API (chặn ghi đè trạng thái cũ bằng sequence). */
  const load = useCallback(async () => { if (!allowed) return; const request = ++sequence.current; try { const result = await api<Report[]>('production/material-shortages'); if (request === sequence.current) { setRows(result); setError(''); } } catch (e) { if (request === sequence.current) setError(e instanceof Error ? e.message : 'Không tải được báo thiếu'); } }, [allowed]);
  // Bước 1: Tự động làm mới định kỳ 20 giây và lắng nghe sự kiện khi có báo thiếu mới/cập nhật
  useEffect(() => { const pending = sequence; const initial = window.setTimeout(() => void load(), 0); const timer = window.setInterval(() => void load(), 20000); const refresh = () => { void load(); }; window.addEventListener('material-shortage-changed', refresh); return () => { window.clearTimeout(initial); pending.current++; window.clearInterval(timer); window.removeEventListener('material-shortage-changed', refresh); }; }, [load]);
  useEffect(() => { onCount?.(rows.filter(r => (!orderId || r.productionOrderId === orderId) && ['PENDING', 'PROCESSING'].includes(r.status)).length); }, [rows, orderId, onCount]);
  /** Cập nhật trạng thái xử lý báo thiếu (PROCESSING / RESOLVED / REJECTED / CANCELLED) kèm ghi chú phản hồi. */
  async function review(r: Report, status: string) {
    if (!(await confirmDialog('Xác nhận cập nhật báo thiếu?'))) return;
    setBusy(true); onBusyChange?.(true); setError('');
    // [REALTIME-SYNC]: Ghi kết quả xử lý báo thiếu xuống DB, tải lại danh sách và thông báo đồng bộ
    try { await api(`production/material-shortages/${r.id}`, 'PUT', { status, reviewNote: notes[r.id] || '' }); await load(); announce(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không cập nhật được'); } finally { setBusy(false); onBusyChange?.(false); }
  }
  // [REUSE-LIST-SEARCH]: Lọc danh sách báo thiếu trên RAM theo lệnh hiện tại và chế độ đang xử lý / lịch sử
  const relevant = rows.filter(r => !orderId || r.productionOrderId === orderId);
  const activeCount = relevant.filter(r => ['PENDING', 'PROCESSING'].includes(r.status)).length;
  const shown = relevant.filter(r => view === 'history' ? !['PENDING', 'PROCESSING'].includes(r.status) : view === 'active' || !all ? ['PENDING', 'PROCESSING'].includes(r.status) : true);
  const pager = usePagination(shown, `${orderId || 'all'}:${view || ''}:${all}`);
  if (!allowed) return null;
  return <section className="shortage-inbox"><div className="shortage-inbox-heading"><button type="button" className="shortage-heading-button" disabled={busy} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}><strong>{view === 'history' ? 'Lịch sử báo thiếu NVL' : 'Báo thiếu nguyên liệu'}</strong><span>{view === 'history' ? shown.length : activeCount}</span><small>{collapsed ? 'Mở danh sách' : 'Thu gọn'}</small></button><button type="button" disabled={busy} onClick={() => void load()}>Tải lại</button></div>{error && <p className="error" role="alert">{error}</p>}{!collapsed && <>{!view && <label className="worker-checkbox"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />Gồm báo đã kết thúc</label>}{!shown.length && <p className="order-empty">Không có báo thiếu {view === 'history' ? 'đã kết thúc' : 'chờ xử lý'}.</p>}{pager.rows.map(r => <article className="order-entry" key={r.id}><button type="button" className="order-entry-toggle" disabled={busy} aria-expanded={expanded === r.id} onClick={() => setExpanded(expanded === r.id ? '' : r.id)}><span className="order-entry-icon shortage" aria-hidden="true">!</span><span className="order-entry-title"><strong>{r.material.name} · {Number(r.quantity).toLocaleString('vi-VN')} {r.material.unit.symbol}</strong><small>{orderId ? r.requestedBy.name : r.productionOrder.bom.product.name + ' · ' + r.requestedBy.name}</small></span><span className={'shortage-state ' + (['PENDING', 'PROCESSING'].includes(r.status) ? 'active' : '')}>{names[r.status]}</span><span aria-hidden="true">{expanded === r.id ? '−' : '+'}</span></button>{expanded === r.id && <div className="order-entry-body"><small>Lệnh {r.productionOrderId.slice(0, 8)} · {new Date(r.requestedAt).toLocaleString('vi-VN')}</small><p>{r.reason}</p>{r.reviewNote && <p className="order-note">Phản hồi{r.reviewedBy ? ' (' + r.reviewedBy.name + ')' : ''}: {r.reviewNote}</p>}{['PENDING', 'PROCESSING'].includes(r.status) && (manager ? <><label className="field">Phản hồi xử lý<input maxLength={1000} value={notes[r.id] || ''} onChange={e => setNotes({ ...notes, [r.id]: e.target.value })} placeholder="Tiến độ, nguồn bổ sung hoặc lý do không đáp ứng…" /></label><div className="order-review-actions"><button disabled={busy || !notes[r.id]?.trim()} onClick={() => void review(r, 'PROCESSING')}>Đang bổ sung</button><button className="primary" disabled={busy || !notes[r.id]?.trim()} onClick={() => void review(r, 'RESOLVED')}>Đã đáp ứng</button><button className="danger" disabled={busy || !notes[r.id]?.trim()} onClick={() => void review(r, 'REJECTED')}>Không đáp ứng</button></div></> : <button disabled={busy} onClick={() => void review(r, 'CANCELLED')}>Rút báo thiếu</button>)}</div>}</article>)}<Pagination pager={pager} disabled={busy} /></>}</section>;
}
