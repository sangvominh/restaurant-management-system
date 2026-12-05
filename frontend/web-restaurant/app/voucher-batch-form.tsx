'use client';
/**
 * FILE: voucher-batch-form.tsx
 * VAI TRÒ: Hộp thoại phát hành hàng loạt mã voucher theo tiền tố (1–200 mã/đợt) kèm xem trước dãy mã phát sinh.
 * LUỒNG NGHIỆP VỤ: Mở từ `promotions-manager.tsx` (tab Mã voucher); gọi API `POST promotions/batch-generate` rồi kích hoạt `onIssued` để làm mới danh sách.
 */

import { useRef, useState, type FormEvent } from 'react';
import { Drawer } from './document-ui';
import { api } from './sales-api';
import { shiftDay, todayVN } from './sales-dates';
import './sales-pickers.css';

type IssuedBatch = { created: number; prefix: string };

/**
 * Component biểu mẫu phát hành lô mã voucher hàng loạt.
 */
export default function VoucherBatchForm({ onClose, onIssued }: {
  onClose: () => void;
  onIssued: (batch: IssuedBatch) => void;
}) {
  // Khởi tạo thông số mặc định cho đợt phát hành voucher: 100 mã, hiệu lực 30 ngày (dùng todayVN/shiftDay từ sales-dates.ts)
  const [values, setValues] = useState(() => {
    const today = todayVN();
    return {
      name: '',
      prefix: '',
      count: '100',
      discountType: 'FIXED',
      discountValue: '',
      minOrderAmount: '',
      usageLimit: '1',
      startAt: today,
      endAt: shiftDay(today, 30),
    };
  });
  // requestPending = ref chống bấm đúp gửi trùng 2 đợt mã; validCount/validPrefix = cờ kiểm tra số lượng (1-200) và định dạng tiền tố
  const requestPending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const count = Number(values.count);
  const validCount = Number.isInteger(count) && count >= 1 && count <= 200;
  const validPrefix = /^[A-Z0-9_-]{1,20}$/.test(values.prefix);
  const percentage = values.discountType === 'PERCENT';
  // Cập nhật trường form và xóa thông báo lỗi cũ
  const update = (key: keyof typeof values, value: string) => {
    setValues(previous => ({ ...previous, [key]: value }));
    setError('');
  };

  // Kiểm tra hợp lệ tiền tố & số lượng, sau đó gửi yêu cầu sinh lô mã voucher lên Backend
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (requestPending.current || !validCount || !validPrefix || !values.name.trim()) return;
    requestPending.current = true;
    setBusy(true);
    setError('');
    let batch: IssuedBatch;
    try {
      // Bước 1: Gọi api('promotions/batch-generate', 'POST') từ sales-api.ts kèm mốc giờ đầu/cuối ngày theo múi giờ Việt Nam (+07:00)
      batch = await api<IssuedBatch>('promotions/batch-generate', 'POST', {
        ...values,
        name: values.name.trim(),
        count,
        minOrderAmount: values.minOrderAmount || '0',
        usageLimit: Number(values.usageLimit),
        startAt: values.startAt + 'T00:00:00+07:00',
        endAt: values.endAt + 'T23:59:59.999+07:00',
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không phát hành được lô mã.');
      requestPending.current = false;
      setBusy(false);
      return;
    }
    // Bước 2: [REALTIME-SYNC] Gọi callback onIssued() của promotions-manager.tsx để tải lại danh sách và lọc ngay theo tiền tố vừa tạo
    onIssued(batch);
  }

  return (
    <Drawer title="Phát hành lô mã voucher" onClose={onClose} locked={busy} form>
      <form onSubmit={submit}>
        <fieldset className="promotion-fields" disabled={busy}>
          <label className="promotion-wide">
            Tên đợt
            <input required maxLength={150} value={values.name} onChange={e => update('name', e.target.value)} />
          </label>
          <label>
            Tiền tố mã
            <input required maxLength={20} placeholder="HE2026" value={values.prefix}
              onChange={e => update('prefix', e.target.value.toUpperCase().trim())} />
          </label>
          <label>
            Số lượng (1–200)
            <input required type="number" min="1" max="200" step="1" value={values.count} onChange={e => update('count', e.target.value)} />
          </label>
          <label>
            Kiểu giảm
            <select value={values.discountType} onChange={e => update('discountType', e.target.value)}>
              <option value="FIXED">Số tiền (₫)</option>
              <option value="PERCENT">Phần trăm (%)</option>
            </select>
          </label>
          <label>
            Mức giảm ({percentage ? '%' : '₫'})
            <input required type="number" min="0.01" step="0.01" max={percentage ? 100 : undefined}
              value={values.discountValue} onChange={e => update('discountValue', e.target.value)} />
          </label>
          <label>
            Đơn tối thiểu (₫)
            <input type="number" min="0" step="0.01" placeholder="0" value={values.minOrderAmount} onChange={e => update('minOrderAmount', e.target.value)} />
          </label>
          <label>
            Lượt dùng mỗi mã
            <input required type="number" min="1" max="2147483647" step="1" value={values.usageLimit} onChange={e => update('usageLimit', e.target.value)} />
          </label>
          <label>
            Bắt đầu
            <input required type="date" value={values.startAt} onChange={e => update('startAt', e.target.value)} />
          </label>
          <label>
            Kết thúc
            <input required type="date" min={values.startAt} value={values.endAt} onChange={e => update('endAt', e.target.value)} />
          </label>
          {values.prefix && !validPrefix && <small className="promotion-wide">Tiền tố chỉ dùng chữ A–Z, số, dấu gạch ngang và gạch dưới.</small>}
          {validPrefix && validCount && (
            <p className="promotion-wide tw:m-0" aria-live="polite">
              Xem trước: <strong>{values.prefix}-001{count > 1 ? ' → ' + values.prefix + '-' + String(count).padStart(3, '0') : ''}</strong>
            </p>
          )}
          {error && <p className="error promotion-wide" role="alert">{error}</p>}
          <div className="promotion-wide dialog-actions">
            <button type="button" onClick={onClose}>Hủy</button>
            <button type="submit" className="primary" disabled={!validPrefix || !validCount || !values.name.trim()}>
              {busy ? 'Đang phát hành…' : validCount ? `Phát hành ${count} mã` : 'Phát hành'}
            </button>
          </div>
        </fieldset>
      </form>
    </Drawer>
  );
}
