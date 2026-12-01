import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Action, Field, Label, Page } from '@/components/customer-ui';
import { useCustomer } from '@/context/customer-context';
import { authenticateCustomer, getCustomerOrders, type CustomerOrder } from '@/services/customer-api';
import { readStorage } from '@/services/device-storage';
import { formatVnd } from '@/utils/format';

export default function AccountScreen() {
  const { session, ready, signIn, signOut } = useCustomer();
  const [register, setRegister] = useState(false);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [lastCode, setLastCode] = useState('');
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const lock = useRef(false);
  useFocusEffect(useCallback(() => {
    void refresh; // Re-fetch history on the customer's refresh action.
    const controller = new AbortController();
    setOrders([]); setError('');
    void readStorage('restaurant_last_order').then(value => { if (!controller.signal.aborted) setLastCode(value ?? ''); }).catch(() => {});
    if (session) {
      setLoading(true);
      void getCustomerOrders(session.token, controller.signal).then(value => { if (!controller.signal.aborted) setOrders(value); }).catch(e => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không tải được lịch sử.');
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    } else setLoading(false);
    return () => controller.abort();
  }, [session, refresh]));
  async function authenticate() {
    if (lock.current) return;
    if (!phone.trim() || !password || (register && !name.trim())) { setError('Vui lòng điền đủ thông tin.'); return; }
    if (register && password.length < 6) { setError('Mật khẩu cần ít nhất 6 ký tự.'); return; }
    lock.current = true; setBusy(true); setError('');
    try {
      const result = await authenticateCustomer(register ? 'register' : 'login', { phone: phone.trim(), password, ...(register ? { name: name.trim() } : {}) });
      await signIn(result); setPassword('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Không đăng nhập được.'); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Page title="Đơn & Tài khoản">
    {!ready && <Label>Đang khôi phục phiên…</Label>}
    {session ? <>
      <Label>Xin chào, {session.customer.name}\n{session.customer.phone}</Label>
      <Action title="Đăng xuất" onPress={() => void signOut().catch(e => setError(String(e)))} />
      <Label>Lịch sử đơn của bạn</Label>
      <Action title="Làm mới lịch sử" onPress={() => setRefresh(v => v + 1)} />
      {loading ? <Label>Đang tải…</Label> : !orders.length && !error && <Label>Bạn chưa có đơn nào trong tài khoản.</Label>}
      {orders.map(order => <Action key={order.id} title={`${order.code} · ${order.trackingLabel}\n${new Date(order.createdAt).toLocaleString('vi-VN')} · ${formatVnd(Number(order.total))}`}
        onPress={() => router.push({ pathname: '/order', params: { code: order.code } })} />)}
    </> : <>
      <Label>{register ? 'Tạo tài khoản khách hàng' : 'Đăng nhập bằng số điện thoại'}</Label>
      {register && <Field placeholder="Họ tên" value={name} onChangeText={setName} maxLength={100} />}
      <Field placeholder="Số điện thoại" keyboardType="phone-pad" value={phone} onChangeText={setPhone} maxLength={20} />
      <Field placeholder="Mật khẩu" secureTextEntry autoCapitalize="none" value={password} onChangeText={setPassword} maxLength={128} />
      <Action title={busy ? 'Đang xử lý…' : register ? 'Đăng ký' : 'Đăng nhập'} disabled={busy || !ready} onPress={() => void authenticate()} />
      <Action title={register ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'} disabled={busy} onPress={() => { setRegister(!register); setError(''); }} />
    </>}
    {!!error && <Label error>{error}</Label>}
    <Label>Tra cứu bằng mã đơn</Label>
    <Field placeholder="KH-…" autoCapitalize="characters" value={code} onChangeText={setCode} maxLength={60} />
    <Action title="Theo dõi đơn" disabled={!code.trim()} onPress={() => router.push({ pathname: '/order', params: { code: code.trim() } })} />
    {!!lastCode && <Action title={`Đơn gần nhất trên thiết bị: ${lastCode}`} onPress={() => router.push({ pathname: '/order', params: { code: lastCode } })} />}
    <Action title="Quét QR / nhập mã bàn" onPress={() => router.push('/scan')} />
    <Action title="Về thực đơn" onPress={() => router.replace('/')} />
  </Page>;
}
