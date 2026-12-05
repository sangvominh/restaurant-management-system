"use client";
import { useEffect, useState, type FormEvent } from 'react';
import { requestPublicApi } from '@/lib/api';

interface Member { name: string; phone: string; city: string; address: string }
export function MemberAccount() {
  const [member, setMember] = useState<Member | null>(null);
  const [register, setRegister] = useState(false);
  const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  const [password, setPassword] = useState(''); const [city, setCity] = useState('TP.HCM'); const [address, setAddress] = useState('');
  const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  function populate(value: Member) { setMember(value); setName(value.name); setPhone(value.phone); setCity(value.city || 'TP.HCM'); setAddress(value.address || ''); }
  useEffect(() => {
    if (localStorage.getItem('customer-token')) void requestPublicApi<Member>('/api/customer/auth/me').then(populate).catch(error => setMessage(error.message));
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true); setMessage('');
    try {
      if (member) { populate(await requestPublicApi<Member>('/api/customer/profile', { method: 'PUT', body: { name, city, address } })); setMessage('Đã lưu hồ sơ'); }
      else {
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
