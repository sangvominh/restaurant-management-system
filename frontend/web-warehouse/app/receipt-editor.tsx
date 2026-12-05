'use client';
/**
 * FILE: receipt-editor.tsx
 * VAI TRÒ: Hộp thoại lập mới hoặc sửa phiếu nhập kho nháp (hỗ trợ thêm dòng nhanh, tự sinh mã lô, cộng dồn dòng trùng, tải mẫu & nhập từ file Excel).
 * LUỒNG NGHIỆP VỤ: Được mở từ `receipt-workspace.tsx`; gọi API POST/PUT `receipts` hoặc `product-receipts`, sử dụng `warehouse-picker.tsx`, `warehouse-excel-import.ts`, `warehouse-excel-template.ts`.
 */

import { useRef, useState, type FormEvent } from 'react';
import { api, type CatalogItem } from './catalog-api';
import { money, mergeDraftLines, receiptTotal, type DraftLine, type Receipt, type ReceiptKind } from './receipt-model';
import { PickerField } from './warehouse-picker';
import { parseReceiptExcelFile } from './warehouse-excel-import';
import { downloadReceiptTemplate } from './warehouse-excel-template';
import { stepQuantityValue, suggestLotCode, vietnamTodayIso, type ExcelCatalogItem } from './warehouse-values';
import { Modal } from './workspace-ui';

/** Khởi tạo một dòng hàng trống mặc định (với phiếu thành phẩm tự điền ngày sản xuất là hôm nay). */
function blankLine(kind: ReceiptKind): DraftLine {
  // Gọi vietnamTodayIso (từ warehouse-values.ts) lấy ngày hôm nay; chỉ điền sẵn ngày sản xuất (manufacturedAt) khi lập phiếu thành phẩm mua sẵn
  const today = vietnamTodayIso();
  return {
    itemId: '', lotCode: '', quantity: '1', unitPrice: '',
    manufacturedAt: kind === 'product' ? today : '',
    expiryDate: '',
  };
}

/** Modal lập/sửa phiếu nhập kho dạng nháp với đầy đủ kiểm tra mã lô, hạn sử dụng và nhập Excel. */
export default function ReceiptEditor({ receipt, kind, endpoint, items, suppliers, otherLots, close, saved }: {
  receipt: Receipt | null;
  kind: ReceiptKind;
  endpoint: string;
  items: ExcelCatalogItem[];
  suppliers: CatalogItem[];
  otherLots: Pick<DraftLine, 'itemId' | 'lotCode' | 'expiryDate'>[];
  close: () => void;
  saved: (id: string) => Promise<void>;
}) {
  // usedLotCodes: danh sách mã lô đã tồn tại ở các phiếu nhập khác (truyền qua prop otherLots) để tránh trùng mã lô
  const usedLotCodes = otherLots.map(line => line.lotCode);
  /** Kiểm tra mã lô không bị trùng với các phiếu nhập khác trong hệ thống. */
  function checkLot(itemId: string, lotCode: string, expiryDate: string) {
    // Tìm trong otherLots xem cùng mặt hàng + mã lô này đã xuất hiện ở phiếu khác chưa
    const existing = otherLots.find(line => line.itemId === itemId && line.lotCode.toUpperCase() === lotCode.toUpperCase());
    if (!existing) return;
    // Nếu trùng lô nhưng khác HSD thì nhắc rõ HSD của phiếu cũ, ngược lại yêu cầu đổi mã lô mới
    if (existing.expiryDate !== expiryDate) throw new Error(`Lô ${lotCode} đã thuộc phiếu khác với HSD ${existing.expiryDate || 'chưa xác định'}.`);
    throw new Error(`Lô ${lotCode} đã thuộc phiếu khác. Chọn mã lô mới.`);
  }
  // material: cờ phân biệt phiếu NVL hay thành phẩm; supplierId/note/lines: dữ liệu đầu & chi tiết phiếu đang soạn
  const material = kind === 'material';
  const [supplierId, setSupplierId] = useState(receipt?.supplierId || '');
  const [note, setNote] = useState(receipt?.note || '');
  const [lines, setLines] = useState<DraftLine[]>(receipt?.lines || []);
  // quick: dữ liệu dòng đang nhập ở thanh thêm nhanh; lineBeingEdited: vị trí dòng đang sửa (undefined = đang thêm mới)
  const [quick, setQuick] = useState(() => blankLine(kind));
  const [lineBeingEdited, setLineBeingEdited] = useState<number>();
  // busy: khóa form khi đang đọc Excel/lưu API; error/notice: thông báo lỗi và thông báo trạng thái gộp dòng
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // upload: ref tới thẻ <input type="file"> ẩn; selected: mặt hàng đang được chọn ở thanh thêm nhanh
  const upload = useRef<HTMLInputElement>(null);
  const selected = items.find(item => item.id === quick.itemId);

  /** Sinh mã lô tự động theo chuẩn LO-{MA}-{YYYYMMDD}-{STT}; nếu phiếu đã có dòng cùng mặt hàng & HSD thì dùng lại mã lô đó để cộng dồn. */
  function autoCode(item?: ExcelCatalogItem) {
    if (!item) return '';
    // Gọi vietnamTodayIso (từ warehouse-values.ts) ghép tiền tố mã lô của ngày hôm nay
    const prefix = `LO-${item.code}-${vietnamTodayIso().replaceAll('-', '')}-`;
    // Loại trừ chính dòng đang sửa (nếu có) trước khi tìm dòng cùng mặt hàng + cùng HSD trong phiếu
    const otherLines = lines.filter((_, idx) => idx !== lineBeingEdited);
    const same = otherLines.find(line => line.itemId === item.id && line.lotCode.startsWith(prefix) && line.expiryDate === quick.expiryDate);
    if (same) return same.lotCode;
    // Nếu chưa có dòng trùng trong phiếu, gọi suggestLotCode (từ warehouse-values.ts) để tăng số thứ tự không đụng mọi lô đã dùng
    return suggestLotCode([...usedLotCodes, ...otherLines.map(line => line.lotCode)], item.code || item.id);
  }

  /** Cập nhật mặt hàng đang chọn ở thanh thêm nhanh và tự điền đơn giá gợi ý (ưu tiên giá dòng trùng trong phiếu hoặc giá nhập gần nhất). */
  function selectItem(item: ExcelCatalogItem | undefined) {
    const lotCode = autoCode(item);
    // Kiểm tra trong mảng lines xem đã có dòng cùng mặt hàng + mã lô/HSD chưa để tái sử dụng đúng đơn giá đó (tránh lỗi lệch giá khi gộp)
    const matching = lines.find(line => line.itemId === item?.id && line.lotCode.toUpperCase() === lotCode.toUpperCase()
      && (lotCode || line.expiryDate === quick.expiryDate));
    setQuick({ ...quick, itemId: item?.id ?? '', unitPrice: matching?.unitPrice ?? item?.defaultPrice ?? '' });
  }

  /** Kiểm tra hợp lệ dòng đang nhập ở thanh thêm nhanh và gộp vào danh sách dòng hàng của phiếu. */
  function addLine() {
    setError('');
    setNotice('');
    try {
      // Bước 1: Kiểm tra mặt hàng, định dạng số lượng/đơn giá và điều kiện NSX/HSD
      if (!selected) throw new Error('Chọn mặt hàng đang hoạt động trước khi thêm dòng.');
      if (!/^\d{1,15}(?:\.\d{1,3})?$/.test(quick.quantity) || Number(quick.quantity) <= 0) throw new Error('Số lượng phải lớn hơn 0 và có tối đa 3 số lẻ.');
      if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(quick.unitPrice)) throw new Error('Nhập đơn giá, tối đa 2 số lẻ.');
      if (!material && (!quick.manufacturedAt || !quick.expiryDate)) throw new Error('Nhập ngày sản xuất và hạn sử dụng.');
      const today = vietnamTodayIso();
      if (!material && (quick.manufacturedAt > today || quick.expiryDate < today || quick.expiryDate < quick.manufacturedAt)) {
        throw new Error('Ngày sản xuất không được ở tương lai. Hạn sử dụng phải chưa hết hạn và từ ngày sản xuất trở đi.');
      }
      // Bước 2: Mã lô luôn tự sinh duy nhất theo chuẩn LO-{MA_HANG}-{YYYYMMDD}-{STT}; cùng mặt hàng + HSD sẽ tự cộng dồn
      const lotCode = autoCode(selected);
      checkLot(selected.id, lotCode, quick.expiryDate);
      const line = { ...quick, lotCode, autoLot: true };
      // Tách danh sách dòng còn lại (bỏ dòng đang sửa nếu có), rồi gọi mergeDraftLines (từ receipt-model.ts) để gộp/cộng dồn số lượng
      const existing = lines.filter((_, index) => lineBeingEdited !== index);
      const combined = mergeDraftLines(existing, [line]);
      setLines(combined);
      // Nếu tổng số dòng không tăng sau khi gộp nghĩa là đã cộng dồn vào dòng trùng; ngược lại thông báo thêm mới hoặc cập nhật
      setNotice(combined.length === existing.length ? 'Đã cộng dồn số lượng vào dòng cùng mặt hàng và hạn sử dụng.' : lineBeingEdited === undefined ? `Đã thêm dòng hàng (Mã lô tự sinh: ${lotCode}).` : 'Đã cập nhật dòng hàng.');
      setQuick(blankLine(kind));
      setLineBeingEdited(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thêm được dòng hàng');
    }
  }

  /** Đọc file Excel (.xlsx), kiểm tra trùng lô với phiếu khác và gộp toàn bộ dòng hợp lệ vào phiếu hiện tại. */
  async function importExcel(file: File) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      // Bước 1: Kiểm tra đuôi file .xlsx và gọi parseReceiptExcelFile (từ warehouse-excel-import.ts) đọc + đối khớp danh mục trên RAM
      if (!/\.xlsx$/i.test(file.name)) throw new Error('Chọn tệp Excel có đuôi .xlsx.');
      const result = await parseReceiptExcelFile(file, kind, items, usedLotCodes, lines);
      // Bước 2: Với các dòng có mã lô gõ tay trong Excel (!autoLot), kiểm tra không trùng với các phiếu nhập khác
      for (const line of result.lines) if (!line.autoLot) checkLot(line.itemId, line.lotCode, line.expiryDate);
      // Bước 3: Gọi mergeDraftLines (từ receipt-model.ts) gộp các dòng Excel vào danh sách lines hiện có trên phiếu và báo tổng số dòng đã cộng dồn/bỏ qua
      const combined = mergeDraftLines(lines, result.lines.map(line => ({ ...line, manufacturedAt: material ? '' : line.manufacturedAt })));
      setLines(combined);
      const merged = result.mergedInFile + lines.length + result.lines.length - combined.length;
      setNotice(`Đã nhập ${result.lines.length + result.mergedInFile} dòng từ Excel. Cộng dồn ${merged} dòng trùng.${result.skippedRows.length ? ` Bỏ qua ${result.skippedRows.length} dòng (${result.skippedRows.slice(0, 4).join(', ')}).` : ''}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không đọc được tệp Excel');
    } finally {
      setBusy(false);
    }
  }

  /** Kiểm tra đầy đủ nhà cung cấp, dòng hàng rồi gọi API lưu phiếu nháp (POST tạo mới hoặc PUT cập nhật). */
  // [REALTIME-SYNC]: Ghi nghiệp vụ xuống DB và đồng bộ lại dữ liệu thực tế ngay lập tức (không dùng cache cũ trong phiên làm việc)
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!supplierId || !lines.length) {
      setError('Chọn nhà cung cấp và thêm ít nhất một dòng hàng.');
      return;
    }
    if (quick.itemId || lineBeingEdited !== undefined) {
      setError('Dòng đang nhập chưa có trong phiếu. Bấm Thêm dòng hoặc bỏ chọn mặt hàng trước khi lưu.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      // Gọi api (từ catalog-api.ts): nếu đang sửa phiếu cũ (receipt != null) thì gửi PUT, ngược lại POST tạo phiếu nháp mới; lotCode để trống nếu dùng autoLot để backend tự sinh chính thức
      const result = await api<{ id: string }>(receipt ? `${endpoint}/${receipt.id}` : endpoint, receipt ? 'PUT' : 'POST', {
        supplierId, note,
        lines: lines.map(line => ({
          ...(material ? { id: line.id, materialId: line.itemId } : { productId: line.itemId, manufacturedAt: line.manufacturedAt }),
          lotCode: line.autoLot ? '' : line.lotCode, expiryDate: line.expiryDate, quantity: line.quantity, unitPrice: line.unitPrice,
        })),
      });
      // Gọi callback saved(id) của ReceiptWorkspace để tải lại danh sách phiếu mới từ DB và chọn sẵn phiếu vừa lưu
      await saved(result.id);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không lưu được phiếu');
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={receipt ? `Sửa phiếu ${receipt.code}` : 'Lập phiếu nhập kho'} onClose={close} locked={busy}>
    <form className="receipt-form-shell" onSubmit={submit}>
      <fieldset disabled={busy}>
        <div className="receipt-form-top">
          <PickerField title="Nhà cung cấp" items={suppliers} value={supplierId} onSelect={item => setSupplierId(item?.id ?? '')} />
          <label className="field">Ghi chú<input maxLength={1000} value={note} onChange={event => setNote(event.target.value)} /></label>
        </div>
        <section className="quick-add-box" aria-label="Thêm dòng hàng" onKeyDown={event => {
          if (event.key === 'Enter' && event.target instanceof HTMLInputElement && quick.itemId) {
            event.preventDefault();
            addLine();
          }
        }}>
          <div className="quick-add-header">
            <div className="quick-add-title-row">
              <strong>{lineBeingEdited === undefined ? 'Thêm dòng hàng' : `Sửa dòng ${lineBeingEdited + 1}`}</strong>
              <span className="auto-lot-pill">
                Mã lô tự sinh: <code>{selected ? autoCode(selected) : 'Chọn mặt hàng'}</code>
              </span>
            </div>
            <div className="quick-add-excel-btns">
              <button type="button" onClick={() => downloadReceiptTemplate(kind, items, suppliers, usedLotCodes)}>Tải mẫu Excel (.xlsx)</button>
              <button type="button" disabled={lineBeingEdited !== undefined} onClick={() => upload.current?.click()}>Nhập từ Excel (.xlsx)</button>
              <input hidden ref={upload} type="file" accept=".xlsx" onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void importExcel(file);
              }} />
            </div>
          </div>
          <div className={`quick-add-grid${material ? '' : ' product-mode'}`}>
            <PickerField title={material ? 'Nguyên vật liệu' : 'Thành phẩm'} items={items} value={quick.itemId} onSelect={selectItem} />
            <label className="field">Số lượng {selected?.unitSymbol && `(${selected.unitSymbol})`}<input type="number" step="any" value={quick.quantity} onChange={event => setQuick({ ...quick, quantity: event.target.value })} /></label>
            <label className="field">Đơn giá (₫)<input type="number" step="any" placeholder="0" value={quick.unitPrice} onChange={event => setQuick({ ...quick, unitPrice: event.target.value })} /></label>
            {!material && <label className="field">Ngày sản xuất<input type="date" value={quick.manufacturedAt} onChange={event => setQuick({ ...quick, manufacturedAt: event.target.value })} /></label>}
            <label className="field">Hạn sử dụng<input type="date" value={quick.expiryDate} onChange={event => setQuick({ ...quick, expiryDate: event.target.value })} /></label>
            <div className="quick-add-submit-cell">
              <button className="primary quick-add-btn" type="button" onClick={addLine}>{lineBeingEdited === undefined ? '+ Thêm dòng' : 'Cập nhật'}</button>
              {lineBeingEdited !== undefined && <button type="button" onClick={() => { setLineBeingEdited(undefined); setQuick(blankLine(kind)); }}>Hủy</button>}
            </div>
          </div>
        </section>
        {notice && <p className="accumulate-notice" role="status">{notice}</p>}
        <div className="editor-lines-wrap">
          <table className="editor-lines-table">
            <thead><tr><th>Mặt hàng / Lô</th><th>Số lượng</th><th>Đơn giá (₫)</th><th>Thành tiền</th><th><span className="sr-only">Thao tác</span></th></tr></thead>
            <tbody>{lines.map((line, index) => {
              const original = receipt?.lines.find(old => old.id === line.id)?.item;
              const item = items.find(item => item.id === line.itemId);
              function patch(fields: Partial<DraftLine>) {
                setLines(current => current.map((row, position) => position === index ? { ...row, ...fields } : row));
              }
              return <tr key={line.id || `${line.itemId}:${line.lotCode}:${line.expiryDate}`}>
                <td><strong>{item?.name || original?.name}</strong><small>{line.lotCode || 'Mã lô tự cấp'}</small>{line.expiryDate && <small>HSD {line.expiryDate}</small>}</td>
                <td><div className="qty-stepper compact">
                  <button type="button" disabled={lineBeingEdited === index} aria-label={`Giảm số lượng dòng ${index + 1}`} onClick={() => patch({ quantity: stepQuantityValue(line.quantity, -1) })}>−</button>
                  <input required type="number" disabled={lineBeingEdited === index} min="0.001" step="0.001" aria-label={`Số lượng dòng ${index + 1}`} value={line.quantity} onChange={event => patch({ quantity: event.target.value })} />
                  <button type="button" disabled={lineBeingEdited === index} aria-label={`Tăng số lượng dòng ${index + 1}`} onClick={() => patch({ quantity: stepQuantityValue(line.quantity, 1) })}>+</button>
                </div></td>
                <td><input required type="number" disabled={lineBeingEdited === index} min="0" step="0.01" aria-label={`Đơn giá dòng ${index + 1}`} value={line.unitPrice} onChange={event => patch({ unitPrice: event.target.value })} /></td>
                <td>{money(Number(line.quantity) * Number(line.unitPrice))}</td>
                <td><div className="receipt-line-actions">
                  <button type="button" className="line-btn-edit" disabled={lineBeingEdited !== undefined || Boolean(quick.itemId)} onClick={() => { setLineBeingEdited(index); setQuick(line); }}>Sửa</button>
                  <button type="button" className="line-btn-delete" disabled={lineBeingEdited !== undefined} onClick={() => setLines(current => current.filter((_, position) => position !== index))}>Xóa</button>
                </div></td>
              </tr>;
            })}</tbody>
          </table>
          {!lines.length && <p className="empty">Chưa thêm dòng hàng.</p>}
        </div>
        <div className="editor-summary-bar"><span>Tổng tiền</span><strong>{money(receiptTotal(lines))}</strong></div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions"><button type="button" onClick={close}>Hủy</button><button className="primary" type="submit">{busy ? 'Đang xử lý…' : 'Lưu phiếu nháp'}</button></div>
      </fieldset>
    </form>
  </Modal>;
}
