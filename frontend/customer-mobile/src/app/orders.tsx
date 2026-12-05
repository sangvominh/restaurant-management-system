/**
 * FILE: orders.tsx
 * VAI TRÒ: Màn hình Theo dõi đơn hàng trên mobile (hiển thị lịch sử đơn đã lưu trên máy, tra cứu bằng mã, tự động polling trạng thái mỗi 8 giây và in/xuất PDF hóa đơn).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng theo dõi đơn hàng; gọi fetchOrder, readOrderHistory, rememberOrder (services/order-api.ts), mergeOrderHistory (utils/order-history.ts) và receiptHtml (utils/receipt.ts).
 */

import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/use-theme';
import { fetchOrder, readOrderHistory, rememberOrder, type CustomerOrder } from '@/services/order-api';
import { mergeOrderHistory, type OrderHistoryEntry } from '@/utils/order-history';
import { formatVnd } from '@/utils/format';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { receiptHtml } from '@/utils/receipt';

/**
 * Component màn hình Theo dõi đơn hàng (OrdersScreen): quản lý lịch sử đơn cục bộ, polling trạng thái đơn theo mã và in/chia sẻ PDF hóa đơn.
 */
export default function OrdersScreen() {
  const theme = useTheme();
  // Đọc mã đơn truyền sang từ màn Checkout (?code=...) nếu có
  const params = useLocalSearchParams<{ code?: string }>();
  const initialCode = typeof params.code === 'string' ? params.code : '';
  // State lưu ô nhập mã tra cứu, mã đơn đang theo dõi, lịch sử đơn trên máy, lỗi bộ nhớ, chi tiết đơn hiện tại và bộ đếm làm mới
  const [input, setInput] = useState(initialCode);
  const [code, setCode] = useState(initialCode);
  const [history, setHistory] = useState<OrderHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [storageError, setStorageError] = useState('');
  const [showLookup, setShowLookup] = useState(false);
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  // Bước 1: Gọi readOrderHistory (services/order-api.ts) đọc lịch sử đơn đã đặt trên máy mỗi khi màn hình được mở
  useFocusEffect(useCallback(() => {
    let active = true;
    setHistoryLoading(true);
    void readOrderHistory().then(value => {
      if (active) { setHistory(value); setStorageError(''); }
    }).catch(() => { if (active) setStorageError('Không đọc được lịch sử đã lưu. Vui lòng mở lại màn hình.'); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, []));
  // Bước 2: Tự động polling trạng thái đơn hàng mỗi 8 giây cho tới khi đơn hoàn tất/hủy/từ chối
  useFocusEffect(useCallback(() => {
    // Khi khách bấm "Cập nhật trạng thái" (tăng refresh) thì khởi động lại chu kỳ tải mới
    void refresh;
    if (!code) return;
    let active = true;
    let busy = false;
    let finished = false;
    const controller = new AbortController();
    // [REALTIME-SYNC]: Gọi fetchOrder (services/order-api.ts) lấy trạng thái đơn mới nhất, trộn vào lịch sử bằng mergeOrderHistory (utils/order-history.ts) và lưu máy bằng rememberOrder (services/order-api.ts)
    async function update() {
      // Bỏ qua nếu đang tải dở, đơn đã kết thúc hoặc app đang ẩn dưới nền
      if (busy || finished || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      busy = true;
      setLoading(true);
      try {
        const result = await fetchOrder(code, controller.signal);
        if (!active) return;
        setOrder(result); setError('');
        // Cập nhật ngay trạng thái mới nhất vào danh sách lịch sử hiển thị trên màn hình
        setHistory(previous => mergeOrderHistory(previous, {
          code: result.code, createdAt: result.createdAt, total: result.total, trackingLabel: result.trackingLabel,
        }));
        // Lưu bền vững xuống AsyncStorage qua rememberOrder (services/order-api.ts)
        void rememberOrder(result).then(() => { if (active) setStorageError(''); }).catch(() => {
          if (active) setStorageError('Chưa lưu được lịch sử trên thiết bị. Hãy giữ lại mã đơn này.');
        });
        // Nếu đơn đã rơi vào trạng thái kết thúc thì đánh dấu finished = true để dừng polling
        finished = ['COMPLETED', 'CANCELLED', 'REJECTED'].includes(result.trackingStatus);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Không tải được trạng thái đơn.');
      } finally {
        busy = false;
        if (active) setLoading(false);
      }
    }
    void update();
    const timer = setInterval(() => { void update(); }, 8000);
    // Tự cập nhật ngay khi người dùng quay lại ứng dụng
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void update(); });
    return () => { active = false; controller.abort(); clearInterval(timer); subscription.remove(); };
  }, [code, refresh]));

  /**
   * Tra cứu đơn hàng theo mã khách chọn từ lịch sử hoặc nhập tay (xóa đơn cũ và kích hoạt tải lại qua state refresh).
   */
  function lookup(value: string) {
    if (!value.trim()) { setError('Vui lòng nhập mã đơn hàng.'); return; }
    setInput(value.trim()); setCode(value.trim()); setOrder(null); setError(''); setRefresh(v => v + 1);
  }
  const button = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.button, { backgroundColor: theme.primary }]}>
      <Text style={{ color: theme.onPrimary, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Pressable accessibilityRole="button" onPress={() => router.replace('/')}><Text style={{ color: theme.primary }}>← Về thực đơn</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Theo dõi đơn hàng</Text>
        <Text style={[styles.heading, { color: theme.text }]}>Đơn hàng của bạn</Text>
        <Text style={{ color: theme.textSecondary }}>Chạm vào đơn để xem chi tiết và cập nhật trạng thái. Lịch sử được lưu trên thiết bị này.</Text>
        {historyLoading && <ActivityIndicator accessibilityLabel="Đang tải lịch sử" color={theme.primary} />}
        {!!storageError && <Text accessibilityRole="alert" style={{ color: theme.dangerText }}>{storageError}</Text>}
        {!historyLoading && !history.length && !storageError && <Text style={{ color: theme.textMuted }}>Bạn chưa có đơn hàng đã lưu. Đơn đặt thành công sẽ tự xuất hiện ở đây.</Text>}
        {history.map(entry => <Pressable key={entry.code} accessibilityRole="button" accessibilityLabel={`Xem đơn ${entry.code}`}
          accessibilityState={{ selected: code === entry.code }} onPress={() => lookup(entry.code)}
          style={[styles.card, { backgroundColor: theme.surface, borderColor: code === entry.code ? theme.primary : theme.border }]}>
          <Text style={[styles.heading, { color: theme.text }]}>Đơn {entry.code}</Text>
          {!!entry.createdAt && <Text style={{ color: theme.textSecondary }}>{new Date(entry.createdAt).toLocaleString('vi-VN')}</Text>}
          {entry.total !== undefined && <Text style={{ color: theme.text }}>Tổng tiền: {formatVnd(entry.total)}</Text>}
          <Text style={{ color: theme.textMuted }}>{entry.trackingLabel ? `Trạng thái đã lưu: ${entry.trackingLabel}` : 'Chạm để xem trạng thái'}</Text>
        </Pressable>)}
        <Pressable accessibilityRole="button" onPress={() => setShowLookup(value => !value)}>
          <Text style={{ color: theme.primary }}>{showLookup ? 'Ẩn nhập mã đơn' : 'Tra cứu một đơn khác bằng mã'}</Text>
        </Pressable>
        {showLookup && <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={{ color: theme.textSecondary }}>Nhập mã nếu đơn chưa có trong lịch sử trên thiết bị này.</Text>
          <TextInput accessibilityLabel="Mã đơn hàng" value={input} onChangeText={setInput} autoCapitalize="characters" autoCorrect={false} maxLength={100}
            placeholder="Mã đơn hàng" placeholderTextColor={theme.textMuted} onSubmitEditing={() => lookup(input)}
            style={[styles.input, { color: theme.text, borderColor: theme.border }]} />
          {button('Tra cứu', () => lookup(input))}
        </View>}
        {loading && <ActivityIndicator accessibilityLabel="Đang cập nhật đơn" color={theme.primary} />}
        {!!error && <Text accessibilityRole="alert" style={{ color: theme.dangerText }}>{error}{order ? '\nThông tin bên dưới là lần cập nhật thành công gần nhất.' : ''}</Text>}
        {order && <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text selectable style={[styles.heading, { color: theme.text }]}>Đơn {order.code}</Text>
          <Text accessibilityLiveRegion="polite" style={[styles.heading, { color: theme.primary }]}>{order.trackingLabel}</Text>
          <Text style={{ color: theme.textSecondary }}>{new Date(order.createdAt).toLocaleString('vi-VN')}</Text>
          <Text style={{ color: theme.text }}>{order.table ? `Bàn ${order.table.name}${order.table.area ? ` • ${order.table.area}` : ''}` : 'Đặt mang đi'}</Text>
          {!!order.rejectReason && <Text style={{ color: theme.dangerText }}>Lý do: {order.rejectReason}</Text>}
          {order.lines.map(line => <View key={line.id} style={[styles.line, { borderTopColor: theme.border }]}>
            <Text style={{ color: theme.text }}>{line.productName} × {Number(line.quantity)} {line.unitSymbol}</Text>
            <Text style={{ color: theme.text }}>{formatVnd(line.lineTotal)}</Text>
            {!!line.note && <Text style={{ color: theme.textSecondary }}>Ghi chú: {line.note}</Text>}
          </View>)}
          {!!order.note && <Text style={{ color: theme.textSecondary }}>Ghi chú đơn: {order.note}</Text>}
          <Text style={[styles.heading, { color: theme.text }]}>Tổng tiền: {formatVnd(order.total)}</Text>
          <Text>Giá trước giảm: {formatVnd(order.subtotal ?? order.total)}</Text>
          <Text>Mã áp dụng: {order.voucherCode || 'Không áp dụng'} · Giảm {formatVnd(order.discountAmount ?? '0')}</Text>
          <Text>Giá sau giảm: {formatVnd(order.total)}</Text>
          {button('In hóa đơn', () => { void Print.printAsync({ html: receiptHtml(order) }).catch(() => setError('Không mở được trình in.')); })}
          {button('Lưu / Chia sẻ PDF', () => {
            void (async () => { try {
              if (!await Sharing.isAvailableAsync()) { setError('Thiết bị chưa hỗ trợ chia sẻ PDF. Hãy dùng nút In hóa đơn.'); return; }
              const { uri } = await Print.printToFileAsync({ html: receiptHtml(order) });
              await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: '.pdf' });
            } catch { setError('Không xuất được PDF. Vui lòng thử lại.'); } })();
          })}
          {button('Cập nhật trạng thái', () => setRefresh(v => v + 1))}
          <Text style={{ color: theme.textMuted }}>Trạng thái tự cập nhật mỗi 8 giây khi bạn mở màn hình này, đến khi đơn kết thúc.</Text>
        </View>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { padding: 20, gap: 20, paddingBottom: 36 },
  title: { fontSize: 26, fontWeight: '700' }, heading: { fontSize: 18, fontWeight: '700' },
  card: { padding: 18, borderRadius: 20, borderWidth: 1, gap: 14 },
  input: { borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 16 },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: 12 },
  line: { borderTopWidth: 1, paddingTop: 12, gap: 6 },
});
