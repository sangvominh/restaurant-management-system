'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type CoreSection, type Entry, type Permission, type Section, type AdminUser, type CustomerAdminDto, type PayrollSheetDto } from './admin-api';
import { Pagination, usePagination } from './list-pagination';
import { Drawer, Icon } from './admin-ui';
import RoleTemplateManager from './role-template-manager';
import RolePermissions, { permissionAreas, type RolePreset } from './role-permissions';
import PayrollManager from './payroll-manager';
import CustomersManager from './customers-manager';
import AdminRecords from './admin-records';
import AdminReports from './admin-reports';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import './admin-extra.css';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const shellContainer = "tw:mx-auto tw:w-full tw:max-w-[1440px] tw:px-3 tw:sm:px-6";

const titles: Record<Section, string> = {
  accounts: 'Tài khoản',
  roles: 'Vai trò và quyền',
  employees: 'Người sử dụng',
  payrolls: 'Bảng lương',
  customers: 'Khách thành viên',
  reports: 'Báo cáo thống kê',
};
const states: Record<string, string> = { ACTIVE: 'Hoạt động', LOCKED: 'Đã khóa', INACTIVE: 'Ngừng hoạt động' };
type Data = Record<CoreSection, Entry[]>;

export default function AdminApp({ user, logout, logoutBusy }: { user: AdminUser; logout: () => Promise<void>; logoutBusy: boolean }) {
  const fullAccess = user.permissions.includes('*');
  const sections = (Object.keys(titles) as Section[]).filter((key) => fullAccess
    || (key === 'payrolls' && user.permissions.includes('payroll:manage'))
    || (key === 'customers' && user.permissions.includes('customer:manage'))
    || (key === 'reports' && (
      user.permissions.includes('report:sales')
      || user.permissions.includes('report:stock')
      || user.permissions.includes('payroll:manage')
      || user.permissions.includes('customer:manage')
    )));
  const [section, setSection] = useState<Section>(sections[0]);
  const [counts, setCounts] = useState<Partial<Record<CoreSection, number>>>({});
  return (
    <div className="admin-shell tw:min-h-screen tw:max-w-none tw:font-sans tw:bg-[#fafafa]">
      <header className="tw:sticky tw:top-0 tw:z-20 tw:h-14 tw:border-b tw:border-solid tw:border-neutral-200 tw:bg-white/90 tw:backdrop-blur-md tw:font-sans tw:text-neutral-950 tw:tabular-nums">
        <div className={`${shellContainer} tw:flex tw:h-14 tw:items-center`}>
          <div className="tw:flex tw:shrink-0 tw:items-center">
            <span className="tw:mr-2 tw:flex tw:h-[26px] tw:w-[26px] tw:shrink-0 tw:items-center tw:justify-center tw:rounded-[7px] tw:bg-neutral-950 tw:text-white tw:shadow-xs">
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                <path d="M7.1 1c.4 2.2 1.7 3.1 2.8 4.4.9 1 1.5 2 1.5 3.3a4.4 4.4 0 0 1-8.8 0c0-1.6.8-3 2.1-4.1-.1 1 .3 1.5.8 1.8 1.2-1.4 1.7-3.2 1.6-5.4Z" />
                <path fill="#a3a3a3" d="M7.4 7.5c.2 1.2 1.4 1.7 1.4 2.8a1.8 1.8 0 0 1-3.6 0c0-.9.8-1.4 1.3-2 .1.4.2.6.4.8.3-.5.5-1 .5-1.6Z" />
              </svg>
            </span>
            <span className="tw:text-[15px] tw:leading-none tw:font-semibold tw:tracking-[-0.03em] tw:whitespace-nowrap tw:text-neutral-950">bbqHouse</span>
            <span aria-hidden="true" className="tw:mx-1.5 tw:text-base tw:font-light tw:text-neutral-300 tw:select-none">/</span>
            <span className="tw:rounded-md tw:border tw:border-solid tw:border-neutral-200/80 tw:bg-neutral-100 tw:px-2 tw:py-0.5 tw:text-xs tw:font-medium tw:whitespace-nowrap tw:text-neutral-600">Hệ thống</span>
          </div>
          <span aria-hidden="true" className="tw:h-5 tw:w-px tw:bg-neutral-200 tw:mx-3 tw:shrink-0" />
          <nav className="tw:flex tw:h-full tw:min-w-0 tw:flex-1 tw:gap-5 tw:overflow-x-auto tw:[scrollbar-width:none]" aria-label="Quản trị">
            {sections.map((key) => (
              <button key={key} type="button" aria-current={section === key ? 'page' : undefined}
                className="tw:inline-flex tw:shrink-0 tw:items-center tw:gap-2 tw:rounded-none tw:border-0 tw:border-b-2 tw:border-solid tw:border-transparent tw:bg-transparent tw:p-0 tw:text-sm tw:font-normal tw:whitespace-nowrap tw:text-neutral-500 tw:hover:text-neutral-950 tw:aria-[current=page]:text-neutral-950 tw:aria-[current=page]:font-medium tw:focus-visible:outline-offset-[-2px] tw:focus-visible:outline-ring tw:aria-[current=page]:border-neutral-950" onClick={() => setSection(key)}>
                <Icon name={key} />
                <span>{titles[key]}</span>
                {key !== 'payrolls' && key !== 'customers' && key !== 'reports' && (
                  <Badge variant="outline" className="tw:bg-card tw:tabular-nums">{counts[key] ?? '…'}</Badge>
                )}
              </button>
            ))}
          </nav>
          <div className="tw:flex tw:ml-3 tw:shrink-0 tw:items-center tw:gap-3">
            <div className="tw:hidden tw:max-w-36 tw:text-right tw:md:block">
              <strong className="tw:block tw:truncate tw:text-label-sm">{user.name}</strong>
              <span className="tw:block tw:truncate tw:text-xs tw:text-muted-foreground">{user.username}</span>
            </div>
            <Button type="button" variant="outline" size="sm" disabled={logoutBusy} onClick={() => void logout()} aria-label="Đăng xuất" title="Đăng xuất">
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

function CoreAdmin({ user, section, navigate, onCounts }: {
  user: AdminUser;
  section: CoreSection;
  navigate: (key: CoreSection) => void;
  onCounts: (counts: Record<CoreSection, number>) => void;
}) {
  const [data, setData] = useState<Data>({ accounts: [], roles: [], employees: [] });
  const [roleMode, setRoleMode] = useState<'roles' | 'templates'>('roles');
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<Entry | null | undefined>();
  const [deleting, setDeleting] = useState<string>();
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [accounts, roles, employees, definitions] = await Promise.all([
        api<Entry[]>('accounts'), api<Entry[]>('roles'), api<Entry[]>('employees'), api<Permission[]>('permissions'),
      ]);
      setData({ accounts, roles, employees });
      setPermissions(definitions);
      onCounts({ accounts: accounts.length, roles: roles.length, employees: employees.length });
    } catch (err) { setError(err instanceof Error ? err.message : 'Không kết nối được backend'); }
    finally { setLoading(false); }
  }, [onCounts]);
  useEffect(() => { const initial = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(initial); }, [load]);
  async function remove(row: Entry) {
    const label = row.username || row.name || row.code || '';
    if (!window.confirm(`Xóa “${label}”?${section === 'accounts' ? ' Thông tin người sử dụng và giao dịch được giữ lại.' : ''}`)) return;
    setDeleting(row.id); setError('');
    try { await api(`${section}/${row.id}`, 'DELETE'); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Không thể xóa'); }
    finally { setDeleting(undefined); }
  }
  const rows = data[section].filter(row => {
    const text = [row.username, row.name, row.code, row.email, row.phone, row.role?.name, row.employee?.code, row.employee?.name, row.description].filter(Boolean).join(' ').toLocaleLowerCase('vi');
    return text.includes(search.trim().toLocaleLowerCase('vi')) && (!filter || row.status === filter);
  });
  const pager = usePagination(rows, JSON.stringify([section, search, filter]));
  function roleSummary(row: Entry) {
    const codes = row.permissions?.map(p => p.permission.code) || [];
    if (codes.includes('*')) return <Badge variant="outline">Toàn hệ thống</Badge>;
    const groups = permissionAreas(codes);
    return <div className="permission-summary">{groups.slice(0, 3).map(group => <span className="group-chip" key={group}>{group}</span>)}{groups.length > 3 && <span className="group-chip" title={groups.slice(3).join(', ')}>+{groups.length - 3} nhóm</span>}<small>{codes.length ? `${codes.length} quyền được cấp` : 'Chưa cấp quyền'}</small></div>;
  }
  const list = (
    <section aria-label={titles[section]} className="panel admin-monochrome">
        <Card className="admin-table-card tw:bg-white tw:border tw:border-neutral-200 tw:rounded-xl tw:overflow-hidden tw:gap-0 tw:py-0">
        <div className="tw:p-4 tw:border-b tw:border-solid tw:border-neutral-200">
        {section === 'roles' && <p className="hint tw:mt-0">Tạo vai trò theo vị trí: Quản lý kho, Trưởng bếp, Nhân viên chế biến, Phục vụ, Thu ngân… Chọn mẫu sẽ điền sẵn quyền phù hợp; không cần tự tích từng ô.</p>}
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-3"><div className="search-field"><Icon name="search" /><Input className="tw:pl-10" aria-label={`Tìm ${titles[section].toLocaleLowerCase('vi')}`} placeholder={section === 'accounts' ? 'Tìm tên đăng nhập, người sử dụng, vai trò…' : section === 'roles' ? 'Tìm vai trò…' : 'Tìm mã, họ tên, email, điện thoại…'} value={search} onChange={e => setSearch(e.target.value)} /></div>
        {section !== 'roles' && <Select value={filter || 'all'} onValueChange={value => setFilter(value === 'all' ? '' : value)}>
          <SelectTrigger aria-label="Lọc trạng thái"><SelectValue /></SelectTrigger>
          <SelectContent position="popper"><SelectItem value="all">Mọi trạng thái</SelectItem><SelectItem value="ACTIVE">Hoạt động</SelectItem><SelectItem value={section === 'accounts' ? 'LOCKED' : 'INACTIVE'}>{section === 'accounts' ? 'Đã khóa' : 'Ngừng hoạt động'}</SelectItem></SelectContent>
        </Select>}
        <Button type="button" className="tw:bg-neutral-950 tw:text-white tw:hover:bg-neutral-800 tw:rounded-md" disabled={loading || !!error || !!deleting || (section === 'accounts' && !data.roles.length)} onClick={() => setEditing(null)}><Icon name="plus" />{section === 'accounts' ? 'Thêm tài khoản' : section === 'roles' ? 'Tạo vai trò từ mẫu' : 'Thêm người sử dụng'}</Button></div>
        {section === 'accounts' && !data.roles.length && !loading && !error && <p className="hint">Cần tạo vai trò trước khi cấp tài khoản. <button className="text-button" onClick={() => navigate('roles')}>Tạo vai trò</button></p>}
        {error && <div className="error" role="alert">{error} <button className="text-button" disabled={loading || !!deleting} onClick={() => void load()}>Thử lại</button></div>}
        </div>
        {loading ? <p role="status" className="empty">Đang tải dữ liệu…</p> : <div className="table-wrap"><table><thead><tr>{(section === 'accounts' ? ['Tên đăng nhập', 'Người sử dụng', 'Vai trò', 'Trạng thái'] : section === 'roles' ? ['Vai trò', 'Phạm vi truy cập', 'Tài khoản'] : ['Người sử dụng', 'Liên hệ', 'Tài khoản', 'Trạng thái']).map(name => <th scope="col" key={name}>{name}</th>)}<th scope="col" className="action-cell"><span className="sr-only">Thao tác</span></th></tr></thead><tbody>
        {pager.rows.map(row => <tr key={row.id}>{section === 'accounts' ? <><td><div className="identity"><span className="avatar" aria-hidden="true">{(row.username || '?').slice(0, 1).toUpperCase()}</span><div><strong>{row.username}</strong>{row.id === user.id && <small className="self-label">Tài khoản của bạn</small>}</div></div></td><td>{row.employee ? <><span>{row.employee.name}</span><small>{row.employee.code}</small></> : <span className="muted">Chưa liên kết</span>}</td><td><span className="role-name">{row.role?.name || '—'}</span></td><td><Status value={row.status} /></td></> : section === 'roles' ? <><td><strong>{row.name}</strong>{row.description && <small className="row-description">{row.description}</small>}</td><td>{roleSummary(row)}</td><td><span className="number">{row._count?.accounts || 0}</span></td></> : <><td><div className="identity"><span className="avatar" aria-hidden="true">{(row.name || '?').slice(0, 1).toUpperCase()}</span><div><strong>{row.name}</strong><small>{row.code}</small></div></div></td><td>{row.email || <span className="muted">Chưa có email</span>}{row.phone && <small>{row.phone}</small>}</td><td>{data.accounts.find(a => a.id === row.accountId)?.username || <span className="muted">Chưa có tài khoản</span>}</td><td><Status value={row.status} /></td></>}
          <td className="action-cell"><div className="actions"><Button type="button" size="sm" variant="outline" className="tw:whitespace-nowrap" disabled={!!deleting} onClick={() => setEditing(row)}><Icon name="edit" />Chỉnh sửa</Button><Button type="button" size="icon-sm" variant="outline" disabled={!!deleting || (section === 'accounts' && row.id === user.id)} onClick={() => void remove(row)} aria-label={`Xóa ${row.username || row.name || row.code}`} title={section === 'accounts' && row.id === user.id ? 'Không thể xóa tài khoản đang đăng nhập' : 'Xóa'}><Icon name="trash" /></Button></div></td></tr>)}
        {!rows.length && <tr><td className="empty" colSpan={section === 'roles' ? 4 : 5}><Icon name={section} /><strong>{error ? 'Không tải được danh sách' : search || filter ? 'Không tìm thấy kết quả' : 'Chưa có dữ liệu'}</strong>{search || filter ? <button className="text-button" onClick={() => { setSearch(''); setFilter(''); }}>Bỏ tìm kiếm và bộ lọc</button> : <span>{section === 'accounts' ? 'Thêm tài khoản để cấp quyền truy cập hệ thống.' : section === 'roles' ? 'Tạo vai trò và chọn các quyền cần thiết.' : 'Thêm hồ sơ để liên kết tài khoản và giao việc.'}</span>}</td></tr>}
        </tbody></table></div>}
        {!loading && <Pagination pager={pager} disabled={!!deleting} />}
        </Card>
      </section>
  );
  return <>
    {section === 'roles' ? (
      <Tabs value={roleMode} onValueChange={value => setRoleMode(value === 'templates' ? 'templates' : 'roles')} className="tw:gap-4">
        <TabsList aria-label="Quản lý vai trò" variant="line" className="tw:border-b tw:border-solid tw:border-neutral-200">
          <TabsTrigger value="roles" disabled={loading || !!error}>Vai trò đang sử dụng</TabsTrigger>
          <TabsTrigger value="templates" disabled={loading || !!error}>Mẫu vai trò</TabsTrigger>
        </TabsList>
        <TabsContent value="roles">{list}</TabsContent>
        <TabsContent value="templates"><RoleTemplateManager permissions={permissions} /></TabsContent>
      </Tabs>
    ) : list}
    {editing !== undefined && <Editor key={section + ':' + (editing?.id || 'new')} section={section} entry={editing} data={data} permissions={permissions} close={() => setEditing(undefined)} saved={load} />}
  </>;
}
function Status({ value }: { value?: string }) {
  return <Badge variant="outline" className={value === 'ACTIVE' ? 'tw:bg-neutral-100' : undefined}>{states[value || ''] || value || '—'}</Badge>;
}

function Editor({ section, entry, data, permissions, close, saved }: {
  section: CoreSection; entry: Entry | null; data: Data; permissions: Permission[]; close: () => void; saved: () => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>({
    username: entry?.username || '', password: '', roleId: entry?.roleId || '', employeeId: entry?.employee?.id || '',
    status: entry?.status || 'ACTIVE', code: entry?.code || '', name: entry?.name || '',
    email: entry?.email || '', phone: entry?.phone || '', description: entry?.description || '',
  });
  const [selected, setSelected] = useState(entry?.permissions?.map(p => p.permission.code).filter(code => permissions.some(p => p.code === code)) || []);
  function applyPreset(preset: RolePreset) {
    setValues(v => ({ ...v, name: entry ? v.name : preset.name, description: preset.description }));
  }
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  function field(name: string, title: string, options?: { value: string; label: string }[], optional = false, type = 'text') {
    return <div className="field" key={name}><label htmlFor={name}>{title}{optional ? ' (không bắt buộc)' : ''}</label>{options ? <Select value={values[name] || (optional ? 'none' : '')} required={!optional} disabled={busy} onValueChange={value => setValues({ ...values, [name]: value === 'none' ? '' : value })}>
      <SelectTrigger id={name} className="tw:w-full"><SelectValue placeholder="Chọn…" /></SelectTrigger>
      <SelectContent position="popper">{optional && <SelectItem value="none">Chọn…</SelectItem>}{options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
    </Select> : <Input id={name} type={type} autoComplete={name === 'password' ? 'new-password' : undefined} minLength={name === 'password' ? 8 : undefined} maxLength={name === 'password' ? 128 : undefined} required={!optional} value={values[name]} onChange={e => setValues({ ...values, [name]: e.target.value })} />}</div>;
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    const payload = section === 'accounts' ? { username: values.username, password: values.password, roleId: values.roleId, employeeId: values.employeeId || null, status: values.status }
      : section === 'roles' ? { name: values.name, description: values.description, permissions: selected }
      : { code: values.code, name: values.name, email: values.email, phone: values.phone, status: values.status };
    try { await api(entry ? `${section}/${entry.id}` : section, entry ? 'PUT' : 'POST', payload); await saved(); close(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Không lưu được dữ liệu'); }
    finally { setBusy(false); }
  }
  return <Drawer title={`${entry ? 'Cập nhật' : 'Thêm'} ${titles[section].toLocaleLowerCase('vi')}`} onClose={close} locked={busy}><form className="admin-monochrome" onSubmit={submit}><fieldset disabled={busy}><div className="form-grid">
    {section === 'accounts' ? <>{field('username', 'Tên đăng nhập')}{field('password', entry ? 'Mật khẩu mới' : 'Mật khẩu', undefined, !!entry, 'password')}{field('roleId', 'Vai trò', data.roles.map(r => ({ value: r.id, label: r.name || '' })))}{field('employeeId', 'Người sử dụng', data.employees.filter(e => !e.accountId || e.accountId === entry?.id).map(e => ({ value: e.id, label: `${e.code} · ${e.name}` })), true)}</> : section === 'roles' ? <>{field('name', 'Tên vai trò')}{field('description', 'Mô tả', undefined, true)}</> : <>{field('code', 'Mã người sử dụng')}{field('name', 'Họ tên')}{field('email', 'Email', undefined, true, 'email')}{field('phone', 'Điện thoại', undefined, true)}</>}
    {section !== 'roles' && field('status', 'Trạng thái', [{ value: 'ACTIVE', label: 'Hoạt động' }, { value: section === 'accounts' ? 'LOCKED' : 'INACTIVE', label: section === 'accounts' ? 'Đã khóa' : 'Ngừng hoạt động' }])}</div>
    {section === 'accounts' && <p className="hint">Mật khẩu tối thiểu 8 ký tự. Khi cập nhật, để trống để giữ mật khẩu hiện tại.</p>}
    {section === 'accounts' && values.roleId && (() => { const role = data.roles.find(r => r.id === values.roleId); const codes = role?.permissions?.map(p => p.permission.code) || []; return <div className="hint"><strong>Vai trò: {role?.name}</strong><small>{role?.description}</small><small>{codes.includes('*') ? 'Toàn hệ thống' : permissionAreas(codes).join(' · ') || 'Chưa cấp quyền'}</small></div>; })()}

    {section === 'roles' && <RolePermissions permissions={permissions} selected={selected} onChange={setSelected} onApply={applyPreset} />}
    {error && <p className="error" role="alert">{error}</p>}<div className="dialog-actions"><Button type="button" variant="outline" onClick={close}>Hủy</Button><Button className="tw:bg-neutral-950 tw:text-white tw:hover:bg-neutral-800 tw:rounded-md" type="submit">{busy ? 'Đang lưu…' : 'Lưu'}</Button></div>
  </fieldset></form></Drawer>;
}
