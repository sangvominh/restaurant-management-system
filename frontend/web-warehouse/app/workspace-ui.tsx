'use client';
/**
 * FILE: workspace-ui.tsx
 * VAI TRÒ: Tập hợp các UI primitive dùng chung của không gian làm việc kho: icon điều hướng (`NavIcon`), thẻ chứng từ (`DocumentCard`), ngăn kéo (`Drawer`) và hộp thoại (`Modal`).
 * LUỒNG NGHIỆP VỤ: Được sử dụng xuyên suốt các màn hình danh mục, kho hàng, chế biến và báo cáo.
 */
import { useEffect, useId, useRef, type ReactNode } from 'react';
/** Biểu tượng SVG cho 4 nhóm điều hướng chính trên thanh header (Kho hàng, Chế biến, Danh mục, Báo cáo). */
export function NavIcon({ name }: { name: 'stock' | 'kitchen' | 'catalog' | 'report' }) {
  const paths = { stock: 'M3 9 12 4l9 5v11H3ZM3 9l9 5 9-5M12 14v6', kitchen: 'M8 12a4 4 0 1 1-3-6 5 5 0 0 1 9-1 4 4 0 1 1 3 7v8H8ZM8 16h9', catalog: 'M4 4h7v7H4ZM15 4h5v7h-5ZM4 15h7v5H4ZM15 15h5v5h-5Z', report: 'M4 3v18h17M8 16v-5M13 16V7M18 16v-9' };
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
/** Thẻ hiển thị tóm tắt một chứng từ/phiếu nghiệp vụ, cho phép bấm vào để mở ngăn kéo chi tiết. */
export function DocumentCard({ type, title, status, tone = '', children, footer, onOpen }: { type: string; title: string; status: string; tone?: string; reference?: string; children: ReactNode; footer: ReactNode; onOpen: () => void }) {
  return <article className="document-card"><button className="document-open" onClick={onOpen} title={status} aria-label={`Mở ${type.toLocaleLowerCase('vi')} ${title} · ${status}`} /><span className={`card-corner-status ${tone}`} role="img" aria-label={status} title={status}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{tone === 'done' ? <path d="m5 12 4 4L19 6" /> : tone === 'pending' ? <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></> : tone === 'rejected' ? <path d="m6 6 12 12M6 18 18 6" /> : tone === 'draft' ? <path d="m5 16 10-10 3 3L8 19H5ZM14 7l3 3" /> : tone === 'info' ? <><path d="m9 5 10 7-10 7Z" /></> : <path d="M6 12h12" />}</svg></span><h3>{title}</h3><div className="document-summary">{children}</div><div className="document-footer">{footer}<span aria-hidden="true">Xem chi tiết →</span></div></article>;
}
/** Ngăn kéo/hộp thoại truy cập chuẩn A11y: khóa cuộn nền, bẫy phím Tab (focus trap) và hỗ trợ phím Escape để đóng. */
export function Drawer({ title, children, onClose, locked = false, form = false }: { title: string; children: ReactNode; onClose: () => void; locked?: boolean; form?: boolean }) {
  const heading = useId(), panel = useRef<HTMLElement>(null), closeRef = useRef(onClose), lockedRef = useRef(locked);
  const backdropStart = useRef(false);
  useEffect(() => { closeRef.current = onClose; lockedRef.current = locked; });
  // Bước 1: Khi mở Drawer, khóa cuộn body, chuyển focus vào panel và bắt phím Escape/Tab để giữ focus bên trong
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; panel.current?.focus();
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !lockedRef.current) { e.preventDefault(); closeRef.current(); }
      if (e.key !== 'Tab') return;
      const nodes = [...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]') || [])].filter(n => n.getClientRects().length);
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (!first) { e.preventDefault(); panel.current?.focus(); }
      else if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, []);
  return <div className="drawer-backdrop" onPointerDown={e => { backdropStart.current = e.target === e.currentTarget; }} onClick={e => { if (backdropStart.current && e.target === e.currentTarget && !locked) onClose(); backdropStart.current = false; }}><section ref={panel} tabIndex={-1} className={`document-drawer${form ? ' form-dialog' : ''}`} role="dialog" aria-modal="true" aria-labelledby={heading}><div className="drawer-heading"><h2 id={heading}>{title}</h2></div><div className="drawer-body">{children}</div>{!form && <div className="drawer-close-action"><button type="button" disabled={locked} onClick={onClose}>Hủy</button></div>}</section></div>;
}
/** Biến thể dạng hộp thoại form của Drawer (ẩn nút Hủy mặc định ở chân ngăn kéo để form tự quản lý nút hành động). */
export function Modal({ title, children, onClose, locked = false }: { title: string; children: ReactNode; onClose: () => void; locked?: boolean }) {
  return <Drawer title={title} onClose={onClose} locked={locked} form>{children}</Drawer>;
}
