'use client';
import { confirmDialog } from './confirm-dialog';
/**
 * FILE: payroll-manager.tsx
 * VAI TRÒ: Màn hình quản lý Bảng lương hàng tháng theo bố cục Main–Subform (danh sách kỳ lương bên trái, bảng chi tiết dòng lương nhân viên bên phải), hỗ trợ tự tính lương + thưởng 2% doanh số, sửa nháp, chốt lương, xóa nháp, xuất Excel và in PDF.
 * LUỒNG NGHIỆP VỤ: Phân hệ Bảng lương -> gọi API `payrolls/generate`, `PUT/DELETE payrolls/:id`, `POST payrolls/:id/finalize`; liên kết `payroll-lines.tsx`, `payroll-print.ts` và `admin-excel.ts`.
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { api, type PayrollSheetDto } from './admin-api';
import { exportPayrollToExcel, formatVnd } from './admin-excel';
import { Icon } from './admin-ui';
import { openPayrollPrintWindow } from './payroll-print';
import PayrollLines, { type EditablePayrollLine, type PayrollAmountField } from './payroll-lines';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

// Mảng rỗng tái sử dụng để tránh tạo tham chiếu mảng mới mỗi lần render
const emptyLines: EditablePayrollLine[] = [];

// Tính lương thực lĩnh của một nhân viên theo công thức chuẩn: (Lương CB * Ngày công / 26) + Phụ cấp + Thưởng DS - Khấu trừ
function calcNet(
  workDays: number,
  baseSalary: number,
  allowance: number,
  salesBonus: number,
  deduction: number,
): number {
  const raw = (baseSalary * Number(workDays)) / 26 + allowance + salesBonus - deduction;
  return Math.max(0, Math.round(raw));
}

/**
 * Component quản lý Bảng lương (`PayrollManager`).
 * Nhận danh sách kỳ lương `sheets` từ `AdminRecords` và callback `onReload` để đồng bộ sau mỗi thao tác ghi.
 */
export default function PayrollManager({
  sheets,
  onReload,
}: {
  sheets: PayrollSheetDto[];
  onReload: () => Promise<void>;
}) {
  // Lấy tháng/năm hiện tại làm giá trị mặc định cho thanh tạo kỳ lương mới
  const now = new Date();
  // Nhóm state điều khiển thanh "Tạo kỳ lương tháng": đóng/mở, tháng, năm, lương cơ bản mặc định, ghi chú
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [genMonth, setGenMonth] = useState<number>(now.getMonth() + 1);
  const [genYear, setGenYear] = useState<number>(now.getFullYear());
  const [genBaseSalary, setGenBaseSalary] = useState<number>(7_000_000);
  const [genNote, setGenNote] = useState<string>('');

  // Nhóm state lọc bảng trái (`search`, `statusFilter`), ID kỳ lương đang chọn (`selectedId`) và cờ đóng subform (`detailClosed`)
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string>(sheets[0]?.id || '');
  const [detailClosed, setDetailClosed] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);

  // State lưu bản nháp đang chỉnh sửa trên UI (`draft`) gắn theo tham chiếu `activeSheet` để tự hủy khi đổi kỳ lương
  const [draft, setDraft] = useState<{
    sheet: PayrollSheetDto | null;
    note: string;
    lines: EditablePayrollLine[];
  }>();
  // State khóa nút khi đang gọi API (`busy`), thông báo lỗi (`error`) và thông báo thành công (`notice`)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // [REUSE-LIST-SEARCH]: Lọc nhanh danh sách bảng lương trên RAM theo từ khóa mã kỳ, tháng/năm, người lập và trạng thái
  const filteredSheets = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('vi');
    return sheets.filter((sheet) => {
      // Nhánh 1: Nếu người dùng chọn lọc trạng thái (DRAFT / FINALIZED) thì loại các bảng không khớp
      if (statusFilter && sheet.status !== statusFilter) {
        return false;
      }
      // Nhánh 2: Nếu ô tìm kiếm trống thì giữ lại toàn bộ các bảng qua bộ lọc trạng thái
      if (!q) {
        return true;
      }
      // Nhánh 3: Ghép mã kỳ, chuỗi tháng/năm, tên người lập, ghi chú và tên các nhân viên trong bảng để so khớp từ khóa
      const periodText = `${String(sheet.month).padStart(2, '0')}/${sheet.year} ${sheet.month}/${sheet.year}`;
      const empNames = sheet.lines.map((l) => `${l.employee.code} ${l.employee.name}`).join(' ');
      const haystack = `${sheet.code} ${periodText} ${sheet.createdBy.name} ${sheet.note} ${empNames}`.toLocaleLowerCase(
        'vi',
      );
      return haystack.includes(q);
    });
  }, [sheets, search, statusFilter]);

  // Xác định kỳ lương đang hiển thị bên phải: ưu tiên `selectedId`, nếu bị lọc mất thì lấy dòng đầu tiên trong `filteredSheets`
  const activeSheet = useMemo(() => {
    return (
      filteredSheets.find((s) => s.id === selectedId) ||
      filteredSheets[0] ||
      null
    );
  }, [filteredSheets, selectedId]);

  // Nếu người dùng đã chỉnh sửa kỳ `activeSheet` thì lấy từ `draft`, ngược lại lấy dữ liệu gốc từ DB
  const activeDraft = draft?.sheet === activeSheet ? draft : undefined;
  const draftNote = activeDraft?.note ?? activeSheet?.note ?? '';
  const draftLines = activeDraft?.lines ?? activeSheet?.lines ?? emptyLines;

  // Gắn phím tắt toàn cục: Escape để đóng khung chi tiết, Ctrl+K hoặc '/' để nhảy vào ô tìm kiếm
  useEffect(() => {
    function navigate(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented) return;
      // Nhấn Escape sẽ đóng khung chi tiết bên phải
      if (event.key === 'Escape') setDetailClosed(true);
      // Kiểm tra xem con trỏ có đang gõ trong input/select không để không cướp phím '/'
      const target = event.target;
      const typing = target instanceof HTMLElement
        && target.matches('input, select, textarea, [contenteditable="true"], [role="combobox"], [role="listbox"], [role="option"]');
      if ((event.ctrlKey && event.key.toLowerCase() === 'k') || (!typing && event.key === '/')) {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    window.addEventListener('keydown', navigate);
    return () => window.removeEventListener('keydown', navigate);
  }, []);

  // Chọn một kỳ lương ở bảng bên trái và mở khung chi tiết bên phải
  function selectSheet(id: string) {
    setSelectedId(id);
    setDetailClosed(false);
  }

  /** Điều hướng nhanh bảng Main bằng phím mũi tên và Enter. */
  function handleMainKeyDown(event: KeyboardEvent<HTMLTableElement>) {
    if (!filteredSheets.length) return;
    // Nhấn Enter: mở lại khung chi tiết của kỳ lương đang chọn
    if (event.key === 'Enter' && activeSheet) {
      event.preventDefault();
      setDetailClosed(false);
      return;
    }
    // Bỏ qua các phím khác ngoài mũi tên Lên/Xuống
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();

    // Tính vị trí dòng kế tiếp trong `filteredSheets`, chọn kỳ lương đó và cuộn dòng vào vùng nhìn thấy
    const currentIdx = filteredSheets.findIndex((s) => s.id === activeSheet?.id);
    const nextIdx =
      event.key === 'ArrowDown'
        ? Math.min(filteredSheets.length - 1, currentIdx + 1)
        : Math.max(0, currentIdx - 1);
    const nextSheet = filteredSheets[nextIdx];
    if (nextSheet) {
      selectSheet(nextSheet.id);
      event.currentTarget.rows[nextIdx + 1]?.scrollIntoView({ block: 'nearest' });
    }
  }

  /** Chỉnh sửa trực tiếp một ô số liệu trên dòng lương nhân viên -> tính lại ngay Thực lĩnh */
  function updateLineField(
    lineId: string,
    field: PayrollAmountField,
    rawVal: string,
  ) {
    // Chặn số âm; nếu chuỗi rỗng hoặc NaN thì đưa về 0
    const parsed = Math.max(0, Number(rawVal) || 0);
    setDraft({
      sheet: activeSheet,
      note: draftNote,
      lines: draftLines.map((line) => {
        if (line.id !== lineId) return line;
        // Nếu sửa cột `workDays` thì giới hạn tối đa 31 ngày và làm tròn 1 chữ số thập phân
        const updated = {
          ...line,
          [field]: field === 'workDays' ? Math.min(31, Math.round(parsed * 10) / 10) : parsed,
        };
        // Gọi hàm `calcNet()` tính lại ngay `netSalary` để tổng quỹ lương cập nhật tức thì
        updated.netSalary = calcNet(
          updated.workDays,
          updated.baseSalary,
          updated.allowance,
          updated.salesBonus,
          updated.deduction,
        );
        return updated;
      }),
    });
  }

  // [REALTIME-SYNC]: Phát sinh hoặc tính lại bảng lương tháng tự động (kèm thưởng 2% doanh số) và đồng bộ ngay giao diện
  async function handleGenerate() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      // Bước 1: Gọi `api('payrolls/generate', 'POST', ...)` từ `admin-api.ts` để backend tính tự động bảng lương tháng
      const created = await api<PayrollSheetDto>('payrolls/generate', 'POST', {
        month: genMonth,
        year: genYear,
        baseSalaryDefault: genBaseSalary,
        note: genNote,
      });
      // Bước 2: Gọi prop `onReload()` (từ `AdminRecords`) tải lại danh sách từ DB, xóa bộ lọc và mở ngay kỳ vừa tạo
      await onReload();
      setSearch('');
      setStatusFilter('');
      selectSheet(created.id);
      setNotice(
        `Đã tính bảng lương ${created.code} cho ${created.lines.length} nhân viên (tự động cộng 2% doanh số bán hàng).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo bảng lương');
    } finally {
      setBusy(false);
    }
  }

  // Đóng gói dữ liệu ghi chú (`draftNote`) và các dòng lương nháp (`draftLines`) thành payload gửi lên backend
  function draftPayload() {
    return {
      note: draftNote,
      lines: draftLines.map(({ id, employeeId, workDays, baseSalary, allowance, salesBonus, deduction, note }) => ({
        id, employeeId, workDays, baseSalary, allowance, salesBonus, deduction, note,
      })),
    };
  }

  // [REALTIME-SYNC]: Lưu cập nhật các dòng lương nháp và làm mới tức thì tổng quỹ lương trên Main–Subform
  async function handleSaveDraft() {
    // Chỉ cho phép lưu khi có kỳ lương đang chọn và ở trạng thái bản nháp (DRAFT)
    if (!activeSheet || activeSheet.status !== 'DRAFT') return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      // Gọi `api('payrolls/:id', 'PUT', draftPayload())` từ `admin-api.ts`, sau đó gọi `onReload()` đồng bộ lại bảng
      await api<PayrollSheetDto>(`payrolls/${activeSheet.id}`, 'PUT', draftPayload());
      await onReload();
      setNotice(`Đã lưu cập nhật bảng lương ${activeSheet.code}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được bảng lương');
    } finally {
      setBusy(false);
    }
  }

  // [REALTIME-SYNC]: Lưu số liệu mới nhất và chốt chính thức bảng lương (FINALIZED) để hạch toán vào Tổng chi toàn hệ thống
  async function handleFinalize() {
    // Chặn nếu không phải bản nháp; hỏi xác nhận vì chốt xong sẽ khóa chỉnh sửa
    if (!activeSheet || activeSheet.status !== 'DRAFT') return;
    if (
      !(await confirmDialog(
        `Chốt chính thức bảng lương ${activeSheet.code}? Sau khi chốt sẽ khóa chỉnh sửa và ghi nhận vào Tổng chi hệ thống.`,
      ))
    ) {
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');
    try {
      // Gọi `api('payrolls/:id/finalize', 'POST', draftPayload())` từ `admin-api.ts` rồi gọi `onReload()` làm mới giao diện
      const finalized = await api<PayrollSheetDto>(
        `payrolls/${activeSheet.id}/finalize`,
        'POST',
        draftPayload(),
      );
      await onReload();
      // Dùng `formatVnd()` (từ `admin-excel.ts`) để hiển thị tổng thực lĩnh đã chốt trong thông báo
      setNotice(
        `Đã chốt bảng lương ${finalized.code} với tổng thực lĩnh ${formatVnd(finalized.totalNetSalary)}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể chốt bảng lương');
    } finally {
      setBusy(false);
    }
  }

  // [REALTIME-SYNC]: Xóa bảng lương nháp và cập nhật lại danh sách kỳ lương bên trái
  async function handleDeleteDraft() {
    // Chỉ cho phép xóa bản nháp (DRAFT) sau khi người dùng xác nhận
    if (!activeSheet || activeSheet.status !== 'DRAFT') return;
    if (!(await confirmDialog(`Xóa bảng lương nháp ${activeSheet.code}?`))) return;

    setBusy(true);
    setError('');
    setNotice('');
    try {
      // Gọi `api('payrolls/:id', 'DELETE')` từ `admin-api.ts` rồi gọi `onReload()` cập nhật danh sách kỳ lương
      await api(`payrolls/${activeSheet.id}`, 'DELETE');
      await onReload();
      setNotice(`Đã xóa bảng lương nháp ${activeSheet.code}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa bảng lương');
    } finally {
      setBusy(false);
    }
  }

  // Tính tổng quỹ lương thực lĩnh và tổng thưởng doanh số trực tiếp từ `draftLines` (tự động cập nhật khi sửa inline)
  const liveTotalNet = useMemo(
    () => draftLines.reduce((sum, l) => sum + l.netSalary, 0),
    [draftLines],
  );
  const liveTotalBonus = useMemo(
    () => draftLines.reduce((sum, l) => sum + l.salesBonus, 0),
    [draftLines],
  );
  // Cờ xác định kỳ lương đang chọn còn được phép sửa/chốt/xóa hay không
  const isDraft = activeSheet?.status === 'DRAFT';

  return (
    <section aria-label="Quản lý bảng lương" className="panel admin-monochrome">
      <div className="ms-toolbar">
        <div className="search-field">
          <Icon name="search" />
          <Input
            className="tw:pl-10"
            ref={searchInput}
            aria-label="Tìm bảng lương"
            placeholder="Tìm mã BL-YYYY-MM, tháng/năm, tên nhân viên…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={statusFilter || 'all'} onValueChange={value => setStatusFilter(value === 'all' ? '' : value)}>
          <SelectTrigger aria-label="Lọc trạng thái bảng lương"><SelectValue /></SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="all">Mọi trạng thái</SelectItem>
            <SelectItem value="DRAFT">Bản nháp (DRAFT)</SelectItem>
            <SelectItem value="FINALIZED">Đã chốt (FINALIZED)</SelectItem>
          </SelectContent>
        </Select>
        <Button className="tw:bg-neutral-950 tw:text-white tw:hover:bg-neutral-800 tw:rounded-md" type="button" aria-expanded={generatorOpen}
          aria-controls="payroll-generator" onClick={() => setGeneratorOpen(open => !open)}>
          <Icon name="plus" /> Tạo kỳ lương tháng
        </Button>
      </div>

      <div id="payroll-generator" className="payroll-gen-bar" hidden={!generatorOpen}>
        <div className="payroll-gen-field">
          <label htmlFor="payroll-month">Tháng lương</label>
          <Select disabled={busy} value={String(genMonth)} onValueChange={value => setGenMonth(Number(value))}>
            <SelectTrigger id="payroll-month" className="tw:w-full"><SelectValue /></SelectTrigger>
            <SelectContent position="popper">
              {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                <SelectItem key={m} value={String(m)}>Tháng {String(m).padStart(2, '0')}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="payroll-gen-field">
          <label htmlFor="payroll-year">Năm</label>
          <Input
            id="payroll-year"
            type="number"
            min={2020}
            max={2100}
            disabled={busy}
            value={genYear}
            onChange={(e) => setGenYear(Number(e.target.value))}
          />
        </div>

        <div className="payroll-gen-field">
          <label htmlFor="payroll-base-default">Lương cơ bản mặc định (VNĐ)</label>
          <Input
            id="payroll-base-default"
            type="number"
            min={0}
            step={100000}
            disabled={busy}
            value={genBaseSalary}
            onChange={(e) => setGenBaseSalary(Number(e.target.value))}
          />
        </div>

        <div className="payroll-gen-field tw:min-w-0 tw:flex-[1_1_200px]">
          <label htmlFor="payroll-gen-note">Ghi chú kỳ lương</label>
          <Input
            id="payroll-gen-note"
            type="text"
            placeholder="VD: Kỳ lương chính thức + thưởng doanh số 2%…"
            disabled={busy}
            value={genNote}
            onChange={(e) => setGenNote(e.target.value)}
          />
        </div>

        <Button
          type="button"
          className="tw:bg-neutral-950 tw:text-white tw:hover:bg-neutral-800 tw:rounded-md"
          disabled={busy}
          onClick={() => void handleGenerate()}
        >
          <Icon name="plus" />
          {busy ? 'Đang xử lý…' : 'Tính / Làm mới bảng lương tháng'}
        </Button>
      </div>

      {error && (
        <div className="error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="ms-notice" role="status">
          <span>{notice}</span>
          <Button
            type="button"
            variant="ghost" size="sm"
            onClick={() => setNotice('')}
          >
            Đóng
          </Button>
        </div>
      )}

      {/* Bố cục Main–Subform: Trái là danh sách kỳ lương (không có nút Chi tiết), Phải là Subform chi tiết dòng lương */}
      <div className="ms-split payroll-layout">
        {/* MAIN FORM (TRÁI) */}
        <Card className="tw:min-w-0 tw:gap-0 tw:overflow-hidden tw:border-neutral-200 tw:rounded-xl tw:py-0">
          <div className="ms-card-header">
            <h2>Danh sách kỳ lương ({filteredSheets.length})</h2>
            <span className="ms-kbd-hint">↑ / ↓ · Enter · Esc</span>
          </div>

          <div className="ms-main-table-wrap tw:overflow-x-hidden">
            <table
              className="payroll-period-table"
              tabIndex={0}
              onKeyDown={handleMainKeyDown}
              aria-label="Danh sách bảng lương hàng tháng"
            >
              <tbody>
                {filteredSheets.map((sheet) => {
                  const selected = sheet.id === activeSheet?.id;
                  const displayTotal =
                    selected && isDraft ? liveTotalNet : sheet.totalNetSalary;
                  return (
                    <tr
                      key={sheet.id}
                      className={selected ? 'is-selected' : ''}
                      aria-selected={selected}
                      onClick={() => selectSheet(sheet.id)}
                    >
                      <td>
                        <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-x-2">
                          <strong className="tw:font-mono">{sheet.code}</strong>
                          <span className="tw:text-neutral-600">Tháng {String(sheet.month).padStart(2, '0')}/{sheet.year}</span>
                        </div>
                        <div className="tw:mt-1.5 tw:flex tw:flex-wrap tw:items-center tw:gap-x-2 tw:gap-y-1">
                          <span className="tw:text-neutral-600">{sheet.lines.length} NV</span>
                          <Badge variant={sheet.status === 'FINALIZED' ? 'default' : 'outline'} className="tw:whitespace-nowrap">
                            {sheet.status === 'FINALIZED' ? 'Đã chốt' : 'Bản nháp'}
                          </Badge>
                          <span className="tw:ml-auto tw:font-medium tw:tabular-nums" aria-label={`Tổng thực lĩnh ${formatVnd(displayTotal)}`}>
                            {formatVnd(displayTotal)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!filteredSheets.length && (
                  <tr>
                    <td className="empty">
                      <strong>Chưa có bảng lương phù hợp</strong>
                      <span>
                        Chọn tháng/năm ở thanh phía trên và nhấn “Tính / Làm mới bảng lương tháng”.
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* SUBFORM (PHẢI) */}
        <Card className="payroll-detail tw:min-w-0 tw:gap-0 tw:overflow-hidden tw:border-neutral-200 tw:rounded-xl tw:py-0">
          {!activeSheet || detailClosed ? (
            <div className="empty">
              <Icon name="payrolls" />
              <strong>Chưa chọn kỳ lương</strong>
              <span>Chọn một kỳ lương ở bảng bên trái để xem và chỉnh sửa chi tiết.</span>
            </div>
          ) : (
            <div className="ms-subform-body">
              {/* Tổng quỹ lương thực lĩnh nổi bật ở đầu Subform */}
              <div className="payroll-hero">
                <div>
                  <div className="payroll-hero-label">
                    Tổng quỹ lương thực lĩnh — {activeSheet.code} (Tháng{' '}
                    {String(activeSheet.month).padStart(2, '0')}/{activeSheet.year})
                  </div>
                  <div className="payroll-hero-amount">
                    {formatVnd(liveTotalNet)}
                  </div>
                </div>
                <div className="payroll-hero-meta">
                  <span>Nhân sự: {draftLines.length} NV</span>
                  <span>Thưởng DS (2%): {formatVnd(liveTotalBonus)}</span>
                  <Badge variant="outline">
                    {activeSheet.status === 'FINALIZED'
                      ? 'Đã chốt hạch toán'
                      : 'Đang mở chỉnh sửa (DRAFT)'}
                  </Badge>
                </div>
              </div>

              {/* Cụm nút thao tác nghiệp vụ & Xuất Excel / In PDF */}
              <div className="ms-toolbar" style={{ marginBottom: 12 }}>
                <div className="ms-toolbar-group">
                  {isDraft && (
                    <>
                      <Button
                        type="button"
                        className="tw:bg-neutral-950 tw:text-white tw:hover:bg-neutral-800 tw:rounded-md"
                        disabled={busy}
                        onClick={() => void handleSaveDraft()}
                      >
                        <Icon name="check" />
                        Lưu cập nhật
                      </Button>
                      <Button
                        type="button"
                        className="tw:bg-neutral-950 tw:text-white tw:hover:bg-neutral-800 tw:rounded-md"
                        disabled={busy}
                        onClick={() => void handleFinalize()}
                      >
                        <Icon name="check" />
                        Chốt bảng lương
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleDeleteDraft()}
                      >
                        <Icon name="trash" />
                        Xóa nháp
                      </Button>
                    </>
                  )}
                </div>

                <div className="ms-toolbar-group">
                  {/* Gọi `exportPayrollToExcel()` (từ `admin-excel.ts`) xuất file .xlsx từ dữ liệu `draftLines` hiện tại */}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      exportPayrollToExcel({
                        ...activeSheet,
                        note: draftNote,
                        lines: draftLines.map((l) => ({
                          ...l,
                          sheetId: activeSheet.id,
                        })),
                        totalNetSalary: liveTotalNet,
                      })
                    }
                  >
                    <Icon name="download" />
                    Xuất Excel (.xlsx)
                  </Button>
                  {/* Gọi `openPayrollPrintWindow()` (từ `payroll-print.ts`) mở cửa sổ in A4 ngang cho toàn bộ bảng lương */}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      openPayrollPrintWindow(activeSheet, draftLines, draftNote)
                    }
                  >
                    <Icon name="printer" />
                    In Bảng Lương / Xuất PDF
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setDetailClosed(true)}>
                    Đóng chi tiết
                  </Button>
                </div>
              </div>

              {/* Ghi chú bảng lương */}
              <div className="field" style={{ marginBottom: 12 }}>
                <label htmlFor="subform-payroll-note">
                  Ghi chú bảng lương (Người lập: {activeSheet.createdBy.name})
                </label>
                <Input
                  id="subform-payroll-note"
                  type="text"
                  disabled={!isDraft || busy}
                  placeholder="Nhập ghi chú thanh toán lương cho kỳ này…"
                  value={draftNote}
                  onChange={(e) => setDraft({ sheet: activeSheet, note: e.target.value, lines: draftLines })}
                />
              </div>

              <PayrollLines
                lines={draftLines}
                readOnly={!isDraft}
                busy={busy}
                totalNet={liveTotalNet}
                update={updateLineField}
                print={(line) => openPayrollPrintWindow(activeSheet, [line], line.note, true)}
              />
            </div>
          )}
        </Card>
      </div>
    </section>
  );
}
