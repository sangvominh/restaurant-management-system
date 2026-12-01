import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { Action, Label, Page } from '@/components/customer-ui';
import { getOrder, type CustomerOrder } from '@/services/customer-api';
import { formatVnd } from '@/utils/format';

export default function OrderScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useFocusEffect(useCallback(() => {
    void refresh; // Explicit refresh restarts the focused polling lifecycle.
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let terminal = false;
    setOrder(null); setError('');
    async function load() {
      if (running || terminal || controller.signal.aborted || AppState.currentState === 'background') return;
      running = true;
      try {
        if (!code) throw new Error('Thiếu mã đơn hàng.');
        const result = await getOrder(code, controller.signal);
        if (!controller.signal.aborted) {
          setOrder(result); setError('');
          terminal = ['COMPLETED', 'REJECTED', 'CANCELLED'].includes(result.trackingStatus);
        }
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không tải được đơn.'); }
      finally {
        running = false;
        if (!controller.signal.aborted && !terminal) timer = setTimeout(() => void load(), 8000);
      }
    }
    void load();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') { clearTimeout(timer); void load(); }
    });
    return () => { controller.abort(); clearTimeout(timer); listener.remove(); };
  }, [code, refresh]));
  return <Page title="Theo dõi đơn hàng">
    <Label>Mã đơn: {code}</Label>
    {!!error && <Label error>{error}</Label>}
    {!order && !error && <Label>Đang tải đơn…</Label>}
    {order && <>
      <Label>{order.trackingLabel}</Label>
      <Label>{order.table ? `Bàn ${order.table.name}` : 'Mang đi'} · {new Date(order.createdAt).toLocaleString('vi-VN')}</Label>
      {!!order.rejectReason && <Label error>Lý do từ chối: {order.rejectReason}</Label>}
      {order.lines.map(line => <Label key={line.id}>{line.productName} × {line.quantity} {line.unitSymbol} — {formatVnd(Number(line.lineTotal))}{line.note ? `\n${line.note}` : ''}</Label>)}
      {!!order.note && <Label>Ghi chú: {order.note}</Label>}
      <Label>Tổng: {formatVnd(Number(order.total))}</Label>
      <Label>Trạng thái được cập nhật tự động khi màn hình đang mở.</Label>
    </>}
    <Action title="Tải lại" onPress={() => setRefresh(v => v + 1)} />
    <Action title="Chọn thêm món" onPress={() => router.replace('/')} />
    <Action title="Đơn & Tài khoản" onPress={() => router.replace('/explore')} />
  </Page>;
}
