'use client';
/**
 * FILE: admin-app.tsx
 * VAI TRÒ: Khung ứng dụng chính của cổng Quản trị hệ thống (thanh điều hướng phân quyền theo vai trò, quản lý Tài khoản, Vai trò, Người sử dụng và nhúng các phân hệ Bảng lương, Khách thành viên, Báo cáo).
 * LUỒNG NGHIỆP VỤ: Quản trị hệ thống -> gọi `admin-api.ts`, điều phối `AdminRecords`, `PayrollManager`, `CustomersManager`, `AdminReports`, `RolePermissions`, `RoleTemplateManager` và `LookupPickerModal`.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  api,
  type CoreSection,
  type Entry,
  type Permission,
  type Section,
  type AdminUser,
  type CustomerAdminDto,
  type PayrollSheetDto,
} from './admin-api';
import { Pagination, usePagination } from './list-pagination';
import { Drawer, Icon } from './admin-ui';
import LookupPickerModal, {
  AutocompleteLookupField,
  normalizeVi,
  type LookupOption,
} from './lookup-picker-modal';
import RoleTemplateManager from './role-template-manager';
import RolePermissions, { permissionAreas, type RolePreset } from './role-permissions';
import PayrollManager from './payroll-manager';
import CustomersManager from './customers-manager';
import AdminRecords from './admin-records';
import AdminReports from './admin-reports';
import { Check, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import './admin-extra.css';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const shellContainer = 'tw:mx-auto tw:w-full tw:max-w-[1440px] tw:px-3 tw:sm:px-6';

const titles: Record<Section, string> = {
  accounts: 'Tài khoản',
  roles: 'Vai trò và quyền',
  employees: 'Người sử dụng',
  payrolls: 'Bảng lương',
  customers: 'Khách thành viên',
  reports: 'Báo cáo thống kê',
};

const states: Record<string, string> = {
  ACTIVE: 'Hoạt động',
  LOCKED: 'Đã khóa',
  INACTIVE: 'Ngừng hoạt động',
};

type Data = Record<CoreSection, Entry[]>;

/**
 * Component vỏ ứng dụng Quản trị (`AdminApp`).
 * Lọc danh sách tab điều hướng theo quyền của người dùng đang đăng nhập và hiển thị phân hệ tương ứng.
 */
export default function AdminApp({
  user,
  logout,
  logoutBusy,
}: {
  user: AdminUser;
  logout: () => Promise<void>;
  logoutBusy: boolean;
}) {
  // Bước 1: Kiểm tra toàn quyền (*) trong prop `user.permissions` và lọc ra các tab (`sections`) mà tài khoản được phép truy cập
  const fullAccess = user.permissions.includes('*');
  const sections = (Object.keys(titles) as Section[]).filter(
    (key) =>
      fullAccess ||
      (key === 'payrolls' && user.permissions.includes('payroll:manage')) ||
      (key === 'customers' && user.permissions.includes('customer:manage')) ||
      (key === 'reports' &&
        (user.permissions.includes('report:sales') ||
          user.permissions.includes('report:stock') ||
          user.permissions.includes('payroll:manage') ||
          user.permissions.includes('customer:manage'))),
  );
  // State lưu tab phân hệ đang mở (`section`) và bộ đếm số lượng bản ghi hiển thị trên badge thanh điều hướng (`counts`)
  const [section, setSection] = useState<Section>(sections[0]);
  const [counts, setCounts] = useState<Partial<Record<CoreSection, number>>>({});

  return (
    <div className="admin-shell tw:min-h-screen tw:max-w-none tw:bg-[#fafafa] tw:font-sans">
      <header className="tw:sticky tw:top-0 tw:z-20 tw:h-14 tw:border-0 tw:border-b tw:border-solid tw:border-neutral-200 tw:bg-white/90 tw:font-sans tw:text-neutral-950 tw:tabular-nums tw:backdrop-blur-md">
        <div className={`${shellContainer} tw:flex tw:h-14 tw:items-center`}>
          <div className="tw:flex tw:shrink-0 tw:items-center">
            <span className="tw:mr-2 tw:flex tw:h-[26px] tw:w-[26px] tw:shrink-0 tw:items-center tw:justify-center tw:rounded-[7px] tw:bg-neutral-950 tw:text-white tw:shadow-xs">
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                <path d="M7.1 1c.4 2.2 1.7 3.1 2.8 4.4.9 1 1.5 2 1.5 3.3a4.4 4.4 0 0 1-8.8 0c0-1.6.8-3 2.1-4.1-.1 1 .3 1.5.8 1.8 1.2-1.4 1.7-3.2 1.6-5.4Z" />
                <path fill="#a3a3a3" d="M7.4 7.5c.2 1.2 1.4 1.7 1.4 2.8a1.8 1.8 0 0 1-3.6 0c0-.9.8-1.4 1.3-2 .1.4.2.6.4.8.3-.5.5-1 .5-1.6Z" />
              </svg>
            </span>
            <span className="tw:text-[15px] tw:leading-none tw:font-semibold tw:tracking-[-0.03em] tw:whitespace-nowrap tw:text-neutral-950">
              bbqHouse
            </span>
            <span aria-hidden="true" className="tw:mx-1.5 tw:text-base tw:font-light tw:text-neutral-300 tw:select-none">
              /
            </span>
            <span className="tw:rounded-md tw:border tw:border-solid tw:border-neutral-200/80 tw:bg-neutral-100 tw:px-2 tw:py-0.5 tw:text-xs tw:font-medium tw:whitespace-nowrap tw:text-neutral-600">
              Hệ thống
            </span>
          </div>
          <span aria-hidden="true" className="tw:mx-3 tw:h-5 tw:w-px tw:shrink-0 tw:bg-neutral-200" />
          <nav
            className="tw:flex tw:h-full tw:min-w-0 tw:flex-1 tw:gap-5 tw:overflow-x-auto tw:[scrollbar-width:none]"
            aria-label="Quản trị"
          >
            {sections.map((key) => (
              <button
                key={key}
                type="button"
                aria-current={section === key ? 'page' : undefined}
                className="tw:inline-flex tw:shrink-0 tw:items-center tw:gap-2 tw:rounded-none tw:border-0 tw:border-b-2 tw:border-solid tw:border-transparent tw:bg-transparent tw:p-0 tw:text-sm tw:font-normal tw:whitespace-nowrap tw:text-neutral-500 tw:hover:text-neutral-950 tw:focus-visible:outline-offset-[-2px] tw:focus-visible:outline-ring tw:aria-[current=page]:border-neutral-950 tw:aria-[current=page]:font-medium tw:aria-[current=page]:text-neutral-950"
                onClick={() => setSection(key)}
              >
                <Icon name={key} />
                <span>{titles[key]}</span>
                {key !== 'payrolls' && key !== 'customers' && key !== 'reports' && (
                  <Badge variant="outline" className="tw:bg-card tw:tabular-nums">
                    {counts[key] ?? '…'}
                  </Badge>
                )}
              </button>
            ))}
          </nav>
          <div className="tw:ml-3 tw:flex tw:shrink-0 tw:items-center tw:gap-3">
            <div className="tw:hidden tw:max-w-36 tw:text-right tw:md:block">
              <strong className="tw:block tw:truncate tw:text-label-sm">{user.name}</strong>
              <span className="tw:block tw:truncate tw:text-xs tw:text-muted-foreground">
                {user.username}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={logoutBusy}
              onClick={() => void logout()}
              aria-label="Đăng xuất"
              title="Đăng xuất"
            >
              Đăng xuất
            </Button>
          </div>
        </div>
      </header>
      <main className={`${shellContainer} tw:min-w-0 tw:bg-[#fafafa] tw:py-6`}>
        <h1 className="sr-only">{titles[section]}</h1>
        {section === 'reports' ? (
          <AdminReports />
        ) : section === 'payrolls' ? (
          <AdminRecords<PayrollSheetDto> key="payrolls" path="payrolls">
            {(sheets, reload) => <PayrollManager sheets={sheets} onReload={reload} />}
          </AdminRecords>
        ) : section === 'customers' ? (
          <AdminRecords<CustomerAdminDto> key="customers" path="customers">
            {(customers, reload) => <CustomersManager customers={customers} onReload={reload} />}
          </AdminRecords>
        ) : (
          <CoreAdmin key={section} user={user} section={section} navigate={setSection} onCounts={setCounts} />
        )}
      </main>
    </div>
  );
}

// Hiển thị nhãn trạng thái hoạt động/khóa của tài khoản hoặc nhân viên
function Status({ value }: { value?: string }) {
  const isActive = value === 'ACTIVE';
  return (
    <Badge
      variant="outline"
      className={
        isActive
          ? 'tw:border-[#dddddd] tw:bg-white tw:text-[#171717]'
          : 'tw:border-[#ebebeb] tw:bg-[#f2f2f2] tw:text-[#6a6a6a]'
      }
    >
      {states[value || ''] || value || '—'}
    </Badge>
  );
}

/**
 * Phân hệ quản trị lõi (Tài khoản, Vai trò & quyền, Người sử dụng).
 * Hỗ trợ bố cục Main–Sub Form 2/3 – 1/3 cho Tài khoản/Nhân viên và giao diện Tabs + Drawer cho Vai trò.
 */
function CoreAdmin({
  user,
  section,
  navigate,
  onCounts,
}: {
  user: AdminUser;
  section: CoreSection;
  navigate: (key: CoreSection) => void;
  onCounts: (counts: Record<CoreSection, number>) => void;
}) {
  // State lưu toàn bộ danh sách 3 bảng lõi (`accounts`, `roles`, `employees`), chế độ tab Vai trò, danh mục quyền, trạng thái tải/lỗi và bộ lọc tìm kiếm
  const [data, setData] = useState<Data>({ accounts: [], roles: [], employees: [] });
  const [roleMode, setRoleMode] = useState<'roles' | 'templates'>('roles');
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');

  // Cho Main–Sub Form (Tài khoản & Người sử dụng): ID dòng đang chọn và cờ chế độ tạo mới
  const [selectedId, setSelectedId] = useState<string>('');
  const [isCreating, setIsCreating] = useState<boolean>(false);

  // Cho Drawer Vai trò (undefined = đóng, null = tạo mới, Entry = đang sửa) và ID bản ghi đang xóa (`deleting`)
  const [roleEditing, setRoleEditing] = useState<Entry | null | undefined>();
  const [deleting, setDeleting] = useState<string>();
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Tải đồng thời danh sách tài khoản, vai trò, nhân viên và danh mục quyền từ backend
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // [REALTIME-SYNC]: Gọi song song 4 endpoint bằng `api()` (từ `admin-api.ts`) để đồng bộ mới nhất từ DB
      const [accounts, roles, employees, definitions] = await Promise.all([
        api<Entry[]>('accounts'),
        api<Entry[]>('roles'),
        api<Entry[]>('employees'),
        api<Permission[]>('permissions'),
      ]);
      // Cập nhật dữ liệu bảng, danh mục quyền và báo số lượng từng bảng lên header qua prop `onCounts()`
      setData({ accounts, roles, employees });
      setPermissions(definitions);
      onCounts({
        accounts: accounts.length,
        roles: roles.length,
        employees: employees.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không kết nối được backend');
    } finally {
      setLoading(false);
    }
  }, [onCounts]);

  // Bước 1: Tự động tải dữ liệu lần đầu khi component mount
  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(initial);
  }, [load]);

  // Bước 2: Gắn phím tắt Ctrl+K hoặc '/' để đưa focus nhanh vào ô tìm kiếm (bỏ qua khi đang mở Drawer Vai trò hoặc đang gõ trong input)
  useEffect(() => {
    function handleShortcut(event: globalThis.KeyboardEvent) {
      if (roleEditing !== undefined) return;
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        target.matches(
          'input, select, textarea, [contenteditable="true"], [role="combobox"], [role="listbox"], [role="option"]',
        );
      if ((event.ctrlKey && event.key.toLowerCase() === 'k') || (!typing && event.key === '/')) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [roleEditing]);

  // Xóa bản ghi (tài khoản/vai trò/nhân viên) sau khi xác nhận, rồi đồng bộ lại danh sách mới nhất
  async function remove(row: Entry) {
    // Lấy tên hiển thị đại diện và hỏi xác nhận trước khi xóa
    const label = row.username || row.name || row.code || '';
    if (
      !window.confirm(
        `Xóa “${label}”?${section === 'accounts' ? ' Thông tin người sử dụng và giao dịch được giữ lại.' : ''}`,
      )
    ) {
      return;
    }
    setDeleting(row.id);
    setError('');
    try {
      // Gọi `api(`${section}/${row.id}`, 'DELETE')` (từ `admin-api.ts`) để xóa bản ghi trên server
      await api(`${section}/${row.id}`, 'DELETE');
      // [REALTIME-SYNC]: Tải lại dữ liệu từ DB sau khi xóa thành công
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa');
    } finally {
      setDeleting(undefined);
    }
  }

  // [REUSE-LIST-SEARCH]: Lọc nhanh danh sách `data[section]` trên RAM theo từ khóa `search` và trạng thái `filter`
  const rows = useMemo(() => {
    return data[section].filter((row) => {
      const text = [
        row.username,
        row.name,
        row.code,
        row.email,
        row.phone,
        row.role?.name,
        row.employee?.code,
        row.employee?.name,
        row.description,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('vi');
      return text.includes(search.trim().toLocaleLowerCase('vi')) && (!filter || row.status === filter);
    });
  }, [data, filter, search, section]);

  // Gọi hook `usePagination()` (từ `list-pagination.tsx`) để phân trang mảng `rows`; tự reset về trang 1 khi đổi tab/từ khóa/lọc
  const pager = usePagination(rows, JSON.stringify([section, search, filter]));

  // Xác định bản ghi đang hiển thị ở Sub-Form phải: ưu tiên `selectedId`, fallback sang dòng đầu của trang hiện tại
  const activeEntry = useMemo(() => {
    return (
      rows.find((item) => item.id === selectedId) ??
      pager.rows[0] ??
      rows[0] ??
      null
    );
  }, [pager.rows, rows, selectedId]);

  // Điều hướng chọn dòng trong bảng chính bằng phím mũi tên Lên/Xuống và Enter
  function handleMainTableKeyDown(event: ReactKeyboardEvent<HTMLTableElement>) {
    if (!pager.rows.length) return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') {
      return;
    }
    event.preventDefault();
    // Nhấn Enter: thoát chế độ tạo mới để xem chi tiết dòng `activeEntry` đang chọn
    if (event.key === 'Enter' && activeEntry) {
      setIsCreating(false);
      return;
    }
    // Tính chỉ số dòng kế tiếp trong trang `pager.rows`, chọn dòng đó và cuộn vào khung nhìn
    const idx = pager.rows.findIndex((item) => item.id === activeEntry?.id);
    const nextIdx =
      event.key === 'ArrowDown'
        ? Math.min(pager.rows.length - 1, idx + 1)
        : Math.max(0, idx - 1);
    const nextRow = pager.rows[nextIdx];
    if (nextRow) {
      setIsCreating(false);
      setSelectedId(nextRow.id);
      event.currentTarget.rows[nextIdx + 1]?.scrollIntoView({ block: 'nearest' });
    }
  }

  // Tóm tắt phạm vi nhóm quyền của một vai trò thành các chip gọn trên bảng
  function roleSummary(row: Entry) {
    // Rút danh sách mã quyền của vai trò; nếu có `*` thì hiện nhãn "Toàn hệ thống", ngược lại gom nhóm qua `permissionAreas()` (từ `role-permissions.tsx`)
    const codes = row.permissions?.map((p) => p.permission.code) || [];
    if (codes.includes('*')) return <Badge variant="outline">Toàn hệ thống</Badge>;
    const groups = permissionAreas(codes);
    return (
      <div className="permission-summary">
        {groups.slice(0, 3).map((group) => (
          <span className="group-chip" key={group}>
            {group}
          </span>
        ))}
        {groups.length > 3 && (
          <span className="group-chip" title={groups.slice(3).join(', ')}>
            +{groups.length - 3} nhóm
          </span>
        )}
        <small>{codes.length ? `${codes.length} quyền được cấp` : 'Chưa cấp quyền'}</small>
      </div>
    );
  }

  // Giao diện riêng cho tab Vai trò (giữ Tabs + RoleTemplateManager)
  if (section === 'roles') {
    const rolesList = (
      <section aria-label={titles.roles} className="panel admin-monochrome">
        <Card className="admin-table-card tw:gap-0 tw:overflow-hidden tw:rounded-xl tw:border tw:border-neutral-200 tw:bg-white tw:py-0">
          <div className="tw:border-0 tw:border-b tw:border-solid tw:border-neutral-200 tw:p-4">
            <p className="hint tw:mt-0">
              Tạo vai trò theo vị trí: Quản lý kho, Trưởng bếp, Nhân viên chế biến, Phục vụ, Thu ngân… Chọn mẫu sẽ điền sẵn quyền phù hợp; không cần tự tích từng ô.
            </p>
            <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-3">
              <div className="search-field">
                <Icon name="search" />
                <Input
                  ref={searchInputRef}
                  className="tw:pl-10"
                  aria-label="Tìm vai trò và quyền"
                  placeholder="Tìm vai trò…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Button
                type="button"
                className="tw:rounded-md tw:bg-[#171717] tw:text-white tw:hover:bg-neutral-800"
                disabled={loading || !!error || !!deleting}
                onClick={() => setRoleEditing(null)}
              >
                <Icon name="plus" /> Tạo vai trò từ mẫu
              </Button>
            </div>
            {error && (
              <div className="error" role="alert">
                {error}{' '}
                <button className="text-button" disabled={loading || !!deleting} onClick={() => void load()}>
                  Thử lại
                </button>
              </div>
            )}
          </div>
          {loading ? (
            <p role="status" className="empty">
              Đang tải dữ liệu…
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Vai trò</th>
                    <th scope="col">Phạm vi truy cập</th>
                    <th scope="col">Tài khoản</th>
                    <th scope="col" className="action-cell">
                      <span className="sr-only">Thao tác</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pager.rows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.name}</strong>
                        {row.description && <small className="row-description">{row.description}</small>}
                      </td>
                      <td>{roleSummary(row)}</td>
                      <td>
                        <span className="number">{row._count?.accounts || 0}</span>
                      </td>
                      <td className="action-cell">
                        <div className="actions">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="tw:whitespace-nowrap"
                            disabled={!!deleting}
                            onClick={() => setRoleEditing(row)}
                          >
                            <Icon name="edit" /> Chỉnh sửa
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            disabled={!!deleting}
                            onClick={() => void remove(row)}
                            aria-label={`Xóa ${row.name}`}
                            title="Xóa"
                          >
                            <Icon name="trash" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!rows.length && (
                    <tr>
                      <td className="empty" colSpan={4}>
                        <Icon name="roles" />
                        <strong>
                          {error
                            ? 'Không tải được danh sách'
                            : search
                              ? 'Không tìm thấy kết quả'
                              : 'Chưa có dữ liệu'}
                        </strong>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {!loading && <Pagination pager={pager} disabled={!!deleting} />}
        </Card>
      </section>
    );

    return (
      <>
        <Tabs
          value={roleMode}
          onValueChange={(value) => setRoleMode(value === 'templates' ? 'templates' : 'roles')}
          className="tw:gap-4"
        >
          <TabsList
            aria-label="Quản lý vai trò"
            variant="line"
            className="tw:border-0 tw:border-b tw:border-solid tw:border-neutral-200"
          >
            <TabsTrigger value="roles" disabled={loading || !!error}>
              Vai trò đang sử dụng
            </TabsTrigger>
            <TabsTrigger value="templates" disabled={loading || !!error}>
              Mẫu vai trò
            </TabsTrigger>
          </TabsList>
          <TabsContent value="roles">{rolesList}</TabsContent>
          <TabsContent value="templates">
            <RoleTemplateManager permissions={permissions} />
          </TabsContent>
        </Tabs>

        {roleEditing !== undefined && (
          <RoleEditorDrawer
            key={`roles:${roleEditing?.id || 'new'}`}
            entry={roleEditing}
            permissions={permissions}
            close={() => setRoleEditing(undefined)}
            saved={load}
          />
        )}
      </>
    );
  }

  // Bố cục Main–Sub Form chuẩn 2/3 (Trái) – 1/3 (Phải) cho Tài khoản & Người sử dụng (Nhân viên)
  return (
    <section aria-label={titles[section]} className="panel admin-monochrome tw:space-y-4">
      <Card className="tw:gap-0 tw:overflow-hidden tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:p-4">
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-3">
          <div className="search-field">
            <Icon name="search" />
            <Input
              ref={searchInputRef}
              className="tw:pl-10"
              aria-label={`Tìm ${titles[section].toLocaleLowerCase('vi')}`}
              placeholder={
                section === 'accounts'
                  ? 'Tìm tên đăng nhập, người sử dụng, vai trò…'
                  : 'Tìm mã nhân viên, họ tên, email, điện thoại…'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <Select value={filter || 'all'} onValueChange={(value) => setFilter(value === 'all' ? '' : value)}>
            <SelectTrigger
              aria-label="Lọc trạng thái"
              className="tw:h-9 tw:min-w-[165px] tw:rounded-lg tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:font-medium tw:text-[#171717]"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="all">Mọi trạng thái</SelectItem>
              <SelectItem value="ACTIVE">Hoạt động</SelectItem>
              <SelectItem value={section === 'accounts' ? 'LOCKED' : 'INACTIVE'}>
                {section === 'accounts' ? 'Đã khóa' : 'Ngừng hoạt động'}
              </SelectItem>
            </SelectContent>
          </Select>

          <Button
            type="button"
            className="tw:ml-auto tw:rounded-md tw:bg-[#171717] tw:text-white tw:hover:bg-neutral-800"
            disabled={loading || !!error || !!deleting || (section === 'accounts' && !data.roles.length)}
            onClick={() => setIsCreating(true)}
          >
            <Icon name="plus" />
            {section === 'accounts' ? 'Thêm tài khoản' : 'Thêm người sử dụng'}
          </Button>
        </div>

        {section === 'accounts' && !data.roles.length && !loading && !error && (
          <p className="hint tw:mt-3 tw:mb-0">
            Cần tạo vai trò trước khi cấp tài khoản.{' '}
            <button className="text-button" onClick={() => navigate('roles')}>
              Tạo vai trò
            </button>
          </p>
        )}
        {error && (
          <div className="error tw:mt-3" role="alert">
            {error}{' '}
            <button className="text-button" disabled={loading || !!deleting} onClick={() => void load()}>
              Thử lại
            </button>
          </div>
        )}
      </Card>

      <div className="tw:grid tw:grid-cols-1 tw:items-start tw:gap-5 tw:xl:grid-cols-[minmax(0,2fr)_minmax(360px,1fr)]">
        {/* MAIN FORM (TRÁI — 2/3) */}
        <Card className="admin-table-card tw:min-w-0 tw:gap-0 tw:overflow-hidden tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:py-0">
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:border-0 tw:border-b tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:px-4 tw:py-3">
            <div>
              <h2 className="tw:text-sm tw:font-semibold tw:text-[#171717]">
                Danh sách {titles[section].toLocaleLowerCase('vi')} ({rows.length})
              </h2>
              <span className="tw:text-xs tw:text-[#6a6a6a]">
                Click bất kỳ dòng nào để xem chi tiết &amp; cập nhật ở khung bên phải
              </span>
            </div>
            <span className="tw:rounded-md tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:px-2 tw:py-1 tw:font-mono tw:text-[11px] tw:text-[#6a6a6a]">
              ↑ / ↓ · Enter
            </span>
          </div>

          {loading ? (
            <p role="status" className="empty">
              Đang tải dữ liệu…
            </p>
          ) : (
            <div className="tw:overflow-x-auto">
              <table
                tabIndex={0}
                onKeyDown={handleMainTableKeyDown}
                aria-label={`Bảng ${titles[section].toLocaleLowerCase('vi')}`}
                className="tw:w-full tw:border-collapse tw:text-left tw:text-sm"
              >
                <thead>
                  <tr className="tw:border-0 tw:border-b tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa]">
                    {(section === 'accounts'
                      ? ['Tên đăng nhập', 'Người sử dụng', 'Vai trò', 'Trạng thái']
                      : ['Người sử dụng', 'Liên hệ', 'Tài khoản gắn kết', 'Trạng thái']
                    ).map((col) => (
                      <th
                        scope="col"
                        key={col}
                        className="tw:min-w-0 tw:px-4 tw:py-3 tw:text-xs tw:font-semibold tw:text-[#6a6a6a]"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pager.rows.map((row) => {
                    const selected = !isCreating && row.id === activeEntry?.id;
                    return (
                      <tr
                        key={row.id}
                        aria-selected={selected}
                        onClick={() => {
                          setIsCreating(false);
                          setSelectedId(row.id);
                        }}
                        className={`tw:cursor-pointer tw:border-0 tw:border-b tw:border-solid tw:border-[#f2f2f2] tw:transition-colors ${
                          selected ? 'tw:bg-[#f5f5f5]' : 'tw:bg-white tw:hover:bg-[#fafafa]'
                        }`}
                      >
                        {section === 'accounts' ? (
                          <>
                            <td
                              className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5"
                              style={selected ? { boxShadow: 'inset 3px 0 0 #171717' } : undefined}
                            >
                              <div className="tw:flex tw:items-center tw:gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className="tw:flex tw:size-8 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:text-xs tw:font-semibold tw:text-[#171717]"
                                >
                                  {(row.username || '?').slice(0, 1).toUpperCase()}
                                </span>
                                <div className="tw:min-w-0">
                                  <strong className="tw:block tw:truncate tw:font-semibold tw:text-[#171717]">
                                    {row.username}
                                  </strong>
                                  {row.id === user.id && (
                                    <span className="tw:block tw:text-[11px] tw:font-medium tw:text-[#6a6a6a]">
                                      Tài khoản của bạn
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5">
                              {row.employee ? (
                                <div>
                                  <span className="tw:block tw:font-medium tw:text-[#171717]">
                                    {row.employee.name}
                                  </span>
                                  <span className="tw:block tw:font-mono tw:text-xs tw:text-[#6a6a6a]">
                                    {row.employee.code}
                                  </span>
                                </div>
                              ) : (
                                <span className="tw:text-xs tw:text-[#8f8f8f]">Chưa liên kết</span>
                              )}
                            </td>
                            <td className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5 tw:font-medium tw:text-[#3f3f3f]">
                              {row.role?.name || '—'}
                            </td>
                            <td className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5">
                              <Status value={row.status} />
                            </td>
                          </>
                        ) : (
                          <>
                            <td
                              className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5"
                              style={selected ? { boxShadow: 'inset 3px 0 0 #171717' } : undefined}
                            >
                              <div className="tw:flex tw:items-center tw:gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className="tw:flex tw:size-8 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:text-xs tw:font-semibold tw:text-[#171717]"
                                >
                                  {(row.name || '?').slice(0, 1).toUpperCase()}
                                </span>
                                <div className="tw:min-w-0">
                                  <strong className="tw:block tw:truncate tw:font-semibold tw:text-[#171717]">
                                    {row.name}
                                  </strong>
                                  <span className="tw:block tw:font-mono tw:text-xs tw:text-[#6a6a6a]">
                                    {row.code}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5">
                              <span className="tw:block tw:text-sm tw:text-[#3f3f3f]">
                                {row.email || <span className="tw:text-xs tw:text-[#8f8f8f]">Chưa có email</span>}
                              </span>
                              {row.phone && (
                                <span className="tw:mt-0.5 tw:block tw:font-mono tw:text-xs tw:text-[#6a6a6a]">
                                  {row.phone}
                                </span>
                              )}
                            </td>
                            <td className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5">
                              {data.accounts.find((a) => a.id === row.accountId)?.username ? (
                                <span className="tw:rounded tw:bg-[#f2f2f2] tw:px-2 tw:py-0.5 tw:font-mono tw:text-xs tw:font-medium tw:text-[#171717]">
                                  {data.accounts.find((a) => a.id === row.accountId)?.username}
                                </span>
                              ) : (
                                <span className="tw:text-xs tw:text-[#8f8f8f]">Chưa có tài khoản</span>
                              )}
                            </td>
                            <td className="tw:min-w-0 tw:bg-transparent tw:px-4 tw:py-3.5">
                              <Status value={row.status} />
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}

                  {!rows.length && (
                    <tr>
                      <td className="empty" colSpan={4}>
                        <Icon name={section} />
                        <strong>
                          {error
                            ? 'Không tải được danh sách'
                            : search || filter
                              ? 'Không tìm thấy kết quả'
                              : 'Chưa có dữ liệu'}
                        </strong>
                        {search || filter ? (
                          <button
                            className="text-button"
                            onClick={() => {
                              setSearch('');
                              setFilter('');
                            }}
                          >
                            Bỏ tìm kiếm và bộ lọc
                          </button>
                        ) : (
                          <span>
                            {section === 'accounts'
                              ? 'Thêm tài khoản để cấp quyền truy cập hệ thống.'
                              : 'Thêm hồ sơ để liên kết tài khoản và giao việc.'}
                          </span>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {!loading && (
            <div className="tw:px-4">
              <Pagination pager={pager} disabled={!!deleting} />
            </div>
          )}
        </Card>

        {/* SUB-FORM (PHẢI — 1/3) */}
        <CoreSubform
          key={`${section}:${isCreating ? 'create' : activeEntry?.id || 'empty'}`}
          section={section}
          entry={isCreating ? null : activeEntry}
          isCreating={isCreating}
          currentUser={user}
          data={data}
          deleting={!!deleting}
          onStartCreate={() => setIsCreating(true)}
          onCancelCreate={() => setIsCreating(false)}
          onRemove={remove}
          saved={async (savedEntry) => {
            await load();
            if (savedEntry?.id) {
              setSelectedId(savedEntry.id);
            }
            setIsCreating(false);
          }}
        />
      </div>
    </section>
  );
}

/**
 * Sub-Form bên phải (1/3 màn hình) để tạo mới hoặc cập nhật chi tiết Tài khoản / Người sử dụng.
 * Hỗ trợ gõ tìm nhanh (autocomplete) hoặc mở modal tra cứu (`LookupPickerModal`) cho Vai trò và Nhân viên.
 */
function CoreSubform({
  section,
  entry,
  isCreating,
  currentUser,
  data,
  deleting,
  onStartCreate,
  onCancelCreate,
  onRemove,
  saved,
}: {
  section: 'accounts' | 'employees';
  entry: Entry | null;
  isCreating: boolean;
  currentUser: AdminUser;
  data: Data;
  deleting: boolean;
  onStartCreate: () => void;
  onCancelCreate: () => void;
  onRemove: (row: Entry) => Promise<void>;
  saved: (savedEntry?: Entry) => Promise<void>;
}) {
  // Lọc danh sách nhân viên đủ điều kiện liên kết tài khoản: chưa gắn tài khoản nào hoặc đang gắn đúng tài khoản `entry.id`
  const eligibleEmployees = useMemo(
    () => data.employees.filter((e) => !e.accountId || e.accountId === entry?.id),
    [data.employees, entry?.id],
  );

  // Khởi tạo giá trị hiển thị ban đầu cho ô Vai trò và Nhân viên từ bản ghi `entry` đang sửa
  const initialRoleName =
    data.roles.find((r) => r.id === entry?.roleId)?.name ?? entry?.role?.name ?? '';
  const initialEmpObj =
    eligibleEmployees.find((e) => e.id === entry?.employee?.id) ??
    (entry?.employee?.id ? data.employees.find((e) => e.id === entry.employee?.id) : null) ??
    null;

  // Nhóm state các trường form Tài khoản (`username`, `password`, `roleId/roleInput`, `employeeId/employeeInput`, `status`)
  const [username, setUsername] = useState(entry?.username ?? '');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState(entry?.roleId ?? '');
  const [roleInput, setRoleInput] = useState(initialRoleName);
  const [employeeId, setEmployeeId] = useState(entry?.employee?.id ?? '');
  const [employeeInput, setEmployeeInput] = useState(
    initialEmpObj
      ? initialEmpObj.code
        ? `${initialEmpObj.code} · ${initialEmpObj.name || ''}`
        : initialEmpObj.name || ''
      : '',
  );
  const [status, setStatus] = useState(entry?.status ?? 'ACTIVE');

  // Nhóm state các trường form Người sử dụng/Nhân viên (`code`, `name`, `email`, `phone`)
  const [code, setCode] = useState(entry?.code ?? '');
  const [name, setName] = useState(entry?.name ?? '');
  const [email, setEmail] = useState(entry?.email ?? '');
  const [phone, setPhone] = useState(entry?.phone ?? '');

  // State mở modal tra cứu (`pickerMode`: 'role' | 'employee' | null), đang lưu (`busy`), lỗi (`error`), thông báo (`notice`)
  const [pickerMode, setPickerMode] = useState<'role' | 'employee' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Xử lý gõ tìm nhanh tên vai trò trên ô input và tự khớp roleId nếu tìm thấy duy nhất
  function handleRoleTyping(value: string) {
    setRoleInput(value);
    // Dùng `normalizeVi()` (từ `lookup-picker-modal.tsx`) chuẩn hóa không dấu; nếu rỗng thì xóa `roleId`
    const q = normalizeVi(value);
    if (!q) {
      setRoleId('');
      return;
    }
    // Ưu tiên 1: Khớp chính xác tên vai trò -> gán ngay `roleId`
    const exact = data.roles.find((r) => normalizeVi(r.name || '') === q);
    if (exact) {
      setRoleId(exact.id);
      return;
    }
    // Ưu tiên 2: Nếu chỉ còn đúng 1 vai trò khớp tất cả các từ khóa thì tự động gán `roleId`, ngược lại để trống bắt chọn rõ
    const tokens = q.split(/\s+/).filter(Boolean);
    const partial = data.roles.filter((r) => {
      const hay = normalizeVi(`${r.name || ''} ${r.description || ''}`);
      return tokens.every((t) => hay.includes(t));
    });
    setRoleId(partial.length === 1 ? partial[0].id : '');
  }

  // Định dạng nhãn hiển thị nhân viên dạng "Mã NV · Họ tên"
  function formatEmployeeLabel(emp: Entry): string {
    return emp.code ? `${emp.code} · ${emp.name || ''}` : emp.name || '';
  }

  // Xử lý gõ tìm nhanh nhân viên (theo mã, SĐT, tên) và tự khớp employeeId nếu tìm thấy duy nhất
  function handleEmployeeTyping(value: string) {
    setEmployeeInput(value);
    // Chuẩn hóa không dấu qua `normalizeVi()` (từ `lookup-picker-modal.tsx`)
    const q = normalizeVi(value);
    if (!q) {
      setEmployeeId('');
      return;
    }
    // Ưu tiên 1: Khớp chính xác mã NV, SĐT, họ tên hoặc chuỗi "Mã · Tên" trong `eligibleEmployees`
    const exact = eligibleEmployees.find(
      (e) =>
        normalizeVi(e.code || '') === q ||
        normalizeVi(e.phone || '') === q ||
        normalizeVi(e.name || '') === q ||
        normalizeVi(formatEmployeeLabel(e)) === q,
    );
    if (exact) {
      setEmployeeId(exact.id);
      return;
    }
    // Ưu tiên 2: Khớp theo từng từ khóa -> chỉ tự gán `employeeId` khi còn đúng 1 hồ sơ khớp duy nhất
    const tokens = q.split(/\s+/).filter(Boolean);
    const partial = eligibleEmployees.filter((e) => {
      const hay = normalizeVi(
        [e.code, e.name, e.phone, e.email].filter(Boolean).join(' '),
      );
      return tokens.every((t) => hay.includes(t));
    });
    setEmployeeId(partial.length === 1 ? partial[0].id : '');
  }

  // Chuyển danh sách `data.roles` sang chuẩn `LookupOption[]` (từ `lookup-picker-modal.tsx`) kèm tóm tắt nhóm quyền từ `permissionAreas()` (`role-permissions.tsx`)
  const roleLookupOptions = useMemo<LookupOption[]>(() => {
    return data.roles.map((r) => {
      const codes = r.permissions?.map((p) => p.permission.code) || [];
      const scopeText = codes.includes('*')
        ? 'Toàn quyền hệ thống'
        : permissionAreas(codes).join(' · ') || 'Chưa cấp quyền';
      return {
        id: r.id,
        title: r.name || 'Vai trò',
        subtitle: r.description ? `${r.description} · ${scopeText}` : scopeText,
        badge: codes.includes('*') ? 'Toàn quyền' : `${codes.length} quyền`,
      };
    });
  }, [data.roles]);

  // Chuyển danh sách nhân viên chưa gắn tài khoản (`eligibleEmployees`) sang chuẩn `LookupOption[]` cho ô tra cứu
  const employeeLookupOptions = useMemo<LookupOption[]>(() => {
    return eligibleEmployees.map((e) => ({
      id: e.id,
      code: e.code || undefined,
      title: e.name || 'Nhân viên',
      subtitle: [e.phone, e.email].filter(Boolean).join(' · ') || 'Chưa cập nhật SĐT / Email',
      badge: e.status === 'ACTIVE' ? 'Hoạt động' : 'Ngừng HĐ',
    }));
  }, [eligibleEmployees]);

  // Gửi dữ liệu tạo mới (POST) hoặc cập nhật (PUT) tài khoản/nhân viên lên backend
  async function submit(event: FormEvent) {
    event.preventDefault();
    // Bước 1: Kiểm tra tính hợp lệ của vai trò và nhân viên liên kết khi ở tab Tài khoản
    if (section === 'accounts') {
      if (!roleId) {
        setError('Vai trò chưa khớp trong hệ thống. Vui lòng gõ đúng tên vai trò hoặc bấm nút "..." để chọn.');
        return;
      }
      if (employeeInput.trim() && !employeeId) {
        setError('Nhân viên nhập tay chưa khớp hồ sơ nào. Vui lòng xóa trống, chọn gợi ý hoặc bấm nút "..." để tra cứu.');
        return;
      }
    }
    setBusy(true);
    setError('');
    setNotice('');
    // Bước 2: Đóng gói payload theo loại đối tượng đang chỉnh sửa
    const payload =
      section === 'accounts'
        ? {
            username: username.trim(),
            password,
            roleId,
            employeeId: employeeId || null,
            status,
          }
        : {
            code: code.trim(),
            name: name.trim(),
            email: email.trim(),
            phone: phone.trim(),
            status,
          };

    try {
      // Bước 3: Gọi `api()` (từ `admin-api.ts`) gửi PUT (sửa) hoặc POST (tạo mới), xóa mật khẩu trên ô nhập và đồng bộ lại bảng
      const res = await api<Entry>(
        entry ? `${section}/${entry.id}` : section,
        entry ? 'PUT' : 'POST',
        payload,
      );
      setPassword('');
      // [REALTIME-SYNC]: Gọi prop `saved(res)` để tải lại danh sách mới từ DB và chọn bản ghi vừa lưu
      await saved(res);
      setNotice(
        entry
          ? `Đã lưu cập nhật ${titles[section].toLocaleLowerCase('vi')}.`
          : `Đã thêm ${titles[section].toLocaleLowerCase('vi')} mới.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được dữ liệu');
    } finally {
      setBusy(false);
    }
  }

  if (!isCreating && !entry) {
    return (
      <Card className="tw:min-w-0 tw:gap-3 tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:p-6 tw:text-center tw:xl:sticky tw:xl:top-20">
        <div className="tw:mx-auto tw:flex tw:size-10 tw:items-center tw:justify-center tw:rounded-full tw:bg-[#f2f2f2] tw:text-[#4d4d4d]">
          <Icon name={section} />
        </div>
        <div>
          <strong className="tw:block tw:text-sm tw:font-semibold tw:text-[#171717]">
            Chưa chọn {titles[section].toLocaleLowerCase('vi')}
          </strong>
          <span className="tw:mt-1 tw:block tw:text-xs tw:text-[#6a6a6a]">
            Click vào một dòng ở bảng bên trái để xem chi tiết hoặc bấm nút bên dưới để tạo mới.
          </span>
        </div>
        <Button
          type="button"
          className="tw:mx-auto tw:mt-1 tw:rounded-lg tw:bg-[#171717] tw:text-white tw:hover:bg-neutral-800"
          onClick={onStartCreate}
        >
          <Icon name="plus" /> Thêm {titles[section].toLocaleLowerCase('vi')}
        </Button>
      </Card>
    );
  }

  const linkedAccountForEmployee =
    section === 'employees' && entry
      ? data.accounts.find((a) => a.id === entry.accountId)
      : undefined;

  return (
    <>
      <Card className="tw:min-w-0 tw:gap-0 tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:py-0 tw:xl:sticky tw:xl:top-20">
        {/* Header Sub-Form */}
        <div className="tw:flex tw:items-start tw:justify-between tw:gap-3 tw:rounded-t-xl tw:border-0 tw:border-b tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:px-5 tw:py-4">
          <div className="tw:min-w-0">
            <span className="tw:block tw:font-mono tw:text-[11px] tw:font-medium tw:tracking-wider tw:text-[#8f8f8f] tw:uppercase">
              {isCreating ? 'TẠO MỚI HỒ SƠ' : 'CHI TIẾT & CẬP NHẬT (SUB-FORM)'}
            </span>
            <h3 className="tw:mt-0.5 tw:truncate tw:text-base tw:font-semibold tw:tracking-[-0.02em] tw:text-[#171717]">
              {isCreating
                ? `Thêm ${titles[section].toLocaleLowerCase('vi')}`
                : section === 'accounts'
                  ? entry?.username
                  : entry?.name}
            </h3>
          </div>
          {entry ? (
            <Status value={entry.status} />
          ) : (
            <Badge variant="outline" className="tw:border-[#dddddd] tw:bg-white tw:text-[#4d4d4d]">
              Tạo mới
            </Badge>
          )}
        </div>

        <div className="tw:p-5">
          {section === 'employees' && entry && (
            <div className="tw:mb-4 tw:flex tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:px-3.5 tw:py-2.5">
              <div>
                <span className="tw:block tw:text-[11px] tw:font-medium tw:text-[#6a6a6a]">
                  Tài khoản hệ thống liên kết
                </span>
                <strong className="tw:mt-0.5 tw:block tw:font-mono tw:text-xs tw:font-semibold tw:text-[#171717]">
                  {linkedAccountForEmployee
                    ? `${linkedAccountForEmployee.username} (${linkedAccountForEmployee.role?.name || 'Chưa gán vai trò'})`
                    : 'Chưa cấp tài khoản đăng nhập'}
                </strong>
              </div>
              <span className="tw:rounded tw:bg-white tw:px-2 tw:py-0.5 tw:font-mono tw:text-xs tw:text-[#4d4d4d] tw:border tw:border-solid tw:border-[#ebebeb]">
                {entry.code}
              </span>
            </div>
          )}

          <form onSubmit={submit} className="tw:space-y-3.5">
            <fieldset disabled={busy || deleting} className="tw:space-y-3.5">
              {section === 'accounts' ? (
                <>
                  <div className="tw:flex tw:flex-col tw:gap-1.5">
                    <label htmlFor="sub-acc-username" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                      Tên đăng nhập <span className="tw:text-[#c13515]">*</span>
                    </label>
                    <Input
                      id="sub-acc-username"
                      required
                      maxLength={100}
                      placeholder="Nhập tên đăng nhập…"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="tw:h-9 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:text-[#171717]"
                    />
                  </div>

                  <div className="tw:flex tw:flex-col tw:gap-1.5">
                    <label htmlFor="sub-acc-password" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                      {entry ? 'Mật khẩu mới (để trống nếu giữ nguyên)' : 'Mật khẩu *'}
                    </label>
                    <Input
                      id="sub-acc-password"
                      type="password"
                      autoComplete="new-password"
                      required={!entry}
                      minLength={8}
                      maxLength={128}
                      placeholder="Tối thiểu 8 ký tự…"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="tw:h-9 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:text-[#171717]"
                    />
                  </div>

                  <AutocompleteLookupField
                    id="sub-acc-role-input"
                    label="Vai trò hệ thống"
                    required
                    placeholder="Gõ tên vai trò (VD: Thu ngân) hoặc bấm ..."
                    options={roleLookupOptions}
                    selectedId={roleId}
                    inputValue={roleInput}
                    onInputChange={handleRoleTyping}
                    onSelectOption={(chosen) => {
                      setRoleId(chosen ? chosen.id : '');
                      setRoleInput(chosen ? chosen.title : '');
                    }}
                    onOpenModal={() => setPickerMode('role')}
                    modalAriaLabel="Mở bảng tra cứu & chọn Vai trò (...)"
                  />

                  <AutocompleteLookupField
                    id="sub-acc-emp-input"
                    label="Người sử dụng (Nhân viên liên kết)"
                    placeholder="Gõ mã NV, tên, SĐT hoặc bấm ... (tùy chọn)"
                    options={employeeLookupOptions}
                    selectedId={employeeId}
                    inputValue={employeeInput}
                    onInputChange={handleEmployeeTyping}
                    onSelectOption={(chosen) => {
                      setEmployeeId(chosen ? chosen.id : '');
                      setEmployeeInput(
                        chosen
                          ? chosen.code
                            ? `${chosen.code} · ${chosen.title}`
                            : chosen.title
                          : '',
                      );
                    }}
                    onOpenModal={() => setPickerMode('employee')}
                    modalAriaLabel="Mở bảng tra cứu & chọn Nhân viên (...)"
                  />
                </>
              ) : (
                <>
                  <div className="tw:grid tw:grid-cols-1 tw:gap-3 tw:sm:grid-cols-2">
                    <div className="tw:flex tw:flex-col tw:gap-1.5">
                      <label htmlFor="sub-emp-code" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                        Mã nhân viên <span className="tw:text-[#c13515]">*</span>
                      </label>
                      <Input
                        id="sub-emp-code"
                        required
                        maxLength={50}
                        placeholder="VD: NV001"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        className="tw:h-9 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:font-mono tw:text-sm tw:text-[#171717]"
                      />
                    </div>

                    <div className="tw:flex tw:flex-col tw:gap-1.5">
                      <label htmlFor="sub-emp-phone" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                        Số điện thoại
                      </label>
                      <Input
                        id="sub-emp-phone"
                        type="tel"
                        maxLength={20}
                        placeholder="VD: 0901234567"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="tw:h-9 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:text-[#171717]"
                      />
                    </div>
                  </div>

                  <div className="tw:flex tw:flex-col tw:gap-1.5">
                    <label htmlFor="sub-emp-name" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                      Họ và tên <span className="tw:text-[#c13515]">*</span>
                    </label>
                    <Input
                      id="sub-emp-name"
                      required
                      maxLength={100}
                      placeholder="Nhập họ tên nhân viên…"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="tw:h-9 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:text-[#171717]"
                    />
                  </div>

                  <div className="tw:flex tw:flex-col tw:gap-1.5">
                    <label htmlFor="sub-emp-email" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                      Email công việc
                    </label>
                    <Input
                      id="sub-emp-email"
                      type="email"
                      maxLength={120}
                      placeholder="ten.nv@bbqhouse.vn"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="tw:h-9 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:text-[#171717]"
                    />
                  </div>
                </>
              )}

              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <label htmlFor="sub-core-status" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                  Trạng thái hoạt động
                </label>
                <Select value={status} onValueChange={setStatus} disabled={busy}>
                  <SelectTrigger
                    id="sub-core-status"
                    aria-label="Trạng thái"
                    className="tw:h-9 tw:w-full tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:font-medium tw:text-[#171717]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectItem value="ACTIVE">Hoạt động</SelectItem>
                    <SelectItem value={section === 'accounts' ? 'LOCKED' : 'INACTIVE'}>
                      {section === 'accounts' ? 'Đã khóa' : 'Ngừng hoạt động'}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {error && (
                <p
                  role="alert"
                  className="tw:rounded-md tw:border tw:border-solid tw:border-[#f0dcd4] tw:bg-[#fff3f0] tw:px-3 tw:py-2 tw:text-xs tw:font-medium tw:text-[#c13515]"
                >
                  {error}
                </p>
              )}
              {notice && (
                <p
                  role="status"
                  className="tw:rounded-md tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:px-3 tw:py-2 tw:text-xs tw:font-medium tw:text-[#171717]"
                >
                  ✓ {notice}
                </p>
              )}

              <Separator className="tw:my-4 tw:bg-[#ebebeb]" />

              {isCreating ? (
                <div className="tw:grid tw:grid-cols-2 tw:gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onCancelCreate}
                    className="tw:h-9 tw:w-full tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:font-medium tw:text-[#171717] tw:hover:bg-[#f5f5f5]"
                  >
                    Hủy tạo mới
                  </Button>
                  <Button
                    type="submit"
                    className="tw:h-9 tw:w-full tw:rounded-md tw:bg-[#171717] tw:px-3 tw:text-sm tw:font-medium tw:text-white tw:hover:bg-neutral-800"
                  >
                    <Plus className="tw:size-4" />
                    <span>
                      {busy
                        ? 'Đang lưu…'
                        : section === 'accounts'
                          ? 'Tạo tài khoản'
                          : 'Thêm nhân viên'}
                    </span>
                  </Button>
                </div>
              ) : (
                <div className="tw:grid tw:grid-cols-3 tw:gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onStartCreate}
                    className="tw:h-9 tw:w-full tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-2.5 tw:text-sm tw:font-medium tw:text-[#171717] tw:hover:bg-[#f5f5f5]"
                  >
                    <Plus className="tw:size-4" />
                    <span>Tạo mới</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!entry || (section === 'accounts' && entry.id === currentUser.id)}
                    title={
                      section === 'accounts' && entry?.id === currentUser.id
                        ? 'Không thể xóa tài khoản đang đăng nhập'
                        : 'Xóa hồ sơ này'
                    }
                    onClick={() => entry && void onRemove(entry)}
                    className="tw:h-9 tw:w-full tw:rounded-md tw:border-[#f0dcd4] tw:bg-white tw:px-2.5 tw:text-sm tw:font-medium tw:text-[#c13515] tw:hover:bg-[#fff3f0]"
                  >
                    <Trash2 className="tw:size-4" />
                    <span>Xóa</span>
                  </Button>
                  <Button
                    type="submit"
                    className="tw:h-9 tw:w-full tw:rounded-md tw:bg-[#171717] tw:px-2.5 tw:text-sm tw:font-medium tw:text-white tw:hover:bg-neutral-800"
                  >
                    <Check className="tw:size-4" />
                    <span>{busy ? 'Đang lưu…' : 'Lưu lại'}</span>
                  </Button>
                </div>
              )}
            </fieldset>
          </form>
        </div>
      </Card>

      {pickerMode === 'role' && (
        <LookupPickerModal
          title="Chọn Vai trò hệ thống"
          eyebrow="PHÂN QUYỀN TÀI KHOẢN · LIKE '%KEYWORD%'"
          placeholder="Gõ tên vai trò hoặc nhóm quyền (không dấu)…"
          options={roleLookupOptions}
          selectedId={roleId}
          onChoose={(chosen) => {
            if (chosen) {
              setRoleId(chosen.id);
              setRoleInput(chosen.title);
            }
            setPickerMode(null);
          }}
          onClose={() => setPickerMode(null)}
        />
      )}

      {pickerMode === 'employee' && (
        <LookupPickerModal
          title="Chọn Người sử dụng (Nhân viên)"
          eyebrow="LIÊN KẾT HỒ SƠ NHÂN SỰ · AUTO-FILL"
          placeholder="Gõ mã NV, họ tên hoặc SĐT (có dấu hoặc không dấu)…"
          options={employeeLookupOptions}
          selectedId={employeeId}
          allowClear
          clearLabel="Bỏ liên kết nhân viên (Tài khoản độc lập)"
          onChoose={(chosen) => {
            setEmployeeId(chosen ? chosen.id : '');
            setEmployeeInput(
              chosen ? (chosen.code ? `${chosen.code} · ${chosen.title}` : chosen.title) : '',
            );
            setPickerMode(null);
          }}
          onClose={() => setPickerMode(null)}
        />
      )}
    </>
  );
}

/**
 * Ngăn kéo (Drawer) thêm mới hoặc chỉnh sửa Vai trò và bộ quyền chi tiết.
 * Tích hợp `RolePermissions` để chọn nhanh theo mẫu vị trí hoặc tùy chỉnh từng quyền.
 */
function RoleEditorDrawer({
  entry,
  permissions,
  close,
  saved,
}: {
  entry: Entry | null;
  permissions: Permission[];
  close: () => void;
  saved: () => Promise<void>;
}) {
  // State tên vai trò, mô tả, mảng mã quyền đang chọn (`selected` chỉ giữ các mã hợp lệ có trong `permissions`), lỗi và trạng thái bận
  const [name, setName] = useState(entry?.name || '');
  const [description, setDescription] = useState(entry?.description || '');
  const [selected, setSelected] = useState(
    entry?.permissions
      ?.map((p) => p.permission.code)
      .filter((code) => permissions.some((p) => p.code === code)) || [],
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Tự điền tên (chỉ khi tạo mới để không ghi đè tên vai trò đang sửa) và mô tả khi người dùng chọn mẫu trong `RolePermissions` (`role-permissions.tsx`)
  function applyPreset(preset: RolePreset) {
    if (!entry) setName(preset.name);
    setDescription(preset.description || '');
  }

  // Lưu vai trò (POST/PUT) lên backend qua `api()` (`admin-api.ts`), tải lại danh sách và đóng `Drawer` (`admin-ui.tsx`)
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      // Gọi `api('roles' | 'roles/:id', 'POST' | 'PUT', ...)` từ `admin-api.ts`
      await api(entry ? `roles/${entry.id}` : 'roles', entry ? 'PUT' : 'POST', {
        name,
        description,
        permissions: selected,
      });
      // [REALTIME-SYNC]: Gọi prop `saved()` tải lại danh sách vai trò từ DB rồi đóng drawer
      await saved();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được vai trò');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer title={`${entry ? 'Cập nhật' : 'Thêm'} vai trò và quyền`} onClose={close} locked={busy}>
      <form className="admin-monochrome" onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="role-name">Tên vai trò</label>
              <Input
                id="role-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="role-desc">Mô tả (không bắt buộc)</label>
              <Input
                id="role-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>
          <RolePermissions
            permissions={permissions}
            selected={selected}
            onChange={setSelected}
            onApply={applyPreset}
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <Button type="button" variant="outline" onClick={close}>
              Hủy
            </Button>
            <Button
              type="submit"
              className="tw:rounded-md tw:bg-[#171717] tw:text-white tw:hover:bg-neutral-800"
            >
              {busy ? 'Đang lưu…' : 'Lưu'}
            </Button>
          </div>
        </fieldset>
      </form>
    </Drawer>
  );
}
