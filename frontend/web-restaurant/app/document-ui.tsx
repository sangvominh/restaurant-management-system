'use client';
/**
 * FILE: document-ui.tsx
 * VAI TRÒ: Cung cấp các component giao diện nền tảng dùng chung: thẻ chứng từ (`DocumentCard`), ngăn kéo/hộp thoại (`Drawer`) và biểu tượng điều hướng (`AppIcon`).
 * LUỒNG NGHIỆP VỤ: Dùng rộng rãi tại `sales-app.tsx`, `sale-editor.tsx` và các màn hình quản lý phiếu/hóa đơn.
 */
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Check, ChefHat, Clock, LayoutGrid, Minus, Package, Pencil, Play, Receipt, X } from 'lucide-react';
// Hiển thị biểu tượng nhỏ tương ứng với sắc thái trạng thái (done, pending, rejected, draft, info)
function StatusIcon({ tone }: { tone: string }) {
  const Icon = tone === 'done' ? Check : tone === 'pending' ? Clock : tone === 'rejected' ? X : tone === 'draft' ? Pencil : tone === 'info' ? Play : Minus;
  return <Icon size={15} strokeWidth={2} aria-hidden="true" />;
}
/**
 * Component thẻ tóm tắt chứng từ/phiếu có biểu tượng trạng thái ở góc và nút mở chi tiết.
 */
export function DocumentCard({ type, title, status, tone = '', children, footer, onOpen }: { type: string; title: string; status: string; tone?: string; reference?: string; children: ReactNode; footer: ReactNode; onOpen: () => void }) {
  return <article className="document-card"><button className="document-open" onClick={onOpen} title={status} aria-label={`Mở ${type.toLocaleLowerCase('vi')} ${title} · ${status}`} /><span className={`card-corner-status ${tone}`} role="img" aria-label={status} title={status}><StatusIcon tone={tone} /></span><h3>{title}</h3><div className="document-summary">{children}</div><div className="document-footer">{footer}<span aria-hidden="true">Xem chi tiết →</span></div></article>;
}
/**
 * Component hộp thoại/ngăn kéo (Drawer) có khóa cuộn nền, bẫy phím Tab (focus trap) và hỗ trợ nhấn ESC để đóng.
 */
export function Drawer({ title, children, onClose, locked = false, form = false }: { title: string; children: ReactNode; onClose: () => void; locked?: boolean; form?: boolean }) {
  const heading = useId(), panel = useRef<HTMLElement>(null), closeRef = useRef(onClose), lockedRef = useRef(locked);
  useEffect(() => { closeRef.current = onClose; lockedRef.current = locked; });
  // Khóa cuộn trang nền khi mở Drawer, giữ focus trong hộp thoại và khôi phục focus khi đóng
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; panel.current?.focus();
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !lockedRef.current) { e.preventDefault(); closeRef.current(); }
      if (e.key !== 'Tab') return;
      const nodes = [...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]') || [])].filter(n => !n.matches(':disabled') && n.getClientRects().length);
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (!first) { e.preventDefault(); panel.current?.focus(); }
      else if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, []);
  return <div className="drawer-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !locked) onClose(); }}><section ref={panel} tabIndex={-1} className={form ? "document-drawer form-dialog" : "document-drawer"} role="dialog" aria-modal="true" aria-labelledby={heading}><div className="drawer-heading"><h2 id={heading}>{title}</h2>{!form && <button disabled={locked} onClick={onClose} aria-label="Đóng">×</button>}</div><div className="drawer-body">{children}</div></section></div>;
}
/**
 * Component ánh xạ tên khu vực làm việc sang icon Lucide tương ứng trên thanh điều hướng.
 */
export function AppIcon({name}:{name:'tables'|'sales'|'kitchen'|'products'}) {
  const Icon = { tables: LayoutGrid, sales: Receipt, kitchen: ChefHat, products: Package }[name];
  return <Icon size={18} strokeWidth={1.7} aria-hidden="true" />;
}
