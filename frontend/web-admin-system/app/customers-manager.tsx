'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { api, type CustomerAdminDto } from './admin-api';
import { downloadCustomerExcelTemplate, exportCustomersToExcel, formatVnd, parseCustomerExcelFile } from './admin-excel';
import { Icon } from './admin-ui';
import CustomerEditor from './customer-editor';
import { Pagination, usePagination } from './list-pagination';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

const demoCities = ['TP.HCM', 'Hà Nội'];

function normalize(text: string) {
  return text.toLocaleLowerCase('vi').normalize('NFD')
    .replace(/\p{M}+/gu, '').replaceAll('đ', 'd').trim();
}

export default function CustomersManager({ customers, onReload }: {
  customers: CustomerAdminDto[];
  onReload: () => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [cities, setCities] = useState<string[]>([]);
  const [cityMode, setCityMode] = useState<'OR' | 'NOT'>('OR');
  const [spentOp, setSpentOp] = useState<'gte' | 'gt' | 'lte' | 'lt' | 'eq'>('gte');
  const [spentValue, setSpentValue] = useState('');
  const [sortBy, setSortBy] = useState<'default' | 'name_az' | 'name_za' | 'spent_desc' | 'spent_asc'>('default');
  const [editing, setEditing] = useState<CustomerAdminDto | null | undefined>();
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const cityOptions = useMemo(() => Array.from(new Set([
    ...demoCities,
    ...customers.map((customer) => customer.city).filter(Boolean),
  ])).sort((a, b) => a.localeCompare(b, 'vi')), [customers]);

  // [REUSE-LIST-SEARCH]: Lọc nâng cao trên danh sách đã tải trong RAM khi gõ phím.
  const filtered = useMemo(() => {
    const keyword = normalize(search);
    const numSpent = spentValue.trim() === '' ? null : Number(spentValue);
    const list = customers.filter((customer) => {
      // Các tỉnh/TP cùng trường dùng phép hợp (OR) hoặc phủ định (NOT). Kết hợp với từ khóa & chi tiêu theo phép giao (AND).
      const matchesCity = cities.length === 0
        ? true
        : cityMode === 'OR'
          ? cities.includes(customer.city)
          : !cities.includes(customer.city);
      if (!matchesCity) return false;

      if (numSpent !== null && !Number.isNaN(numSpent)) {
        const spent = Number(customer.totalSpent || 0);
        if (spentOp === 'gte' && !(spent >= numSpent)) return false;
        if (spentOp === 'gt' && !(spent > numSpent)) return false;
        if (spentOp === 'lte' && !(spent <= numSpent)) return false;
        if (spentOp === 'lt' && !(spent < numSpent)) return false;
        if (spentOp === 'eq' && !(spent === numSpent)) return false;
      }

      return normalize(
        [customer.phone, customer.name, customer.city, customer.address].join(' '),
      ).includes(keyword);
    });

    const sorted = [...list];
    if (sortBy === 'name_az') sorted.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    else if (sortBy === 'name_za') sorted.sort((a, b) => b.name.localeCompare(a.name, 'vi'));
    else if (sortBy === 'spent_desc') sorted.sort((a, b) => Number(b.totalSpent || 0) - Number(a.totalSpent || 0));
    else if (sortBy === 'spent_asc') sorted.sort((a, b) => Number(a.totalSpent || 0) - Number(b.totalSpent || 0));
    return sorted;
  }, [customers, search, cities, cityMode, spentOp, spentValue, sortBy]);
  const pager = usePagination(filtered, JSON.stringify([search, cities, cityMode, spentOp, spentValue, sortBy]));
  const demoActive = cityMode === 'OR' && cities.length === demoCities.length && demoCities.every((city) => cities.includes(city));
  const filterLabel = cities.length
    ? `${cityMode === 'OR' ? 'Phép hợp (OR)' : 'Phép phủ định (NOT)'} · ${cities.join(cityMode === 'OR' ? ' ∪ ' : ', ')}`
    : 'Mọi tỉnh/thành phố';

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (editing !== undefined) return;
      const target = event.target;
      const isEditing = target instanceof HTMLElement
        && target.matches('input, select, textarea, [contenteditable="true"], [role="combobox"], [role="listbox"], [role="option"]');
      if ((event.ctrlKey && event.key.toLowerCase() === 'k') || (!isEditing && event.key === '/')) {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, [editing]);

  function toggleCity(city: string) {
    setCities((previous) => previous.includes(city)
      ? previous.filter((item) => item !== city)
      : [...previous, city]);
  }

  // [REALTIME-SYNC]: Nhập Excel theo số điện thoại rồi tải lại danh sách từ DB.
  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || importing) return;

    setImporting(true);
    setError('');
    setNotice('');
    try {
      const rows = await parseCustomerExcelFile(file);
      const existing = new Set(customers.map((customer) => customer.phone));
      const overlaps = rows.some((row) => existing.has(row.phone.replace(/[\s.-]/g, '')));
      if (overlaps && !window.confirm('File có số điện thoại đã đăng ký. Cập nhật các hồ sơ trùng số điện thoại?')) return;
      const result = await api<{ message: string }>('customers/bulk', 'POST', { customers: rows });
      await onReload();
      setNotice(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không nhập được danh sách khách hàng');
    } finally {
      setImporting(false);
    }
  }

  return (
    <section className="panel admin-monochrome" aria-label="Quản lý khách thành viên">
      <Card className="admin-table-card tw:bg-white tw:border tw:border-neutral-200 tw:rounded-xl tw:overflow-hidden tw:gap-0 tw:py-0">
      <div className="tw:p-4 tw:border-b tw:border-solid tw:border-neutral-200">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
        <div className="search-field">
          <Icon name="search" />
          <Input className="tw:pl-10" ref={searchInput} aria-label="Tìm khách thành viên" placeholder="Tìm theo SĐT, tên, địa chỉ…"
            value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
          <Button type="button" onClick={downloadCustomerExcelTemplate} variant="outline">
            <Icon name="download" /> Tải mẫu Excel
          </Button>
          <Button type="button" variant="outline" disabled={importing} onClick={() => fileInput.current?.click()}>
            <Icon name="upload" /> {importing ? 'Đang nhập…' : 'Nhập Excel'}
          </Button>
          <input type="file" ref={fileInput} hidden accept=".xlsx" onChange={(event) => void importFile(event)} />
          <Button type="button" variant="outline" disabled={!filtered.length}
            onClick={() => exportCustomersToExcel(filtered, [filterLabel, search.trim()].filter(Boolean).join(' · '))}>
            <Icon name="download" /> Xuất Excel
          </Button>
          <Button type="button" className="tw:bg-neutral-950 tw:text-white tw:hover:bg-neutral-800 tw:rounded-md" disabled={importing} onClick={() => setEditing(null)}>
            <Icon name="plus" /> Thêm khách hàng
          </Button>
        </div>
      </div>

      <div className="tw:mt-4 tw:space-y-3" role="group" aria-label="Lọc theo tỉnh/thành phố">
        <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
          <strong>Tỉnh/Thành phố</strong>
          <Button type="button" size="sm"
            variant={demoActive ? "default" : "outline"} aria-pressed={demoActive} onClick={() => setCities(demoActive ? [] : demoCities)}>
            Khách hàng tại TP.HCM và Hà Nội
          </Button>
        </div>
        <div className="tw:flex tw:flex-wrap tw:gap-2">
          {cityOptions.map((city) => (
            <Button key={city} type="button" size="sm"
              variant={cities.includes(city) ? "default" : "outline"} aria-pressed={cities.includes(city)} onClick={() => toggleCity(city)}>{city}</Button>
          ))}
        </div>
        {cities.length > 0 && (
          <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-sm tw:text-neutral-600">
            <span>{filterLabel} · {filtered.length} khách</span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setCities([])}>Bỏ lọc tỉnh/TP</Button>
          </div>
        )}
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:rounded-md tw:border tw:border-border tw:bg-muted/30 tw:p-2.5 tw:text-xs">
          <strong>Lọc nâng cao:</strong>
          <select aria-label="Chế độ lọc tỉnh/TP" className="tw:h-8 tw:rounded tw:border tw:border-input tw:bg-background tw:px-2" value={cityMode} onChange={e => setCityMode(e.target.value as 'OR' | 'NOT')}>
            <option value="OR">Thuộc Tỉnh/TP (OR)</option>
            <option value="NOT">Loại trừ Tỉnh/TP (NOT)</option>
          </select>
          <select aria-label="Toán tử tổng chi tiêu" className="tw:h-8 tw:rounded tw:border tw:border-input tw:bg-background tw:px-2" value={spentOp} onChange={e => setSpentOp(e.target.value as typeof spentOp)}>
            <option value="gte">Chi tiêu ≥</option>
            <option value="gt">Chi tiêu &gt;</option>
            <option value="lte">Chi tiêu ≤</option>
            <option value="lt">Chi tiêu &lt;</option>
            <option value="eq">Chi tiêu =</option>
          </select>
          <Input type="number" min="0" step="50000" aria-label="Giá trị chi tiêu" placeholder="Số tiền (₫)…" className="tw:h-8 tw:w-36" value={spentValue} onChange={e => setSpentValue(e.target.value)} />
          <select aria-label="Sắp xếp khách hàng" className="tw:h-8 tw:rounded tw:border tw:border-input tw:bg-background tw:px-2" value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}>
            <option value="default">Mặc định</option>
            <option value="name_az">Tên A → Z</option>
            <option value="name_za">Tên Z → A</option>
            <option value="spent_desc">Chi tiêu cao → thấp</option>
            <option value="spent_asc">Chi tiêu thấp → cao</option>
          </select>
          {(spentValue || cityMode !== 'OR' || sortBy !== 'default') && (
            <Button type="button" variant="ghost" size="sm" onClick={() => { setSpentValue(''); setCityMode('OR'); setSortBy('default'); }}>Xóa lọc nâng cao</Button>
          )}
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="ms-notice" role="status">{notice}</p>}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Họ tên</th><th scope="col">Số điện thoại</th><th scope="col">Tỉnh/TP</th>
              <th scope="col">Địa chỉ</th><th scope="col">Tổng chi tiêu</th><th scope="col">Trạng thái</th>
              <th scope="col"><span className="sr-only">Thao tác</span></th>
            </tr>
          </thead>
          <tbody>
            {pager.rows.map((customer) => (
              <tr key={customer.id}>
                <td><strong>{customer.name}</strong></td><td>{customer.phone}</td>
                <td>{customer.city || '—'}</td><td>{customer.address || '—'}</td>
                <td className="number">{formatVnd(customer.totalSpent)}</td>
                <td><Badge variant="outline" className={customer.status === 'ACTIVE' ? "tw:bg-neutral-100" : undefined}>
                  {customer.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khóa'}
                </Badge></td>
                <td className="action-cell">
                  <Button type="button" size="sm" variant="outline" className="tw:whitespace-nowrap" disabled={importing} onClick={() => setEditing(customer)}>
                    <Icon name="edit" /> Chỉnh sửa
                  </Button>
                </td>
              </tr>
            ))}
            {!filtered.length && <tr><td colSpan={7} className="empty">Không tìm thấy khách hàng</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination pager={pager} />
      </Card>
      {editing !== undefined && (
        <CustomerEditor customer={editing} cityOptions={cityOptions} close={() => setEditing(undefined)} saved={onReload} />
      )}
    </section>
  );
}
