'use client';
/**
 * FILE: admin-reports.tsx
 * VAI TRÒ: Màn hình Báo cáo thống kê toàn hệ thống theo năm (Doanh thu & Quỹ lương 12 tháng, Khách thành viên theo tỉnh/TP, Cơ cấu Nhân sự & Phân quyền), hỗ trợ snapshot chống quá tải, xuất Excel nhiều sheet và in PDF.
 * LUỒNG NGHIỆP VỤ: Phân hệ Báo cáo thống kê -> gọi `GET /api/admin/reports/system?year=...(&refresh=1)`, được nhúng từ `admin-app.tsx`.
 */

import { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Clock, FileSpreadsheet, Printer, RefreshCw } from 'lucide-react';
import { api } from './admin-api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface SnapshotMeta {
  fromSnapshot: boolean;
  generatedAt: string;
  createdBy: string | null;
  cooldownSeconds: number;
  nextRefreshAt: string;
}

interface SystemReportData {
  year: number;
  _snapshot?: SnapshotMeta;
  summary: {
    totalAccounts: number;
    activeAccounts: number;
    lockedAccounts: number;
    totalEmployees: number;
    activeEmployees: number;
    totalRoles: number;
    totalCustomers: number;
    activeCustomers: number;
    totalOrders: number;
    totalRevenue: string;
    totalPayrollNet: string;
    finalizedPayrollCount: number;
    materialReceiptsCount: number;
    productionOrdersCount: number;
  };
  revenueByMonth: { month: number; label: string; orders: number; revenue: string }[];
  payrollByMonth: {
    month: number;
    label: string;
    status: string;
    code: string;
    employeeCount: number;
    baseSalary: string;
    allowance: string;
    salesBonus: string;
    deduction: string;
    netSalary: string;
  }[];
  customersByCity: { city: string; customers: number; orders: number; spent: string }[];
  topCustomers: {
    id: string;
    name: string;
    phone: string;
    city: string;
    status: string;
    createdAt: string;
    orders: number;
    spent: string;
  }[];
  roleBreakdown: {
    id: string;
    name: string;
    description: string;
    accountCount: number;
    permissionCount: number;
  }[];
}

type ReportTab = 'overview' | 'payroll' | 'customers' | 'roles';

// Bảng màu đơn sắc và các hàm định dạng số tiền VNĐ / trục biểu đồ triệu-nghìn
const PALETTE = ['#171717', '#525252', '#737373', '#a3a3a3', '#bfbfbf', '#d4d4d4'];
const vnd = (v: string | number) => `${Math.round(Number(v || 0)).toLocaleString('vi-VN')} ₫`;
const shortM = (v: number) => (Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : `${Math.round(v / 1000)}k`);
const tooltipBox = {
  borderRadius: 6,
  border: '1px solid #ebebeb',
  boxShadow: 'var(--tw-shadow-floating)',
  fontSize: 12,
  fontVariantNumeric: 'tabular-nums',
};

/**
 * Component Báo cáo thống kê quản trị (`AdminReports`).
 * Hiển thị 4 tab báo cáo (Tổng quan, Quỹ lương 12 tháng, Khách thành viên, Nhân sự & Phân quyền) kèm đếm ngược cooldown làm mới snapshot.
 */
export default function AdminReports() {
  // Tạo danh sách 5 năm gần nhất để người dùng chọn kỳ báo cáo
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => currentYear - i);
  // Nhóm state điều khiển báo cáo: năm chọn (`year`), tab hiện tại (`tab`), từ khóa lọc khách (`search`), dữ liệu tổng hợp (`data`)
  const [year, setYear] = useState(currentYear);
  const [tab, setTab] = useState<ReportTab>('overview');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<SystemReportData>();
  // State trạng thái tải lần đầu (`loading`), đang ép làm mới (`refreshing`), lỗi (`error`) và số giây cooldown còn lại (`cooldownLeft`)
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [cooldownLeft, setCooldownLeft] = useState(0);

  // Trích thông tin metadata bản chụp (thời điểm tạo, thời điểm được làm mới tiếp) từ `data._snapshot`
  const snapshot = data?._snapshot;

  // Bước 1: Đếm ngược thời gian chờ (cooldown) giữa các lần ép làm mới snapshot báo cáo
  useEffect(() => {
    // Chuyển mốc `nextRefreshAt` sang timestamp ms (0 nếu backend không giới hạn cooldown)
    const nextAt = snapshot?.nextRefreshAt ? Date.parse(snapshot.nextRefreshAt) : 0;
    const tick = () => {
      if (!nextAt) {
        setCooldownLeft(0);
        return;
      }
      // Tính số giây còn lại cho tới khi được bấm "Cập nhật báo cáo"
      setCooldownLeft(Math.max(0, Math.ceil((nextAt - Date.now()) / 1000)));
    };
    const initTimer = window.setTimeout(tick, 0);
    if (!nextAt) {
      return () => window.clearTimeout(initTimer);
    }
    // Cập nhật bộ đếm mỗi 1 giây và dọn dẹp interval khi đổi snapshot/unmount
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(id);
    };
  }, [snapshot?.nextRefreshAt]);

  // [REALTIME-SYNC]: Tải dữ liệu báo cáo hệ thống theo năm (có thể truyền forceRefresh = true để tính lại snapshot mới từ DB)
  const load = useCallback(async (forceRefresh = false) => {
    // Phân biệt trạng thái làm mới thủ công (`refreshing`) với tải ban đầu/đổi năm (`loading`)
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      // Gọi `api('reports/system?year=...(&refresh=1)')` từ `admin-api.ts` để lấy báo cáo tổng hợp từ backend
      const res = await api<SystemReportData>(`reports/system?year=${year}${forceRefresh ? '&refresh=1' : ''}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được báo cáo quản trị.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [year]);

  // Bước 2: Tự động tải báo cáo mỗi khi đổi năm thống kê
  useEffect(() => {
    const timer = window.setTimeout(() => void load(false), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Xuất file Excel tổng hợp 3 sheet (Tổng quan 12 tháng, Khách thành viên, Vai trò) cho năm đang xem
  function exportExcel() {
    if (!data) return;
    // Dùng thư viện `xlsx` tạo workbook mới, lần lượt ghép 3 trang tính từ `data` rồi tải file `bao-cao-he-thong-{year}.xlsx`
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.revenueByMonth.map((r, i) => ({
      Tháng: r.label,
      'Đơn hoàn tất': r.orders,
      'Doanh thu (VND)': Number(r.revenue),
      'Quỹ lương thực lĩnh (VND)': Number(data.payrollByMonth[i]?.netSalary || 0),
    }))), 'TongQuan12Thang');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.topCustomers.map(c => ({
      'Khách hàng': c.name, SĐT: c.phone, 'Tỉnh/TP': c.city, 'Số đơn': c.orders, 'Tổng chi tiêu (VND)': Number(c.spent),
    }))), 'KhachThanhVien');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.roleBreakdown.map(r => ({
      'Vai trò': r.name, 'Tài khoản': r.accountCount, 'Số quyền': r.permissionCount, 'Mô tả': r.description,
    }))), 'VaiTro');
    XLSX.writeFile(wb, `bao-cao-he-thong-${data.year}.xlsx`);
  }

  // Ghép dữ liệu doanh thu và quỹ lương theo từng tháng (1..12) và tính thêm tỷ lệ Quỹ lương / Doanh thu (%) cho biểu đồ
  const monthlySeries = (data?.revenueByMonth || []).map((r, i) => {
    const p = data?.payrollByMonth[i];
    const rev = Number(r.revenue);
    const pay = Number(p?.netSalary || 0);
    return {
      name: r.label,
      revenue: rev,
      payroll: pay,
      orders: r.orders,
      payrollRatio: rev > 0 ? Math.round((pay / rev) * 1000) / 10 : 0,
    };
  });

  // Giá trị chi tiêu lớn nhất theo tỉnh/TP dùng làm mẫu số (100%) cho thanh tiến trình tỷ trọng
  const maxCitySpent = Math.max(1, ...(data?.customersByCity.map(c => Number(c.spent)) || [0]));
  // Lọc các vai trò có ít nhất 1 tài khoản để vẽ biểu đồ tròn cơ cấu tài khoản
  const rolePieData = (data?.roleBreakdown || []).filter(r => r.accountCount > 0).map(r => ({
    name: r.name,
    value: r.accountCount,
  }));

  // [REUSE-LIST-SEARCH]: Lọc nhanh bảng Top khách thành viên trên RAM theo tên, SĐT hoặc Tỉnh/TP
  const filteredCustomers = (data?.topCustomers || []).filter(c => {
    if (!search.trim()) return true;
    const q = search.toLocaleLowerCase('vi');
    return `${c.name} ${c.phone} ${c.city}`.toLocaleLowerCase('vi').includes(q);
  });

  return (
    <section className="tw:flex tw:flex-col tw:gap-6 tw:font-sans tw:text-foreground tw:tabular-nums">
      <header className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-4">
        <div>
          <div className="tw:mt-1 tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-sm tw:text-muted-foreground">
            {snapshot && (
              <Badge variant={snapshot.fromSnapshot ? 'outline' : 'default'}>
                <Clock size={12} />
                {snapshot.fromSnapshot ? 'Bản chụp' : 'Vừa cập nhật'}{' '}
                {new Date(snapshot.generatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
              </Badge>
            )}
          </div>
        </div>
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
          <Select value={String(year)} onValueChange={value => setYear(Number(value))}>
            <SelectTrigger aria-label="Chọn năm" className="tw:tabular-nums">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" className="tw:tabular-nums">
              {years.map(y => <SelectItem key={y} value={String(y)}>Năm {y}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button type="button" disabled={loading || refreshing || cooldownLeft > 0} onClick={() => void load(true)}>
            <RefreshCw size={14} />
            {refreshing ? 'Đang cập nhật…' : cooldownLeft > 0 ? `Chờ ${cooldownLeft}s` : 'Cập nhật báo cáo'}
          </Button>
          <Button type="button" variant="outline" disabled={!data} onClick={exportExcel}>
            <FileSpreadsheet size={14} /> Excel
          </Button>
          <Button type="button" variant="outline" disabled={!data} onClick={() => window.print()}>
            <Printer size={14} /> In / PDF
          </Button>
        </div>
      </header>

      <Tabs value={tab} onValueChange={value => setTab(value as ReportTab)} activationMode="manual" className="tw:min-w-0 tw:gap-4">
        <div className="tw:overflow-x-auto tw:p-1">
          <TabsList aria-label="Phân hệ báo cáo">
            {([
              ['overview', 'Tổng quan & Xu hướng'],
              ['payroll', 'Quỹ lương 12 tháng'],
              ['customers', 'Khách thành viên'],
              ['roles', 'Nhân sự & Phân quyền'],
            ] as [ReportTab, string][]).map(([key, label]) => (
              <TabsTrigger key={key} value={key}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {error && <div className="tw:rounded-md tw:border tw:border-solid tw:border-destructive/30 tw:bg-destructive/5 tw:p-3 tw:text-sm tw:text-destructive" role="alert">{error}</div>}

        {loading && !data ? (
          <Card role="status" className="tw:px-6">Đang tổng hợp dữ liệu báo cáo…</Card>
        ) : data && (
          <>
            <TabsContent value="overview" className="tw:min-w-0">
              <div className="tw:grid tw:gap-4 tw:lg:grid-cols-3">
                <Card className="tw:min-w-0 tw:gap-4 tw:px-4 tw:sm:px-6 tw:lg:col-span-2">
                  <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
                    <div>
                      <h3 className="tw:text-heading-md">Tăng trưởng Doanh thu &amp; Quỹ lương ({data.year})</h3>
                      <p className="tw:mt-1 tw:mb-0 tw:text-sm tw:text-muted-foreground">Biểu đồ miền kết hợp cột theo 12 tháng dương lịch</p>
                    </div>
                  </div>
                  <div style={{ width: '100%', height: 290 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#171717" stopOpacity={0.22} />
                            <stop offset="95%" stopColor="#171717" stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f2f2f2" vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: '#4d4d4d', fontSize: 12 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
                        <YAxis tickFormatter={shortM} tick={{ fill: '#4d4d4d', fontSize: 11.5 }} axisLine={false} tickLine={false} />
                        <Tooltip formatter={(v: unknown, name: unknown) => [vnd(Number(v || 0)), String(name)]} contentStyle={tooltipBox} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Area type="monotone" dataKey="revenue" name="Doanh thu" stroke="#171717" strokeWidth={2.2} fill="url(#revGrad)" />
                        <Bar dataKey="payroll" name="Quỹ lương" fill="#737373" radius={[4, 4, 0, 0]} maxBarSize={20} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                  <Separator />
                  <div className="tw:grid tw:grid-cols-2 tw:gap-3 tw:xl:grid-cols-4">
                    <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1 tw:[&_small]:m-0 tw:[&_small]:text-muted-foreground tw:[&_strong]:text-base tw:[&_strong]:break-words">
                      <small>Tổng doanh thu năm</small>
                      <strong>{vnd(data.summary.totalRevenue)}</strong>
                    </div>
                    <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1 tw:[&_small]:m-0 tw:[&_small]:text-muted-foreground tw:[&_strong]:text-base tw:[&_strong]:break-words">
                      <small>Tổng quỹ lương ({data.summary.finalizedPayrollCount}/12 chốt)</small>
                      <strong>{vnd(data.summary.totalPayrollNet)}</strong>
                    </div>
                    <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1 tw:[&_small]:m-0 tw:[&_small]:text-muted-foreground tw:[&_strong]:text-base tw:[&_strong]:break-words">
                      <small>Đơn hàng hoàn tất</small>
                      <strong>{data.summary.totalOrders.toLocaleString('vi-VN')}</strong>
                    </div>
                    <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1 tw:[&_small]:m-0 tw:[&_small]:text-muted-foreground tw:[&_strong]:text-base tw:[&_strong]:break-words">
                      <small>Nhân sự / Khách TV</small>
                      <strong>{data.summary.activeEmployees} NV · {data.summary.totalCustomers} KH</strong>
                    </div>
                  </div>
                </Card>

                <Card className="tw:min-w-0 tw:gap-4 tw:px-4 tw:sm:px-6">
                  <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
                    <div>
                      <h3 className="tw:text-heading-md">Tỷ trọng theo Tỉnh/TP</h3>
                      <p className="tw:mt-1 tw:mb-0 tw:text-sm tw:text-muted-foreground">Top địa bàn đóng góp doanh thu thành viên</p>
                    </div>
                  </div>
                  <div className="tw:flex tw:flex-col tw:gap-3">
                    {data.customersByCity.slice(0, 6).map((c, idx) => (
                      <div className="tw:flex tw:flex-col tw:gap-1.5" key={c.city}>
                        <div className="tw:flex tw:items-baseline tw:justify-between tw:gap-2 tw:text-sm">
                          <strong>{c.city}</strong>
                          <span>{vnd(c.spent)}</span>
                        </div>
                        <div className="tw:h-1.5 tw:overflow-hidden tw:rounded-full tw:bg-muted">
                          <div
                            className="tw:h-full tw:rounded-full"
                            style={{
                              width: `${Math.max(5, (Number(c.spent) / maxCitySpent) * 100)}%`,
                              background: PALETTE[idx % PALETTE.length],
                            }}
                          />
                        </div>
                      </div>
                    ))}
                    {!data.customersByCity.length && <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Chưa có dữ liệu địa bàn.</p>}
                  </div>
                </Card>

                <Card className="tw:min-w-0 tw:gap-4 tw:px-4 tw:sm:px-6 tw:lg:col-span-2">
                  <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
                    <div>
                      <h3 className="tw:text-heading-md">Xu hướng Số đơn hàng &amp; Tỷ lệ Quỹ lương/Doanh thu</h3>
                      <p className="tw:mt-1 tw:mb-0 tw:text-sm tw:text-muted-foreground">Theo dõi nhịp độ vận hành qua các tháng</p>
                    </div>
                  </div>
                  <div style={{ width: '100%', height: 240 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={monthlySeries} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f2f2f2" vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: '#4d4d4d', fontSize: 12 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
                        <YAxis yAxisId="left" tick={{ fill: '#4d4d4d', fontSize: 11.5 }} axisLine={false} tickLine={false} />
                        <YAxis yAxisId="right" orientation="right" tickFormatter={v => `${v}%`} tick={{ fill: '#4d4d4d', fontSize: 11.5 }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={tooltipBox} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line yAxisId="left" type="monotone" dataKey="orders" name="Số đơn hoàn tất" stroke="#171717" strokeWidth={2} dot={{ r: 3.5, fill: '#fff', strokeWidth: 2 }} />
                        <Line yAxisId="right" type="monotone" dataKey="payrollRatio" name="Tỷ lệ Lương/DT (%)" stroke="#a3a3a3" strokeWidth={2} dot={{ r: 3.5, fill: '#fff', strokeWidth: 2 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card className="tw:min-w-0 tw:gap-4 tw:px-4 tw:sm:px-6">
                  <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
                    <div>
                      <h3 className="tw:text-heading-md">Cơ cấu Tài khoản theo Vai trò</h3>
                      <p className="tw:mt-1 tw:mb-0 tw:text-sm tw:text-muted-foreground">{data.summary.activeAccounts} mở · {data.summary.lockedAccounts} khóa</p>
                    </div>
                  </div>
                  <div style={{ width: '100%', height: 240 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={rolePieData} dataKey="value" nameKey="name" cx="50%" cy="46%" innerRadius={52} outerRadius={82} paddingAngle={3}>
                          {rolePieData.map((_, idx) => <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />)}
                        </Pie>
                        <Tooltip contentStyle={tooltipBox} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="payroll" className="tw:min-w-0">
              {/* Bố cục chuẩn: Bên TRÁI là Bảng số liệu — Bên PHẢI là Biểu đồ trực quan */}
              <div className="tw:grid tw:grid-cols-1 tw:items-start tw:gap-4 tw:xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                <Card className="tw:min-w-0 tw:gap-4 tw:px-4 tw:sm:px-6">
                  <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
                    <div>
                      <h3 className="tw:text-heading-md">Chi tiết Quỹ lương 12 tháng ({data.year})</h3>
                      <p className="tw:mt-1 tw:mb-0 tw:text-sm tw:text-muted-foreground">Tổng thực lĩnh: {vnd(data.summary.totalPayrollNet)} · {data.summary.finalizedPayrollCount} kỳ đã chốt</p>
                    </div>
                  </div>
                  <Table className="tw:border-collapse tw:tabular-nums tw:[&_tbody_tr:hover_td]:bg-muted/50">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Kỳ lương</TableHead><TableHead>Mã bảng</TableHead><TableHead>Trạng thái</TableHead>
                        <TableHead className="tw:text-right tw:tabular-nums">Số NV</TableHead><TableHead className="tw:text-right tw:tabular-nums">Lương CB</TableHead>
                        <TableHead className="tw:text-right tw:tabular-nums">Phụ cấp</TableHead><TableHead className="tw:text-right tw:tabular-nums">Thưởng DS</TableHead>
                        <TableHead className="tw:text-right tw:tabular-nums">Khấu trừ</TableHead><TableHead className="tw:text-right tw:tabular-nums">Thực lĩnh</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.payrollByMonth.map(p => (
                        <TableRow key={p.month}>
                          <TableCell><strong>Tháng {p.month}/{data.year}</strong></TableCell>
                          <TableCell>{p.code || '—'}</TableCell>
                          <TableCell><Badge variant={p.status === 'FINALIZED' ? 'default' : 'outline'} className={p.status === 'DRAFT' ? 'tw:bg-muted' : undefined}>{p.status === 'FINALIZED' ? 'Đã chốt' : p.status === 'DRAFT' ? 'Bản nháp' : 'Chưa lập'}</Badge></TableCell>
                          <TableCell className="tw:text-right tw:tabular-nums">{p.employeeCount}</TableCell>
                          <TableCell className="tw:text-right tw:tabular-nums">{vnd(p.baseSalary)}</TableCell>
                          <TableCell className="tw:text-right tw:tabular-nums">{vnd(p.allowance)}</TableCell>
                          <TableCell className="tw:text-right tw:tabular-nums">{vnd(p.salesBonus)}</TableCell>
                          <TableCell className="tw:text-right tw:tabular-nums">{vnd(p.deduction)}</TableCell>
                          <TableCell className="tw:text-right tw:tabular-nums"><strong>{vnd(p.netSalary)}</strong></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
                <Card className="tw:min-w-0 tw:gap-4 tw:px-4 tw:sm:px-6">
                  <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
                    <div>
                      <h3 className="tw:text-heading-md">Cơ cấu Quỹ lương theo tháng ({data.year})</h3>
                      <p className="tw:mt-1 tw:mb-0 tw:text-sm tw:text-muted-foreground">Biểu đồ cột chồng tách rõ Lương cơ bản · Phụ cấp · Thưởng doanh số</p>
                    </div>
                  </div>
                  <div style={{ width: '100%', height: 320 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={data.payrollByMonth.map(p => ({
                          name: p.label,
                          base: Number(p.baseSalary),
                          allowance: Number(p.allowance),
                          bonus: Number(p.salesBonus),
                        }))}
                        margin={{ top: 8, right: 14, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#f2f2f2" vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: '#4d4d4d', fontSize: 12 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
                        <YAxis tickFormatter={shortM} tick={{ fill: '#4d4d4d', fontSize: 11.5 }} axisLine={false} tickLine={false} />
                        <Tooltip formatter={(v: unknown, name: unknown) => [vnd(Number(v || 0)), String(name)]} contentStyle={tooltipBox} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="base" stackId="pay" name="Lương cơ bản" fill="#171717" maxBarSize={26} />
                        <Bar dataKey="allowance" stackId="pay" name="Phụ cấp" fill="#737373" maxBarSize={26} />
                        <Bar dataKey="bonus" stackId="pay" name="Thưởng DS" fill="#a3a3a3" radius={[5, 5, 0, 0]} maxBarSize={26} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="customers" className="tw:min-w-0">
              {/* Bố cục chuẩn: Bên TRÁI là Bảng số liệu — Bên PHẢI là Biểu đồ trực quan */}
              <div className="tw:grid tw:grid-cols-1 tw:items-start tw:gap-4 tw:xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                <Card className="tw:min-w-0 tw:gap-4 tw:px-4 tw:sm:px-6">
                  <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
                    <div>
                      <h3 className="tw:text-heading-md">Danh sách &amp; Chi tiêu Khách thành viên ({filteredCustomers.length})</h3>
                      <p className="tw:mt-1 tw:mb-0 tw:text-sm tw:text-muted-foreground">Lọc nhanh theo tên, số điện thoại hoặc tỉnh/thành phố</p>
                    </div>
                    <Input aria-label="Tìm khách thành viên" className="tw:w-full tw:focus-visible:outline-none tw:sm:w-64" placeholder="Tìm tên, SĐT, Tỉnh/TP…" value={search} onChange={e => setSearch(e.target.value)} />
                  </div>
                  <Table className="tw:border-collapse tw:tabular-nums tw:[&_tbody_tr:hover_td]:bg-muted/50">
                    <TableHeader>
                      <TableRow><TableHead>Khách hàng</TableHead><TableHead>SĐT</TableHead><TableHead>Tỉnh/TP</TableHead><TableHead>Trạng thái</TableHead><TableHead className="tw:text-right tw:tabular-nums">Đơn ({data.year})</TableHead><TableHead className="tw:text-right tw:tabular-nums">Tổng chi tiêu</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredCustomers.map(c => (
                        <TableRow key={c.id}>
                          <TableCell><strong>{c.name}</strong></TableCell>
                          <TableCell>{c.phone}</TableCell>
                          <TableCell>{c.city}</TableCell>
                          <TableCell><Badge variant={c.status === 'ACTIVE' ? 'default' : 'outline'}>{c.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khóa'}</Badge></TableCell>
                          <TableCell className="tw:text-right tw:tabular-nums">{c.orders}</TableCell>
                          <TableCell className="tw:text-right tw:tabular-nums"><strong>{vnd(c.spent)}</strong></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
                {data.customersByCity.length > 0 && (
                  <Card className="tw:min-w-0 tw:gap-4 tw:px-4 tw:sm:px-6">
                    <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
                      <div>
                        <h3 className="tw:text-heading-md">Chi tiêu &amp; Số lượng Khách theo Tỉnh/TP ({data.year})</h3>
                        <p className="tw:mt-1 tw:mb-0 tw:text-sm tw:text-muted-foreground">Kết hợp cột tổng chi tiêu và đường mật độ khách thành viên</p>
                      </div>
                    </div>
                    <div style={{ width: '100%', height: 320 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={data.customersByCity.slice(0, 8).map(c => ({ city: c.city, spent: Number(c.spent), customers: c.customers }))} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f2f2f2" vertical={false} />
                          <XAxis dataKey="city" tick={{ fill: '#4d4d4d', fontSize: 11.5 }} axisLine={{ stroke: '#ebebeb' }} tickLine={false} />
                          <YAxis yAxisId="left" tickFormatter={shortM} tick={{ fill: '#4d4d4d', fontSize: 11.5 }} axisLine={false} tickLine={false} />
                          <YAxis yAxisId="right" orientation="right" tick={{ fill: '#4d4d4d', fontSize: 11.5 }} axisLine={false} tickLine={false} />
                          <Tooltip contentStyle={tooltipBox} />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Bar yAxisId="left" dataKey="spent" name="Tổng chi tiêu" fill="#171717" radius={[5, 5, 0, 0]} maxBarSize={28} />
                          <Line yAxisId="right" type="monotone" dataKey="customers" name="Số khách TV" stroke="#a3a3a3" strokeWidth={2.2} dot={{ r: 3.5, fill: '#fff', strokeWidth: 2 }} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                )}
              </div>
            </TabsContent>

            <TabsContent value="roles" className="tw:min-w-0">
              <Card className="tw:min-w-0 tw:gap-4 tw:px-4 tw:sm:px-6">
                <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
                  <div>
                    <h3 className="tw:text-heading-md">Phân bổ Vai trò &amp; Quyền hạn hệ thống</h3>
                    <p className="tw:mt-1 tw:mb-0 tw:text-sm tw:text-muted-foreground">{data.summary.totalRoles} vai trò · {data.summary.totalAccounts} tài khoản · {data.summary.totalEmployees} nhân sự</p>
                  </div>
                </div>
                <Table className="tw:border-collapse tw:tabular-nums tw:[&_tbody_tr:hover_td]:bg-muted/50">
                  <TableHeader>
                    <TableRow><TableHead>Tên vai trò</TableHead><TableHead>Mô tả</TableHead><TableHead className="tw:text-right tw:tabular-nums">Số tài khoản</TableHead><TableHead className="tw:text-right tw:tabular-nums">Số quyền</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.roleBreakdown.map(r => (
                      <TableRow key={r.id}>
                        <TableCell><strong>{r.name}</strong></TableCell>
                        <TableCell className="tw:min-w-48 tw:whitespace-normal">{r.description || '—'}</TableCell>
                        <TableCell className="tw:text-right tw:tabular-nums"><strong>{r.accountCount}</strong></TableCell>
                        <TableCell className="tw:text-right tw:tabular-nums">{r.permissionCount}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </TabsContent>
          </>
        )}
      </Tabs>
    </section>
  );
}
