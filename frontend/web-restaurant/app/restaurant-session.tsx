'use client';
/**
 * FILE: restaurant-session.tsx
 * VAI TRÒ: Quản lý trạng thái phiên đăng nhập của nhân viên nhà hàng (kiểm tra token, đăng nhập, đăng xuất và điều hướng sang giao diện chính).
 * LUỒNG NGHIỆP VỤ: Là component gốc bọc ngoài `SalesApp`; gọi API `auth/me`, `auth/login`, `auth/logout` thông qua `sales-api.ts` và hiển thị `LoginView` khi chưa đăng nhập.
 */
import LoginView from './login-view';
import { useEffect, useState, type FormEvent } from 'react';
import { api, TOKEN, type User } from './sales-api';
import SalesApp from './sales-app';
/**
 * Component gốc quản lý vòng đời phiên làm việc của người dùng tại web-restaurant.
 */
export default function RestaurantSession() {
  const [user, setUser] = useState<User | null>(null), [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  // Bước 1: Khi tải trang, khôi phục phiên từ token lưu trong sessionStorage và lắng nghe sự kiện hết phiên (401)
  useEffect(() => {
    let active = true;
    const ended = () => { setUser(null); setError('Phiên đã kết thúc, vui lòng đăng nhập lại.'); };
    window.addEventListener('restaurant-session-ended', ended);
    (sessionStorage.getItem(TOKEN) ? api<User>('auth/me') : Promise.resolve(null)).then(u => { if (active) setUser(u); }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'Không kết nối được backend'); }).finally(() => { if (active) setReady(true); });
    return () => { active = false; window.removeEventListener('restaurant-session-ended', ended); };
  }, []);
  // Bước 2: Cập nhật tiêu đề tab trình duyệt theo vai trò và tên tài khoản đang đăng nhập
  useEffect(() => {
    document.title = user ? `${user.roleName || user.username} · ${user.username} | Nhà hàng` : 'Đăng nhập | Nhà hàng';
  }, [user]);
  // Xử lý submit form đăng nhập: gửi tài khoản/mật khẩu lên Backend và lưu JWT token vào sessionStorage
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const values = new FormData(e.currentTarget); setBusy(true); setError('');
    try { const r = await api<{ token: string; user: User }>('auth/login', 'POST', { username: String(values.get('username') || '').trim(), password: values.get('password') }); sessionStorage.setItem(TOKEN, r.token); setUser(r.user); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không đăng nhập được'); } finally { setBusy(false); }
  }
  // Xử lý đăng xuất: gọi API hủy phiên phía server rồi xóa token cục bộ
  async function logout() { setBusy(true); setError(''); try { await api('auth/logout', 'POST'); sessionStorage.removeItem(TOKEN); setUser(null); } catch (e) { setError(e instanceof Error ? e.message : 'Không đăng xuất được'); } finally { setBusy(false); } }
  // Bước 3: Điều hướng hiển thị màn hình chờ, ứng dụng bán hàng chính hoặc form đăng nhập
  if (!ready) return <LoginView variant="restaurant" ready={false} busy={busy} error="" onSubmit={login} />;
  if (user) return <><SalesApp user={user} logout={logout} logoutBusy={busy} />{error && <p className="error session-error">{error}</p>}</>;
  return <LoginView variant="restaurant" busy={busy} error={error} onSubmit={login} />;
}

