'use client';

import { useState } from 'react';
import type { PayrollLineDto } from './admin-api';
import { formatVnd } from './admin-excel';
import { Icon } from './admin-ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export type EditablePayrollLine = Omit<PayrollLineDto, 'sheetId'>;

const columns = [
  { field: 'workDays', label: 'Ngày công', step: 0.1, max: 31 },
  { field: 'baseSalary', label: 'Lương cơ bản', step: 100_000 },
  { field: 'allowance', label: 'Phụ cấp', step: 50_000 },
  { field: 'salesBonus', label: 'Thưởng doanh số', step: 50_000 },
  { field: 'deduction', label: 'Khấu trừ', step: 50_000 },
] as const;

export type PayrollAmountField = (typeof columns)[number]['field'];

export default function PayrollLines({ lines, readOnly, busy, totalNet, update, print }: {
  lines: EditablePayrollLine[];
  readOnly: boolean;
  busy: boolean;
  totalNet: number;
  update: (id: string, field: PayrollAmountField, value: string) => void;
  print: (line: EditablePayrollLine) => void;
}) {
  const [editing, setEditing] = useState<string>();
  return (
    <div className="payroll-lines-wrap">
      <table className="payroll-lines-table">
        <thead>
          <tr>
            <th scope="col">Nhân viên</th>
            {columns.map(({ field, label }) => <th scope="col" key={field} className="number">{label}</th>)}
            <th scope="col" className="number">Thực lĩnh</th>
            <th scope="col">Phiếu lương</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id}>
              <td><strong>{line.employee.name}</strong><small>{line.employee.code}</small></td>
              {columns.map((column) => (
                <td className="number" key={column.field}>
                  {readOnly ? (
                    column.field === 'workDays' ? line.workDays : formatVnd(line[column.field])
                  ) : editing !== line.id + column.field ? (
                    <Button type="button" variant="ghost" size="sm" className="tw:w-full tw:justify-end tw:px-1 tw:tabular-nums" disabled={busy} onClick={() => setEditing(line.id + column.field)}>
                      {column.field === 'workDays' ? line.workDays : formatVnd(line[column.field])}
                    </Button>
                  ) : (
                    <Input
                      autoFocus
                      onFocus={(event) => event.target.select()}
                      onBlur={() => setEditing(undefined)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur();
                      }}
                      className={
                        column.field === 'workDays'
                          ? 'tw:ml-auto tw:h-8 tw:w-24 tw:min-w-[96px] tw:rounded-md tw:border-[#171717] tw:bg-white tw:px-2.5 tw:text-right tw:text-sm tw:font-medium tw:tabular-nums'
                          : 'tw:ml-auto tw:h-8 tw:w-32 tw:min-w-[128px] tw:rounded-md tw:border-[#171717] tw:bg-white tw:px-2.5 tw:text-right tw:text-sm tw:font-medium tw:tabular-nums'
                      }
                      type="number"
                      step={column.step}
                      min={0}
                      max={'max' in column ? column.max : undefined}
                      disabled={busy}
                      aria-label={`${column.label} ${line.employee.name}`}
                      value={line[column.field]}
                      onChange={(event) => update(line.id, column.field, event.target.value)}
                    />
                  )}
                </td>
              ))}
              <td className="payroll-net-cell">{formatVnd(line.netSalary)}</td>
              <td>
                <Button type="button" variant="outline" size="icon-sm" disabled={busy}
                  aria-label={`In phiếu lương ${line.employee.name}`} onClick={() => print(line)}>
                  <Icon name="printer" />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="payroll-tfoot">
          <tr>
            <td>Tổng cộng ({lines.length} nhân viên)</td>
            {columns.map(({ field }) => (
              <td key={field} className="number">
                {field === 'workDays' ? '—' : formatVnd(lines.reduce((sum, line) => sum + line[field], 0))}
              </td>
            ))}
            <td className="payroll-net-cell">{formatVnd(totalNet)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
