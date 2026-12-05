'use client';
/**
 * FILE: login-view.tsx
 * VAI TRÒ: Hiển thị giao diện màn hình đăng nhập dùng chung cho các phân hệ (kho, nhà hàng, quản trị hệ thống).
 * LUỒNG NGHIỆP VỤ: Xác thực người dùng -> được render bởi `admin-session.tsx` khi chưa có phiên hợp lệ hoặc đang kiểm tra token.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import './login-view.css';

// Cấu hình nội dung giới thiệu tương ứng cho từng phân hệ đăng nhập
type Variant = 'warehouse' | 'restaurant' | 'admin';
const content = {
  warehouse: { name: 'Quản lý kho', title: 'Chuẩn bị tốt.\nVận hành nhịp nhàng.', description: 'Theo dõi nguyên liệu, tổ chức chế biến và quản lý thành phẩm trong cùng một không gian.', steps: ['Nguyên liệu', 'Chế biến', 'Thành phẩm'], hint: 'Dùng tài khoản được cấp cho bộ phận kho và chế biến.' },
  restaurant: { name: 'Quản lý nhà hàng', title: 'Sẵn sàng cho\nmột ca phục vụ.', description: 'Từ nhận món đến tính tiền, theo dõi công việc của nhà hàng một cách liền mạch.', steps: ['Nhận món', 'Phục vụ', 'Tính tiền'], hint: 'Dùng tài khoản được cấp cho bộ phận nhà hàng.' },
  admin: { name: 'Quản trị hệ thống', title: 'Đúng người.\nĐúng quyền truy cập.', description: 'Quản lý tài khoản, vai trò và người sử dụng tại một nơi.', steps: ['Tài khoản', 'Vai trò', 'Người sử dụng'], hint: 'Dành cho tài khoản có quyền quản trị hệ thống.' },
};

/**
 * Component màn hình đăng nhập: nhận biến thể phân hệ (`variant`), trạng thái kiểm tra phiên (`ready`),
 * trạng thái đang gửi (`busy`), thông báo lỗi (`error`) và hàm xử lý submit (`onSubmit`).
 */
export default function LoginView({ variant, ready = true, busy, error, onSubmit }: { variant: Variant; ready?: boolean; busy: boolean; error: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void> }) {
  // Quản lý trạng thái hiện/ẩn mật khẩu và cảnh báo phím Caps Lock
  const [visible, setVisible] = useState(false), [caps, setCaps] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  // Tự động đưa focus vào thông báo lỗi khi đăng nhập thất bại để hỗ trợ accessibility
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  const c = content[variant];
  // Chuẩn hóa lỗi mất kết nối mạng sang thông báo tiếng Việt thân thiện
  const message = /failed to fetch|networkerror|load failed/i.test(error) ? 'Không kết nối được máy chủ. Kiểm tra kết nối rồi thử đăng nhập lại.' : error;
  return <main className={`auth-page auth-${variant}`}><div className="auth-shell"><section className="auth-intro" aria-label={c.name}><div className="auth-product"><span aria-hidden="true" />{c.name}</div><div className="auth-story"><p className="auth-kicker">KHÔNG GIAN LÀM VIỆC</p><h2>{c.title}</h2><p>{c.description}</p><div className="auth-illustration" aria-hidden="true"><div className="auth-orbit" /><div className="auth-sheet"><div className="auth-sheet-top"><span /><i /><i /></div>{c.steps.map((step, i) => <div className="auth-step" key={step}><span className="auth-step-number">0{i + 1}</span><span>{step}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m8 5 7 7-7 7" /></svg></div>)}</div></div></div><span className="auth-intro-foot">Hệ thống quản lý nhà hàng</span></section><section className="auth-form-panel" aria-labelledby="auth-heading"><div className="auth-form-inner"><div className="auth-mobile-product">{c.name}</div><h1 id="auth-heading">Đăng nhập</h1><p className="auth-welcome">Chào bạn, tiếp tục công việc tại đây.</p>{!ready ? <div className="auth-checking" role="status"><span className="auth-spinner" />Đang kiểm tra phiên đăng nhập…</div> : <form onSubmit={onSubmit} aria-busy={busy}><fieldset disabled={busy}><div className="auth-field"><label htmlFor="auth-username">Tên đăng nhập</label><input id="auth-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={100} placeholder="Nhập tên đăng nhập" autoFocus /></div><div className="auth-field"><label htmlFor="auth-password">Mật khẩu</label><div className="auth-password"><input id="auth-password" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} placeholder="Nhập mật khẩu" aria-describedby={caps ? 'auth-caps' : undefined} onKeyDown={e => setCaps(e.getModifierState('CapsLock'))} onKeyUp={e => setCaps(e.getModifierState('CapsLock'))} onBlur={() => setCaps(false)} /><button type="button" className="auth-reveal" onClick={() => setVisible(!visible)} aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={visible} title={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{visible && <path d="m3 3 18 18" />}</svg></button></div>{caps && <p id="auth-caps" className="auth-caps" role="status">Caps Lock đang bật.</p>}</div>{message && <p ref={errorRef} tabIndex={-1} className="auth-error" role="alert">{message}</p>}<button type="submit" className="auth-submit">{busy ? <><span className="auth-spinner" />Đang đăng nhập…</> : <>Đăng nhập <span aria-hidden="true">→</span></>}</button></fieldset></form>}<p className="auth-account-hint">{c.hint}</p></div><p className="auth-help">Cần hỗ trợ tài khoản? Liên hệ quản trị viên.</p></section></div></main>;
}
