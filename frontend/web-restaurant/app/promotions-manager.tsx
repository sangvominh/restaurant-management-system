'use client';
/**
 * FILE: promotions-manager.tsx
 * VAI TRÒ: Màn hình Quản lý Khuyến mãi & Voucher theo 3 nhóm (Theo hóa đơn, Theo sản phẩm, Mã voucher), hỗ trợ tìm kiếm và Nhập/Xuất Excel.
 * LUỒNG NGHIỆP VỤ: Gọi API `promotions` và `promotions/bulk`; nhúng `PromotionForm` (tạo/sửa chi tiết) và `VoucherBatchForm` (phát hành hàng loạt mã voucher).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { alertClass, detailClass } from './sales-workspace-ui';
import { exportRowsToXlsx, readObjectsFromXlsx } from './excel-utils';
import { normalizeVi } from './lookup-picker-modal';
import PromotionForm, { type ManagedPromotion } from './promotion-form';
import { api, money, type Product, type PromotionCategory } from './sales-api';
import { dayVN, shiftDay, todayVN } from './sales-dates';

type PromotionFilter = 'ALL' | PromotionCategory;

const categories: Record<PromotionFilter, string> = {
  ALL: 'Tất cả',
  ORDER: 'Theo mức hóa đơn',
  PRODUCT: 'Theo sản phẩm',
  VOUCHER: 'Mã voucher',
};

// Xác định nhãn trạng thái hiển thị thực tế của khuyến mãi dựa trên trạng thái bật/tắt, thời hạn và số lượt đã dùng
function promotionStatus(row: ManagedPromotion, now: number) {
  if (row.status !== 'ACTIVE') return 'Ngừng áp dụng';
  if (now < Date.parse(row.startAt)) return 'Chưa bắt đầu';
  if (now > Date.parse(row.endAt)) return 'Hết hạn';
  if (row.usageLimit !== null && row.usedCount >= row.usageLimit) return 'Hết lượt';
  return 'Đang áp dụng';
}

// Tạo danh sách các dòng mô tả điều kiện áp dụng khuyến mãi để hiển thị trên bảng
function promotionConditions(row: ManagedPromotion) {
  const conditions: string[] = [];
  if (row.category === 'PRODUCT') {
    conditions.push(row.product ? `Có món: ${row.product.name}` : 'Chưa có món áp dụng');
  }
  if (Number(row.minOrderAmount) > 0) conditions.push(`Đơn từ ${money(row.minOrderAmount)}`);
  if (row.maxDiscountAmount !== null) conditions.push(`Giảm tối đa ${money(row.maxDiscountAmount)}`);
  if (row.category === 'VOUCHER') conditions.push('Mỗi thành viên dùng mã một lần');
  return conditions.length ? conditions : ['Không yêu cầu tiền đơn tối thiểu'];
}

const excelFields = {
  code: 'Mã',
  name: 'Tên chương trình',
  category: 'Loại (ORDER/PRODUCT/VOUCHER)',
  discountType: 'Hình thức (PERCENT/FIXED)',
  discountValue: 'Giá trị giảm',
  minOrderAmount: 'Đơn tối thiểu',
  maxDiscountAmount: 'Giảm tối đa',
  productCode: 'Mã món',
  usageLimit: 'Giới hạn lượt dùng',
  startAt: 'Ngày bắt đầu (YYYY-MM-DD)',
  endAt: 'Ngày kết thúc (YYYY-MM-DD)',
  status: 'Trạng thái (ACTIVE/INACTIVE)',
  description: 'Ghi chú',
};

/**
 * Component quản lý toàn bộ chương trình khuyến mãi và mã voucher dạng Master–Detail.
 */
export default function PromotionsManager({ products }: { products: Product[] }) {
  // category = tab lọc loại khuyến mãi ('ALL' | 'ORDER' | 'PRODUCT' | 'VOUCHER'); selected = id đang xem ở cột phải (null = form tạo mới, undefined = đóng)
  const [category, setCategory] = useState<PromotionFilter>('ALL');
  const [promotions, setPromotions] = useState<ManagedPromotion[]>([]);
  const [selected, setSelected] = useState<string | null | undefined>();
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(true);
  const [batchPending, setBatchPending] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLDivElement>(null);

  // Tải toàn bộ danh sách khuyến mãi từ Backend qua api() từ sales-api.ts
  const load = useCallback(async () => {
    const next = await api<ManagedPromotion[]>('promotions');
    setPromotions(next);
  }, []);

  // Làm mới danh sách khuyến mãi có bật trạng thái bận (busy) và hiển thị lỗi nếu thất bại
  async function refresh() {
    setBusy(true);
    setError('');
    try {
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không tải được khuyến mãi');
    } finally {
      setBusy(false);
    }
  }

  // Effect tải danh sách khuyến mãi lần đầu khi mở màn hình
  useEffect(() => {
    load()
      .catch(error => setError(error instanceof Error ? error.message : 'Không tải được khuyến mãi'))
      .finally(() => setBusy(false));
  }, [load]);

  // Effect lắng nghe phím tắt toàn cục: Esc đóng form chi tiết; Ctrl+K hoặc '/' đưa con trỏ vào ô tìm kiếm
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (batchPending || event.defaultPrevented || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      const typing = event.target instanceof HTMLElement && event.target.matches('input, select, textarea, [contenteditable]');
      if (event.key === 'Escape') setSelected(undefined);
      if ((event.ctrlKey && event.key.toLowerCase() === 'k') || (!typing && event.key === '/')) {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [batchPending]);

  // [REUSE-LIST-SEARCH]: Lọc mảng promotions trên RAM theo tab category và từ khóa không dấu (dùng normalizeVi() từ lookup-picker-modal.tsx)
  const rows = useMemo(() => {
    const keyword = normalizeVi(search.trim());
    return promotions.filter(promo => (category === 'ALL' || promo.category === category) && normalizeVi(
      [promo.code, promo.name, promo.product?.name].filter(Boolean).join(' '),
    ).includes(keyword));
  }, [promotions, category, search]);
  // active = bản ghi khuyến mãi đang mở chỉnh sửa ở cột phải (PromotionForm)
  const active = promotions.find(promotion => promotion.id === selected);
  const now = Date.now();

  // Tải file Excel mẫu chứa đầy đủ cột chuẩn bằng exportRowsToXlsx() (excel-utils.ts) và todayVN()/shiftDay() (sales-dates.ts)
  function template() {
    exportRowsToXlsx('mau-khuyen-mai', 'Khuyến mãi', Object.values(excelFields), [
      ['BBQ-DEMO', 'Giảm 10% cho đơn từ 500.000', 'ORDER', 'PERCENT', 10, 500000, 100000, '', '',
        todayVN(), shiftDay(todayVN(), 30), 'INACTIVE', 'Đổi mã hoặc sửa trước khi nhập'],
    ]);
  }

  // Đọc file Excel (.xlsx) bằng readObjectsFromXlsx() (excel-utils.ts), chuyển ngày YYYY-MM-DD sang ISO +07:00 và gửi API tạo/cập nhật hàng loạt
  async function importExcel(file: File) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      // Bước 1: Đọc toàn bộ dòng dữ liệu từ file Excel upload
      const entries = await readObjectsFromXlsx(file);
      // Bước 2: Ánh xạ tiêu đề cột tiếng Việt sang tên trường API và gắn giờ đầu/cuối ngày (+07:00) cho startAt/endAt
      const items = entries.map(row => Object.fromEntries(
        Object.entries(excelFields).map(([key, title]) => {
          const value = row[title] || '';
          if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return [key, value];
          if (key === 'startAt') return [key, value + 'T00:00:00+07:00'];
          if (key === 'endAt') return [key, value + 'T23:59:59.999+07:00'];
          return [key, value];
        }),
      ));
      // Bước 3: [REALTIME-SYNC] Gọi api('promotions/bulk', 'POST') từ sales-api.ts lưu vào DB rồi gọi load() tải lại danh sách
      const result = await api<{ created: number; updated: number }>('promotions/bulk', 'POST', { items });
      await load();
      setNotice(`Đã tạo ${result.created} và cập nhật ${result.updated} khuyến mãi.`);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không nhập được danh sách Excel');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`sales-master-detail promotions-workspace ${active || selected === null ? 'has-peek' : ''}`}>
      <Card className="sales-main-pane tw:gap-0 tw:py-0" aria-label="Danh sách khuyến mãi" inert={batchPending}>
        <CardContent className="tw:flex tw:flex-wrap tw:items-center tw:gap-3 tw:px-3 tw:py-3">
          <div role="group" aria-label="Loại khuyến mãi" className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
            {(Object.keys(categories) as PromotionFilter[]).map(key => (
              <Button type="button" size="sm" key={key} aria-pressed={category === key} variant={category === key ? 'default' : 'outline'} onClick={() => {
                setCategory(key);
                setSelected(undefined);
              }}>
                {categories[key]}
              </Button>
            ))}
          </div>
          <Button type="button" size="sm" disabled={busy} onClick={() => setSelected(null)}>Tạo khuyến mãi</Button>
        </CardContent>
        <CardContent className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:px-3 tw:pb-3">
          <Input ref={searchInput} type="search" className="tw:h-8 tw:min-w-48 tw:flex-1" aria-label="Tìm khuyến mãi" placeholder="Tìm mã, tên hoặc món…" value={search} onChange={event => setSearch(event.target.value)} />
          <Button type="button" size="sm" variant="outline" onClick={template} disabled={busy}>Tải mẫu Excel</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => upload.current?.click()}>Nhập Excel (.xlsx)</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => exportRowsToXlsx('khuyen-mai', 'Khuyến mãi', Object.values(excelFields), rows.map(row => [
            row.code, row.name, row.category, row.discountType, row.discountValue, row.minOrderAmount, row.maxDiscountAmount,
            row.product?.code, row.usageLimit, dayVN(row.startAt), dayVN(row.endAt), row.status, row.description,
          ]))}>Xuất Excel (.xlsx)</Button>
            <input hidden ref={upload} type="file" accept=".xlsx" disabled={busy} onChange={event => {
              const file = event.target.files?.[0];
              event.currentTarget.value = '';
              if (file) void importExcel(file);
            }} />
        </CardContent>
        {error && <p className={alertClass} role="alert">{error} <Button type="button" size="sm" variant="outline" onClick={() => void refresh()}>Tải lại</Button></p>}
        {notice && <p className="tw:mx-3 tw:mb-3 tw:text-sm tw:text-muted-foreground" role="status">{notice}</p>}
        <Separator />
        <div className="tw:min-w-0 tw:focus-visible:ring-2 tw:focus-visible:ring-ring" aria-label="Danh sách khuyến mãi. Dùng phím mũi tên để chọn." tabIndex={0} ref={table} onKeyDown={event => {
          if (event.target !== event.currentTarget || !rows.length || !['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) return;
          event.preventDefault();
          const index = rows.findIndex(row => row.id === selected);
          const offset = event.key === 'ArrowUp' ? -1 : 1;
          if (event.key === 'Enter') {
            if (index < 0) setSelected(rows[0].id);
            else document.querySelector<HTMLElement>('.promotions-detail input')?.focus();
            return;
          }
          const next = Math.max(0, Math.min(rows.length - 1, index + offset));
          setSelected(rows[next].id);
          table.current?.querySelectorAll('tbody tr')[next]?.scrollIntoView({ block: 'nearest' });
        }}>
          <Table className="tw:tabular-nums">
            <TableHeader className="tw:bg-background"><TableRow><TableHead>Chương trình</TableHead>{category === 'ALL' && <TableHead>Loại</TableHead>}<TableHead>Giảm</TableHead><TableHead>Thời hạn</TableHead><TableHead>Trạng thái</TableHead><TableHead>Điều kiện áp dụng</TableHead><TableHead>Lượt dùng</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map(row => (
                <TableRow key={row.id} className="tw:cursor-pointer" data-state={selected === row.id ? 'selected' : undefined} aria-selected={row.id === selected} onClick={() => {
                  setSelected(row.id);
                  table.current?.focus({ preventScroll: true });
                }}>
                  <TableCell className="tw:whitespace-normal"><Button type="button" variant="link" className="tw:h-auto tw:px-0 tw:text-left tw:whitespace-normal" onClick={event => { event.stopPropagation(); setSelected(row.id); }}>{row.name}</Button><small className={detailClass}>{row.code}{row.product && ` · ${row.product.name}`}</small></TableCell>
                  {category === 'ALL' && <TableCell>{categories[row.category]}</TableCell>}
                  <TableCell>{row.discountType === 'PERCENT' ? row.discountValue + '%' : money(row.discountValue)}</TableCell>
                  <TableCell>{dayVN(row.startAt)} – {dayVN(row.endAt)}</TableCell>
                  <TableCell><Badge variant="outline">{promotionStatus(row, now)}</Badge></TableCell>
                  <TableCell className="tw:whitespace-normal"><ul className="tw:m-0 tw:list-none tw:space-y-1 tw:p-0">
                    {promotionConditions(row).map(condition => <li key={condition}>{condition}</li>)}
                  </ul></TableCell>
                  <TableCell>{row.usedCount}{row.usageLimit !== null && ` / ${row.usageLimit}`}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {!rows.length && <p className="tw:m-0 tw:px-4 tw:py-6 tw:text-center tw:text-sm tw:text-muted-foreground">{busy ? 'Đang tải khuyến mãi…' : 'Không có khuyến mãi phù hợp.'}</p>}
      </Card>
      {(active || selected === null) && (
        <PromotionForm
          key={active?.id || `new-${category}`}
          promotion={active ?? null}
          category={active?.category ?? (category === 'ALL' ? undefined : category)}
          products={products}
          onClose={() => setSelected(undefined)}
          batchPending={batchPending}
          onBatchPendingChange={setBatchPending}
          onBatchIssued={({ created, prefix }) => {
            setSelected(undefined);
            setCategory('VOUCHER');
            setSearch(prefix + '-');
            setNotice(`Đã phát hành ${created} mã voucher đợt ${prefix}.`);
            void refresh();
          }}
          onSaved={async id => {
            await load();
            setSelected(id ?? undefined);
          }}
        />
      )}
    </div>
  );
}
