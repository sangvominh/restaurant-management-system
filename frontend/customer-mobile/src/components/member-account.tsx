/**
 * FILE: member-account.tsx
 * VAI TRÒ: Component đăng ký, đăng nhập, chỉnh sửa hồ sơ và đăng xuất tài khoản thành viên trên ứng dụng di động khách hàng.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng tài khoản thành viên (nhúng trong (tabs)/explore.tsx); gọi apiRequest (services/api-client.ts) và lưu token qua services/member-storage.ts.
 */

import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { apiRequest } from '@/services/api-client';
import { clearMemberToken, getMemberToken, saveMemberToken } from '@/services/member-storage';
import { useTheme } from '@/hooks/use-theme';
interface Member { name: string; phone: string; city: string; address: string }
/**
 * Component biểu mẫu tài khoản thành viên: tự khôi phục phiên từ token lưu cục bộ, hỗ trợ đăng nhập/đăng ký, cập nhật hồ sơ và đăng xuất.
 */
export function MemberAccount() {
  const theme = useTheme();
  // State lưu hồ sơ thành viên đang đăng nhập, chế độ Đăng ký/Đăng nhập, dữ liệu form, thông báo trạng thái và cờ đang gửi
  const [member, setMember] = useState<Member | null>(null);
  const [register, setRegister] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', password: '', city: 'TP.HCM', address: '' });
  const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  // Đổ thông tin thành viên từ API vào state form để hiển thị và cho phép chỉnh sửa
  function populate(value: Member) { setMember(value); setForm({ name: value.name, phone: value.phone, city: value.city || 'TP.HCM', address: value.address || '', password: '' }); }
  // Bước 1: Khi mở màn hình, gọi getMemberToken (services/member-storage.ts); nếu có token thì gọi apiRequest (services/api-client.ts) lấy /api/customer/auth/me
  useEffect(() => { void getMemberToken().then(token => token ? apiRequest<Member>('/api/customer/auth/me').then(populate) : undefined).catch(error => setMessage(error.message)); }, []);
  /**
   * Gửi yêu cầu cập nhật hồ sơ (nếu đã đăng nhập) hoặc đăng ký/đăng nhập (nếu chưa đăng nhập).
   */
  async function submit() {
    // Chống bấm đúp khi yêu cầu trước đang chạy
    if (busy) return; setBusy(true); setMessage('');
    try {
      // Nhánh 1: Đã đăng nhập -> gọi PUT /api/customer/profile qua apiRequest (services/api-client.ts) để cập nhật hồ sơ
      if (member) { populate(await apiRequest<Member>('/api/customer/profile', { method: 'PUT', body: form })); setMessage('Đã lưu hồ sơ'); }
      else {
        // Nhánh 2: Chưa đăng nhập -> gọi POST /api/customer/auth/register hoặc /login, lưu token bằng saveMemberToken (services/member-storage.ts)
        const result = await apiRequest<{ token: string; customer: Member }>(`/api/customer/auth/${register ? 'register' : 'login'}`, { method: 'POST', body: form });
        await saveMemberToken(result.token); populate(result.customer);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Không xử lý được yêu cầu'); } finally { setBusy(false); }
  }
  return <View style={{ padding: 18, gap: 12, backgroundColor: theme.surface, borderRadius: 16 }}>
    <Text style={{ color: theme.text, fontSize: 20, fontWeight: '700' }}>{member ? `Xin chào ${member.name}` : register ? 'Đăng ký thành viên' : 'Đăng nhập thành viên'}</Text>
    {(['name', 'phone', 'password', 'city', 'address'] as const).filter(key => member ? key !== 'password' : register || ['phone', 'password'].includes(key)).map(key => <View key={key}>
      <Text>{({ name: 'Họ tên', phone: 'Số điện thoại', password: 'Mật khẩu', city: 'Tỉnh / Thành phố', address: 'Địa chỉ' })[key]}</Text>
      <TextInput accessibilityLabel={key} value={form[key]} onChangeText={value => setForm(previous => ({ ...previous, [key]: value }))} secureTextEntry={key === 'password'} editable={!busy && !(member && key === 'phone')} autoCapitalize={key === 'password' ? 'none' : 'sentences'} maxLength={key === 'password' ? 128 : 300} style={{ color: theme.text, borderWidth: 1, borderColor: theme.border, borderRadius: 10, padding: 12 }} />
    </View>)}
    {(member || register) && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{['TP.HCM', 'Hà Nội', 'Đà Nẵng', 'Hải Phòng', 'Cần Thơ', 'Huế'].map(value => <Pressable key={value} onPress={() => setForm(previous => ({ ...previous, city: value }))}><Text style={{ color: theme.primary }}>{value}</Text></Pressable>)}</View>}
    {!!message && <Text accessibilityLiveRegion="polite">{message}</Text>}
    <Pressable disabled={busy} onPress={submit}><Text style={{ color: theme.primary, fontWeight: '700' }}>{busy ? 'Đang xử lý…' : member ? 'Lưu hồ sơ' : register ? 'Đăng ký' : 'Đăng nhập'}</Text></Pressable>
    {!member && <Pressable onPress={() => setRegister(!register)}><Text>{register ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}</Text></Pressable>}
    {member && <Pressable onPress={async () => { try { await apiRequest('/api/customer/auth/logout', { method: 'POST' }); } catch { /* Local logout also works offline. */ } finally { await clearMemberToken(); setMember(null); setForm(previous => ({ ...previous, password: '' })); } }}><Text>Đăng xuất</Text></Pressable>}
  </View>;
}
