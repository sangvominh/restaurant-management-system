'use client';
/**
 * FILE: date-input-vn.tsx
 * VAI TRÒ: Ô chọn ngày hiển thị cố định định dạng dd/mm/yyyy (không bị Chrome tiếng Anh hiển thị mm/dd/yyyy),
 *          vẫn giữ lịch chọn ngày chuẩn của trình duyệt và giá trị chuẩn YYYY-MM-DD.
 */
import { useRef } from 'react';
import { Calendar } from 'lucide-react';
import { formatDayVN } from './sales-dates';

type DateInputVNProps = {
  value: string;
  onChange: (ymd: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  placeholder?: string;
};

export default function DateInputVN({
  value,
  onChange,
  min,
  max,
  required,
  disabled,
  className = '',
  'aria-label': ariaLabel,
  placeholder = 'dd/mm/yyyy',
}: DateInputVNProps) {
  const nativeRef = useRef<HTMLInputElement>(null);

  function openPicker() {
    if (disabled) return;
    const el = nativeRef.current;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch {
        // Fallback nếu trình duyệt chặn showPicker
      }
    }
    el.focus();
    el.click();
  }

  return (
    <div
      className={`tw:relative tw:flex tw:h-9 tw:w-full tw:min-w-36 tw:items-center tw:rounded-md tw:border tw:border-input tw:bg-transparent tw:px-3 tw:text-sm tw:shadow-xs tw:transition-colors focus-within:tw:border-ring focus-within:tw:ring-[3px] focus-within:tw:ring-ring/50 ${disabled ? 'tw:opacity-50' : 'tw:cursor-pointer'} ${className}`}
      onClick={openPicker}
    >
      <span className={`tw:flex-1 tw:select-none tw:tabular-nums ${value ? 'tw:text-foreground' : 'tw:text-muted-foreground'}`}>
        {value ? formatDayVN(value) : placeholder}
      </span>
      <Calendar aria-hidden="true" className="tw:ml-2 tw:size-4 tw:shrink-0 tw:text-muted-foreground" />
      <input
        ref={nativeRef}
        type="date"
        value={value}
        min={min}
        max={max}
        required={required}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={e => onChange(e.target.value)}
        tabIndex={0}
        className="tw:pointer-events-none tw:absolute tw:inset-0 tw:h-full tw:w-full tw:opacity-0"
      />
    </div>
  );
}
