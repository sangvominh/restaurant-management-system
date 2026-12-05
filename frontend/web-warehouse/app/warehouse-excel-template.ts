/**
 * FILE: warehouse-excel-template.ts
 * VAI TRÒ: Sinh và tải xuống file Excel (.xlsx) mẫu nhập kho gồm 3 sheet: `MauNhapKho` (dữ liệu mẫu), `DanhMucHang` và `DanhMucNCC` để tra cứu nhanh.
 * LUỒNG NGHIỆP VỤ: Được gọi từ nút "Tải mẫu Excel (.xlsx)" trong `receipt-editor.tsx`.
 */
import * as XLSX from 'xlsx';
import { plusDaysIso, vietnamTodayIso, type ExcelCatalogItem } from './warehouse-values';

// Tải file Excel (.xlsx) mẫu có điền sẵn mã hàng thực tế từ danh mục hiện hành để test trong 5 giây
export function downloadReceiptTemplate(
  kind: 'material' | 'product',
  catalogItems: ExcelCatalogItem[],
  suppliers: { code?: string; name: string }[] = [],
  usedLotCodes?: Iterable<string>,
): void {
  // Bước 1: Tạo các dòng mẫu lấy từ 3 mặt hàng đầu tiên trong danh mục (hoặc dữ liệu mẫu mặc định nếu danh mục trống)
  const today = vietnamTodayIso();
  const defaultExpiry = plusDaysIso(today, 180);
  const sampleLot = '';
  const sampleItems = catalogItems.slice(0, 3);

  const sampleRows = sampleItems.length
    ? sampleItems.map((item, idx) => {
        const basePrice = item.defaultPrice ? Math.max(0, Number(item.defaultPrice)) : (idx + 1) * 25000;
        if (kind === 'product') {
          return {
            'Mã hàng': item.code || '',
            'Tên hàng': item.name,
            'Đơn vị': item.unitSymbol || '',
            'Mã lô': sampleLot,
            'Số lượng': (idx + 1) * 10,
            'Đơn giá': basePrice,
            'Ngày sản xuất': today,
            'Hạn sử dụng': defaultExpiry,
          };
        }
        return {
          'Mã hàng': item.code || '',
          'Tên hàng': item.name,
          'Đơn vị': item.unitSymbol || '',
          'Mã lô': sampleLot,
          'Số lượng': (idx + 1) * 5,
          'Đơn giá': basePrice,
          'Hạn sử dụng': defaultExpiry,
        };
      })
    : [
        kind === 'product'
          ? {
              'Mã hàng': 'TP001',
              'Tên hàng': 'Thành phẩm mẫu',
              'Đơn vị': 'lon',
              'Mã lô': sampleLot,
              'Số lượng': 24,
              'Đơn giá': 12000,
              'Ngày sản xuất': today,
              'Hạn sử dụng': defaultExpiry,
            }
          : {
              'Mã hàng': 'NVL001',
              'Tên hàng': 'Nguyên vật liệu mẫu',
              'Đơn vị': 'kg',
              'Mã lô': sampleLot,
              'Số lượng': 10,
              'Đơn giá': 35000,
              'Hạn sử dụng': defaultExpiry,
            },
      ];

  // Bước 2: Ghép sheet mẫu nhập kho + 2 sheet danh mục tham chiếu (Hàng hóa & Nhà cung cấp) rồi tải file .xlsx xuống
  const wb = XLSX.utils.book_new();
  const wsMain = XLSX.utils.json_to_sheet(sampleRows);
  wsMain['!cols'] = [
    { wch: 16 },
    { wch: 28 },
    { wch: 10 },
    { wch: 18 },
    { wch: 12 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMain, 'MauNhapKho');

  const refRows = catalogItems.map(item => ({
    'Mã hàng hợp lệ': item.code || '',
    'Tên hàng hóa': item.name,
    'Đơn vị cơ sở': item.unitSymbol || '',
  }));
  if (refRows.length) {
    const wsRef = XLSX.utils.json_to_sheet(refRows);
    wsRef['!cols'] = [{ wch: 18 }, { wch: 32 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsRef, 'DanhMucHang');
  }

  if (suppliers.length) {
    const wsSup = XLSX.utils.json_to_sheet(
      suppliers.map(s => ({ 'Mã NCC': s.code || '', 'Tên nhà cung cấp': s.name })),
    );
    wsSup['!cols'] = [{ wch: 16 }, { wch: 34 }];
    XLSX.utils.book_append_sheet(wb, wsSup, 'DanhMucNCC');
  }

  const fileName = kind === 'product' ? 'Mau_Phieu_Nhap_Thanh_Pham.xlsx' : 'Mau_Phieu_Nhap_NVL.xlsx';
  XLSX.writeFile(wb, fileName);
}
