'use client';
/**
 * FILE: sale-editor.tsx
 * VAI TRÒ: Cửa sổ POS trung tâm để gọi món, lưu nháp, xác nhận món, giảm/bỏ món, áp khách thành viên/khuyến mãi, hủy đơn và thu tiền thanh toán.
 * LUỒNG NGHIỆP VỤ: Mở từ `sales-app.tsx` (bàn ăn hoặc hóa đơn); nhúng `OrderMenu`, `ConfirmedItems`, `SaleMemberFields`, `BillReceipt`;
 *   gọi các API `sales`, `sales/:id`, `sales/:id/change-line`, `sales/:id/cancel`, `sales/:id/pay` và tự động đồng bộ tồn kho mỗi 15 giây.
 */
import { useEffect, useRef, useState } from 'react';
import { QrCode } from 'lucide-react';
import { api, money, fmt, can, resolveAssetUrl, type User, type Product, type Sale, type DiningTable } from './sales-api';
import ConfirmedItems from './confirmed-items';
import OrderMenu from './order-menu';
import BillReceipt from './bill-receipt';
import SaleMemberFields, { cleanCode, cleanPhone, discountPreview, useMemberPromotions, useSaleLookups } from './sale-member-fields';
import { Drawer } from './document-ui';
import { confirmDialog } from './confirm-dialog';
import { TableQrModal } from './table-qr-modal';
import './order-entry.css';

// Các hàm tiện ích chuẩn hóa giỏ hàng nháp, chữ ký so sánh thay đổi và kiểm tra số lượng hợp lệ
type Line = { key: string; id?: string; productId: string; quantity: string; note: string };
const draftOf = (sale: Sale | null): Line[] => sale?.lines.filter(l => !l.sentAt).map(l => ({ key: l.id, id: l.id, productId: l.productId, quantity: l.quantity, note: l.note })) || [];
const payload = (lines: Line[]) => lines.map(({ id, productId, quantity, note }) => ({ id, productId, quantity, note }));
const signature = (lines: Line[]) => JSON.stringify(payload(lines));
const round = (n: number) => Math.round(n * 1000) / 1000;
const positive = (value: string) => /^\d{1,15}(\.\d{1,3})?$/.test(value) && Number(value) > 0;
const message = (e: unknown) => e instanceof Error ? e.message : 'Không thực hiện được';

/**
 * Component hộp thoại POS đầy đủ vòng đời một đơn hàng (Chọn món -> Xác nhận -> Tính tiền / Hủy đơn).
 */
export default function SaleEditor({ sale, products, close, saved, tables, initialTableId = '', user }: {
  sale: Sale | null; products: Product[]; close: () => void; saved: () => Promise<void>;
  tables: DiningTable[]; initialTableId?: string; user: User;
}) {
  // current = dữ liệu đơn hàng mới nhất từ server (null nếu tạo mới); lines = các dòng món nháp đang chọn trong giỏ
  const [current, setCurrent] = useState(sale), [lines, setLines] = useState<Line[]>(() => draftOf(sale));
  // stockProducts = bản sao danh sách sản phẩm kèm tồn khả dụng cập nhật theo thời gian thực; tableId = bàn gắn với đơn
  const [stockProducts, setStockProducts] = useState(products), [tableId, setTableId] = useState(sale?.tableId || initialTableId);
  // view = chế độ màn hình đang xem ('order' chọn món / 'bill' tính tiền / 'cancel' hủy đơn); dùng can() từ sales-api.ts kiểm tra quyền tạo đơn
  const [view, setView] = useState<'order' | 'bill' | 'cancel'>(sale && (!['DRAFT', 'CONFIRMED'].includes(sale.status) || !can(user, 'sale:create')) ? 'bill' : 'order');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [refreshError, setRefreshError] = useState('');
  // remoteChange = cờ cảnh báo khi đơn bị máy khác sửa tăng version trong lúc nhân viên đang nhập dở
  const [remoteChange, setRemoteChange] = useState(false), [method, setMethod] = useState('CASH'), [cancelReason, setCancelReason] = useState('');
  // Các ref giữ giá trị mới nhất cho vòng lặp polling 15s không bị closure cũ (epoch đánh số thế hệ thao tác ghi)
  const currentRef = useRef(current), linesRef = useRef(lines), busyRef = useRef(false), epoch = useRef(0), nextKey = useRef(0);
  const [phone, setPhoneValue] = useState(sale?.customer?.phone || '');
  const [code, setCodeValue] = useState(sale?.voucherCode || '');
  const [showMemberBox, setShowMemberBox] = useState(false);
  const [cashReceived, setCashReceived] = useState('');
  const phoneRef = useRef(phone);
  const codeRef = useRef(code);
  // Cập nhật đồng thời ref và state SĐT thành viên để polling đọc được ngay giá trị mới nhất
  function setPhone(value: string) {
    phoneRef.current = value;
    setPhoneValue(value);
  }
  // Cập nhật đồng thời ref và state mã khuyến mãi / voucher
  function setCode(value: string) {
    codeRef.current = value;
    setCodeValue(value);
  }
  // Kiểm tra SĐT khách hoặc mã voucher có thay đổi so với bản đã lưu trên server không (dùng cleanPhone/cleanCode từ sale-member-fields.tsx)
  function metadataChanged(previous: Sale | null) {
    return cleanPhone(phoneRef.current) !== (previous?.customer?.phone || '')
      || cleanCode(codeRef.current) !== (previous?.voucherCode || '');
  }
  // Cập nhật đồng thời ref và state danh sách dòng món nháp
  function setDraft(next: Line[]) { linesRef.current = next; setLines(next); }
  // Chấp nhận bản ghi Sale mới từ server; nếu resetDraft = true thì đồng bộ lại cả giỏ nháp, SĐT và mã voucher
  function accept(next: Sale, resetDraft: boolean) {
    currentRef.current = next;
    setCurrent(next);
    if (resetDraft) {
      setDraft(draftOf(next));
      setPhone(next.customer?.phone || '');
      setCode(next.voucherCode || '');
    }
  }
  // Khóa thao tác trước khi gọi API ghi (tăng epoch để hủy bỏ kết quả polling đang bay)
  function begin() { if (busyRef.current) return false; busyRef.current = true; epoch.current++; setBusy(true); setError(''); setNotice(''); return true; }
  // Mở khóa thao tác sau khi API ghi kết thúc
  function finish() { epoch.current++; busyRef.current = false; setBusy(false); }
  // dirty = true nếu giỏ nháp hoặc SĐT/mã KM khác với bản đã lưu; editable = quyền sửa đơn chưa thanh toán/hủy
  const dirty = signature(lines) !== signature(draftOf(current)) || metadataChanged(current);
  const editable = can(user, 'sale:create') && (!current || ['DRAFT', 'CONFIRMED'].includes(current.status));
  // Gọi hook useSaleLookups() từ sale-member-fields.tsx tải danh sách thành viên & khuyến mãi khả dụng
  const { members, promotions, lookupError, setMembers } = useSaleLookups(editable, current);
  const member = members.find(item => item.phone === cleanPhone(phone));
  // Gọi hook useMemberPromotions() từ sale-member-fields.tsx kiểm tra mã voucher khách đã từng dùng
  const memberPromotions = useMemberPromotions(editable ? member?.id : undefined, current?.id);
  const promotionCode = cleanCode(code);
  const voucherError = memberPromotions.data?.usedVoucherCodes.includes(promotionCode)
    ? `Khách hàng này đã sử dụng mã ${promotionCode}. Vui lòng chọn mã khác.`
    : '';
  const availablePromotions = editable && member ? memberPromotions.data?.promotions ?? [] : promotions;
  const promotion = availablePromotions.find(item => item.code === promotionCode);
  // legacy = đơn cũ có phiếu xuất bán theo luồng cũ; locked = khóa toàn bộ form khi bận/xung đột/không sửa được
  const legacy = !!current?.exports.some(e => ['PENDING', 'APPROVED'].includes(e.status));
  const locked = busy || remoteChange || !editable || legacy;
  // confirmed = các món đã gửi xác nhận giữ tồn; selected = map productId -> tổng SL đang chọn trong giỏ nháp
  const confirmed = current?.lines.filter(l => l.sentAt && Number(l.quantity) > 0) || [];
  const selected = lines.reduce<Record<string, number>>((all, l) => { all[l.productId] = round((all[l.productId] || 0) + (positive(l.quantity) ? Number(l.quantity) : 0)); return all; }, {});
  const product = (id: string) => stockProducts.find(p => p.id === id);
  const price = (l: Line) => l.id ? current?.lines.find(x => x.id === l.id)?.unitPrice || '0' : product(l.productId)?.sellingPrice || '0';
  const draftTotal = lines.reduce((sum, l) => sum + (positive(l.quantity) ? Number(l.quantity) : 0) * Number(price(l)), 0);
  const confirmedTotal = confirmed.reduce((sum, l) => sum + Number(l.quantity) * Number(l.unitPrice), 0);
  const subtotal = Math.round((draftTotal + confirmedTotal) * 100) / 100;
  // Tính thử tiền giảm dự kiến bằng discountPreview() từ sale-member-fields.tsx trên cả món đã xác nhận và món nháp
  const estimatedDiscount = discountPreview(promotion, subtotal, [
    ...confirmed.map(line => ({ productId: line.productId, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice) })),
    ...lines.map(line => ({ productId: line.productId, quantity: positive(line.quantity) ? Number(line.quantity) : 0, unitPrice: Number(price(line)) })),
  ]);
  // roomFor = số lượng tối đa dòng l có thể nhập thêm dựa trên tồn khả dụng của sản phẩm
  const roomFor = (l: Line) => Math.max(0, round(Number(product(l.productId)?.available || 0) - (selected[l.productId] || 0) + (positive(l.quantity) ? Number(l.quantity) : 0)));
  // Kiểm tra lỗi cho từng dòng món nháp (SL <= 0, món ngừng bán, vượt quá tồn khả dụng; dùng fmt() từ sales-api.ts)
  const problems = lines.map(l => !positive(l.quantity) ? 'Nhập số lượng lớn hơn 0, tối đa 3 chữ số lẻ.' : !product(l.productId) ? 'Món đã ngừng bán; bỏ khỏi phần đang chọn.' : Number(l.quantity) > roomFor(l) ? 'Chỉ còn chọn được ' + fmt(roomFor(l)) + ' ' + product(l.productId)!.unit.symbol + ' cho dòng này.' : '');
  const title = current?.table?.name || tables.find(t => t.id === tableId)?.name || 'Mang đi';
  // payable = điều kiện cho phép bấm nút Thu tiền (đơn CONFIRMED, chưa trả, không có món nháp/chưa lưu, tiền hàng > 0)
  const payable = !!current && current.status === 'CONFIRMED' && !current.payment && !legacy && !dirty && !voucherError && !current.lines.some(l => !l.sentAt) && Number(current.subtotalAmount) > 0;
  // Nếu đơn không còn cho phép sửa (đã thanh toán/hủy) thì tự động chuyển sang tab Tính tiền/Hóa đơn
  useEffect(() => { if (!editable) setView('bill'); }, [editable]);

  // Bước 1: Tự động đồng bộ tồn kho và phiên bản đơn (version) mỗi 15 giây; bỏ qua phản hồi cũ nếu đang có thao tác ghi
  useEffect(() => {
    let active = true;
    async function poll() {
      // Bỏ qua lượt poll nếu đang có thao tác ghi API khác chạy
      if (busyRef.current) return;
      const generation = epoch.current;
      try {
        const id = currentRef.current?.id;
        // [REALTIME-SYNC]: Gọi api() từ sales-api.ts tải lại tồn kho sản phẩm và danh sách đơn để phát hiện sửa đổi từ máy khác
        const [ps, orders] = await Promise.all([api<Product[]>('products'), id ? api<Sale[]>('sales') : Promise.resolve([])]);
        // Nếu component đã unmount hoặc có thao tác ghi xảy ra trong lúc chờ thì hủy kết quả poll này
        if (!active || busyRef.current || generation !== epoch.current) return;
        setStockProducts(ps); setRefreshError('');
        const fresh = orders.find(s => s.id === id), previous = currentRef.current;
        // Nếu server có version mới hơn: bật cảnh báo remoteChange nếu người dùng đang sửa dở, ngược lại tự cập nhật êm
        if (fresh && previous && fresh.version > previous.version) {
          if (signature(linesRef.current) !== signature(draftOf(previous)) || metadataChanged(previous)) setRemoteChange(true);
          else { accept(fresh, true); setRemoteChange(false); }
        }
      } catch { if (active && generation === epoch.current) setRefreshError('Chưa cập nhật được tồn. Dùng Tải lại trước khi xác nhận.'); }
    }
    void poll(); const timer = window.setInterval(() => void poll(), 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [current?.id]);

  // Đóng hộp thoại (có hỏi xác nhận nếu dirty = true tức đang có thay đổi nháp chưa lưu)
  async function dismiss() { if (!dirty || await confirmDialog('Bỏ các thay đổi chưa lưu trong phần đang chọn và đóng đơn?')) close(); }
  // Cập nhật số lượng hoặc ghi chú của một dòng món nháp theo khóa key
  function change(key: string, patch: Partial<Line>) { setNotice(''); setError(''); setDraft(linesRef.current.map(l => l.key === key ? { ...l, ...patch } : l)); }
  // Xóa một dòng món khỏi phần đang chọn theo khóa key
  function remove(key: string) { setNotice(''); setError(''); setDraft(linesRef.current.filter(l => l.key !== key)); }
  // Thêm 1 đơn vị món ăn từ thực đơn vào giỏ đang chọn (kiểm tra giới hạn tồn cửa hàng khả dụng)
  function add(p: Product) {
    if (locked) return;
    // Bước 1: Tính phần tồn khả dụng còn lại (room) sau khi trừ tổng lượng sản phẩm p đã chọn trong giỏ
    const previous = linesRef.current, chosen = previous.filter(l => l.productId === p.id).reduce((sum, l) => sum + (positive(l.quantity) ? Number(l.quantity) : 0), 0);
    const room = round(Number(p.available) - chosen);
    if (room <= 0) { setError('Đã chọn hết lượng còn bán của ' + p.name); return; }
    // Bước 2: Nếu món đã có dòng trong giỏ thì cộng thêm 1 (hoặc phần room còn lại), ngược lại tạo dòng mới (tối đa 100 dòng)
    const line = previous.find(l => l.productId === p.id);
    if (line && !positive(line.quantity)) { setError('Sửa số lượng của ' + p.name + ' trong phần đang chọn trước.'); return; }
    const amount = Math.min(1, room);
    if (line) change(line.key, { quantity: String(round(Number(line.quantity) + amount)) });
    else if (previous.length < 100) { setNotice(''); setError(''); setDraft([...previous, { key: 'new-' + ++nextKey.current, productId: p.id, quantity: String(amount), note: '' }]); }
  }
  // [REALTIME-SYNC]: Gọi api('products') từ sales-api.ts và callback saved() của sales-app.tsx để đồng bộ tồn và danh sách đơn sau khi ghi DB
  async function refreshAfterWrite() {
    const results = await Promise.allSettled([api<Product[]>('products'), saved()]);
    if (results[0].status === 'fulfilled') setStockProducts(results[0].value);
    setRefreshError(results.some(r => r.status === 'rejected') ? 'Thao tác đã lưu, nhưng chưa tải lại được toàn bộ dữ liệu. Bấm Tải lại.' : '');
  }
  // Tải lại thủ công dữ liệu tồn kho và bản mới nhất của đơn hiện tại (xóa cờ xung đột remoteChange)
  async function reloadOrder() {
    // Nếu đang có thay đổi nháp chưa lưu (dirty), hỏi xác nhận trước khi nạp đè bản mới từ server
    if (busyRef.current || currentRef.current && dirty && !(await confirmDialog('Nạp bản mới sẽ bỏ thay đổi chưa lưu trong phần đang chọn. Tiếp tục?'))) return;
    if (!begin()) return;
    try {
      // Gọi api() từ sales-api.ts lấy tồn kho mới và chi tiết đơn hiện tại
      const [ps, orders] = await Promise.all([api<Product[]>('products'), currentRef.current ? api<Sale[]>('sales') : Promise.resolve([])]);
      setStockProducts(ps); setRefreshError('');
      if (currentRef.current) { const fresh = orders.find(s => s.id === currentRef.current!.id); if (!fresh) throw new Error('Không tìm thấy đơn'); accept(fresh, true); }
      setRemoteChange(false);
    } catch (e) { setError(message(e)); } finally { finish(); }
  }
  // Lưu nháp (confirm = false) hoặc xác nhận gọi món giữ tồn (confirm = true) lên Backend
  async function submit(confirm: boolean) {
    // Bước 1: Chặn gửi nếu đang khóa, đơn rỗng, có lỗi dòng món/voucher hoặc SĐT chưa khớp thành viên
    if (locked || !lines.length && !confirmed.length || confirm && !lines.length) return;
    const invalid = voucherError || problems.find(Boolean);
    if (invalid) { setError(invalid); return; }
    if (cleanPhone(phone) && !member) {
      setError('SĐT chưa khớp thành viên. Chọn hoặc tạo thành viên, hoặc xóa SĐT để bán cho khách lẻ.');
      return;
    }
    if (!begin()) return;
    try {
      // Bước 2: Gọi api() từ sales-api.ts gửi POST (tạo mới) hoặc PUT (cập nhật kèm version chống ghi đè đồng thời)
      const result = await api<Sale>(current ? 'sales/' + current.id : 'sales', current ? 'PUT' : 'POST', {
        tableId: tableId || null,
        version: current?.version,
        confirm,
        lines: payload(lines),
        ...(cleanPhone(phone) !== (current?.customer?.phone || '') && { customerId: member?.id || null }),
        voucherCode: cleanCode(code) || null,
      });
      // Bước 3: Cập nhật trạng thái đơn cục bộ, báo kết quả và gọi refreshAfterWrite() đồng bộ tồn kho + danh sách đơn ngoài
      accept(result, true); setRemoteChange(false);
      setNotice(confirm ? 'Đã xác nhận ' + lines.length + ' dòng món. Có thể gọi thêm hoặc chuyển sang Tính tiền.' : 'Đã lưu nháp. Món nháp chưa giữ lượng tại cửa hàng.');
      await refreshAfterWrite();
    } catch (e) {
      // Nếu lỗi (VD thiếu tồn hoặc xung đột version), hiển thị lỗi và nạp lại tồn mới nhất
      setError(message(e));
      try { setStockProducts(await api<Product[]>('products')); } catch { setRefreshError('Không tải được tồn mới.'); }
    } finally { finish(); }
  }
  // Giảm hoặc bỏ bớt số lượng một món đã xác nhận (kèm lý do) và giữ nguyên các món nháp đang chọn (resetDraft = false)
  async function changeLine(body: { lineId: string; quantity: string; reason: string }) {
    if (!current || locked || !begin()) return false;
    try {
      // Gọi api() từ sales-api.ts tới endpoint change-line kèm version kiểm soát đồng thời
      const next = await api<Sale>('sales/' + current.id + '/change-line', 'POST', { ...body, version: current.version });
      accept(next, false); setNotice('Đã cập nhật món xác nhận. Các món đang chọn vẫn được giữ trên màn hình.');
      await refreshAfterWrite(); return true;
    } catch (e) { setError(message(e)); return false; } finally { finish(); }
  }
  // Hủy toàn bộ đơn hàng kèm lý do, giải phóng tồn giữ và chuyển sang xem biên nhận hủy
  async function cancelOrder(reason: string) {
    if (!current || locked || !reason.trim() || !begin()) return;
    // Gọi api() từ sales-api.ts tới endpoint cancel rồi chuyển sang tab 'bill' hiển thị biên nhận đã hủy
    try { const next = await api<Sale>('sales/' + current.id + '/cancel', 'POST', { reason, version: current.version }); accept(next, true); setView('bill'); await refreshAfterWrite(); }
    catch (e) { setError(message(e)); } finally { finish(); }
  }
  // Xác nhận thu tiền (Tiền mặt / Chuyển khoản), trừ tồn lô FEFO và đóng đơn hàng
  async function pay() {
    // Hỏi xác nhận thu đủ số tiền (định dạng bằng money() từ sales-api.ts) trước khi chốt đơn
    if (!current || !payable || remoteChange || busyRef.current || !(await confirmDialog({ title: 'Xác nhận thanh toán', message: 'Xác nhận các món trên hóa đơn đúng thực tế và đã thu đủ ' + money(current.total) + '?', confirmLabel: 'Xác nhận thu tiền', danger: false }))) return;
    if (!begin()) return;
    // Gọi api() từ sales-api.ts tới endpoint pay, chuyển sang xem hóa đơn đã thanh toán và đồng bộ lại tồn
    try { const paid = await api<Sale>('sales/' + current.id + '/pay', 'POST', { method, version: current.version }); accept(paid, true); setView('bill'); setNotice('Đã thu tiền và đóng đơn.'); await refreshAfterWrite(); }
    catch (e) { setError(message(e)); } finally { finish(); }
  }

  const [showQr, setShowQr] = useState(false);
  const activeTable = current?.table ?? tables.find((t) => t.id === tableId) ?? null;

  return <Drawer title={'Đơn bán · ' + title} onClose={dismiss} locked={busy}>
    <div className="pos-mode">{editable && <button disabled={busy} className={view === 'order' ? 'active' : ''} aria-pressed={view === 'order'} onClick={() => setView('order')}>Chọn món</button>}<button disabled={busy} className={view === 'bill' ? 'active' : ''} aria-pressed={view === 'bill'} onClick={() => setView('bill')}>Tính tiền</button>{activeTable && <button type="button" className="order-refresh tw:inline-flex tw:items-center tw:gap-1.5" onClick={() => setShowQr(true)} title={'Xem / in mã QR bàn ' + activeTable.name}><QrCode className="tw:size-3.5" aria-hidden="true" />Mã QR</button>}<button disabled={busy} className={activeTable ? '' : 'order-refresh'} onClick={() => void reloadOrder()}>Tải lại</button>{editable && current && !legacy && <button className="danger pos-cancel" disabled={busy || remoteChange} onClick={() => setView('cancel')}>Hủy đơn</button>}</div>
    {remoteChange && <div className="remote-notice" role="alert">Đơn đã được sửa ở nơi khác. Các món đang chọn chưa bị xóa. <button disabled={busy} onClick={() => void reloadOrder()}>Nạp bản mới</button></div>}
    {notice && <p className="sales-notice" role="status">{notice}</p>}{error && <p className="error order-global-error" role="alert">{error}</p>}{refreshError && <p className="order-refresh-error" role="status">{refreshError}</p>}
    {view === 'cancel' ? <div className="pos-bill"><form onSubmit={e => { e.preventDefault(); void cancelOrder(cancelReason); }}><fieldset disabled={busy || remoteChange}><h3>Hủy đơn · {title}</h3><p>Chỉ hủy khi khách không dùng các món của đơn này. Lượng đã giữ được giải phóng; không ghi doanh thu.</p>{dirty && <p className="hint">Các món đang chọn chưa lưu cũng sẽ bị bỏ khi hủy đơn.</p>}<label>Lý do hủy<textarea required maxLength={500} rows={3} value={cancelReason} onChange={e => setCancelReason(e.target.value)} /></label><div className="dialog-actions"><button type="button" onClick={() => setView('order')}>Quay lại</button><button className="danger" disabled={!cancelReason.trim()}>Xác nhận hủy đơn</button></div></fieldset></form></div>
    : view === 'bill' ? <div className="pos-checkout">
      {!current ? <div className="order-empty-state"><h3>Chưa có đơn được lưu</h3><p>Xác nhận các món đang chọn để tạo đơn, sau đó thu tiền tại đây.</p>{editable && <button className="primary" onClick={() => setView('order')}>Quay lại chọn món</button>}</div> : <div className="pos-checkout-grid">
        <div className="pos-checkout-receipt">
          <BillReceipt sale={current} disabled={busy || dirty || remoteChange} />
          {current.lines.some(l => l.lotMovements?.length) && <details className="subtle-help"><summary>Lô thành phẩm đã ghi bán</summary>{current.lines.flatMap(l => (l.lotMovements || []).map(m => <p key={m.id}>{l.productName} · lô {m.lot.code} · HSD {m.lot.expiryDate.slice(0, 10)} · {fmt(Math.abs(Number(m.quantity)))} {l.product.unit.symbol}</p>))}</details>}
          {current.lines.some(l => l.changes.length) && <details className="subtle-help"><summary>Lịch sử giảm / bỏ món</summary>{current.lines.flatMap(l => l.changes.map(c => <p key={c.id}><strong>{l.productName}</strong> · bỏ {fmt(c.quantity)} · {c.reason} · {c.changedBy.name} · {new Date(c.changedAt).toLocaleString('vi-VN')}</p>))}</details>}
        </div>

        <aside className="pos-checkout-panel" aria-label="Khung thanh toán">
          <div className="checkout-summary-box">
            <small>Tổng cần thanh toán</small>
            <strong>{money(current.total)}</strong>
            <div className="checkout-summary-rows">
              <span>Tiền hàng: {money(current.subtotalAmount)}</span>
              {Number(current.discountAmount) > 0 && <span>Giảm giá: −{money(current.discountAmount)}</span>}
            </div>
          </div>

          {current.status === 'CANCELLED' ? <p className="hint">Đơn đã hủy, không thu tiền.</p> : current.payment ? (
            <div className="checkout-paid-box">
              <strong>Đã thanh toán đủ {money(current.payment.amount)}</strong>
              <small>Phương thức: {current.payment.method === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}</small>
            </div>
          ) : <>
            {(dirty || current.lines.some(l => !l.sentAt)) && <div className="order-payment-warning"><p>{dirty ? 'Có món đang chọn chưa lưu. ' : 'Có món mới lưu nháp. '}Cần xác nhận hoặc bỏ các món này trước khi thu tiền.</p>{editable && <button type="button" onClick={() => setView('order')}>← Quay lại xác nhận món</button>}</div>}
            {legacy && <p className="error">Đơn dùng phiếu xuất bán cũ; dùng đơn mới cho luồng tồn cửa hàng.</p>}
            {['DRAFT', 'CONFIRMED'].includes(current.status) && current.lines.every(l => Number(l.quantity) === 0) && can(user, 'sale:create') && <button type="button" disabled={busy || remoteChange} onClick={() => void cancelOrder('Đơn đã bỏ hết món, không tính tiền')}>Đóng đơn không tính tiền</button>}
            {can(user, 'payment:create') && (
              <div className="checkout-pay-form">
                <div className="checkout-section-title">Phương thức thanh toán</div>
                <div className="checkout-methods" role="radiogroup" aria-label="Phương thức thanh toán">
                  <button type="button" role="radio" aria-checked={method === 'CASH'} className={method === 'CASH' ? 'is-selected' : ''} disabled={busy || remoteChange} onClick={() => setMethod('CASH')}>
                    <strong>Tiền mặt</strong>
                    <small>Tính tiền thối tự động</small>
                  </button>
                  <button type="button" role="radio" aria-checked={method === 'TRANSFER'} className={method === 'TRANSFER' ? 'is-selected' : ''} disabled={busy || remoteChange} onClick={() => setMethod('TRANSFER')}>
                    <strong>Chuyển khoản</strong>
                    <small>QR / Ngân hàng</small>
                  </button>
                </div>

                {method === 'CASH' && (() => {
                  const totalNum = Number(current.total) || 0;
                  const given = Number(cashReceived.replace(/[^\d]/g, '')) || 0;
                  const change = given - totalNum;
                  const presets = [...new Set([totalNum, 100000, 200000, 500000, 1000000].filter(v => v >= totalNum))].slice(0, 4);
                  return (
                    <div className="checkout-cash-box">
                      <label>
                        Tiền khách đưa (₫)
                        <input
                          type="number"
                          min="0"
                          step="1000"
                          placeholder={String(Math.ceil(totalNum))}
                          value={cashReceived}
                          onChange={e => setCashReceived(e.target.value)}
                          disabled={busy || remoteChange}
                        />
                      </label>
                      <div className="checkout-cash-presets">
                        {presets.map(v => (
                          <button key={v} type="button" onClick={() => setCashReceived(String(Math.ceil(v)))}>
                            {v === totalNum ? 'Đủ tiền' : money(v)}
                          </button>
                        ))}
                      </div>
                      {cashReceived !== '' && (
                        <div className={`checkout-change ${change < 0 ? 'is-short' : ''}`}>
                          <span>{change < 0 ? 'Còn thiếu' : 'Tiền thối lại'}</span>
                          <strong>{money(Math.abs(change))}</strong>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <button type="button" className="primary checkout-submit-btn" disabled={busy || remoteChange || !payable} onClick={() => void pay()}>
                  {busy ? 'Đang xử lý…' : `Thu ${money(current.total)} & Đóng đơn`}
                </button>
                <small className="checkout-note">Kiểm tra món và tổng tiền với khách trước khi xác nhận.</small>
              </div>
            )}
          </>}
        </aside>
      </div>}
    </div> : <div className="pos-workspace">
      <OrderMenu products={stockProducts} selected={selected} disabled={locked} full={lines.length >= 100} add={add} />
      <section className="pos-ticket" aria-label="Món của đơn">
        {(!current && !initialTableId) ? (
          <div className="pos-ticket-context">
            <label>
              Đơn cho
              <select disabled={locked} value={tableId} onChange={e => setTableId(e.target.value)}>
                <option value="">Mang đi</option>
                {tables.filter(t => t.status === 'ACTIVE').map(t => <option key={t.id} value={t.id}>{t.area ? t.area + ' · ' : ''}{t.name}</option>)}
              </select>
            </label>
          </div>
        ) : current ? (
          <div className="pos-ticket-context pos-ticket-code-only">
            <span>Mã đơn</span>
            <strong className="tw:font-mono">{current.code}</strong>
          </div>
        ) : null}

        <div className="pos-member-collapsible">
          <button
            type="button"
            className="pos-member-toggle"
            aria-expanded={showMemberBox}
            onClick={() => setShowMemberBox(v => !v)}
          >
            <span>
              <strong>{member ? member.name : cleanPhone(phone) ? phone : 'Khách lẻ'}</strong>
              {' · '}
              {code ? `KM: ${code}` : 'Chưa áp mã KM'}
            </span>
            <span className="pos-member-toggle-cta">{showMemberBox ? 'Thu gọn ▲' : 'Khách / KM ▼'}</span>
          </button>
          {(showMemberBox || lookupError || (cleanPhone(phone) && !member)) && (
            <SaleMemberFields
              phone={phone}
              code={code}
              setPhone={setPhone}
              setCode={setCode}
              members={members}
              promotions={availablePromotions}
              voucherError={voucherError}
              voucherLookupError={memberPromotions.error}
              voucherLookupPending={memberPromotions.pending}
              addMember={item => setMembers(previous => [item, ...previous.filter(member => member.id !== item.id)])}
              disabled={locked}
              lookupError={lookupError}
            />
          )}
        </div>

        <div className="pos-ticket-lines">{(lines.length > 0 || !confirmed.length) && <section className="choosing-order"><div className="order-section-label"><h3>{confirmed.length ? 'Món gọi thêm' : 'Đang chọn'}</h3><span>{lines.length} món</span></div>
          {!lines.length && <p className="order-section-help">Bấm món từ thực đơn bên trái để thêm vào đơn.</p>}
          {lines.map((l, i) => {
            const p = product(l.productId), name = p?.name || current?.lines.find(x => x.id === l.id)?.productName || 'Món đã ngừng bán';
            const q = positive(l.quantity) ? Number(l.quantity) : 0, left = Math.max(0, round(roomFor(l) - q));
            const thumb = resolveAssetUrl(p?.imageUrl);
            return <article className={'pos-ticket-item' + (problems[i] ? ' has-problem' : '')} key={l.key}><div className="pos-item-heading"><div className="pos-item-meta">{thumb ? <img className="pos-item-thumb" src={thumb} alt="" /> : <span className="pos-item-thumb pos-item-thumb-fallback" aria-hidden="true">{name.trim().slice(0, 1).toUpperCase()}</span>}<div className="pos-item-title"><strong>{name}</strong><small>{money(price(l))} / {p?.unit.symbol || current?.lines.find(x => x.id === l.id)?.product.unit.symbol}</small></div></div><button type="button" disabled={locked} className="pos-remove" aria-label={'Bỏ ' + name + ' đang chọn'} onClick={() => remove(l.key)}>×</button></div>
              <div className="pos-item-quantity"><button type="button" disabled={locked || !q} aria-label={'Giảm ' + name} onClick={() => q <= 1 ? remove(l.key) : change(l.key, { quantity: String(round(q - 1)) })}>−</button><input aria-label={'Số lượng ' + name} aria-invalid={!!problems[i]} disabled={locked} type="number" min="0.001" max={roomFor(l)} step="0.001" value={l.quantity} onChange={e => change(l.key, { quantity: e.target.value })} /><button type="button" disabled={locked || !q || left <= 0} aria-label={'Tăng ' + name} onClick={() => change(l.key, { quantity: String(round(q + Math.min(1, left))) })}>+</button><strong>{money(q * Number(price(l)))}</strong></div>
              {problems[i] && <p className="order-line-error" role="status">{problems[i]}</p>}<details className="pos-line-note"><summary>{l.note ? 'Ghi chú: ' + l.note : '+ Ghi chú món'}</summary><input disabled={locked} aria-label={'Ghi chú ' + name} maxLength={500} placeholder="Ví dụ: ít cay…" value={l.note} onChange={e => change(l.key, { note: e.target.value })} /></details>
            </article>;
          })}
        </section>}{current && <ConfirmedItems sale={current} products={stockProducts} user={user} busy={locked} change={changeLine} />}</div>
        <div className="pos-ticket-footer">
          <div className="order-subtotal"><span>Tiền hàng</span><strong>{money(subtotal)}</strong></div>
          {code && <div className="order-subtotal"><span>Giảm dự kiến · {code}</span><strong>−{money(estimatedDiscount)}</strong></div>}
          <div className="pos-total"><span>Tổng cộng</span><strong>{money(subtotal - estimatedDiscount)}</strong></div>
          <div className="pos-submit">
            <button type="button" disabled={locked || (!dirty && !code) || (!lines.length && !confirmed.length) || problems.some(Boolean)} onClick={() => void submit(false)}>
              {lines.length ? 'Lưu nháp' : 'Lưu thông tin'}
            </button>
            {payable && !lines.length ? (
              <button type="button" className="primary" onClick={() => setView('bill')}>
                Chuyển sang Tính tiền →
              </button>
            ) : (
              <button type="button" className="primary" disabled={locked || !lines.length || problems.some(Boolean)} onClick={() => void submit(true)}>
                {busy ? 'Đang xử lý…' : confirmed.length ? 'Xác nhận món thêm' : 'Xác nhận gọi món'}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>}
    {showQr && activeTable && (
      <TableQrModal
        tables={[activeTable]}
        initialTableId={activeTable.id}
        singleTableOnly
        onClose={() => setShowQr(false)}
      />
    )}
  </Drawer>;
}


