'use client';
/**
 * FILE: sale-member-fields.tsx
 * VAI TRÒ: Cung cấp khu vực chọn/tạo nhanh khách thành viên, tra cứu & áp mã khuyến mãi/voucher và tính thử số tiền giảm giá dự kiến.
 * LUỒNG NGHIỆP VỤ: Nằm trong `sale-editor.tsx`; gọi API `customers`, `promotions/available` và mở `LookupPickerModal` khi nhân viên bấm tra cứu.
 */

import { useEffect, useState } from 'react';
import LookupPickerModal from './lookup-picker-modal';
import { api, money, type Member, type Promotion, type Sale } from './sales-api';

type PriceLine = { productId: string; quantity: number; unitPrice: number };

/**
 * Kiểm tra một chương trình khuyến mãi có đang ở trạng thái ACTIVE, còn trong thời hạn và chưa vượt giới hạn lượt dùng hay không.
 */
export function promotionActive(promotion: Promotion, now = Date.now()) {
  return promotion.status === 'ACTIVE'
    && now >= Date.parse(promotion.startAt)
    && now <= Date.parse(promotion.endAt)
    && (promotion.usageLimit === null || promotion.usedCount < promotion.usageLimit);
}

/**
 * Tính trước số tiền giảm giá dự kiến trên giao diện (theo % hoặc số tiền cố định, áp cho toàn đơn hoặc từng món, có trần giảm tối đa).
 */
export function discountPreview(promotion: Promotion | undefined, subtotal: number, lines: PriceLine[]) {
  // Bước 1: Nếu không có khuyến mãi, khuyến mãi không còn hiệu lực (promotionActive cùng file) hoặc tiền hàng chưa đạt mức tối thiểu -> giảm 0đ
  if (!promotion || !promotionActive(promotion) || subtotal < Number(promotion.minOrderAmount)) return 0;
  // Bước 2: Nếu là khuyến mãi theo sản phẩm (PRODUCT), chỉ tính nền giảm (basis) trên các dòng món trùng productId; ngược lại tính trên toàn bộ subtotal
  const matching = lines.filter(line => line.productId === promotion.productId);
  const productBasis = matching.reduce((total, line) => total + line.quantity * line.unitPrice, 0);
  const quantity = matching.reduce((total, line) => total + line.quantity, 0);
  const forProduct = promotion.category === 'PRODUCT';
  const basis = forProduct ? productBasis : subtotal;
  // Bước 3: Tính số tiền giảm theo phần trăm (%) hoặc số tiền cố định (FIXED), sau đó chặn không vượt quá basis và trần maxDiscountAmount
  const value = Number(promotion.discountValue);
  const discount = promotion.discountType === 'PERCENT' ? basis * value / 100 : value * (forProduct ? quantity : 1);
  return Math.round(Math.min(basis, discount, Number(promotion.maxDiscountAmount) || Infinity) * 100) / 100;
}

// Chuẩn hóa số điện thoại (xóa khoảng trắng, dấu chấm, gạch ngang) và mã khuyến mãi (viết hoa)
export const cleanPhone = (phone: string) => phone.replace(/[\s.-]/g, '');
export const cleanCode = (code: string) => code.trim().toUpperCase();

/**
 * Hook tải danh sách khách thành viên và khuyến mãi khả dụng khi đơn đang ở trạng thái cho phép chỉnh sửa.
 */
export function useSaleLookups(editable: boolean, sale: Sale | null) {
  // members = danh sách khách thành viên; promotions = danh sách khuyến mãi khả dụng
  const [members, setMembers] = useState<Member[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [lookupError, setLookupError] = useState('');

  // Effect tải song song khách hàng và khuyến mãi khả dụng qua api() từ sales-api.ts khi đơn còn cho phép sửa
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

  // Đảm bảo khách hàng và khuyến mãi đang gắn sẵn trên đơn cũ vẫn luôn có mặt trong danh sách tra cứu
  const allMembers = sale?.customer && !members.some(member => member.id === sale.customer?.id)
    ? [sale.customer, ...members]
    : members;
  const allPromotions = sale?.promotion && !promotions.some(promotion => promotion.id === sale.promotion?.id)
    ? [sale.promotion, ...promotions]
    : promotions;
  return { members: allMembers, promotions: allPromotions, lookupError, setMembers };
}

type MemberPromotions = { promotions: Promotion[]; usedVoucherCodes: string[] };

/**
 * Hook kiểm tra danh sách khuyến mãi khả dụng và các mã voucher mà khách thành viên đã sử dụng trước đó.
 */
export function useMemberPromotions(customerId?: string, saleId?: string) {
  // Tạo chuỗi query gửi customerId + includeUsage=1 (kèm saleId nếu đang sửa đơn cũ) để Backend kiểm tra lịch sử dùng voucher
  const query = customerId ? new URLSearchParams({
    customerId,
    includeUsage: '1',
    ...(saleId ? { saleId } : {}),
  }).toString() : '';
  const [result, setResult] = useState<{ query: string; data?: MemberPromotions; error?: string }>();

  // Effect gọi api() từ sales-api.ts mỗi khi đổi khách thành viên (query thay đổi)
  useEffect(() => {
    if (!query) return;
    let active = true;
    api<MemberPromotions>(`promotions/available?${query}`).then(
      data => { if (active) setResult({ query, data }); },
      () => { if (active) setResult({ query, error: 'Không kiểm tra được voucher của khách. Mã sẽ được kiểm tra khi lưu hóa đơn.' }); },
    );
    return () => { active = false; };
  }, [query]);

  // Chỉ trả kết quả khi khớp đúng query hiện tại (tránh hiển thị dữ liệu của khách cũ trong lúc đang tải)
  const current = query && result?.query === query ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    pending: Boolean(query && !current),
  };
}

/**
 * Component nhập SĐT thành viên (hỗ trợ tạo mới tại chỗ) và chọn/nhập mã khuyến mãi trên phiếu gọi món.
 */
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
  // picker = điều khiển mở LookupPickerModal ('member' hoặc 'promotion'); create = bật form tạo nhanh thành viên mới
  const [picker, setPicker] = useState<'member' | 'promotion' | null>(null);
  const [create, setCreate] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Đối chiếu SĐT/mã KM đang nhập với danh sách members/promotions đã tải
  const member = members.find(item => item.phone === cleanPhone(phone));
  const promotion = promotions.find(item => item.code === cleanCode(code));
  const available = promotions.filter(item => promotionActive(item));
  const phoneValid = /^\d{9,15}$/.test(cleanPhone(phone));

  // Tạo nhanh tài khoản khách thành viên mới từ SĐT chưa tồn tại và gắn ngay vào đơn hàng
  async function createMember() {
    // Chặn gửi nếu đang bận hoặc thiếu Họ tên / Tỉnh TP / SĐT không đủ 9-15 chữ số
    if (busy || !name.trim() || !city.trim() || !phoneValid) return;
    setBusy(true);
    setError('');
    try {
      // [REALTIME-SYNC]: Gọi api('customers', 'POST') từ sales-api.ts lưu vào DB rồi đẩy khách mới vào danh sách qua callback addMember()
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
