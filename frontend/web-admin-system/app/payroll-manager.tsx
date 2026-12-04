'use client';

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

const emptyLines: EditablePayrollLine[] = [];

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

export default function PayrollManager({
  sheets,
  onReload,
}: {
  sheets: PayrollSheetDto[];
  onReload: () => Promise<void>;
}) {
  const now = new Date();
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [genMonth, setGenMonth] = useState<number>(now.getMonth() + 1);
  const [genYear, setGenYear] = useState<number>(now.getFullYear());
  const [genBaseSalary, setGenBaseSalary] = useState<number>(7_000_000);
  const [genNote, setGenNote] = useState<string>('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string>(sheets[0]?.id || '');
  const [detailClosed, setDetailClosed] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);

  const [draft, setDraft] = useState<{
    sheet: PayrollSheetDto | null;
    note: string;
    lines: EditablePayrollLine[];
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // [REUSE-LIST-SEARCH]: Lọc nhanh danh sách bảng lương trên RAM theo từ khóa mã kỳ, tháng/năm, người lập và trạng thái
  const filteredSheets = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('vi');
    return sheets.filter((sheet) => {
      if (statusFilter && sheet.status !== statusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      const periodText = `${String(sheet.month).padStart(2, '0')}/${sheet.year} ${sheet.month}/${sheet.year}`;
      const empNames = sheet.lines.map((l) => `${l.employee.code} ${l.employee.name}`).join(' ');
      const haystack = `${sheet.code} ${periodText} ${sheet.createdBy.name} ${sheet.note} ${empNames}`.toLocaleLowerCase(
        'vi',
      );
      return haystack.includes(q);
    });
  }, [sheets, search, statusFilter]);

  const activeSheet = useMemo(() => {
    return (
      filteredSheets.find((s) => s.id === selectedId) ||
      filteredSheets[0] ||
      null
    );
  }, [filteredSheets, selectedId]);

  const activeDraft = draft?.sheet === activeSheet ? draft : undefined;
  const draftNote = activeDraft?.note ?? activeSheet?.note ?? '';
  const draftLines = activeDraft?.lines ?? activeSheet?.lines ?? emptyLines;

  useEffect(() => {
    function navigate(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') setDetailClosed(true);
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

  function selectSheet(id: string) {
    setSelectedId(id);
    setDetailClosed(false);
  }

  /** Điều hướng nhanh bảng Main bằng phím mũi tên và Enter. */
  function handleMainKeyDown(event: KeyboardEvent<HTMLTableElement>) {
    if (!filteredSheets.length) return;
    if (event.key === 'Enter' && activeSheet) {
      event.preventDefault();
      setDetailClosed(false);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();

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
    const parsed = Math.max(0, Number(rawVal) || 0);
    setDraft({
      sheet: activeSheet,
      note: draftNote,
      lines: draftLines.map((line) => {
        if (line.id !== lineId) return line;
        const updated = {
          ...line,
          [field]: field === 'workDays' ? Math.min(31, Math.round(parsed * 10) / 10) : parsed,
        };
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
      const created = await api<PayrollSheetDto>('payrolls/generate', 'POST', {
        month: genMonth,
        year: genYear,
        baseSalaryDefault: genBaseSalary,
        note: genNote,
      });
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
    if (!activeSheet || activeSheet.status !== 'DRAFT') return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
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
    if (!activeSheet || activeSheet.status !== 'DRAFT') return;
    if (
      !window.confirm(
        `Chốt chính thức bảng lương ${activeSheet.code}? Sau khi chốt sẽ khóa chỉnh sửa và ghi nhận vào Tổng chi hệ thống.`,
      )
    ) {
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');
    try {
      const finalized = await api<PayrollSheetDto>(
        `payrolls/${activeSheet.id}/finalize`,
        'POST',
        draftPayload(),
      );
      await onReload();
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
    if (!activeSheet || activeSheet.status !== 'DRAFT') return;
    if (!window.confirm(`Xóa bảng lương nháp ${activeSheet.code}?`)) return;

    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(`payrolls/${activeSheet.id}`, 'DELETE');
      await onReload();
      setNotice(`Đã xóa bảng lương nháp ${activeSheet.code}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa bảng lương');
    } finally {
      setBusy(false);
    }
  }

  const liveTotalNet = useMemo(
    () => draftLines.reduce((sum, l) => sum + l.netSalary, 0),
    [draftLines],
  );
  const liveTotalBonus = useMemo(
    () => draftLines.reduce((sum, l) => sum + l.salesBonus, 0),
    [draftLines],
  );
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
