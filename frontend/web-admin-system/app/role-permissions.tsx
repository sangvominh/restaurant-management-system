'use client';
/**
 * FILE: role-permissions.tsx
 * VAI TRÒ: Cung cấp giao diện chọn quyền theo mẫu vị trí (Role Preset) và bảng tích chọn từng quyền chi tiết (`PermissionChecklist`), kèm hàm nhóm phạm vi quyền (`permissionAreas`).
 * LUỒNG NGHIỆP VỤ: Phân quyền vai trò -> gọi `GET /api/admin/role-presets`, được nhúng trong `RoleEditorDrawer` (`admin-app.tsx`) và `role-template-manager.tsx`.
 */
import { useCallback, useEffect, useState } from 'react';
import { api, type Permission } from './admin-api';
import './role-permissions.css';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

// Cấu trúc một mẫu vai trò trả về từ backend
export type RolePreset = { id: string; customized?: boolean; name: string; description: string; workspace: string; permissions: string[] };

// Gom các mã quyền hệ thống vào 5 nhóm nghiệp vụ dễ đọc cho quản trị viên
const areas = [
  { name: 'Kho & giao nhận', codes: ['catalog:manage', 'inventory:view', 'receipt:create', 'receipt:post', 'material:view', 'material:approve', 'waste:approve', 'export:request', 'export:approve'] },
  { name: 'Điều phối & chế biến', codes: ['bom:manage', 'production:manage', 'production:perform', 'production:inspect', 'material:request', 'waste:request'] },
  { name: 'Phục vụ & thanh toán', codes: ['sale:view', 'sale:create', 'store:manage', 'payment:create', 'dining:manage', 'product:price', 'product:manage', 'promotion:manage'] },
  { name: 'Báo cáo', codes: ['report:stock', 'report:sales'] },
  { name: 'Quản trị hệ thống', codes: ['*', 'account:manage', 'employee:manage', 'payroll:manage', 'customer:manage'] },
];

// Trả về danh sách tên nhóm nghiệp vụ mà tập mã quyền `codes` có ít nhất một quyền thuộc nhóm đó
export function permissionAreas(codes: string[]) { return areas.filter(a => a.codes.some(c => codes.includes(c))).map(a => a.name); }

/**
 * Component chọn quyền cho vai trò: cho phép chọn nhanh từ các mẫu vai trò phân theo không gian làm việc
 * và mở rộng danh sách tích chọn thủ công từng quyền nếu cần kiêm nhiệm.
 */
export default function RolePermissions({ permissions, selected, onChange, onApply }: { permissions: Permission[]; selected: string[]; onChange: (codes: string[]) => void; onApply: (preset: RolePreset) => void }) {
  // State lưu danh sách mẫu vai trò (`presets`), trạng thái đang tải (`loading`), lỗi (`error`), cờ mở bảng tích thủ công (`advanced`) và ID mẫu vừa bấm (`chosen`)
  const [presets, setPresets] = useState<RolePreset[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [advanced, setAdvanced] = useState(false);
  const [chosen, setChosen] = useState('');
  // Bước 1: Tải danh sách mẫu vai trò bằng `api<RolePreset[]>('role-presets')` (từ `admin-api.ts`); tự gán `workspace` mặc định theo tên nếu server trả thiếu
  const load = useCallback(async () => { setLoading(true); setError(''); try { const rows = await api<RolePreset[]>('role-presets'); if (!rows.length) throw new Error('Backend chưa trả về mẫu vai trò. Kiểm tra backend và tải lại.'); setPresets(rows.map(p => ({ ...p, workspace: p.workspace || (p.name === 'Admin hệ thống' ? 'Admin system' : ['Quản lý nhà hàng', 'Nhân viên phục vụ', 'Thu ngân'].includes(p.name) ? 'Quản lý nhà hàng' : 'Kho & Chế biến') }))); } catch (e) { setError(e instanceof Error ? e.message : 'Không tải được mẫu vai trò'); } finally { setLoading(false); } }, []);
  // Gọi `load()` một lần sau khi mount (dùng setTimeout 0 để tránh gọi setState đồng bộ trong effect)
  useEffect(() => { const initial = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(initial); }, [load]);
  // Bước 2: Đối chiếu prop `selected` (danh sách mã quyền hiện tại của form cha) với từng mẫu `presets`
  const full = selected.includes('*');
  // Kiểm tra tập quyền của mẫu `p` có khớp hoàn toàn với `selected` không
  const same = (p: RolePreset) => p.permissions.length === selected.length && p.permissions.every(c => selected.includes(c));
  // Xác định mẫu đang trùng khớp hoàn toàn (`matching`) hoặc mẫu người dùng vừa bấm trước khi tự chỉnh thêm (`picked`)
  const picked = presets.find(p => p.id === chosen), matching = picked && same(picked) ? picked : presets.find(same);
  // Khi bấm chọn 1 mẫu: ghi nhớ ID mẫu (`setChosen`), truyền bản sao mảng quyền lên prop `onChange`, và báo prop `onApply` để tự điền tên/mô tả vai trò
  function choose(p: RolePreset) { setChosen(p.id); onChange([...p.permissions]); onApply(p); }
  return <section className="role-permissions" aria-label="Chọn quyền theo vị trí"><div className="role-guide"><strong>Chọn vị trí người dùng sẽ đảm nhiệm</strong><p>Chọn một mẫu để điền quyền. Có thể chỉnh thêm nếu kiêm nhiệm. Chỉ áp dụng cho tài khoản sau khi bấm Lưu vai trò.</p></div>{loading && <p role="status">Đang tải các vị trí…</p>}{error && <div className="error" role="alert">{error}<Button type="button" size="sm" variant="outline" onClick={() => void load()}>Tải lại mẫu</Button><small>Vẫn có thể chỉnh quyền thủ công bên dưới. Mẫu không bị ẩn khi tải lỗi.</small></div>}{['Kho & Chế biến', 'Quản lý nhà hàng', 'Admin system'].map(workspace => {
    const rows = presets.filter(p => p.workspace === workspace);
    return rows.length ? <div className="role-preset-group" key={workspace}><h3>{workspace}</h3><div className="role-preset-grid">{rows.map(p => <Button variant="outline" type="button" key={p.id} aria-pressed={same(p)} className="role-preset tw:h-auto tw:flex-col tw:items-stretch tw:gap-0 tw:whitespace-normal tw:p-3.5 tw:text-left tw:aria-pressed:border-neutral-950 tw:aria-pressed:bg-neutral-100" onClick={() => choose(p)}><span><strong>{p.name}</strong>{same(p) && <Badge variant="outline">Đang chọn</Badge>}</span><small>{p.description}</small></Button>)}</div></div> : null;
  })}<div className="role-selection" aria-live="polite"><strong>{full ? 'Toàn quyền hệ thống' : matching ? 'Quyền theo mẫu: ' + matching.name : selected.length ? 'Quyền tùy chỉnh · ' + selected.length + ' quyền' : 'Chưa chọn quyền'}</strong>{matching && <small>Nơi làm việc chính: {matching.workspace}</small>}{!matching && picked && <small>Đã điều chỉnh từ mẫu {picked.name}.</small>}{full ? <p>Truy cập và quản trị toàn hệ thống. Không cần tích thêm các quyền nghiệp vụ.</p> : selected.length > 0 ? <div className="role-preview">{areas.map(a => {
    const granted = permissions.filter(p => a.codes.includes(p.code) && selected.includes(p.code));
    return granted.length ? <div key={a.name}><h4>{a.name}</h4><ul>{granted.map(p => <li key={p.code}>{p.name}</li>)}</ul></div> : null;
  })}</div> : <p>Ví dụ: chọn Nhân viên chế biến cho tài khoản nhận lệnh và ghi nhận chế biến.</p>}</div><Button type="button" size="sm" variant="outline" className="tw:mt-4" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>{advanced ? 'Thu gọn chỉnh quyền' : 'Chỉnh từng quyền / thêm quyền kiêm nhiệm'}</Button>{advanced && <PermissionChecklist permissions={permissions} selected={selected} onChange={onChange} />}</section>;
}
/**
 * Bảng checkbox chọn từng quyền chi tiết theo từng nhóm nghiệp vụ.
 * Khi bật quyền `*` (Toàn quyền hệ thống), các checkbox quyền lẻ tự động bị khóa để tránh trùng lặp.
 */
export function PermissionChecklist({ permissions, selected, onChange }: { permissions: Permission[]; selected: string[]; onChange: (codes: string[]) => void }) {
  // Kiểm tra xem prop `selected` có đang chứa quyền toàn hệ thống `*` hay không
  const full = selected.includes('*');
  // Bật/tắt một mã quyền: nếu tick `*` thì ghi đè thành `['*']`; nếu tick quyền thường thì thêm không trùng; nếu bỏ tick thì lọc bỏ khỏi `selected`
  function toggle(code: string, checked: boolean) { onChange(code === '*' && checked ? ['*'] : checked ? [...new Set([...selected, code])] : selected.filter(c => c !== code)); }
  // Ghép 5 nhóm nghiệp vụ `areas` với nhóm "Quyền khác" chứa các mã quyền mới từ `permissions` chưa thuộc nhóm nào
  const groups = [...areas, { name: 'Quyền khác', codes: permissions.filter(p => !areas.some(a => a.codes.includes(p.code))).map(p => p.code) }];
  return <div className="role-custom"><p>Web làm việc chính là thông tin hướng dẫn. Quyền được chọn mới quyết định các chức năng được sử dụng.</p>{full && <p className="hint">Toàn quyền hệ thống đã bao gồm mọi chức năng. Bỏ chọn để cấp các quyền riêng.</p>}{groups.filter(a => a.codes.some(code => permissions.some(p => p.code === code))).map(a => <section className="role-check-group" key={a.name}><h3>{a.name}</h3>{a.name === 'Quản trị hệ thống' && <small>Quyền bảng lương và khách thành viên mở đúng phân hệ tương ứng. Tài khoản, vai trò và người sử dụng cần toàn quyền hệ thống.</small>}{permissions.filter(p => a.codes.includes(p.code)).map(p => <label className="check" key={p.code}><input type="checkbox" disabled={full && p.code !== '*'} checked={selected.includes(p.code)} onChange={e => toggle(p.code, e.target.checked)} />{p.name}</label>)}</section>)}</div>;
}

