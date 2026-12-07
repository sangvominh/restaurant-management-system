'use client';
import { confirmDialog } from './confirm-dialog';
/**
 * FILE: promotion-form.tsx
 * VAI TRÒ: Ngăn chi tiết (Subform) tạo mới, chỉnh sửa, xóa một chương trình khuyến mãi và xem các hóa đơn gần đây đã áp dụng mã.
 * LUỒNG NGHIỆP VỤ: Mở ở cột phải của `promotions-manager.tsx`; gọi API `POST/PUT/DELETE promotions` và mở `LookupPickerModal` khi chọn món áp dụng.
 */

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import LookupPickerModal from './lookup-picker-modal';
import VoucherBatchForm, { type IssuedBatch } from './voucher-batch-form';
import { api, money, type Product, type Promotion, type PromotionCategory, type Sale } from './sales-api';
import { dateVN, dayVN, shiftDay, todayVN } from './sales-dates';
import DateInputVN from './date-input-vn';

export type ManagedPromotion = Promotion & {
  description: string;
  product: { id: string; code: string; name: string } | null;
  _count: { sales: number };
  sales: Pick<Sale, 'id' | 'code' | 'discountAmount' | 'createdAt' | 'customer' | 'status'>[];
};

/**
 * Component form thêm mới hoặc chỉnh sửa chi tiết một chương trình khuyến mãi / mã voucher (hỗ trợ phát hành lô voucher).
 */
export default function PromotionForm({ promotion, category: initialCategory, products, onClose, batchPending, onBatchPendingChange, onBatchIssued, onSaved }: {
  promotion: ManagedPromotion | null;
  category?: PromotionCategory;
  products: Product[];
  onClose: () => void;
  batchPending: boolean;
  onBatchPendingChange: (pending: boolean) => void;
  onBatchIssued: (batch: IssuedBatch) => void;
  onSaved: (id: string | null) => Promise<void>;
}) {
  // category = loại khuyến mãi đang chọn; voucherMode = chế độ tạo 1 mã đơn lẻ ('single') hoặc phát hành hàng loạt ('batch')
  const [category, setCategory] = useState<PromotionCategory | ''>(initialCategory ?? '');
  const [voucherMode, setVoucherMode] = useState<'single' | 'batch'>('single');
  const canCreateBatch = !promotion && category === 'VOUCHER';
  const batchMode = canCreateBatch && voucherMode === 'batch';
  // Khởi tạo giá trị form từ prop promotion (nếu sửa) hoặc mặc định 30 ngày kể từ hôm nay (dùng dayVN/todayVN/shiftDay từ sales-dates.ts)
  const [values, setValues] = useState({
    code: promotion?.code ?? '',
    name: promotion?.name ?? '',
    discountType: promotion?.discountType ?? 'PERCENT',
    discountValue: promotion?.discountValue ?? '',
    minOrderAmount: promotion?.minOrderAmount ?? '0',
    maxDiscountAmount: promotion?.maxDiscountAmount ?? '',
    productId: promotion?.productId ?? '',
    usageLimit: promotion?.usageLimit?.toString() ?? '',
    startAt: promotion ? dayVN(promotion.startAt) : todayVN(),
    endAt: promotion ? dayVN(promotion.endAt) : shiftDay(todayVN(), 30),
    status: promotion?.status ?? 'ACTIVE',
    description: promotion?.description ?? '',
  });
  // picker = bật/tắt hộp thoại LookupPickerModal chọn món áp dụng; selectedProduct = đối tượng món đang chọn
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selectedProduct = products.find(product => product.id === values.productId) ?? promotion?.product;
  type Field = keyof typeof values;
  // Cập nhật từng trường dữ liệu trong state values của form
  function update<Key extends Field>(field: Key, value: (typeof values)[Key]) {
    setValues(previous => ({ ...previous, [field]: value }));
  }

  // Kiểm tra hợp lệ, chuẩn hóa mốc giờ bắt đầu/kết thúc (+07:00) và lưu khuyến mãi lên Backend
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    // Bắt buộc chọn loại khuyến mãi; nếu là PRODUCT thì phải chọn món áp dụng
    if (!category) {
      setError('Chọn loại khuyến mãi.');
      return;
    }
    if (category === 'PRODUCT' && !values.productId) {
      setError('Chọn món áp dụng.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      // [REALTIME-SYNC]: Gọi api() từ sales-api.ts (PUT nếu sửa, POST nếu tạo mới); giữ nguyên giờ gốc nếu ngày không đổi (so bằng dayVN() từ sales-dates.ts)
      const saved = await api<{ id: string }>(promotion ? `promotions/${promotion.id}` : 'promotions', promotion ? 'PUT' : 'POST', {
        ...values,
        category,
        startAt: promotion && values.startAt === dayVN(promotion.startAt) ? promotion.startAt : `${values.startAt}T00:00:00+07:00`,
        endAt: promotion && values.endAt === dayVN(promotion.endAt) ? promotion.endAt : `${values.endAt}T23:59:59.999+07:00`,
      });
      // Báo component cha promotions-manager.tsx tải lại danh sách và giữ nguyên mục vừa lưu
      await onSaved(saved.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không lưu được khuyến mãi');
    } finally {
      setBusy(false);
    }
  }

  // Xóa vĩnh viễn khuyến mãi (chỉ hiển thị khi chương trình chưa từng được áp vào hóa đơn nào)
  async function remove() {
    if (!promotion || busy || !(await confirmDialog(`Xóa khuyến mãi ${promotion.code}?`))) return;
    setBusy(true);
    setError('');
    try {
      // Gọi api('promotions/:id', 'DELETE') từ sales-api.ts rồi tải lại danh sách qua onSaved(null)
      await api(`promotions/${promotion.id}`, 'DELETE');
      // [REALTIME-SYNC]: Tải lại danh sách khuyến mãi mới nhất sau khi xóa
      await onSaved(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không xóa được khuyến mãi');
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="sale-peek promotions-detail tw:border-border tw:bg-card tw:text-card-foreground" aria-label="Chi tiết khuyến mãi">
      <header className="sale-peek-header tw:border-border tw:bg-card">
        <h3>{promotion?.code || 'Tạo khuyến mãi'}</h3>
        <Button type="button" variant="ghost" size="sm" disabled={busy || batchPending} aria-label="Đóng chi tiết khuyến mãi" onClick={onClose}>×</Button>
      </header>
      <div className="sale-peek-body">
        {!initialCategory && (
          <fieldset className="promotion-fields tw:mb-3" disabled={busy || batchPending}>
            <label className="promotion-wide">
              Loại khuyến mãi
              <select required value={category} onChange={event => {
                setCategory(event.target.value as PromotionCategory | '');
                setVoucherMode('single');
                update('productId', '');
                setError('');
              }}>
                <option value="">Chọn loại</option>
                <option value="ORDER">Theo mức hóa đơn</option>
                <option value="PRODUCT">Theo sản phẩm</option>
                <option value="VOUCHER">Mã voucher</option>
              </select>
            </label>
          </fieldset>
        )}
        {canCreateBatch && (
          <div role="group" aria-label="Cách tạo voucher" className="tw:mb-3 tw:flex tw:flex-wrap tw:gap-2 tw:border-b tw:border-border tw:pb-3">
            <Button type="button" size="sm" variant={batchMode ? 'outline' : 'default'} aria-pressed={!batchMode} disabled={busy || batchPending} onClick={() => setVoucherMode('single')}>Một mã</Button>
            <Button type="button" size="sm" variant={batchMode ? 'default' : 'outline'} aria-pressed={batchMode} disabled={busy || batchPending} onClick={() => setVoucherMode('batch')}>Theo lô</Button>
          </div>
        )}
        <form onSubmit={save} hidden={batchMode}>
          <fieldset className="promotion-fields" disabled={busy || batchMode}>
            <label>Mã<input required maxLength={40} value={values.code} onChange={e => update('code', e.target.value.toUpperCase())} /></label>
            <label>Tên chương trình<input required maxLength={150} value={values.name} onChange={e => update('name', e.target.value)} /></label>
            <label>
              Hình thức giảm
              <select value={values.discountType} onChange={e => update('discountType', e.target.value as Promotion['discountType'])}>
                <option value="PERCENT">Phần trăm (%)</option>
                <option value="FIXED">Số tiền (₫)</option>
              </select>
            </label>
            <label>Giá trị giảm<input required type="number" min="0.01" step="0.01" max={values.discountType === 'PERCENT' ? 100 : undefined} value={values.discountValue} onChange={e => update('discountValue', e.target.value)} /></label>
            <label>Đơn tối thiểu (₫)<input type="number" min="0" step="0.01" value={values.minOrderAmount} onChange={e => update('minOrderAmount', e.target.value)} /></label>
            <label>Giảm tối đa (₫)<input type="number" min="0.01" step="0.01" value={values.maxDiscountAmount} onChange={e => update('maxDiscountAmount', e.target.value)} /></label>
            <label>Bắt đầu<DateInputVN required aria-label="Bắt đầu" value={values.startAt} onChange={v => update('startAt', v)} /></label>
            <label>Kết thúc<DateInputVN required aria-label="Kết thúc" min={values.startAt} value={values.endAt} onChange={v => update('endAt', v)} /></label>
            <label>Giới hạn lượt dùng<input type="number" min="1" step="1" value={values.usageLimit} onChange={e => update('usageLimit', e.target.value)} /></label>
            <label>
              Trạng thái
              <select value={values.status} onChange={e => update('status', e.target.value as Promotion['status'])}>
                <option value="ACTIVE">Đang áp dụng</option>
                <option value="INACTIVE">Ngừng áp dụng</option>
              </select>
            </label>
            {category === 'PRODUCT' && (
              <div className="promotion-wide">
                <label htmlFor="promotion-product">Món áp dụng</label>
                <div className="lookup-field">
                  <input id="promotion-product" readOnly value={selectedProduct ? `${selectedProduct.code} · ${selectedProduct.name}` : ''} />
                  <Button type="button" variant="outline" onClick={() => setPicker(true)} aria-label="Chọn món">…</Button>
                </div>
              </div>
            )}
            <label className="promotion-wide">Ghi chú<textarea maxLength={500} value={values.description} onChange={e => update('description', e.target.value)} /></label>
            <div className="promotion-wide lookup-field">
              <Button type="submit">{busy ? 'Đang lưu…' : canCreateBatch ? 'Lưu voucher' : 'Lưu khuyến mãi'}</Button>
              {promotion && promotion._count.sales === 0 && <Button type="button" variant="destructive" onClick={() => void remove()}>Xóa</Button>}
            </div>
          </fieldset>
        </form>
        {!batchMode && error && <p className="error" role="alert">{error}</p>}
        {canCreateBatch && (
          <VoucherBatchForm hidden={!batchMode} busy={batchPending} onPendingChange={onBatchPendingChange} onIssued={onBatchIssued} />
        )}
        {promotion && (
          <section className="sale-peek-section">
            <h4>Hóa đơn gần đây ({promotion._count.sales})</h4>
            <p>Lượt đã sử dụng: {promotion.usedCount}{promotion.usageLimit !== null && ` / ${promotion.usageLimit}`}</p>
            {promotion.sales.length ? (
              <table className="sale-peek-table">
                <thead><tr><th>Hóa đơn</th><th>Thành viên</th><th className="numeric">Giảm giá</th></tr></thead>
                <tbody>
                  {promotion.sales.map(sale => (
                    <tr key={sale.id}>
                      <td>{sale.code}<small>{dateVN(sale.createdAt)}</small></td>
                      <td>{sale.customer?.name || 'Khách lẻ'}</td>
                      <td className="numeric">{money(sale.discountAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p>Chưa có hóa đơn áp dụng.</p>}
          </section>
        )}
      </div>
      {picker && (
        <LookupPickerModal
          title="Chọn món áp dụng"
          rows={products.map(product => ({ id: product.id, title: product.name, description: `${product.code} · ${money(product.sellingPrice)} / ${product.unit.symbol}` }))}
          onChoose={id => { update('productId', id); setPicker(false); }}
          onClose={() => setPicker(false)}
        />
      )}
    </aside>
  );
}
