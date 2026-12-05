"use client";
/**
 * FILE: member-account.tsx
 * VAI TRÒ: Component đăng ký, đăng nhập, cập nhật hồ sơ và đăng xuất tài khoản thành viên khách hàng trên web.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng thành viên/khách hàng thân thiết; gọi các API /api/customer/auth/* và /api/customer/profile qua requestPublicApi (lib/api.ts), lưu token vào localStorage.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { requestPublicApi } from '@/lib/api';

interface Member { name: string; phone: string; city: string; address: string }
/**
 * Component quản lý tài khoản thành viên: tự tải hồ sơ khi có token, xử lý đăng nhập/đăng ký, cập nhật thông tin và đăng xuất.
 */
export function MemberAccount() {
  // State lưu hồ sơ thành viên đang đăng nhập (null nếu là khách), chế độ Đăng ký/Đăng nhập, các trường form và trạng thái đang gửi
  const [member, setMember] = useState<Member | null>(null);
  const [register, setRegister] = useState(false);
  const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  const [password, setPassword] = useState(''); const [city, setCity] = useState('TP.HCM'); const [address, setAddress] = useState('');
  const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  // Đổ dữ liệu thành viên từ API vào các ô input của form (mặc định tỉnh/TP là TP.HCM nếu trống)
  function populate(value: Member) { setMember(value); setName(value.name); setPhone(value.phone); setCity(value.city || 'TP.HCM'); setAddress(value.address || ''); }
  // Bước 1: Khi mở trang, nếu đã có token trong localStorage thì gọi requestPublicApi (lib/api.ts) tới /api/customer/auth/me để tự động đăng nhập lại
  useEffect(() => {
    if (localStorage.getItem('customer-token')) void requestPublicApi<Member>('/api/customer/auth/me').then(populate).catch(error => setMessage(error.message));
  }, []);
  /**
   * Xử lý submit form: cập nhật hồ sơ (nếu đã đăng nhập) hoặc gửi yêu cầu đăng ký/đăng nhập (nếu là khách).
   */
  async function submit(event: FormEvent) {
    // Chặn reload trang và chống bấm đúp khi đang xử lý (busy === true)
    event.preventDefault(); if (busy) return; setBusy(true); setMessage('');
    try {
      // Nhánh 1: Đã đăng nhập -> gọi PUT /api/customer/profile qua requestPublicApi (lib/api.ts) để cập nhật tên, tỉnh/TP, địa chỉ
      if (member) { populate(await requestPublicApi<Member>('/api/customer/profile', { method: 'PUT', body: { name, city, address } })); setMessage('Đã lưu hồ sơ'); }
      else {
        // Nhánh 2: Chưa đăng nhập -> gọi POST /api/customer/auth/register hoặc /login qua requestPublicApi (lib/api.ts), lưu token vào localStorage và đổ hồ sơ vào form
        const result = await requestPublicApi<{ token: string; customer: Member }>(`/api/customer/auth/${register ? 'register' : 'login'}`, { method: 'POST', body: { name, phone, password, city, address } });
        localStorage.setItem('customer-token', result.token); populate(result.customer); setPassword('');
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Không xử lý được yêu cầu'); } finally { setBusy(false); }
  }
  return <section id="member-profile" className="account-section"><h2>{member ? `Xin chào ${member.name}` : register ? 'Đăng ký thành viên' : 'Đăng nhập thành viên'}</h2>
    <form onSubmit={submit} className="grid gap-3 p-4">
      {(register || member) && <label>Họ tên<input className="w-full border rounded p-2" required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>}
      <label>Số điện thoại<input className="w-full border rounded p-2" type="tel" required disabled={!!member} value={phone} onChange={e => setPhone(e.target.value)} /></label>
      {!member && <label>Mật khẩu<input className="w-full border rounded p-2" type="password" required minLength={6} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>}
      {(register || member) && <><label>Tỉnh / Thành phố<input className="w-full border rounded p-2" list="member-cities" required maxLength={100} value={city} onChange={e => setCity(e.target.value)} /><datalist id="member-cities">{['TP.HCM', 'Hà Nội', 'Đà Nẵng', 'Hải Phòng', 'Cần Thơ', 'Huế'].map(value => <option key={value} value={value} />)}</datalist></label><label>Địa chỉ<input className="w-full border rounded p-2" maxLength={300} value={address} onChange={e => setAddress(e.target.value)} /></label></>}
      <p role="status">{message}</p><button className="account-browse" disabled={busy}>{busy ? 'Đang xử lý…' : member ? 'Lưu hồ sơ' : register ? 'Đăng ký' : 'Đăng nhập'}</button>
      {!member && <button type="button" onClick={() => setRegister(!register)}>{register ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}</button>}
      {member && <button type="button" disabled={busy} onClick={async () => { try { await requestPublicApi('/api/customer/auth/logout', { method: 'POST' }); } catch { /* Local logout works offline. */ } finally { localStorage.removeItem('customer-token'); setMember(null); setPassword(''); } }}>Đăng xuất</button>}
    </form>
  </section>;
}
