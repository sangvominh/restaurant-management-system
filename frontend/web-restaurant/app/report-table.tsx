import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { formatMatrixCellMoney } from './report-period';

export type ReportRow = [string, ...number[]];
export type ReportTableData = {
  headers: string[];
  rows: ReportRow[];
  total: ReportRow;
};

type ReportTableProps = {
  table: ReportTableData;
  fit?: boolean;
  selectedRowIndex?: number | null;
  onRowClick?: (rowIndex: number, label: string) => void;
};

export default function ReportTable({ table, fit = false, selectedRowIndex, onRowClick }: ReportTableProps) {
  const compact = table.headers.length >= 5;

  function cells(row: ReportRow) {
    return row.slice(1).map((value, index) => (
      <TableCell
        key={index}
        className={cn(
          'tw:text-right tw:tabular-nums',
          compact ? 'tw:px-1.5 tw:py-2' : 'tw:px-4',
          fit && 'tw:px-0.5! tw:whitespace-normal tw:[overflow-wrap:anywhere]',
          table.headers[index + 1] === 'Tổng cộng' && 'tw:font-semibold',
        )}
        title={table.headers[index + 1].includes('(%)') ? value.toLocaleString('vi-VN') + '%' : formatMatrixCellMoney(value, false)}
      >
        {table.headers[index + 1].includes('(%)') ? value.toLocaleString('vi-VN') + '%' : formatMatrixCellMoney(value, compact)}
      </TableCell>
    ));
  }

  return (
    <Table className={cn('tw:w-full tw:border-collapse tw:tabular-nums', compact && 'tw:text-xs', fit && 'tw:table-fixed')}>
      <TableHeader className="tw:bg-background">
        <TableRow>
            {table.headers.map((header, index) => (
              <TableHead scope="col" key={header} className={cn(
                index === 0 ? (compact ? 'tw:max-w-44 tw:px-3' : 'tw:min-w-32 tw:px-6') : 'tw:text-right',
                index > 0 && (compact ? 'tw:px-1.5 tw:text-xs' : 'tw:px-4'),
                fit && 'tw:px-0.5! tw:whitespace-normal tw:[overflow-wrap:anywhere]',
                fit && index === 0 && (table.headers.length <= 6 ? 'tw:w-1/3' : 'tw:w-1/5'),
                fit && table.headers.length > 8 && index === table.headers.length - 1 && 'tw:w-[9%]',
              )}>
                {header}
              </TableHead>
            ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {table.rows.map((row, index) => {
          const isSelected = selectedRowIndex === index;
          return (
            <TableRow
              key={index}
              className={cn(
                onRowClick && 'tw:cursor-pointer tw:hover:bg-muted/60',
                isSelected && 'tw:bg-muted',
              )}
              data-state={isSelected ? 'selected' : undefined}
              onClick={onRowClick ? () => onRowClick(index, row[0]) : undefined}
            >
              <TableHead scope="row" className={cn('tw:h-auto tw:py-2', !fit && 'tw:truncate', compact ? 'tw:max-w-44 tw:px-3 tw:text-xs' : 'tw:max-w-72 tw:px-6 tw:text-sm', fit && 'tw:px-0.5! tw:whitespace-normal tw:[overflow-wrap:anywhere]')} title={row[0]}>
                {row[0]}
              </TableHead>
              {cells(row)}
            </TableRow>
          );
        })}
        {table.rows.length === 0 && (
          <TableRow>
            <TableCell colSpan={table.headers.length} className="tw:px-6 tw:py-6 tw:text-center tw:text-muted-foreground">
              Không có dữ liệu trong kỳ.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
      <TableFooter className="tw:bg-background tw:font-semibold">
        <TableRow>
          <TableHead scope="row" className={cn('tw:font-semibold', compact ? 'tw:px-3' : 'tw:px-6', fit && 'tw:px-0.5! tw:whitespace-normal tw:[overflow-wrap:anywhere]')}>{table.total[0]}</TableHead>
          {cells(table.total)}
        </TableRow>
      </TableFooter>
    </Table>
  );
}
