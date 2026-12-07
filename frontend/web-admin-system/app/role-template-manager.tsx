'use client';
import { confirmDialog } from './confirm-dialog';
/**
 * FILE: role-template-manager.tsx
 * VAI TRÒ: Màn hình quản lý các mẫu vai trò (Role Presets): xem theo từng không gian làm việc, chỉnh sửa bộ quyền mẫu và khôi phục về mặc định.
 * LUỒNG NGHIỆP VỤ: Phân hệ Vai trò -> tab "Mẫu vai trò" trong `admin-app.tsx`, gọi API `role-presets` (`GET`/`PUT`/`DELETE`).
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Permission } from './admin-api';
import { Drawer } from './admin-ui';
import { PermissionChecklist, type RolePreset } from './role-permissions';
import './role-permissions.css';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// Danh sách 3 không gian làm việc chính dùng để phân nhóm mẫu vai trò
const workspaces = ['Kho & Chế biến', 'Quản lý nhà hàng', 'Admin system'];

/**
 * Component quản lý danh sách mẫu vai trò: cho phép sửa mẫu qua Drawer hoặc khôi phục mẫu đã tùy chỉnh về mặc định.
 */
export default function RoleTemplateManager({ permissions }: { permissions: Permission[] }) {
  // State lưu danh sách mẫu (`rows`), đang tải (`loading`), lỗi (`error`), mẫu đang mở sửa (`editing`), ID mẫu đang khôi phục (`resetting`) và thông báo thành công (`notice`)
  const [rows, setRows] = useState<RolePreset[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [editing, setEditing] = useState<RolePreset>(), [resetting, setResetting] = useState(''), [notice, setNotice] = useState('');
  // [REALTIME-SYNC]: Gọi `api<RolePreset[]>('role-presets')` (từ `admin-api.ts`) để tải danh sách mẫu vai trò mới nhất từ DB
  const load = useCallback(async () => { setLoading(true); setError(''); try { setRows(await api<RolePreset[]>('role-presets')); } catch (e) { setError(e instanceof Error ? e.message : 'Không tải được mẫu'); } finally { setLoading(false); } }, []);
  // Tự động nạp danh sách mẫu ngay khi mở tab "Mẫu vai trò"
  useEffect(() => { const initial = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(initial); }, [load]);
  // Khôi phục một mẫu vai trò đã tùy chỉnh về cấu hình gốc của hệ thống
  async function reset(p: RolePreset) {
    // Hỏi xác nhận trước khi xóa bản tùy chỉnh của mẫu
    if (!(await confirmDialog('Khôi phục mẫu ' + p.name + ' về mặc định? Vai trò và tài khoản hiện có không thay đổi.'))) return;
    setResetting(p.id); setNotice(''); setError('');
    // Gọi `api('role-presets/' + p.id, 'DELETE')` (từ `admin-api.ts`) rồi gọi `load()` để đồng bộ lại danh sách
    try { await api('role-presets/' + p.id, 'DELETE'); /* [REALTIME-SYNC] */ await load(); setNotice('Đã khôi phục mẫu mặc định.'); } catch (e) { setError(e instanceof Error ? e.message : 'Không khôi phục được'); } finally { setResetting(''); }
  }
  return <section className="template-manager admin-monochrome"><div className="role-guide"><strong>Mẫu dùng để tạo hoặc điền quyền cho vai trò</strong><p>Sửa mẫu chỉ thay đổi các lần chọn mẫu tiếp theo. Các vai trò đã tạo và tài khoản đang dùng giữ nguyên quyền.</p></div><div className="template-toolbar"><Button type="button" variant="outline" disabled={loading || !!resetting} onClick={() => void load()}>Tải lại mẫu</Button></div>{error && <p className="error" role="alert">{error}</p>}{notice && <p className="hint" role="status">{notice}</p>}{loading ? <p role="status">Đang tải mẫu vai trò…</p> : workspaces.map(w => <section className="role-preset-group" key={w}><h3>{w}</h3><div className="role-preset-grid">{rows.filter(p => p.workspace === w).map(p => <Card className="template-card tw:gap-2 tw:p-4 tw:border-neutral-200" key={p.id}><strong>{p.name}</strong><small>{p.description || 'Chưa có mô tả'}</small><p>{p.permissions.includes('*') ? 'Toàn quyền hệ thống' : p.permissions.length + ' quyền'} · {p.customized ? 'Đã tùy chỉnh' : 'Mặc định'}</p><div className="actions"><Button type="button" variant="outline" disabled={!!resetting} onClick={() => { setNotice(''); setEditing(p); }}>Sửa mẫu</Button>{p.customized && <Button type="button" variant="outline" disabled={!!resetting} onClick={() => void reset(p)}>Khôi phục mặc định</Button>}</div></Card>)}</div></section>)}{editing && <TemplateEditor key={editing.id} preset={editing} permissions={permissions} close={() => setEditing(undefined)} saved={async () => { setNotice('Đã lưu mẫu. Các vai trò đang sử dụng không thay đổi.'); await load(); }} />}</section>;
}

/**
 * Drawer chỉnh sửa tên, mô tả, không gian làm việc và danh sách quyền của một mẫu vai trò.
 */
function TemplateEditor({ preset, permissions, close, saved }: { preset: RolePreset; permissions: Permission[]; close: () => void; saved: () => Promise<void> }) {
  // Khởi tạo các ô nhập từ prop `preset` đang chọn (tên, mô tả, web làm việc chính, tập mã quyền) cùng trạng thái `busy` / `error`
  const [name, setName] = useState(preset.name), [description, setDescription] = useState(preset.description), [workspace, setWorkspace] = useState(preset.workspace), [selected, setSelected] = useState(preset.permissions), [busy, setBusy] = useState(false), [error, setError] = useState('');
  // Gửi PUT cập nhật mẫu vai trò lên backend và gọi prop `saved()` để đồng bộ lại danh sách
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    // Gọi `api('role-presets/' + preset.id, 'PUT', ...)` (từ `admin-api.ts`), tải lại danh sách qua `saved()` rồi đóng `Drawer` (`admin-ui.tsx`)
    try { await api('role-presets/' + preset.id, 'PUT', { name, description, workspace, permissions: selected }); /* [REALTIME-SYNC] */ await saved(); close(); } catch (e) { setError(e instanceof Error ? e.message : 'Không lưu được mẫu'); } finally { setBusy(false); }
  }
  return <Drawer title={'Sửa mẫu · ' + preset.name} locked={busy} onClose={close}><form className="admin-monochrome" onSubmit={submit}><fieldset disabled={busy}><p className="hint">Bạn đang sửa mẫu điền quyền, không sửa vai trò đang cấp cho tài khoản.</p><div className="form-grid"><label className="field">Tên mẫu<Input required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label><label className="field">Web làm việc chính<Select required disabled={busy} value={workspace} onValueChange={setWorkspace}>
    <SelectTrigger aria-label="Web làm việc chính" className="tw:w-full"><SelectValue /></SelectTrigger>
    <SelectContent position="popper">{workspaces.map(w => <SelectItem key={w} value={w}>{w}</SelectItem>)}</SelectContent>
  </Select></label></div><label className="field">Mô tả<Input maxLength={500} value={description} onChange={e => setDescription(e.target.value)} /></label><p><strong>{selected.includes('*') ? 'Toàn quyền hệ thống' : selected.length + ' quyền được chọn'}</strong></p><PermissionChecklist permissions={permissions} selected={selected} onChange={setSelected} />{error && <p className="error" role="alert">{error}</p>}<div className="dialog-actions"><Button type="button" variant="outline" onClick={close}>Hủy</Button><Button type="submit" className="tw:bg-[#171717] tw:text-white tw:hover:bg-neutral-800 tw:rounded-md">{busy ? 'Đang lưu…' : 'Lưu mẫu'}</Button></div></fieldset></form></Drawer>;
}
