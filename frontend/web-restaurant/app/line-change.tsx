'use client';
/**
 * FILE: line-change.tsx
 * VAI TRÒ: Biểu mẫu thu gọn cho phép nhân viên giảm bớt hoặc hủy bỏ một phần/toàn bộ số lượng của món đã xác nhận kèm lý do bắt buộc.
 * LUỒNG NGHIỆP VỤ: Nằm trong từng dòng của `confirmed-items.tsx`; gọi callback `apply` (`changeLine` trong `sale-editor.tsx`) để giải phóng tồn giữ.
 */
import { useState, type FormEvent } from 'react';
import { fmt, type SaleLine } from './sales-api';
/**
 * Component nút và form nhập số lượng cần bỏ cùng lý do cho một dòng món đã xác nhận.
 */
export default function LineChange({ line, maximum, busy, apply }: { line: SaleLine; maximum: number; busy: boolean; apply: (body: { lineId: string; quantity: string; reason: string }) => Promise<boolean> }) {
 const [open,setOpen]=useState(false),[quantity,setQuantity]=useState(String(maximum)),[reason,setReason]=useState('');
 // Gửi yêu cầu giảm/bỏ món lên component cha và đóng form nếu lưu thành công
 async function submit(e:FormEvent){e.preventDefault();if(await apply({lineId:line.id,quantity,reason})){setOpen(false);setReason('');}}
 return <div className="line-change"><button disabled={busy} onClick={()=>{setOpen(!open);setQuantity(String(maximum));}}>Giảm / bỏ món</button>{open&&<form onSubmit={submit}><fieldset disabled={busy}><label>Số lượng cần bỏ<input type="number" min="0.001" step="0.001" max={maximum} value={quantity} required onChange={e=>setQuantity(e.target.value)}/></label><small>Tối đa {fmt(maximum)} đang có trên đơn. Chỉ bỏ phần khách không dùng; lượng này được giải phóng để bán lại.</small><label>Lý do<input required maxLength={500} value={reason} placeholder="Hết món, khách đổi ý…" onChange={e=>setReason(e.target.value)}/></label><div className="dialog-actions"><button type="button" onClick={()=>setOpen(false)}>Quay lại</button><button className="danger">Xác nhận bỏ món</button></div></fieldset></form>}</div>;
}

