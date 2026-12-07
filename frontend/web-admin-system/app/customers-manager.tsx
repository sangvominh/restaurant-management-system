'use client';
import { confirmDialog } from './confirm-dialog';
/**
 * FILE: customers-manager.tsx
 * VAI TRÒ: Màn hình quản lý Khách hàng thành viên theo bố cục Main–Sub Form 2/3 – 1/3, hỗ trợ tìm kiếm không dấu, lọc nâng cao (OR/NOT tỉnh thành, toán tử chi tiêu, sắp xếp) và nhập/xuất Excel.
 * LUỒNG NGHIỆP VỤ: Phân hệ Khách thành viên -> gọi `POST /api/admin/customers/bulk`, liên kết `customer-editor.tsx`, `admin-excel.ts` và `list-pagination.tsx`.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { api, type CustomerAdminDto } from './admin-api';
import {
  downloadCustomerExcelTemplate,
  exportCustomersToExcel,
  formatVnd,
  parseCustomerExcelFile,
} from './admin-excel';
import { Icon } from './admin-ui';
import CustomerEditor from './customer-editor';
import { Pagination, usePagination } from './list-pagination';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// Danh sách tỉnh/TP mặc định để hiển thị nút lọc nhanh tiêu biểu
const demoCities = ['TP.HCM', 'Hà Nội'];

// Chuẩn hóa chuỗi tiếng Việt về chữ thường không dấu để tìm kiếm gần đúng chính xác
function normalize(text: string) {
  return text
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replaceAll('đ', 'd')
    .trim();
}

/**
 * Component quản lý danh sách Khách hàng thành viên (`CustomersManager`).
 * Nhận mảng `customers` từ `AdminRecords` và hàm `onReload` để đồng bộ dữ liệu sau khi nhập Excel hoặc lưu sub-form.
 */
export default function CustomersManager({
  customers,
  onReload,
}: {
  customers: CustomerAdminDto[];
  onReload: () => Promise<void>;
}) {
  // Nhóm state bộ lọc: từ khóa tìm kiếm, mảng tỉnh/TP đang chọn, chế độ OR/NOT, toán tử & mốc chi tiêu và thứ tự sắp xếp
  const [search, setSearch] = useState('');
  const [cities, setCities] = useState<string[]>([]);
  const [cityMode, setCityMode] = useState<'OR' | 'NOT'>('OR');
  const [spentOp, setSpentOp] = useState<'gte' | 'gt' | 'lte' | 'lt' | 'eq'>('gte');
  const [spentValue, setSpentValue] = useState('');
  const [sortBy, setSortBy] = useState<
    'default' | 'name_az' | 'name_za' | 'spent_desc' | 'spent_asc'
  >('default');

  // State điều khiển Main–Subform: ID khách hàng đang chọn ở bảng trái và cờ chế độ tạo mới ở khung phải
  const [selectedId, setSelectedId] = useState<string>(customers[0]?.id ?? '');
  const [isCreating, setIsCreating] = useState<boolean>(false);

  // State nhập Excel (`importing`), lỗi (`error`), thông báo (`notice`) và ref trỏ tới ô tìm kiếm / input chọn file ẩn
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Gom toàn bộ tỉnh/TP không trùng từ `demoCities` + dữ liệu `customers` và sắp xếp theo bảng chữ cái tiếng Việt
  const cityOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...demoCities,
          ...customers.map((customer) => customer.city).filter(Boolean),
        ]),
      ).sort((a, b) => a.localeCompare(b, 'vi')),
    [customers],
  );

  // [REUSE-LIST-SEARCH]: Lọc nâng cao trên danh sách đã tải trong RAM khi gõ phím.
  const filtered = useMemo(() => {
    const keyword = normalize(search);
    const numSpent = spentValue.trim() === '' ? null : Number(spentValue);
    const list = customers.filter((customer) => {
      // Điều kiện 1 (Tỉnh/TP): Các tỉnh/TP cùng trường dùng phép hợp (OR) hoặc phủ định (NOT). Kết hợp với từ khóa & chi tiêu theo phép giao (AND).
      const matchesCity =
        cities.length === 0
          ? true
          : cityMode === 'OR'
            ? cities.includes(customer.city)
            : !cities.includes(customer.city);
      if (!matchesCity) return false;

      // Điều kiện 2 (Tổng chi tiêu): So sánh `customer.totalSpent` theo toán tử `spentOp` (>=, >, <=, <, =)
      if (numSpent !== null && !Number.isNaN(numSpent)) {
        const spent = Number(customer.totalSpent || 0);
        if (spentOp === 'gte' && !(spent >= numSpent)) return false;
        if (spentOp === 'gt' && !(spent > numSpent)) return false;
        if (spentOp === 'lte' && !(spent <= numSpent)) return false;
        if (spentOp === 'lt' && !(spent < numSpent)) return false;
        if (spentOp === 'eq' && !(spent === numSpent)) return false;
      }

      // Điều kiện 3 (Từ khóa): So khớp không dấu qua `normalize()` trên SĐT, tên, tỉnh/TP và địa chỉ
      return normalize(
        [customer.phone, customer.name, customer.city, customer.address].join(' '),
      ).includes(keyword);
    });

    // Bước sắp xếp danh sách kết quả theo `sortBy` (tên A->Z/Z->A hoặc tổng chi tiêu cao/thấp)
    const sorted = [...list];
    if (sortBy === 'name_az') sorted.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    else if (sortBy === 'name_za') sorted.sort((a, b) => b.name.localeCompare(a.name, 'vi'));
    else if (sortBy === 'spent_desc') {
      sorted.sort((a, b) => Number(b.totalSpent || 0) - Number(a.totalSpent || 0));
    } else if (sortBy === 'spent_asc') {
      sorted.sort((a, b) => Number(a.totalSpent || 0) - Number(b.totalSpent || 0));
    }
    return sorted;
  }, [customers, search, cities, cityMode, spentOp, spentValue, sortBy]);

  // Gọi hook `usePagination()` (từ `list-pagination.tsx`) để cắt trang mảng `filtered`; tự quay về trang 1 khi bất kỳ bộ lọc nào đổi
  const pager = usePagination(
    filtered,
    JSON.stringify([search, cities, cityMode, spentOp, spentValue, sortBy]),
  );

  // Xác định khách hàng đang hiển thị ở Sub-Form bên phải: ưu tiên `selectedId`, fallback về dòng đầu của trang hiện tại
  const activeCustomer = useMemo(() => {
    return (
      filtered.find((item) => item.id === selectedId) ??
      pager.rows[0] ??
      filtered[0] ??
      null
    );
  }, [filtered, pager.rows, selectedId]);

  const demoActive =
    cityMode === 'OR' &&
    cities.length === demoCities.length &&
    demoCities.every((city) => cities.includes(city));
  const filterLabel = cities.length
    ? `${cityMode === 'OR' ? 'Phép hợp (OR)' : 'Phép phủ định (NOT)'} · ${cities.join(cityMode === 'OR' ? ' ∪ ' : ', ')}`
    : 'Mọi tỉnh/thành phố';

  // Gắn phím tắt Ctrl+K hoặc '/' để nhảy nhanh vào ô tìm kiếm khách hàng
  useEffect(() => {
    function focusSearch(event: globalThis.KeyboardEvent) {
      const target = event.target;
      const isEditing =
        target instanceof HTMLElement &&
        target.matches(
          'input, select, textarea, [contenteditable="true"], [role="combobox"], [role="listbox"], [role="option"]',
        );
      if ((event.ctrlKey && event.key.toLowerCase() === 'k') || (!isEditing && event.key === '/')) {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  // Bật/tắt một tỉnh/thành phố trong mảng bộ lọc hiện tại
  function toggleCity(city: string) {
    setCities((previous) =>
      previous.includes(city)
        ? previous.filter((item) => item !== city)
        : [...previous, city],
    );
  }

  // Điều hướng dòng trong bảng khách hàng bằng phím mũi tên Lên/Xuống và Enter
  function handleTableKeyDown(event: ReactKeyboardEvent<HTMLTableElement>) {
    if (!pager.rows.length) return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') {
      return;
    }
    event.preventDefault();
    if (event.key === 'Enter' && activeCustomer) {
      setIsCreating(false);
      return;
    }
    const currentIdx = pager.rows.findIndex((item) => item.id === activeCustomer?.id);
    const nextIdx =
      event.key === 'ArrowDown'
        ? Math.min(pager.rows.length - 1, currentIdx + 1)
        : Math.max(0, currentIdx - 1);
    const nextCustomer = pager.rows[nextIdx];
    if (nextCustomer) {
      setIsCreating(false);
      setSelectedId(nextCustomer.id);
      event.currentTarget.rows[nextIdx + 1]?.scrollIntoView({ block: 'nearest' });
    }
  }

  // [REALTIME-SYNC]: Nhập Excel theo số điện thoại rồi tải lại danh sách từ DB.
  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    // Bước 1: Lấy file người dùng chọn và reset input để có thể chọn lại cùng file nếu cần
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || importing) return;

    setImporting(true);
    setError('');
    setNotice('');
    try {
      // Bước 2: Gọi `parseCustomerExcelFile(file)` (từ `admin-excel.ts`) đọc file .xlsx, kiểm tra trùng SĐT và hỏi xác nhận ghi đè
      const rows = await parseCustomerExcelFile(file);
      const existing = new Set(customers.map((customer) => customer.phone));
      const overlaps = rows.some((row) => existing.has(row.phone.replace(/[\s.-]/g, '')));
      if (
        overlaps &&
        !(await confirmDialog('File có số điện thoại đã đăng ký. Cập nhật các hồ sơ trùng số điện thoại?'))
      ) {
        return;
      }
      // Bước 3: Gọi `api('customers/bulk', 'POST', ...)` (từ `admin-api.ts`) để nhập hàng loạt rồi gọi prop `onReload()` đồng bộ từ DB
      const result = await api<{ message: string }>('customers/bulk', 'POST', {
        customers: rows,
      });
      await onReload();
      setNotice(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không nhập được danh sách khách hàng');
    } finally {
      setImporting(false);
    }
  }

  return (
    <section className="panel admin-monochrome tw:space-y-4" aria-label="Quản lý khách thành viên">
      {/* Khối Thanh công cụ & Lọc nâng cao */}
      <Card className="tw:gap-0 tw:overflow-hidden tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:p-4">
        <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
          <div className="search-field">
            <Icon name="search" />
            <Input
              className="tw:pl-10"
              ref={searchInput}
              aria-label="Tìm khách thành viên"
              placeholder="Tìm theo SĐT, tên, địa chỉ…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
            {/* Gọi `downloadCustomerExcelTemplate()` (từ `admin-excel.ts`) tải file .xlsx mẫu */}
            <Button type="button" onClick={downloadCustomerExcelTemplate} variant="outline">
              <Icon name="download" /> Tải mẫu Excel
            </Button>
            {/* Kích hoạt input file ẩn để chọn file .xlsx rồi chạy `importFile()` */}
            <Button
              type="button"
              variant="outline"
              disabled={importing}
              onClick={() => fileInput.current?.click()}
            >
              <Icon name="upload" /> {importing ? 'Đang nhập…' : 'Nhập Excel'}
            </Button>
            <input
              type="file"
              ref={fileInput}
              hidden
              accept=".xlsx"
              onChange={(event) => void importFile(event)}
            />
            {/* Gọi `exportCustomersToExcel()` (từ `admin-excel.ts`) xuất đúng danh sách `filtered` đang lọc ra .xlsx */}
            <Button
              type="button"
              variant="outline"
              disabled={!filtered.length}
              onClick={() =>
                exportCustomersToExcel(
                  filtered,
                  [filterLabel, search.trim()].filter(Boolean).join(' · '),
                )
              }
            >
              <Icon name="download" /> Xuất Excel
            </Button>
            <Button
              type="button"
              className="tw:rounded-md tw:bg-[#171717] tw:text-white tw:hover:bg-neutral-800"
              disabled={importing}
              onClick={() => setIsCreating(true)}
            >
              <Icon name="plus" /> Thêm khách hàng
            </Button>
          </div>
        </div>

        <div className="tw:mt-4 tw:space-y-3" role="group" aria-label="Lọc theo tỉnh/thành phố">
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
            <strong className="tw:text-sm tw:font-semibold tw:text-[#171717]">
              Tỉnh/Thành phố
            </strong>
            <Button
              type="button"
              size="sm"
              variant={demoActive ? 'default' : 'outline'}
              aria-pressed={demoActive}
              onClick={() => setCities(demoActive ? [] : demoCities)}
            >
              Khách hàng tại TP.HCM và Hà Nội
            </Button>
          </div>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            {cityOptions.map((city) => (
              <Button
                key={city}
                type="button"
                size="sm"
                variant={cities.includes(city) ? 'default' : 'outline'}
                aria-pressed={cities.includes(city)}
                onClick={() => toggleCity(city)}
              >
                {city}
              </Button>
            ))}
          </div>
          {cities.length > 0 && (
            <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-sm tw:text-neutral-600">
              <span>
                {filterLabel} · {filtered.length} khách
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={() => setCities([])}>
                Bỏ lọc tỉnh/TP
              </Button>
            </div>
          )}

          <div
            role="group"
            aria-label="Bộ lọc nâng cao khách thành viên"
            className="tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:p-3.5"
          >
            <div className="tw:mb-2.5 tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
              <div className="tw:flex tw:items-center tw:gap-2">
                <span className="tw:font-mono tw:text-xs tw:font-semibold tw:tracking-wide tw:text-[#171717] tw:uppercase">
                  Lọc nâng cao
                </span>
                <span className="tw:text-xs tw:text-[#6a6a6a]">
                  Kết hợp phép hợp (OR), loại trừ (NOT), mức chi tiêu và thứ tự sắp xếp
                </span>
              </div>
              {(spentValue || cityMode !== 'OR' || sortBy !== 'default') && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="tw:h-7 tw:rounded-full tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-xs tw:font-medium tw:text-[#171717] tw:hover:bg-[#f2f2f2]"
                  onClick={() => {
                    setSpentValue('');
                    setCityMode('OR');
                    setSortBy('default');
                  }}
                >
                  Xóa lọc nâng cao
                </Button>
              )}
            </div>

            <div className="tw:grid tw:grid-cols-1 tw:items-end tw:gap-3 tw:md:grid-cols-12">
              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1.5 tw:md:col-span-4">
                <label
                  htmlFor="customer-city-mode"
                  className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]"
                >
                  Chế độ lọc Tỉnh/TP
                </label>
                <Select
                  value={cityMode}
                  onValueChange={(val) => setCityMode(val as 'OR' | 'NOT')}
                >
                  <SelectTrigger
                    id="customer-city-mode"
                    aria-label="Chế độ lọc tỉnh/TP"
                    className="tw:h-9 tw:w-full tw:rounded-lg tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:font-medium tw:text-[#171717] tw:hover:border-[#171717]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectItem value="OR">Thuộc Tỉnh/TP (OR)</SelectItem>
                    <SelectItem value="NOT">Loại trừ Tỉnh/TP (NOT)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1.5 tw:md:col-span-5">
                <label
                  htmlFor="customer-spent-value"
                  className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]"
                >
                  Mức tổng chi tiêu (VNĐ)
                </label>
                <div className="tw:flex tw:items-center tw:gap-2">
                  <Select
                    value={spentOp}
                    onValueChange={(val) => setSpentOp(val as typeof spentOp)}
                  >
                    <SelectTrigger
                      aria-label="Toán tử tổng chi tiêu"
                      className="tw:h-9 tw:w-[136px] tw:shrink-0 tw:rounded-lg tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:font-medium tw:text-[#171717] tw:hover:border-[#171717]"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      <SelectItem value="gte">Chi tiêu ≥</SelectItem>
                      <SelectItem value="gt">Chi tiêu &gt;</SelectItem>
                      <SelectItem value="lte">Chi tiêu ≤</SelectItem>
                      <SelectItem value="lt">Chi tiêu &lt;</SelectItem>
                      <SelectItem value="eq">Chi tiêu =</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    id="customer-spent-value"
                    type="number"
                    min="0"
                    step="50000"
                    aria-label="Giá trị chi tiêu"
                    placeholder="Nhập số tiền (₫)…"
                    className="tw:h-9 tw:flex-1 tw:rounded-lg tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:font-medium tw:text-[#171717] tw:placeholder:text-[#8f8f8f]"
                    value={spentValue}
                    onChange={(e) => setSpentValue(e.target.value)}
                  />
                </div>
              </div>

              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1.5 tw:md:col-span-3">
                <label
                  htmlFor="customer-sort-by"
                  className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]"
                >
                  Sắp xếp danh sách
                </label>
                <Select
                  value={sortBy}
                  onValueChange={(val) => setSortBy(val as typeof sortBy)}
                >
                  <SelectTrigger
                    id="customer-sort-by"
                    aria-label="Sắp xếp khách hàng"
                    className="tw:h-9 tw:w-full tw:rounded-lg tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:font-medium tw:text-[#171717] tw:hover:border-[#171717]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectItem value="default">Mặc định</SelectItem>
                    <SelectItem value="name_az">Tên A → Z</SelectItem>
                    <SelectItem value="name_za">Tên Z → A</SelectItem>
                    <SelectItem value="spent_desc">Chi tiêu cao → thấp</SelectItem>
                    <SelectItem value="spent_asc">Chi tiêu thấp → cao</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {error && <p className="error" role="alert">{error}</p>}
          {notice && <p className="ms-notice" role="status">{notice}</p>}
        </div>
      </Card>

      {/* Bố cục Main–Sub Form chuẩn 2/3 (Trái) – 1/3 (Phải), không dùng Drawer che bảng */}
      <div className="tw:grid tw:grid-cols-1 tw:items-start tw:gap-5 tw:xl:grid-cols-[minmax(0,2fr)_minmax(350px,1fr)]">
        {/* MAIN FORM (TRÁI — 2/3) */}
        <Card className="admin-table-card tw:min-w-0 tw:gap-0 tw:overflow-hidden tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:py-0">
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:border-0 tw:border-b tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:px-4 tw:py-3">
            <div>
              <h2 className="tw:text-sm tw:font-semibold tw:text-[#171717]">
                Danh sách khách thành viên ({filtered.length})
              </h2>
              <span className="tw:text-xs tw:text-[#6a6a6a]">
                Click bất kỳ dòng nào để xem và chỉnh sửa trực tiếp ở khung bên phải
              </span>
            </div>
            <span className="tw:rounded-md tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:px-2 tw:py-1 tw:font-mono tw:text-[11px] tw:text-[#6a6a6a]">
              ↑ / ↓ · Enter
            </span>
          </div>

          <div className="tw:overflow-x-auto">
            <table
              tabIndex={0}
              onKeyDown={handleTableKeyDown}
              aria-label="Bảng danh sách khách thành viên"
              className="tw:w-full tw:border-collapse tw:text-left tw:text-sm"
            >
              <thead>
                <tr className="tw:border-0 tw:border-b tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa]">
                  <th scope="col" className="tw:min-w-0 tw:px-4 tw:py-3 tw:text-xs tw:font-semibold tw:text-[#6a6a6a]">
                    Khách hàng
                  </th>
                  <th scope="col" className="tw:min-w-0 tw:px-4 tw:py-3 tw:text-right tw:text-xs tw:font-semibold tw:text-[#6a6a6a]">
                    Tổng chi tiêu
                  </th>
                  <th scope="col" className="tw:min-w-0 tw:px-4 tw:py-3 tw:text-xs tw:font-semibold tw:text-[#6a6a6a]">
                    Tỉnh/TP
                  </th>
                  <th scope="col" className="tw:min-w-0 tw:px-4 tw:py-3 tw:text-xs tw:font-semibold tw:text-[#6a6a6a]">
                    Địa chỉ
                  </th>
                  <th scope="col" className="tw:min-w-0 tw:px-4 tw:py-3 tw:text-xs tw:font-semibold tw:text-[#6a6a6a]">
                    Trạng thái
                  </th>
                </tr>
              </thead>
              <tbody>
                {pager.rows.map((customer) => {
                  const selected = !isCreating && customer.id === activeCustomer?.id;
                  return (
                    <tr
                      key={customer.id}
                      aria-selected={selected}
                      onClick={() => {
                        setIsCreating(false);
                        setSelectedId(customer.id);
                      }}
                      className={`tw:cursor-pointer tw:border-0 tw:border-b tw:border-solid tw:border-[#f2f2f2] tw:transition-colors ${
                        selected ? 'tw:bg-[#f5f5f5]' : 'tw:bg-white tw:hover:bg-[#fafafa]'
                      }`}
                    >
                      <td
                        className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5"
                        style={selected ? { boxShadow: 'inset 3px 0 0 #171717' } : undefined}
                      >
                        <strong className="tw:block tw:font-semibold tw:text-[#171717]">
                          {customer.name}
                        </strong>
                        <span className="tw:mt-0.5 tw:block tw:font-mono tw:text-xs tw:text-[#6a6a6a]">
                          {customer.phone}
                        </span>
                      </td>
                      <td className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5 tw:text-right tw:tabular-nums">
                        <strong className="tw:block tw:font-semibold tw:text-[#171717]">
                          {formatVnd(customer.totalSpent)}
                        </strong>
                        <span className="tw:mt-0.5 tw:block tw:text-xs tw:text-[#8f8f8f]">
                          {customer._count.sales} HĐ
                        </span>
                      </td>
                      <td className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5 tw:text-[#3f3f3f]">
                        {customer.city || '—'}
                      </td>
                      <td className="tw:max-w-[220px] tw:min-w-0 tw:truncate tw:bg-transparent tw:px-4 tw:py-3.5 tw:text-xs tw:text-[#6a6a6a]">
                        {customer.address || '—'}
                      </td>
                      <td className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5">
                        <Badge
                          variant="outline"
                          className={
                            customer.status === 'ACTIVE'
                              ? 'tw:border-[#dddddd] tw:bg-white tw:text-[#171717]'
                              : 'tw:border-[#f0dcd4] tw:bg-[#fff3f0] tw:text-[#c13515]'
                          }
                        >
                          {customer.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khóa'}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
                {!filtered.length && (
                  <tr>
                    <td colSpan={5} className="empty">
                      Không tìm thấy khách hàng phù hợp
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="tw:px-4">
            <Pagination pager={pager} />
          </div>
        </Card>

        {/* SUB-FORM (PHẢI — 1/3) */}
        <CustomerEditor
          key={isCreating ? 'new-customer' : activeCustomer?.id || 'empty'}
          customer={activeCustomer}
          isCreating={isCreating}
          cityOptions={cityOptions}
          onStartCreate={() => setIsCreating(true)}
          onCancelCreate={() => setIsCreating(false)}
          saved={async (savedCustomer) => {
            await onReload();
            if (savedCustomer?.id) {
              setSelectedId(savedCustomer.id);
            }
            setIsCreating(false);
          }}
        />
      </div>
    </section>
  );
}
