'use client';
/**
 * FILE: report-charts.tsx
 * VAI TRÒ: Tập hợp các biểu đồ trực quan (Recharts) cho 4 tab Báo cáo Giám đốc: Dòng tiền, Biên LN, Pareto 80/20, Ma trận Nhân viên và Cơ cấu Khách hàng.
 * LUỒNG NGHIỆP VỤ: Được nhúng vào cột phải của `sales-report.tsx`; nhận dữ liệu đã lọc từ `reportView` và dùng `formatShortMoney` từ `report-period.ts`.
 */

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  cleanLabel,
  formatShortMoney,
  type CustomerMatrixRow,
  type EmployeeMatrixRow,
  type MatrixColumnDef,
  type OverviewBucketRow,
  type ProductMatrixRow,
} from './report-period';
import { money } from './sales-api';
import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const chartColors = {
  primary: 'var(--shadcn-link)',
  ink: 'var(--shadcn-foreground)',
  body: 'var(--shadcn-muted-foreground)',
  muted: 'var(--shadcn-text-subtle)',
  hairline: 'var(--shadcn-border)',
  canvas: 'var(--shadcn-card)',
};
const PALETTE = [chartColors.primary, chartColors.ink, chartColors.body, '#707070', chartColors.muted, '#b8b8b8'];
const PRODUCT_BAR_COLORS = ['#2563eb', '#c2410c', '#15803d', '#7c3aed', '#be185d', '#047d8e', '#a16207', '#4338ca', '#b91c1c', '#526270'];
const axisTick = { fill: chartColors.body, fontSize: 11 } as const;
const axisLine = { stroke: chartColors.hairline } as const;
const legendStyle = { fontSize: 12, color: chartColors.body, paddingTop: 8 } as const;
const chartGridClass = 'tw:grid tw:min-w-0 tw:grid-cols-1 tw:gap-4 tw:xl:grid-cols-[var(--report-chart-columns,repeat(2,minmax(0,1fr)))]';

type ChartTooltipProps = Pick<TooltipContentProps<number, string>, 'active' | 'label' | 'payload'>;

// Tooltip tùy biến dùng chung cho tất cả biểu đồ, tự động định dạng %, số đơn hoặc tiền VND
function ChartTooltip({ active, label, payload }: ChartTooltipProps) {
  // Không hiển thị tooltip nếu chuột không rê vào điểm dữ liệu nào
  if (!active || !payload.length) return null;

  // Với biểu đồ phân tán (ScatterChart), tiêu đề lấy tên nhân viên từ payload[0].payload.name
  const heading = label ?? (payload[0].dataKey === 'orders' ? payload[0].payload?.name : undefined);
  return (
    <Card className="tw:min-w-44 tw:gap-2 tw:rounded-md tw:px-3 tw:py-2 tw:shadow-floating tw:tabular-nums" role="status">
      {heading != null && <div className="tw:text-label-sm tw:text-foreground">{heading}</div>}
      <dl className="tw:m-0 tw:grid tw:gap-1">
        {/* Duyệt từng chuỗi số liệu trong tooltip: gắn % cho margin/cumPct, số nguyên cho orders, hoặc định dạng VND bằng money() từ sales-api.ts */}
        {payload.map(({ name, value, color, dataKey }, index) => {
          const formatted = dataKey === 'margin' || dataKey === 'cumPct'
            ? `${value}%`
            : dataKey === 'orders'
              ? Number(value).toLocaleString('vi-VN')
              : money(Number(value || 0));
          return (
            <div key={`${String(dataKey)}-${index}`} className="tw:flex tw:items-center tw:justify-between tw:gap-4 tw:text-xs">
              <dt className="tw:flex tw:items-center tw:gap-2 tw:text-muted-foreground">
                <span aria-hidden="true" className="tw:size-2 tw:rounded-xs" style={{ backgroundColor: color || chartColors.ink }} />
                {name}
              </dt>
              <dd className="tw:m-0 tw:font-medium tw:whitespace-nowrap">{formatted}</dd>
            </div>
          );
        })}
      </dl>
    </Card>
  );
}

// Khung thẻ Card bọc biểu đồ kèm tiêu đề, mô tả và ResponsiveContainer tự co giãn chiều rộng
function ChartCard({ title, description, height, wide, children }: {
  title: string;
  description: ReactNode;
  height: number;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <Card className={`tw:min-w-0 tw:gap-4 tw:tabular-nums${wide ? ' tw:xl:col-span-2' : ''}`}>
      <CardHeader className="tw:block tw:space-y-1">
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="tw:min-w-0 tw:px-4 tw:md:px-6">
        <ResponsiveContainer width="100%" height={height}>
          {children}
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

function EmptyChart({ children }: { children: ReactNode }) {
  return <Card><CardContent className="tw:text-sm tw:text-muted-foreground">{children}</CardContent></Card>;
}

/* ============================================================================
 * TAB 1: THU – CHI – LỢI NHUẬN
 * 3 góc nhìn: (1) Dòng tiền ComposedChart, (2) Biên LN % AreaChart, (3) Cơ cấu chi Donut
 * ============================================================================ */
export function OverviewProfitChart({ rows }: { rows: OverviewBucketRow[] }) {
  if (!rows.length) {
    return <EmptyChart>Chưa có dữ liệu Thu – Chi – Lợi nhuận trong kỳ này.</EmptyChart>;
  }
  // Bước 1: Chuyển chuỗi số từ API sang number và tính Biên lợi nhuận (%) = profit / revenue * 100 cho từng kỳ
  const chartData = rows.map(r => {
    const rev = Number(r.revenue);
    const prof = Number(r.profit);
    return {
      label: r.label,
      revenue: rev,
      expense: Number(r.expense),
      profit: prof,
      margin: rev > 0 ? Math.round((prof / rev) * 1000) / 10 : 0,
    };
  });

  // Bước 2: Cộng tổng 3 nhóm chi phí (Nguyên vật liệu, Thành phẩm nhập, Quỹ lương) để vẽ biểu đồ Donut cơ cấu chi
  const expenseMix = [
    { name: 'Nguyên vật liệu', value: rows.reduce((s, r) => s + Number(r.materialExpense), 0) },
    { name: 'Thành phẩm nhập', value: rows.reduce((s, r) => s + Number(r.productExpense), 0) },
    { name: 'Quỹ lương', value: rows.reduce((s, r) => s + Number(r.payrollExpense), 0) },
  ].filter(item => item.value > 0);

  return (
    <div className={chartGridClass}>
      <ChartCard
        title="Xu hướng Dòng tiền (Thu · Chi · Lợi nhuận)"
        description="Miền doanh thu kết hợp cột chi phí và đường lợi nhuận ròng"
        height={270} wide
      >
        <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.hairline} vertical={false} />
          <XAxis dataKey="label" tick={axisTick} axisLine={axisLine} tickLine={false} />
          <YAxis
            domain={['auto', (dataMax: number) => Math.ceil(dataMax * 1.12)]}
            tickFormatter={v => formatShortMoney(Number(v))}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine y={0} stroke={chartColors.hairline} />
          <Tooltip content={ChartTooltip} cursor={{ fill: chartColors.hairline, fillOpacity: 0.5, stroke: chartColors.hairline }} />
          <Legend iconType="square" iconSize={8} wrapperStyle={legendStyle} />
          <Area type="monotone" dataKey="revenue" name="Tổng thu" stroke={chartColors.primary} strokeWidth={2.2} fill={chartColors.primary} fillOpacity={0.08} />
          <Bar dataKey="expense" name="Tổng chi" fill={chartColors.muted} fillOpacity={0.45} radius={[4, 4, 0, 0]} maxBarSize={18} />
          <Line type="monotone" dataKey="profit" name="Lợi nhuận" stroke={chartColors.ink} strokeWidth={2.2} dot={{ r: 3.5, fill: chartColors.canvas, strokeWidth: 2 }} />
        </ComposedChart>
      </ChartCard>

      <ChartCard
        title="Biên Lợi nhuận (%)"
        description="Hiệu suất sinh lời trên mỗi đồng doanh thu"
        height={195}
      >
        <AreaChart data={chartData} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.hairline} vertical={false} />
          <XAxis dataKey="label" tick={axisTick} axisLine={axisLine} tickLine={false} />
          <YAxis tickFormatter={v => `${v}%`} tick={axisTick} axisLine={false} tickLine={false} />
          <ReferenceLine y={0} stroke={chartColors.hairline} />
          <Tooltip content={ChartTooltip} cursor={{ fill: chartColors.hairline, fillOpacity: 0.5, stroke: chartColors.hairline }} />
          <Area type="monotone" dataKey="margin" name="Biên LN" stroke={chartColors.primary} strokeWidth={2} fill={chartColors.primary} fillOpacity={0.08} />
        </AreaChart>
      </ChartCard>

      {expenseMix.length > 0 && (
        <ChartCard title="Cơ cấu Chi phí" description="Tỷ trọng NVL · Thành phẩm · Lương" height={195}>
          <PieChart>
            <Pie data={expenseMix} dataKey="value" nameKey="name" cx="50%" cy="44%" innerRadius={42} outerRadius={68} paddingAngle={3}>
              {expenseMix.map((_, idx) => <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />)}
            </Pie>
            <Tooltip content={ChartTooltip} />
            <Legend iconType="square" iconSize={8} wrapperStyle={legendStyle} />
          </PieChart>
        </ChartCard>
      )}
    </div>
  );
}

/* ============================================================================
 * TAB 2: SẢN PHẨM
 * So sánh doanh thu theo quý hoặc xem Pareto ở các kỳ khác, kèm tỷ trọng danh mục.
 * ============================================================================ */
export function ProductsRankedChart({
  rows,
  columns,
  grandTotal,
  quarterly,
}: {
  rows: ProductMatrixRow[];
  columns: MatrixColumnDef[];
  grandTotal: number;
  quarterly: boolean;
}) {
  if (!rows.length) {
    return <EmptyChart>Chưa có doanh thu sản phẩm trong kỳ này.</EmptyChart>;
  }
  // Bước 1: Tính mảng Pareto tích lũy (% doanh thu cộng dồn trên grandTotal) kèm làm sạch tên bằng cleanLabel() (report-period.ts)
  let running = 0;
  const paretoData = rows.map(r => {
    const val = Number(r.total);
    running += val;
    return {
      name: cleanLabel(r.name),
      total: val,
      cumPct: grandTotal > 0 ? Math.min(100, Math.round((running / grandTotal) * 1000) / 10) : 0,
    };
  });

  // Bước 2: Nếu xem theo quý (quarterly = true), xoay dữ liệu thành từng cột Quý với các thanh nhóm theo product.id
  const quarterData = quarterly ? columns.map((column, index) => ({
    quarter: `Quý ${index + 1}`,
    ...Object.fromEntries(rows.map(row => [row.id, Number(row.periods[column.key] ?? 0)])),
  })) : [];

  // Bước 3: Gom tổng doanh thu theo từng Danh mục món để vẽ biểu đồ Donut tỷ trọng danh mục
  const catMap = new Map<string, number>();
  for (const r of rows) {
    const k = r.category || 'Khác';
    catMap.set(k, (catMap.get(k) || 0) + Number(r.total));
  }
  const catData = [...catMap.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  return (
    <div className={quarterly ? "tw:grid tw:min-w-0 tw:grid-cols-1 tw:gap-4" : chartGridClass}>
      {quarterly ? (
        <ChartCard title="Doanh thu từng món theo quý" description={`${rows.length} sản phẩm · ${columns.length} quý`} height={320}>
          <BarChart data={quarterData} margin={{ top: 8, right: 8, left: 0, bottom: 8 }} barGap={1} barCategoryGap="16%">
            <CartesianGrid strokeDasharray="3 3" stroke={chartColors.hairline} vertical={false} />
            <XAxis dataKey="quarter" tick={axisTick} axisLine={axisLine} tickLine={false} />
            <YAxis width={46} tickFormatter={v => formatShortMoney(Number(v))} tick={axisTick} axisLine={false} tickLine={false} />
            <Tooltip content={ChartTooltip} shared={false} />
            {rows.length <= 10 && <Legend iconType="square" iconSize={8} wrapperStyle={legendStyle} />}
            {rows.map((row, index) => (
              <Bar key={row.id} dataKey={row.id} name={cleanLabel(row.name)}
                fill={PRODUCT_BAR_COLORS[index % PRODUCT_BAR_COLORS.length]} maxBarSize={22} />
            ))}
          </BarChart>
        </ChartCard>
      ) : <ChartCard
        title="Phân tích Pareto 80/20 Sản phẩm"
        description={<>Cột doanh thu kết hợp đường % tích lũy ({columns.length} mốc kỳ)</>}
        height={270}
      >
        <ComposedChart data={paretoData} margin={{ top: 10, right: 12, left: 0, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.hairline} vertical={false} />
          <XAxis dataKey="name" tickFormatter={name => String(name).slice(0, 14)} tick={axisTick} axisLine={axisLine} tickLine={false} />
          <YAxis yAxisId="left" tickFormatter={v => formatShortMoney(Number(v))} tick={axisTick} axisLine={false} tickLine={false} />
          <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={axisTick} axisLine={false} tickLine={false} />
          <ReferenceLine yAxisId="right" y={80} stroke={chartColors.muted} strokeDasharray="4 4" />
          <Tooltip content={ChartTooltip} />
          <Legend iconType="square" iconSize={8} wrapperStyle={legendStyle} />
          <Bar yAxisId="left" dataKey="total" name="Doanh thu" fill={chartColors.primary} radius={[5, 5, 0, 0]} maxBarSize={24} />
          <Line yAxisId="right" type="monotone" dataKey="cumPct" name="% Tích lũy" stroke={chartColors.ink} strokeWidth={2.2} dot={{ r: 3.5, fill: chartColors.canvas, strokeWidth: 2 }} />
        </ComposedChart>
      </ChartCard>}

      <ChartCard
        title="Tỷ trọng theo Danh mục Món"
        description="Phân bổ doanh thu giữa các nhóm thực đơn"
        height={220}
      >
        <PieChart>
          <Pie data={catData} dataKey="value" nameKey="name" cx="50%" cy="45%" innerRadius={48} outerRadius={78} paddingAngle={3}>
            {catData.map((_, idx) => <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />)}
          </Pie>
          <Tooltip content={ChartTooltip} />
          <Legend iconType="square" iconSize={8} wrapperStyle={legendStyle} />
        </PieChart>
      </ChartCard>
    </div>
  );
}

/* ============================================================================
 * TAB 3: NHÂN VIÊN
 * 2 góc nhìn: (1) Scatter Ma trận Đơn vs Doanh thu, (2) Composed Cột DT + Đường TB/đơn
 * ============================================================================ */
export function EmployeesBarChart({
  rows,
  columns,
}: {
  rows: EmployeeMatrixRow[];
  columns: MatrixColumnDef[];
  grandTotal: number;
}) {
  if (!rows.length) {
    return <EmptyChart>Chưa có doanh thu theo nhân viên trong kỳ này.</EmptyChart>;
  }
  // Tính thêm chỉ số trung bình mỗi đơn (avgOrder = total / orders) cho từng nhân viên để vẽ biểu đồ kết hợp và ma trận phân tán
  const chartData = rows.map(r => {
    const total = Number(r.total);
    return {
      name: cleanLabel(r.name),
      total,
      orders: r.orders,
      avgOrder: r.orders > 0 ? Math.round(total / r.orders) : 0,
    };
  });

  return (
    <div className={chartGridClass}>
      <ChartCard
        title="Doanh thu & Giá trị TB/Đơn theo Nhân viên"
        description={<>Đánh giá song song tổng doanh số và khả năng upsell ({columns.length} mốc kỳ)</>}
        height={260}
      >
        <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.hairline} vertical={false} />
          <XAxis dataKey="name" tick={axisTick} axisLine={axisLine} tickLine={false} />
          <YAxis yAxisId="left" tickFormatter={v => formatShortMoney(Number(v))} tick={axisTick} axisLine={false} tickLine={false} />
          <YAxis yAxisId="right" orientation="right" tickFormatter={v => formatShortMoney(Number(v))} tick={axisTick} axisLine={false} tickLine={false} />
          <Tooltip content={ChartTooltip} cursor={{ fill: chartColors.hairline, fillOpacity: 0.5, stroke: chartColors.hairline }} />
          <Legend iconType="square" iconSize={8} wrapperStyle={legendStyle} />
          <Bar yAxisId="left" dataKey="total" name="Tổng doanh thu" fill={chartColors.primary} radius={[5, 5, 0, 0]} maxBarSize={26} />
          <Line yAxisId="right" type="monotone" dataKey="avgOrder" name="TB / đơn" stroke={chartColors.ink} strokeWidth={2.2} dot={{ r: 3.5, fill: chartColors.canvas, strokeWidth: 2 }} />
        </ComposedChart>
      </ChartCard>

      <ChartCard
        title="Ma trận Phân tán: Số đơn vs Doanh thu"
        description="Nhận diện nhân viên chốt nhiều đơn nhỏ so với đơn giá trị lớn"
        height={220}
      >
        <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 6 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.hairline} />
          <XAxis type="number" dataKey="orders" name="Số đơn" tick={axisTick} />
          <YAxis type="number" dataKey="total" name="Doanh thu" tickFormatter={v => formatShortMoney(Number(v))} tick={axisTick} />
          <ZAxis type="number" dataKey="avgOrder" range={[60, 260]} name="TB/đơn" />
          <Tooltip content={ChartTooltip} cursor={{ strokeDasharray: '3 3', stroke: chartColors.hairline }} />
          <Scatter name="Nhân viên" data={chartData} fill={chartColors.primary} fillOpacity={0.85} />
        </ScatterChart>
      </ChartCard>
    </div>
  );
}

/* ============================================================================
 * TAB 4: KHÁCH THÀNH VIÊN
 * 2 góc nhìn: (1) Donut Cơ cấu Tỉnh/TP, (2) BarChart ngang Top Khách VIP
 * ============================================================================ */
export function CustomersContributionChart({
  rows,
  grandTotal,
}: {
  rows: CustomerMatrixRow[];
  grandTotal: number;
}) {
  if (!rows.length) {
    return <EmptyChart>Chưa có doanh thu khách thành viên trong kỳ này.</EmptyChart>;
  }
  // Bước 1: Cộng dồn doanh thu theo từng Tỉnh/TP để vẽ biểu đồ Donut cơ cấu địa bàn
  const cityRevenue = new Map<string, number>();
  for (const row of rows) {
    const city = row.city || 'Chưa cập nhật';
    cityRevenue.set(city, (cityRevenue.get(city) ?? 0) + Number(row.total));
  }
  const pieData = [...cityRevenue].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  // Bước 2: Chuyển danh sách khách hàng đang hiển thị thành dữ liệu cột ngang (BarChart layout="vertical")
  const customerData = rows.map(r => ({
    name: r.name,
    total: Number(r.total),
  }));

  return (
    <div className={chartGridClass}>
      <ChartCard
        title="Cơ cấu Doanh thu theo Tỉnh/TP"
        description={<>Tổng thành viên: {money(grandTotal)} ({rows.length} khách)</>}
        height={230}
      >
        <PieChart>
          <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="45%" innerRadius={50} outerRadius={80} paddingAngle={3}>
            {pieData.map((_, idx) => <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />)}
          </Pie>
          <Tooltip content={ChartTooltip} />
          <Legend iconType="square" iconSize={8} wrapperStyle={legendStyle} />
        </PieChart>
      </ChartCard>

      <ChartCard
        title="Chi tiêu theo khách thành viên"
        description="Doanh thu của các khách đang hiển thị trong bảng"
        height={Math.max(200, customerData.length * 34)}
      >
        <BarChart data={customerData} layout="vertical" margin={{ top: 4, right: 18, left: 8, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.hairline} horizontal={false} />
          <XAxis type="number" tickFormatter={v => formatShortMoney(Number(v))} tick={axisTick} axisLine={axisLine} tickLine={false} />
          <YAxis type="category" dataKey="name" tickFormatter={name => String(name).slice(0, 16)} width={115} tick={axisTick} axisLine={false} tickLine={false} />
          <Tooltip content={ChartTooltip} cursor={{ fill: chartColors.hairline, fillOpacity: 0.5, stroke: chartColors.hairline }} />
          <Bar dataKey="total" name="Chi tiêu" fill={chartColors.primary} radius={[0, 5, 5, 0]} maxBarSize={18} />
        </BarChart>
      </ChartCard>
    </div>
  );
}
