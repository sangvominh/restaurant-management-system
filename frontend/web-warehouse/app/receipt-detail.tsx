'use client';

import { DocumentTools } from './document-print';
import { dateTime, money, num, receiptExport, receiptTotal, statusLabel, type Receipt, type ReceiptKind } from './receipt-model';
import { exportSingleReceiptExcel } from './warehouse-excel';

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
  const material = kind === 'material';
  const draft = receipt.status === 'DRAFT';
  const total = money(receiptTotal(receipt.lines));
  const fields: [string, string][] = [
    ['Nhà cung cấp', receipt.supplier.name],
    ['Người lập', receipt.createdBy.name],
    ['Ngày lập / nhập', dateTime(receipt.receivedAt)],
  ];
  if (receipt.postedBy && receipt.postedAt) fields.push(['Ghi sổ', `${receipt.postedBy.name} · ${dateTime(receipt.postedAt)}`]);
  const columns = [material ? 'Nguyên vật liệu / Lô' : 'Thành phẩm / Lô', material ? 'Hạn sử dụng' : 'NSX / HSD', 'Số lượng', 'Đơn giá', 'Thành tiền'];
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
