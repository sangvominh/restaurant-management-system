'use client';
/**
 * FILE: receipt-detail.tsx
 * VAI TRÒ: Khung xem nhanh chi tiết phiếu nhập kho ở cạnh phải (side peek), hiển thị tổng tiền, dòng hàng, tồn hiện tại, nút ghi sổ/sửa/xóa và công cụ in/xuất Excel.
 * LUỒNG NGHIỆP VỤ: Được mở từ `receipt-workspace.tsx` khi chọn một phiếu trong danh sách; liên kết tới `document-print.tsx` và `warehouse-excel.ts`.
 */

import { DocumentTools } from './document-print';
import { dateTime, money, num, receiptExport, receiptTotal, statusLabel, type Receipt, type ReceiptKind } from './receipt-model';
import { exportSingleReceiptExcel } from './warehouse-excel';

/** Component ngăn xem chi tiết một phiếu nhập kho (nguyên liệu hoặc thành phẩm mua sẵn). */
export default function ReceiptDetail({ receipt, kind, stock, busy, close, edit, post, remove }: {
  receipt: Receipt;
  kind: ReceiptKind;
  stock?: { id: string; stock: string }[];
  busy: boolean;
  close: () => void;
  edit?: () => void;
  post?: () => void;
  remove?: () => void;
}) {
  // Bước 1: Chuẩn bị dữ liệu tổng tiền, thông tin đầu phiếu và bảng dòng hàng dùng chung cho cả hiển thị lẫn in ấn
  // material: cờ phân biệt phiếu nhập NVL (true) với phiếu nhập thành phẩm mua sẵn (false); draft: cờ phiếu đang là bản nháp
  const material = kind === 'material';
  const draft = receipt.status === 'DRAFT';
  // Gọi receiptTotal & money (từ receipt-model.ts) để tính tổng giá trị phiếu và định dạng tiền VNĐ
  const total = money(receiptTotal(receipt.lines));
  // Mảng cặp [nhãn, giá trị] thông tin đầu phiếu; gọi dateTime (từ receipt-model.ts) để định dạng ngày giờ VN
  const fields: [string, string][] = [
    ['Nhà cung cấp', receipt.supplier.name],
    ['Người lập', receipt.createdBy.name],
    ['Ngày lập / nhập', dateTime(receipt.receivedAt)],
  ];
  // Nếu phiếu đã được ghi sổ (POSTED) thì bổ sung thêm dòng người ghi sổ và thời điểm ghi sổ
  if (receipt.postedBy && receipt.postedAt) fields.push(['Ghi sổ', `${receipt.postedBy.name} · ${dateTime(receipt.postedAt)}`]);
  const columns = [material ? 'Nguyên vật liệu / Lô' : 'Thành phẩm / Lô', material ? 'Hạn sử dụng' : 'NSX / HSD', 'Số lượng', 'Đơn giá', 'Thành tiền'];
  // Dựng mảng 2 chiều rows (dùng cho cả bảng hiển thị lẫn truyền vào DocumentTools in A4); gọi num & money (từ receipt-model.ts)
  const rows = receipt.lines.map(line => [
    `${line.item.name}\n${line.lotCode}`,
    [line.manufacturedAt, line.expiryDate].filter(Boolean).join('\n') || '—',
    `${num(line.quantity)} ${line.item.unit?.symbol ?? ''}`,
    money(line.unitPrice),
    money(Number(line.quantity) * Number(line.unitPrice)),
  ]);
  return <aside className="receipt-side-peek" aria-label={`Phiếu nhập ${receipt.code}`}>
    <div className="peek-header">
      <div><span className="peek-eyebrow">{statusLabel(receipt.status)}</span><h3>{receipt.code}</h3></div>
      <button className="peek-close-btn" type="button" onClick={close} aria-label="Đóng chi tiết phiếu">×</button>
    </div>
    <div className="peek-body">
      <div className="peek-total-hero"><span className="peek-total-hero-label">Tổng tiền</span><strong className="peek-total-hero-value">{total}</strong></div>
      <dl className="peek-meta-grid">
        {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {/* Thanh hành động: luôn cho xuất Excel (exportSingleReceiptExcel từ warehouse-excel.ts + receiptExport từ receipt-model.ts); chỉ hiện Sửa/Ghi sổ/Xóa khi phiếu còn ở trạng thái nháp (draft) và được truyền callback tương ứng */}
      <div className="peek-actions-bar">
        <button type="button" disabled={busy} onClick={() => exportSingleReceiptExcel(receiptExport(receipt), kind)}>Xuất phiếu Excel</button>
        {draft && edit && <button type="button" disabled={busy} onClick={edit}>Sửa phiếu / cập nhật số lượng</button>}
        {draft && post && <button type="button" className="primary" disabled={busy} onClick={post}>Ghi sổ nhập kho</button>}
        {draft && remove && <button type="button" className="danger" disabled={busy} onClick={remove}>Xóa nháp</button>}
      </div>
      <div className="peek-lines-wrap">
        <table className="peek-lines-table">
          <thead><tr><th scope="col">{columns[0]}</th><th scope="col">{columns[2]}</th>{stock && <th scope="col">Tồn hiện tại</th>}<th scope="col">{columns[4]}</th></tr></thead>
          <tbody>{receipt.lines.map((line, index) => {
            // Tra cứu số tồn hiện tại của mặt hàng từ prop stock (nếu tài khoản có quyền inventory:view) để đối chiếu ngay trên phiếu
            const itemStock = stock?.find(item => item.id === line.itemId);
            return <tr key={line.id}>
              <td><strong>{line.item.name}</strong><small>{line.lotCode}</small>{line.manufacturedAt && <small>NSX {line.manufacturedAt}</small>}{line.expiryDate && <small>HSD {line.expiryDate}</small>}</td>
              <td>{rows[index][2]}</td>
              {stock && <td>{itemStock ? `${num(itemStock.stock)} ${line.item.unit?.symbol ?? ''}` : '—'}</td>}
              <td>{rows[index][4]}<small>Đơn giá {rows[index][3]}</small></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {receipt.note && <p className="peek-meta-note">{receipt.note}</p>}
      {/* Nhúng DocumentTools (từ document-print.tsx) để hiển thị mã vạch CODE128 và mở cửa sổ in A4/PDF */}
      <DocumentTools disabled={busy} document={{
        title: material ? 'Phiếu nhập kho nguyên vật liệu' : 'Phiếu nhập kho thành phẩm',
        reference: receipt.code,
        status: statusLabel(receipt.status), draft, fields, columns, rows,
        totals: [['Tổng tiền', total]], note: receipt.note,
        signatures: ['Người giao hàng', 'Người nhận hàng', 'Người lập phiếu'],
      }} />
    </div>
  </aside>;
}
