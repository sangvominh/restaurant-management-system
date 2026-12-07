'use client';
/**
 * FILE: area-editor.tsx
 * VAI TRÒ: Hộp thoại tạo mới, chỉnh sửa (tên, màu, số cột/hàng lưới) hoặc xóa khu vực phục vụ trên sơ đồ mặt bằng.
 * LUỒNG NGHIỆP VỤ: Mở từ `tables-panel.tsx`; gọi API `POST/PUT/DELETE areas` rồi kích hoạt `saved()` để đồng bộ lại sơ đồ.
 */
import { useState, type FormEvent } from 'react';
import { confirmDialog } from './confirm-dialog';
import { api } from './sales-api';
import { Drawer } from './document-ui';
export type Area = { name: string; columns: number; rows: number; color: string };
/**
 * Component hộp thoại thêm/sửa/xóa thông tin khu vực bàn ăn.
 */
export default function AreaEditor({area,close,saved}:{area:Area|null;close:()=>void;saved:()=>Promise<void>}){
 const [name,setName]=useState(area?.name||''),[columns,setColumns]=useState(area?.columns||8),[rows,setRows]=useState(area?.rows||4),[color,setColor]=useState(area?.color||'#42688b'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 // Gửi yêu cầu tạo mới hoặc cập nhật cấu hình khu vực và tải lại danh sách khu vực
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{await api(area?'areas/'+encodeURIComponent(area.name):'areas',area?'PUT':'POST',{name,columns,rows,color});/* [REALTIME-SYNC]: Tải lại dữ liệu khu vực mới nhất */ await saved();close();}catch(e){setError(e instanceof Error?e.message:'Không lưu được');}finally{setBusy(false);}}
 return <Drawer title={area?'Tùy chỉnh khu vực':'Thêm khu vực'} onClose={close} locked={busy} form><form onSubmit={submit}><fieldset disabled={busy}><label>Tên khu vực<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label><label>Màu nhận diện<input type="color" aria-label="Màu khu vực" value={color} onChange={e=>setColor(e.target.value)}/></label><div className="area-dimensions"><label>Số cột<input type="number" min="2" max="16" required value={columns} onChange={e=>setColumns(Number(e.target.value))}/></label><label>Số hàng<input type="number" min="2" max="100" required value={rows} onChange={e=>setRows(Number(e.target.value))}/></label></div><p>{columns*rows} vị trí bàn. Có thể để trống để tạo lối đi.</p>{error&&<p className="error" role="alert">{error}</p>}<div className="dialog-actions"><button type="button" onClick={close}>Hủy</button><button className="primary">{busy?'Đang lưu…':'Lưu khu vực'}</button></div>{area&&<button type="button" className="danger" onClick={async()=>{if(!(await confirmDialog('Xóa khu vực trống này?')))return;setBusy(true);try{await api('areas/'+encodeURIComponent(area.name),'DELETE');await saved();close();}catch(e){setError(e instanceof Error?e.message:'Không xóa được');}finally{setBusy(false);}}}>Xóa khu vực</button>}</fieldset></form></Drawer>;
}
