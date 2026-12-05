'use client';
/**
 * FILE: admin-ui.tsx
 * VAI TRÒ: Cung cấp các component giao diện dùng chung (bộ biểu tượng SVG `Icon` và ngăn kéo trượt `Drawer` hỗ trợ accessibility/focus-trap).
 * LUỒNG NGHIỆP VỤ: Được dùng lại bởi `admin-app.tsx`, `customers-manager.tsx`, `payroll-manager.tsx`, `admin-reports.tsx` và các màn hình quản trị khác.
 */
import { useEffect, useId, useRef, type ReactNode } from 'react';

// Bảng ánh xạ tên icon sang chuỗi SVG path
const paths = {
  accounts:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 8h5M19.5 5.5v5',
  roles: 'M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7ZM8 12l3 3 5-6',
  employees: 'M4 3h16v18H4ZM8 3v18M11 8h6M11 12h6M11 16h4',
  payrolls:
    'M3 6h18v12H3ZM7 12h.01M17 12h.01M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4M6 18v2h12v-2',
  customers:
    'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  reports: 'M3 3v18h18M7 16v-4M12 16V8M17 16v-6',
  search: 'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  plus: 'M12 5v14M5 12h14',
  edit: 'm15 4 5 5M4 20l4-1L21 6l-4-4L4 15ZM13 20h8',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  logout: 'M9 4H4v16h5M10 12h11M17 8l4 4-4 4',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  printer:
    'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6Z',
  check: 'M20 6 9 17l-5-5',
  filter: 'M22 3H2l8 9.46V19l4 2v-8.54Z',
};

export type IconName = keyof typeof paths;

// Hiển thị biểu tượng SVG 18x18 theo tên định sẵn trong `paths`
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

/**
 * Ngăn kéo trượt bên cạnh (Drawer) hiển thị form thêm/sửa hoặc chi tiết.
 * Tự khóa cuộn nền, hỗ trợ đóng bằng phím Escape và giữ vòng lặp phím Tab (focus trap) bên trong hộp thoại.
 */
export function Drawer({
  title,
  children,
  onClose,
  locked = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  locked?: boolean;
}) {
  const heading = useId();
  const panel = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  const lockedRef = useRef(locked);

  // Bước 1: Đồng bộ ref callback và trạng thái khóa để listener bàn phím luôn đọc giá trị mới nhất
  useEffect(() => {
    closeRef.current = onClose;
    lockedRef.current = locked;
  });

  // Bước 2: Khóa cuộn trang nền, đưa focus vào drawer và gắn bộ xử lý phím Escape / Tab
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();

    // Xử lý phím Escape để đóng drawer và phím Tab/Shift+Tab để giữ focus không thoát ra ngoài
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape' && !lockedRef.current) {
        e.preventDefault();
        closeRef.current();
      }
      if (e.key !== 'Tab') return;
      const nodes = [
        ...(panel.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]',
        ) || []),
      ].filter((n) => !n.matches(':disabled') && n.getClientRects().length);
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (!first) {
        e.preventDefault();
        panel.current?.focus();
      } else if (
        e.shiftKey &&
        (document.activeElement === first || document.activeElement === panel.current)
      ) {
        e.preventDefault();
        last.focus();
      } else if (
        !e.shiftKey &&
        (document.activeElement === last || document.activeElement === panel.current)
      ) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  return (
    <div
      className="drawer-backdrop tw:bg-neutral-950/25"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !locked) onClose();
      }}
    >
      <section
        ref={panel}
        tabIndex={-1}
        className="editor-drawer tw:font-sans"
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
      >
        <div className="drawer-heading">
          <h2 id={heading}>{title}</h2>
          <button
            className="icon-button"
            disabled={locked}
            onClick={onClose}
            aria-label="Đóng"
          >
            ×
          </button>
        </div>
        <div className="drawer-body">{children}</div>
      </section>
    </div>
  );
}
