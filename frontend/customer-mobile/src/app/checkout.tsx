import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Action, Field, Label, Page } from '@/components/customer-ui';
import { useCart } from '@/context/cart-context';
import { useCustomer } from '@/context/customer-context';
import { createOrder } from '@/services/customer-api';
import { ApiError } from '@/services/api-client';
import { getMenuProducts } from '@/services/menu-api';
import { writeStorage } from '@/services/device-storage';
import { formatVnd } from '@/utils/format';

export default function CheckoutScreen() {
  const cart = useCart();
  const { session, ready } = useCustomer();
  const [name, setName] = useState(session?.customer.name ?? '');
  const [phone, setPhone] = useState(session?.customer.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const sending = useRef(false);
  async function submit() {
    if (sending.current || !cart.items.length || uncertain) return;
    if (!cart.selectedTable && !name.trim() && !phone.trim() && !session) {
      setError('Vui lòng nhập tên hoặc số điện thoại cho đơn mang đi.'); return;
    }
    sending.current = true; setBusy(true); setError('');
    let posting = false;
    try {
      const products = await getMenuProducts();
      const priceChanged = cart.items.some(item => {
        const live = products.find(p => p.id === item.productId);
        return live && Number(live.sellingPrice) !== Number(item.unitPrice);
      });
      const issues = cart.syncWithMenuProducts(products);
      if (issues.length) throw new Error('Tồn kho đã thay đổi. Quay lại giỏ hàng để điều chỉnh số lượng.');
      if (priceChanged) throw new Error('Giá món vừa thay đổi. Vui lòng xem lại tổng tiền trước khi gửi.');
      posting = true;
      const order = await createOrder({ ...cart.toOrderDraftPayload(),
        ...(name.trim() ? { customerName: name.trim() } : {}),
        ...(phone.trim() ? { customerPhone: phone.trim() } : {}),
      }, session?.token);
      // Once accepted, never treat a local persistence failure as a failed order.
      await writeStorage('restaurant_last_order', order.code).catch(() => {});
      cart.clearCart();
      router.replace({ pathname: '/order', params: { code: order.code } });
    } catch (e) {
      if (posting && e instanceof ApiError && (e.isNetworkError || e.statusCode >= 500)) {
        setUncertain(true);
        setError('Chưa xác định được nhà hàng đã nhận đơn hay chưa. Hãy kiểm tra lịch sử hoặc hỏi nhân viên trước khi tạo đơn mới để tránh trùng đơn.');
      } else setError(e instanceof Error ? e.message : 'Không gửi được đơn.');
    } finally { sending.current = false; setBusy(false); }
  }
  return <Page title="Xác nhận đặt món">
    <Action title="← Giỏ hàng" disabled={busy} onPress={() => router.back()} />
    <Label>{cart.selectedTable ? `Tại bàn ${cart.selectedTable.name} · ${cart.selectedTable.area}` : 'Mang đi'}</Label>
    {cart.items.map(item => <Label key={item.productId}>{item.name} × {item.quantity} {item.unitSymbol}{item.note ? ` — ${item.note}` : ''}</Label>)}
    <Label>Ghi chú: {cart.orderNote || 'Không có'}</Label>
    <Label>Tổng tạm tính: {formatVnd(cart.subtotal)}</Label>
    <Field placeholder="Tên khách hàng" value={name} onChangeText={setName} maxLength={100} editable={!busy} />
    <Field placeholder="Số điện thoại" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} editable={!busy} />
    <Label>{session ? `Đơn được lưu vào tài khoản ${session.customer.name}.` : 'Bạn đang đặt với tư cách khách. Đăng nhập trước khi gửi để lưu lịch sử vào tài khoản.'}</Label>
    {!session && <Action title="Đăng nhập / đăng ký" disabled={busy} onPress={() => router.push('/explore')} />}
    <Label>Nhà hàng sẽ kiểm tra và xác nhận đơn. Gửi yêu cầu chưa phải thanh toán.</Label>
    {!!error && <Label error>{error}</Label>}
    <Action title={busy ? 'Đang gửi…' : 'Gửi đơn hàng'} disabled={busy || !ready || !cart.items.length || uncertain} onPress={() => void submit()} />
    {uncertain && <Action title="Kiểm tra lịch sử đơn" onPress={() => router.push('/explore')} />}
  </Page>;
}
