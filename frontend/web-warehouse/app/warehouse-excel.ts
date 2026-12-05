/**
 * FILE: warehouse-excel.ts
 * VAI TRÒ: Cung cấp các hàm xuất file Excel (.xlsx) cho danh sách phiếu nhập, chi tiết 1 phiếu nhập và bảng tồn kho hiện tại.
 * LUỒNG NGHIỆP VỤ: Được gọi từ `receipt-workspace.tsx`, `receipt-detail.tsx` và `stock-dashboard.tsx`.
 */
import * as XLSX from 'xlsx';
import { vietnamTodayIso } from './warehouse-values';

export interface ExportReceiptLine {
  lotCode: string;
  itemCode: string;
  itemName: string;
  unitSymbol: string;
  manufacturedAt?: string | null;
  expiryDate?: string | null;
  quantity: number;
  unitPrice: number;
}

export interface ExportReceiptSummary {
  code: string;
  supplierName: string;
  supplierCode?: string;
  createdByName: string;
  receivedAt: string;
  statusLabel: string;
  note?: string | null;
  lines: ExportReceiptLine[];
}

// Xuất danh sách phiếu nhập kèm sheet chi tiết dòng hàng ra file Excel (.xlsx)
export function exportReceiptsListExcel(
  receipts: ExportReceiptSummary[],
  kind: 'material' | 'product',
): void {
  // Bước 1: Tạo mảng dòng tổng hợp cho sheet 1 (DanhSachPhieuNhap), tính tổng tiền từng phiếu và làm tròn 2 số lẻ
  const summaryRows = receipts.map((r, idx) => {
    const totalAmount = r.lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
    return {
      STT: idx + 1,
      'Mã phiếu': r.code,
      'Nhà cung cấp': r.supplierCode ? `${r.supplierCode} - ${r.supplierName}` : r.supplierName,
      'Người lập': r.createdByName,
      'Ngày nhập': r.receivedAt,
      'Trạng thái': r.statusLabel,
      'Số dòng hàng': r.lines.length,
      'Tổng tiền (VND)': Math.round(totalAmount * 100) / 100,
      'Ghi chú': r.note || '',
    };
  });

  // Bước 2: Trải phẳng toàn bộ dòng hàng của tất cả phiếu vào sheet 2 (ChiTietDongNhap); chỉ thêm cột NSX khi kind === 'product'
  const detailRows: Record<string, string | number>[] = [];
  for (const r of receipts) {
    for (const l of r.lines) {
      detailRows.push({
        'Mã phiếu': r.code,
        'Nhà cung cấp': r.supplierName,
        'Trạng thái': r.statusLabel,
        'Mã lô': l.lotCode,
        'Mã hàng': l.itemCode,
        'Tên hàng': l.itemName,
        'ĐVT': l.unitSymbol,
        ...(kind === 'product' ? { NSX: l.manufacturedAt || '' } : {}),
        HSD: l.expiryDate || 'Không có',
        'Số lượng': l.quantity,
        'Đơn giá (VND)': l.unitPrice,
        'Thành tiền (VND)': Math.round(l.quantity * l.unitPrice * 100) / 100,
      });
    }
  }

  // Bước 3: Khởi tạo workbook XLSX, gắn thêm dòng "Tổng cộng" vào cuối sheet 1 và thiết lập độ rộng cột (!cols)
  const wb = XLSX.utils.book_new();
  const total = summaryRows.reduce((sum, row) => sum + row['Tổng tiền (VND)'], 0);
  const wsSummary = XLSX.utils.json_to_sheet<Record<string, string | number>>([
    ...summaryRows,
    { 'Mã phiếu': 'Tổng cộng', 'Tổng tiền (VND)': Math.round(total * 100) / 100 },
  ]);
  wsSummary['!cols'] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 28 },
    { wch: 20 },
    { wch: 20 },
    { wch: 18 },
    { wch: 13 },
    { wch: 18 },
    { wch: 26 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'DanhSachPhieuNhap');

  // Nếu có dòng chi tiết thì gắn thêm sheet ChiTietDongNhap vào workbook
  if (detailRows.length) {
    const wsDetail = XLSX.utils.json_to_sheet(detailRows);
    wsDetail['!cols'] = [
      { wch: 22 },
      { wch: 24 },
      { wch: 16 },
      { wch: 18 },
      { wch: 14 },
      { wch: 26 },
      { wch: 10 },
      { wch: 14 },
      { wch: 14 },
      { wch: 12 },
      { wch: 15 },
      { wch: 18 },
    ];
    XLSX.utils.book_append_sheet(wb, wsDetail, 'ChiTietDongNhap');
  }

  // Bước 4: Gọi vietnamTodayIso (từ warehouse-values.ts) lấy ngày hôm nay ghép vào tên file rồi kích hoạt tải file .xlsx
  const stamp = vietnamTodayIso().replaceAll('-', '');
  const prefix = kind === 'product' ? 'DS_Phieu_Nhap_TP' : 'DS_Phieu_Nhap_NVL';
  XLSX.writeFile(wb, `${prefix}_${stamp}.xlsx`);
}

// Xuất riêng 1 phiếu nhập đang xem ở Side Peek ra file Excel (.xlsx)
export function exportSingleReceiptExcel(
  doc: ExportReceiptSummary,
  kind: 'material' | 'product',
): void {
  // Bước 1: Tính tổng tiền toàn phiếu và dựng mảng 2 chiều (AOA) phần tiêu đề + thông tin đầu phiếu + dòng header bảng
  const totalAmount = doc.lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
  const rows: (string | number)[][] = [
    [kind === 'product' ? 'PHIẾU NHẬP KHO THÀNH PHẨM MUA SẴN' : 'PHIẾU NHẬP KHO NGUYÊN VẬT LIỆU'],
    ['Mã phiếu:', doc.code, '', 'Trạng thái:', doc.statusLabel],
    ['Nhà cung cấp:', doc.supplierName, '', 'Người lập:', doc.createdByName],
    ['Ngày lập / nhập:', doc.receivedAt, '', 'Tổng tiền (VND):', Math.round(totalAmount * 100) / 100],
    ...(doc.note ? [['Ghi chú:', doc.note]] : []),
    [],
    kind === 'product'
      ? ['STT', 'Mã lô', 'Mã hàng', 'Tên thành phẩm', 'ĐVT', 'NSX', 'HSD', 'Số lượng', 'Đơn giá (VND)', 'Thành tiền (VND)']
      : ['STT', 'Mã lô', 'Mã hàng', 'Tên nguyên vật liệu', 'ĐVT', 'HSD', 'Số lượng', 'Đơn giá (VND)', 'Thành tiền (VND)'],
  ];

  // Bước 2: Đẩy từng dòng hàng vào mảng rows (nhánh if có thêm cột NSX cho thành phẩm, nhánh else bỏ cột NSX cho NVL)
  doc.lines.forEach((l, index) => {
    const lineTotal = Math.round(l.quantity * l.unitPrice * 100) / 100;
    if (kind === 'product') {
      rows.push([
        index + 1,
        l.lotCode,
        l.itemCode,
        l.itemName,
        l.unitSymbol,
        l.manufacturedAt || '',
        l.expiryDate || '',
        l.quantity,
        l.unitPrice,
        lineTotal,
      ]);
    } else {
      rows.push([
        index + 1,
        l.lotCode,
        l.itemCode,
        l.itemName,
        l.unitSymbol,
        l.expiryDate || 'Không có',
        l.quantity,
        l.unitPrice,
        lineTotal,
      ]);
    }
  });

  // Bước 3: Chèn dòng tổng cộng căn đúng cột Thành tiền (cột 10 với thành phẩm, cột 9 với NVL) rồi xuất file .xlsx
  rows.push([]);
  if (kind === 'product') {
    rows.push(['', '', '', '', '', '', '', '', 'TỔNG CỘNG:', Math.round(totalAmount * 100) / 100]);
  } else {
    rows.push(['', '', '', '', '', '', '', 'TỔNG CỘNG:', Math.round(totalAmount * 100) / 100]);
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 20 },
    { wch: 15 },
    { wch: 28 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'PhieuNhapKho');
  XLSX.writeFile(wb, `PhieuNhap_${doc.code}.xlsx`);
}

/** Xuất bảng tồn kho hiện tại (NVL hoặc thành phẩm) ra file Excel (.xlsx) gồm 1 sheet `TonKho`. */
export function exportStockExcel(rows: {
  code: string;
  name: string;
  category: string;
  unit: string;
  stock: string;
  usable?: string;
  expired?: string;
  storeStock?: string;
  minimum?: string;
}[], kind: 'materials' | 'products') {
  // Chuyển danh sách tồn kho thành sheet Excel (cột cuối là "Tồn tối thiểu" nếu xem NVL, hoặc "Tồn cửa hàng" nếu xem thành phẩm)
  const sheet = XLSX.utils.json_to_sheet(rows.map(row => ({
    'Mã hàng': row.code,
    'Tên hàng': row.name,
    'Phân loại': row.category,
    'Đơn vị': row.unit,
    'Tồn kho': Number(row.stock),
    'Còn hạn': Number(row.usable || 0),
    'Hết hạn': Number(row.expired || 0),
    ...(kind === 'materials' ? { 'Tồn tối thiểu': Number(row.minimum || 0) } : { 'Tồn cửa hàng': Number(row.storeStock || 0) }),
  })));
  sheet['!cols'] = [{ wch: 16 }, { wch: 28 }, { wch: 20 }, { wch: 10 }, ...Array.from({ length: 4 }, () => ({ wch: 16 }))];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'TonKho');
  // Gọi vietnamTodayIso (từ warehouse-values.ts) gắn ngày xuất vào tên file
  XLSX.writeFile(book, `TonKho_${kind === 'materials' ? 'NVL' : 'TP'}_${vietnamTodayIso()}.xlsx`);
}
