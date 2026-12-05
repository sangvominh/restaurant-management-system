'use client';
/**
 * FILE: admin-session.tsx
 * VAI TRÒ: Component quản lý vòng đời phiên đăng nhập quản trị (kiểm tra token, đăng nhập, đăng xuất và chuyển giữa LoginView / AdminApp).
 * LUỒNG NGHIỆP VỤ: Xác thực Admin -> gọi `api('auth/me' | 'auth/login' | 'auth/logout')` từ `admin-api.ts`, hiển thị `login-view.tsx` hoặc `admin-app.tsx`.
 */
import LoginView from './login-view';
import { useEffect, useState, type FormEvent } from 'react';
import AdminApp from './admin-app';
import { api, TOKEN_KEY, type AdminUser } from './admin-api';

/**
 * Component gốc quản lý trạng thái người dùng quản trị đang đăng nhập.
 * Tự động khôi phục phiên từ sessionStorage và lắng nghe sự kiện hết phiên toàn cục.
 */
export default function AdminSession() {
  // State lưu thông tin tài khoản đang đăng nhập (null = chưa đăng nhập)
  const [user, setUser] = useState<AdminUser | null>(null);
  // State báo đã kiểm tra xong phiên đăng nhập ban đầu hay chưa
  const [ready, setReady] = useState(false);
  // State khóa nút bấm khi đang gửi yêu cầu đăng nhập/đăng xuất
  const [busy, setBusy] = useState(false);
  // State lưu thông báo lỗi xác thực hiển thị cho người dùng
  const [error, setError] = useState('');

  // Bước 1: Khởi tạo phiên khi mở trang — gọi `auth/me` nếu có token và lắng nghe sự kiện `admin-session-ended`
  useEffect(() => {
    // Biến cờ `active` tránh cập nhật state sau khi component đã unmount
    let active = true;
    // Hàm xử lý khi `api()` trong `admin-api.ts` phát sự kiện hết phiên (HTTP 401): xóa user và báo đăng nhập lại
    const ended = () => { setUser(null); setError('Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.'); };
    window.addEventListener('admin-session-ended', ended);
    // Kiểm tra khóa `TOKEN_KEY` (từ `admin-api.ts`) trong sessionStorage; nếu có token thì gọi `api('auth/me')` (từ `admin-api.ts`) lấy hồ sơ admin
    const profile = sessionStorage.getItem(TOKEN_KEY) ? api<AdminUser>('auth/me') : Promise.resolve(null);
    profile.then(value => { if (active) setUser(value); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'Không xác nhận được phiên đăng nhập'); })
      .finally(() => { if (active) setReady(true); });
    // Dọn dẹp listener khi component unmount
    return () => { active = false; window.removeEventListener('admin-session-ended', ended); };
  }, []);

  // Bước 2: Cập nhật tiêu đề tab trình duyệt theo vai trò và tài khoản đang đăng nhập (`user`)
  useEffect(() => {
    document.title = user ? `${user.roleName || user.username} · ${user.username} | Admin system` : 'Đăng nhập | Admin system';
  }, [user]);

  // Xử lý submit form đăng nhập: gửi username/password, lưu JWT vào sessionStorage và cập nhật user
  async function login(event: FormEvent<HTMLFormElement>) {
    // Chặn reload mặc định của form, bật trạng thái bận và xóa lỗi cũ
    event.preventDefault(); setBusy(true); setError('');
    // Đọc giá trị `username` và `password` từ form HTML
    const form = new FormData(event.currentTarget);
    try {
      // Gọi `api('auth/login', 'POST', ...)` từ `admin-api.ts` để xác thực và nhận token JWT + hồ sơ `AdminUser`
      const result = await api<{ token: string; user: AdminUser }>('auth/login', 'POST', {
        username: String(form.get('username') || '').trim(), password: form.get('password'),
      });
      // Lưu token vào sessionStorage theo `TOKEN_KEY` (`admin-api.ts`) và gán `user` để chuyển sang `AdminApp`
      sessionStorage.setItem(TOKEN_KEY, result.token); setUser(result.user);
    } catch (err) { setError(err instanceof Error ? err.message : 'Không kết nối được backend'); }
    finally { setBusy(false); }
  }

  // Xử lý đăng xuất: báo backend hủy phiên, xóa token cục bộ và đưa về màn hình đăng nhập
  async function logout() {
    setBusy(true); setError('');
    // Gọi `api('auth/logout', 'POST')` từ `admin-api.ts` để thu hồi token phía server, sau đó xóa `TOKEN_KEY` và reset `user`
    try { await api('auth/logout', 'POST'); sessionStorage.removeItem(TOKEN_KEY); setUser(null); }
    catch (err) { setError(err instanceof Error ? err.message : 'Không thể đăng xuất, vui lòng thử lại'); }
    finally { setBusy(false); }
  }

  // Bước 3: Điều hướng giao diện theo trạng thái `ready` và `user`
  // Nhánh 1: Đang kiểm tra token ban đầu -> hiện `LoginView` (`login-view.tsx`) ở trạng thái đang kiểm tra phiên
  if (!ready) return <LoginView variant="admin" ready={false} busy={busy} error="" onSubmit={login} />;
  // Nhánh 2: Đã có `user` -> mở khung quản trị `AdminApp` (`admin-app.tsx`) kèm thanh báo lỗi phiên (nếu có)
  if (user) return <><AdminApp user={user} logout={logout} logoutBusy={busy} />{error && <p className="session-error error" role="alert">{error}</p>}</>;
  // Nhánh 3: Chưa đăng nhập -> hiển thị form đăng nhập `LoginView` (`login-view.tsx`)
  return <LoginView variant="admin" busy={busy} error={error} onSubmit={login} />;
}

