'use client';

import { useEffect, useState } from 'react';
import LookupPickerModal from './lookup-picker-modal';
import { api, money, type Member, type Promotion, type Sale } from './sales-api';

type PriceLine = { productId: string; quantity: number; unitPrice: number };

export function promotionActive(promotion: Promotion, now = Date.now()) {
  return promotion.status === 'ACTIVE'
    && now >= Date.parse(promotion.startAt)
    && now <= Date.parse(promotion.endAt)
    && (promotion.usageLimit === null || promotion.usedCount < promotion.usageLimit);
}

export function discountPreview(promotion: Promotion | undefined, subtotal: number, lines: PriceLine[]) {
  if (!promotion || !promotionActive(promotion) || subtotal < Number(promotion.minOrderAmount)) return 0;
  const matching = lines.filter(line => line.productId === promotion.productId);
  const productBasis = matching.reduce((total, line) => total + line.quantity * line.unitPrice, 0);
  const quantity = matching.reduce((total, line) => total + line.quantity, 0);
  const forProduct = promotion.category === 'PRODUCT';
  const basis = forProduct ? productBasis : subtotal;
  const value = Number(promotion.discountValue);
  const discount = promotion.discountType === 'PERCENT' ? basis * value / 100 : value * (forProduct ? quantity : 1);
  return Math.round(Math.min(basis, discount, Number(promotion.maxDiscountAmount) || Infinity) * 100) / 100;
}

export const cleanPhone = (phone: string) => phone.replace(/[\s.-]/g, '');
export const cleanCode = (code: string) => code.trim().toUpperCase();

export function useSaleLookups(editable: boolean, sale: Sale | null) {
  const [members, setMembers] = useState<Member[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    if (!editable) return;
    let active = true;
    async function load() {
      try {
        const [members, promotions] = await Promise.all([
          api<Member[]>('customers'),
          api<Promotion[]>('promotions/available'),
        ]);
        if (!active) return;
        setMembers(members);
        setPromotions(promotions);
      } catch (error) {
        if (active) setLookupError(error instanceof Error ? error.message : 'Không tải được danh sách tra cứu');
      }
    }
    void load();
    return () => { active = false; };
  }, [editable]);

  const allMembers = sale?.customer && !members.some(member => member.id === sale.customer?.id)
    ? [sale.customer, ...members]
    : members;
  const allPromotions = sale?.promotion && !promotions.some(promotion => promotion.id === sale.promotion?.id)
    ? [sale.promotion, ...promotions]
    : promotions;
  return { members: allMembers, promotions: allPromotions, lookupError, setMembers };
}

type MemberPromotions = { promotions: Promotion[]; usedVoucherCodes: string[] };

export function useMemberPromotions(customerId?: string, saleId?: string) {
  const query = customerId ? new URLSearchParams({
    customerId,
    includeUsage: '1',
    ...(saleId ? { saleId } : {}),
  }).toString() : '';
  const [result, setResult] = useState<{ query: string; data?: MemberPromotions; error?: string }>();

  useEffect(() => {
    if (!query) return;
    let active = true;
    api<MemberPromotions>(`promotions/available?${query}`).then(
      data => { if (active) setResult({ query, data }); },
      () => { if (active) setResult({ query, error: 'Không kiểm tra được voucher của khách. Mã sẽ được kiểm tra khi lưu hóa đơn.' }); },
    );
    return () => { active = false; };
  }, [query]);

  const current = query && result?.query === query ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    pending: Boolean(query && !current),
  };
}

export default function SaleMemberFields({
  phone, code, setPhone, setCode, members, promotions, addMember, disabled, lookupError,
  voucherError, voucherLookupError, voucherLookupPending,
}: {
  phone: string;
  code: string;
  setPhone: (value: string) => void;
  setCode: (value: string) => void;
  members: Member[];
  promotions: Promotion[];
  addMember: (member: Member) => void;
  disabled: boolean;
  lookupError: string;
  voucherError: string;
  voucherLookupError?: string;
  voucherLookupPending: boolean;
}) {
  const [picker, setPicker] = useState<'member' | 'promotion' | null>(null);
  const [create, setCreate] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const member = members.find(item => item.phone === cleanPhone(phone));
  const promotion = promotions.find(item => item.code === cleanCode(code));
  const available = promotions.filter(item => promotionActive(item));
  const phoneValid = /^\d{9,15}$/.test(cleanPhone(phone));

  async function createMember() {
    if (busy || !name.trim() || !city.trim() || !phoneValid) return;
    setBusy(true);
    setError('');
    try {
      // [REALTIME-SYNC]: Lưu thành viên vào DB và thêm phản hồi mới vào danh sách tra cứu.
      const result = await api<Member>('customers', 'POST', { phone, name, city });
      addMember(result);
      setPhone(result.phone);
      setCreate(false);
      setName('');
      setCity('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không tạo được thành viên');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sale-member-fields">
      {lookupError && <small role="alert">{lookupError}</small>}
      <div><label htmlFor="sale-member-phone">SĐT thành viên</label>
      <div className="lookup-field">
        <input
          id="sale-member-phone"
          type="tel"
          disabled={disabled || busy}
          value={phone}
          onChange={event => setPhone(event.target.value)}
        />
        <button type="button" disabled={disabled} aria-label="Tra cứu thành viên" onClick={() => setPicker('member')}>...</button>
      </div>
      {member && <small>{member.name}{member.city && ` · ${member.city}`}</small>}
      {phoneValid && !member && !create && (
        <button type="button" disabled={disabled} onClick={() => setCreate(true)}>Tạo thành viên</button>
      )}
      {create && !member && (
        <>
          <label>Họ tên<input disabled={busy} maxLength={100} value={name} onChange={event => setName(event.target.value)} /></label>
          <label>Tỉnh/TP<input disabled={busy} maxLength={80} value={city} onChange={event => setCity(event.target.value)} /></label>
          <div className="lookup-field">
            <button type="button" disabled={busy} onClick={() => setCreate(false)}>Hủy</button>
            <button type="button" disabled={disabled || busy || !phoneValid || !name.trim() || !city.trim()} onClick={() => void createMember()}>
              Lưu thành viên
            </button>
          </div>
        </>
      )}
      {error && <small role="alert">{error}</small>}
      </div><div><label htmlFor="sale-voucher">Khuyến mãi / mã voucher</label>
      <div className="lookup-field">
        <input id="sale-voucher" disabled={disabled} value={code} aria-invalid={Boolean(voucherError)}
          aria-describedby={voucherError ? 'sale-voucher-error' : undefined}
          onChange={event => setCode(event.target.value.toUpperCase())} />
        <button type="button" disabled={disabled || voucherLookupPending || Boolean(voucherLookupError)}
          aria-label="Tra cứu khuyến mãi" onClick={() => setPicker('promotion')}>...</button>
      </div>
      {voucherLookupPending && <small role="status">Đang kiểm tra voucher của khách…</small>}
      {voucherLookupError && <small role="alert">{voucherLookupError}</small>}
      {voucherError
        ? <small id="sale-voucher-error" role="alert">{voucherError}</small>
        : promotion && <small>{promotion.name} · Đơn tối thiểu {money(promotion.minOrderAmount)}</small>}

      </div>
      {picker === 'member' && (
        <LookupPickerModal
          title="Chọn thành viên"
          rows={members.map(item => ({ id: item.phone, title: item.name, description: [item.phone, item.city, item.address].filter(Boolean).join(' · ') }))}
          onChoose={value => { setPhone(value); setPicker(null); }}
          onClose={() => setPicker(null)}
        />
      )}
      {picker === 'promotion' && (
        <LookupPickerModal
          title="Chọn khuyến mãi đang hiệu lực"
          rows={available.map(item => ({ id: item.code, title: item.name, description: `${item.code} · Đơn từ ${money(item.minOrderAmount)}` }))}
          onChoose={value => { setCode(value); setPicker(null); }}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}
