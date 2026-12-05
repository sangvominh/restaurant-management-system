'use client';
/**
 * FILE: lookup-picker-modal.tsx
 * VAI TRÒ: Cung cấp bộ công cụ tra cứu & tự động điền dùng chung: chuẩn hóa tiếng Việt không dấu (`normalizeVi`), xếp hạng độ khớp (`rankLookupOptions`), ô nhập gợi ý (`AutocompleteLookupField`) và hộp thoại tra cứu đầy đủ (`LookupPickerModal`).
 * LUỒNG NGHIỆP VỤ: Hỗ trợ chọn nhanh Vai trò, Nhân viên (trong `admin-app.tsx`) và Tỉnh/Thành phố (trong `customer-editor.tsx`).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

// Chuẩn hóa chuỗi tiếng Việt về chữ thường không dấu (đổi đ -> d) phục vụ tìm kiếm gần đúng
export function normalizeVi(text: string): string {
  return text
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replaceAll('đ', 'd')
    .trim();
}

export interface LookupOption {
  id: string;
  code?: string;
  title: string;
  subtitle?: string;
  badge?: string;
}

/**
 * Tính điểm độ trùng khớp để đưa kết quả sát nhất lên đầu danh sách gợi ý khi gõ tay.
 */
export function rankLookupOptions(options: LookupOption[], rawQuery: string): LookupOption[] {
  // Chuẩn hóa từ khóa về không dấu; nếu ô tìm kiếm trống thì trả lại nguyên danh sách `options`
  const q = normalizeVi(rawQuery);
  if (!q) return options;
  // Tách từ khóa thành từng từ đơn (`tokens`) để mọi từ đều phải xuất hiện (tìm kiếm dạng AND)
  const tokens = q.split(/\s+/).filter(Boolean);

  const scored: { opt: LookupOption; score: number }[] = [];
  for (const opt of options) {
    // Chuẩn hóa mã, tiêu đề và chuỗi ghép toàn bộ thông tin của 1 lựa chọn để so khớp
    const codeNorm = normalizeVi(opt.code || '');
    const titleNorm = normalizeVi(opt.title);
    const fullLabelNorm = normalizeVi(opt.code ? `${opt.code} · ${opt.title}` : opt.title);
    const haystack = normalizeVi(
      [opt.code, opt.title, opt.subtitle, opt.badge].filter(Boolean).join(' '),
    );

    // Bỏ qua mục không chứa đủ tất cả các từ khóa trong `tokens`
    if (!tokens.every((tok) => haystack.includes(tok))) {
      continue;
    }

    // Chấm điểm ưu tiên: khớp tuyệt đối (+1000) > mã bắt đầu bằng q (+600) > tên bắt đầu bằng q (+500) > từ trong tên (+300) > chứa q (+150)
    let score = 100 - Math.min(40, titleNorm.length);
    if (codeNorm === q || titleNorm === q || fullLabelNorm === q) {
      score += 1000;
    } else if (codeNorm && codeNorm.startsWith(q)) {
      score += 600;
    } else if (titleNorm.startsWith(q)) {
      score += 500;
    } else if (titleNorm.split(/\s+/).some((word) => word.startsWith(q))) {
      score += 300;
    } else if (titleNorm.includes(q) || codeNorm.includes(q)) {
      score += 150;
    }

    scored.push({ opt, score });
  }

  // Sắp xếp giảm dần theo điểm độ khớp rồi trả về mảng `LookupOption[]`
  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.opt);
}

/**
 * Ô nhập tay tự động xổ danh sách gợi ý xếp theo độ trùng khớp cao nhất + Nút "..." mở bảng tra cứu đầy đủ.
 */
export function AutocompleteLookupField({
  id,
  label,
  required = false,
  allowFreeText = false,
  placeholder,
  options,
  selectedId,
  inputValue,
  onInputChange,
  onSelectOption,
  onOpenModal,
  modalAriaLabel,
}: {
  id: string;
  label: string;
  required?: boolean;
  allowFreeText?: boolean;
  placeholder?: string;
  options: LookupOption[];
  selectedId: string;
  inputValue: string;
  onInputChange: (value: string) => void;
  onSelectOption: (option: LookupOption | null) => void;
  onOpenModal: () => void;
  modalAriaLabel: string;
}) {
  // State mở/đóng danh sách gợi ý xổ xuống (`open`) và chỉ số dòng đang highlight bằng bàn phím (`activeIdx`)
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  // [REUSE-LIST-SEARCH]: Gọi `rankLookupOptions()` xếp hạng độ trùng khớp trên RAM và lấy tối đa 6 gợi ý sát nhất
  const rankedMatches = useMemo(
    () => rankLookupOptions(options, inputValue).slice(0, 6),
    [inputValue, options],
  );

  // Tìm đối tượng đang được chọn tương ứng với prop `selectedId`
  const selectedOption = useMemo(
    () => options.find((o) => o.id === selectedId) ?? null,
    [options, selectedId],
  );

  // Đảm bảo chỉ số dòng highlight không vượt quá số gợi ý thực tế và chỉ hiện dropdown khi người dùng đã gõ ký tự
  const safeIdx = rankedMatches.length > 0 ? Math.min(activeIdx, rankedMatches.length - 1) : -1;
  const showDropdown = open && inputValue.trim().length > 0;

  // Định dạng chuỗi hiển thị cho một lựa chọn ("Mã · Tên" hoặc "Tên")
  function formatDisplay(opt: LookupOption): string {
    return opt.code ? `${opt.code} · ${opt.title}` : opt.title;
  }

  return (
    <div className="tw:relative tw:flex tw:flex-col tw:gap-1.5">
      <label htmlFor={id} className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
        {label} {required && <span className="tw:text-[#c13515]">*</span>}
      </label>

      <div className="tw:flex tw:items-center tw:gap-1.5">
        <div className="tw:relative tw:min-w-0 tw:flex-1">
          <Input
            id={id}
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            value={inputValue}
            onFocus={() => {
              if (inputValue.trim() && !selectedOption) {
                setOpen(true);
              }
            }}
            onChange={(e) => {
              onInputChange(e.target.value);
              setActiveIdx(0);
              setOpen(true);
            }}
            onBlur={() => {
              setOpen(false);
              if (!allowFreeText && selectedOption) {
                onInputChange(formatDisplay(selectedOption));
              }
            }}
            onKeyDown={(e) => {
              // Escape: đóng danh sách gợi ý xổ xuống
              if (e.key === 'Escape' && open) {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                return;
              }
              // Mũi tên Xuống: mở dropdown nếu đang đóng, hoặc di chuyển highlight xuống dòng tiếp theo
              if (e.key === 'ArrowDown') {
                if (!open) {
                  setOpen(true);
                  setActiveIdx(0);
                  e.preventDefault();
                  return;
                }
                if (rankedMatches.length > 0) {
                  e.preventDefault();
                  setActiveIdx(Math.min(rankedMatches.length - 1, safeIdx + 1));
                }
                return;
              }
              // Mũi tên Lên: di chuyển highlight lên dòng trước đó
              if (e.key === 'ArrowUp' && open && rankedMatches.length > 0) {
                e.preventDefault();
                setActiveIdx(Math.max(0, safeIdx - 1));
                return;
              }
              // Enter: chọn ngay dòng đang highlight, điền vào ô input và đóng dropdown
              if (e.key === 'Enter' && showDropdown && safeIdx >= 0 && rankedMatches[safeIdx]) {
                e.preventDefault();
                const chosen = rankedMatches[safeIdx];
                onSelectOption(chosen);
                onInputChange(formatDisplay(chosen));
                setOpen(false);
              }
            }}
            className="tw:h-9 tw:w-full tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:text-[#171717]"
          />

          {showDropdown && (
            <div
              role="listbox"
              aria-label={`Gợi ý ${label}`}
              className="tw:absolute tw:top-full tw:right-0 tw:left-0 tw:z-40 tw:mt-1 tw:max-h-60 tw:overflow-y-auto tw:rounded-lg tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:p-1 tw:shadow-floating"
            >
              {rankedMatches.length > 0 ? (
                rankedMatches.map((opt, idx) => {
                  const isHighlighted = idx === safeIdx;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onSelectOption(opt);
                        onInputChange(formatDisplay(opt));
                        setOpen(false);
                      }}
                      className={`tw:flex tw:w-full tw:items-center tw:justify-between tw:gap-2 tw:rounded-md tw:border-0 tw:px-2.5 tw:py-2 tw:text-left tw:transition-colors ${
                        isHighlighted
                          ? 'tw:bg-[#f2f2f2] tw:text-[#171717]'
                          : 'tw:bg-white tw:text-[#171717] tw:hover:bg-[#f7f7f7]'
                      }`}
                    >
                      <div className="tw:min-w-0 tw:flex-1">
                        <div className="tw:flex tw:items-center tw:gap-1.5">
                          {opt.code && (
                            <span className="tw:rounded tw:bg-white tw:px-1.5 tw:py-0.5 tw:font-mono tw:text-[11px] tw:font-semibold tw:text-[#171717] tw:border tw:border-solid tw:border-[#ebebeb]">
                              {opt.code}
                            </span>
                          )}
                          <strong className="tw:truncate tw:text-sm tw:font-medium tw:text-[#171717]">
                            {opt.title}
                          </strong>
                        </div>
                        {opt.subtitle && (
                          <span className="tw:mt-0.5 tw:block tw:truncate tw:text-xs tw:font-normal tw:text-[#6a6a6a]">
                            {opt.subtitle}
                          </span>
                        )}
                      </div>

                      {opt.badge ? (
                        <span className="tw:shrink-0 tw:text-[11px] tw:text-[#8f8f8f]">
                          {opt.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })
              ) : (
                <div className="tw:px-3 tw:py-2.5 tw:text-xs tw:text-[#6a6a6a]">
                  Không có kết quả trùng khớp — bấm nút <strong>...</strong> để xem toàn bộ danh sách.
                </div>
              )}
            </div>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          aria-label={modalAriaLabel}
          title={modalAriaLabel}
          onClick={() => {
            setOpen(false);
            onOpenModal();
          }}
          className="tw:h-9 tw:w-10 tw:shrink-0 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-0 tw:font-mono tw:text-sm tw:font-bold tw:text-[#171717] tw:hover:border-[#171717] tw:hover:bg-[#f2f2f2]"
        >
          ...
        </Button>
      </div>
    </div>
  );
}

/**
 * Hộp thoại tra cứu đầy đủ (`LookupPickerModal`) mở ra khi người dùng bấm nút "...".
 * Cho phép tìm kiếm gần đúng không dấu, điều hướng bằng phím mũi tên/Enter/Escape và tùy chọn xóa liên kết.
 */
export default function LookupPickerModal({
  title,
  eyebrow = 'TRA CỨU & TỰ ĐỘNG ĐIỀN',
  placeholder = 'Gõ mã, tên hoặc từ khóa gần đúng (không dấu)…',
  options,
  selectedId,
  allowClear = false,
  clearLabel = 'Bỏ chọn (Không liên kết)',
  onChoose,
  onClose,
}: {
  title: string;
  eyebrow?: string;
  placeholder?: string;
  options: LookupOption[];
  selectedId?: string;
  allowClear?: boolean;
  clearLabel?: string;
  onChoose: (option: LookupOption | null) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  // [REUSE-LIST-SEARCH]: Tìm kiếm gần đúng & xếp hạng độ khớp trực tiếp trên RAM.
  const matches = useMemo(() => rankLookupOptions(options, search), [options, search]);

  const safeActive = matches.length > 0 ? Math.min(activeIndex, matches.length - 1) : -1;

  // Khóa cuộn trang nền trong thời gian hộp thoại tra cứu đang mở
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="tw:fixed tw:inset-0 tw:z-50 tw:flex tw:items-center tw:justify-center tw:bg-black/50 tw:p-4 tw:font-sans"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        // Phím Escape: đóng hộp thoại tra cứu
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
          return;
        }
        // Phím Mũi tên Lên/Xuống: dịch chuyển dòng đang chọn và cuộn vùng danh sách `listRef` theo
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          if (!matches.length) return;
          e.preventDefault();
          const delta = e.key === 'ArrowDown' ? 1 : -1;
          const next = Math.max(0, Math.min(matches.length - 1, safeActive + delta));
          setActiveIndex(next);
          const items = listRef.current?.querySelectorAll<HTMLElement>('[data-lookup-row]');
          items?.[next]?.scrollIntoView({ block: 'nearest' });
          return;
        }
        // Phím Enter: xác nhận chọn dòng đang highlight và trả về qua prop `onChoose()`
        if (e.key === 'Enter' && safeActive >= 0 && matches[safeActive]) {
          e.preventDefault();
          onChoose(matches[safeActive]);
        }
      }}
    >
      <div className="tw:flex tw:max-h-[85vh] tw:w-full tw:max-w-lg tw:flex-col tw:overflow-hidden tw:rounded-2xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:shadow-floating">
        {/* Header theo chuẩn Vercel Geist + Airbnb Modal */}
        <div className="tw:flex tw:items-start tw:justify-between tw:gap-3 tw:border-0 tw:border-b tw:border-solid tw:border-[#ebebeb] tw:px-5 tw:py-4">
          <div className="tw:min-w-0">
            <span className="tw:block tw:font-mono tw:text-[11px] tw:font-medium tw:tracking-wider tw:text-[#8f8f8f] tw:uppercase">
              {eyebrow}
            </span>
            <h3 className="tw:mt-0.5 tw:text-base tw:font-semibold tw:tracking-[-0.02em] tw:text-[#171717]">
              {title}
            </h3>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Đóng hộp thoại chọn"
            className="tw:rounded-full tw:text-[#4d4d4d] tw:hover:bg-[#f2f2f2] tw:hover:text-[#171717]"
            onClick={onClose}
          >
            <X className="tw:size-4" />
          </Button>
        </div>

        {/* Ô tìm kiếm gần đúng %keyword% */}
        <div className="tw:border-0 tw:border-b tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:px-5 tw:py-3">
          <div className="tw:relative">
            <Search className="tw:pointer-events-none tw:absolute tw:top-1/2 tw:left-3 tw:size-4 tw:-translate-y-1/2 tw:text-[#8f8f8f]" />
            <Input
              autoFocus
              type="search"
              aria-label={title}
              placeholder={placeholder}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setActiveIndex(0);
              }}
              className="tw:h-10 tw:rounded-lg tw:border-[#dddddd] tw:bg-white tw:pl-9 tw:pr-3 tw:text-sm tw:text-[#171717] tw:placeholder:text-[#8f8f8f]"
            />
          </div>
          <div className="tw:mt-2 tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:text-xs tw:text-[#6a6a6a]">
            <span>Tìm thấy {matches.length} kết quả phù hợp</span>
            <span className="tw:font-mono tw:text-[11px] tw:text-[#8f8f8f]">
              ↑ / ↓ di chuyển · Enter chọn · Esc đóng
            </span>
          </div>
        </div>

        {/* Danh sách kết quả */}
        <div ref={listRef} className="tw:max-h-[320px] tw:overflow-y-auto tw:p-2">
          {allowClear && selectedId && (
            <button
              type="button"
              onClick={() => onChoose(null)}
              className="tw:mb-1.5 tw:flex tw:w-full tw:items-center tw:justify-between tw:rounded-lg tw:border tw:border-dashed tw:border-[#dddddd] tw:bg-[#fafafa] tw:px-3.5 tw:py-2.5 tw:text-left tw:text-xs tw:font-medium tw:text-[#4d4d4d] tw:hover:border-[#171717] tw:hover:bg-[#f2f2f2] tw:hover:text-[#171717]"
            >
              <span>{clearLabel}</span>
              <span className="tw:font-mono tw:text-[11px] tw:text-[#8f8f8f]">Xóa chọn</span>
            </button>
          )}

          {matches.map((opt, idx) => {
            const isHighlighted = idx === safeActive;
            const isSelected = opt.id === selectedId;
            return (
              <button
                key={opt.id}
                type="button"
                data-lookup-row
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => onChoose(opt)}
                className={`tw:mb-1 tw:flex tw:w-full tw:items-center tw:justify-between tw:gap-3 tw:rounded-xl tw:border tw:border-solid tw:px-3.5 tw:py-2.5 tw:text-left tw:transition-colors ${
                  isHighlighted
                    ? 'tw:border-[#171717] tw:bg-[#f7f7f7]'
                    : isSelected
                      ? 'tw:border-[#dddddd] tw:bg-[#fafafa]'
                      : 'tw:border-transparent tw:bg-white tw:hover:bg-[#f7f7f7]'
                }`}
              >
                <div className="tw:min-w-0 tw:flex-1">
                  <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
                    {opt.code && (
                      <span className="tw:rounded tw:bg-[#f2f2f2] tw:px-1.5 tw:py-0.5 tw:font-mono tw:text-xs tw:font-medium tw:text-[#171717]">
                        {opt.code}
                      </span>
                    )}
                    <strong className="tw:truncate tw:text-sm tw:font-semibold tw:text-[#171717]">
                      {opt.title}
                    </strong>
                  </div>
                  {opt.subtitle && (
                    <span className="tw:mt-0.5 tw:block tw:truncate tw:text-xs tw:font-normal tw:text-[#6a6a6a]">
                      {opt.subtitle}
                    </span>
                  )}
                </div>

                <div className="tw:flex tw:shrink-0 tw:items-center tw:gap-2">
                  {opt.badge && (
                    <Badge
                      variant="outline"
                      className="tw:border-[#ebebeb] tw:bg-white tw:text-[11px] tw:font-medium tw:text-[#4d4d4d]"
                    >
                      {opt.badge}
                    </Badge>
                  )}
                  {isSelected && (
                    <span className="tw:flex tw:size-5 tw:items-center tw:justify-center tw:rounded-full tw:bg-[#171717] tw:text-white">
                      <Check className="tw:size-3" />
                    </span>
                  )}
                </div>
              </button>
            );
          })}

          {!matches.length && (
            <div className="tw:px-4 tw:py-10 tw:text-center">
              <strong className="tw:block tw:text-sm tw:font-semibold tw:text-[#171717]">
                Không tìm thấy kết quả phù hợp
              </strong>
              <span className="tw:mt-1 tw:block tw:text-xs tw:text-[#6a6a6a]">
                Thử nhập từ khóa ngắn hơn hoặc gõ tiếng Việt không dấu.
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
