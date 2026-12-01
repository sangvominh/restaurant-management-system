import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { Action, Field, Label, Page } from '@/components/customer-ui';
import { useCart } from '@/context/cart-context';
import { lookupDiningTable } from '@/services/menu-api';
import { parseTableCode } from '@/utils/table-code';

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [focused, setFocused] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [scannedContent, setScannedContent] = useState('');
  const locked = useRef(false);
  const active = useRef(false);
  const { setSelectedTable } = useCart();
  useFocusEffect(useCallback(() => {
    active.current = true; setFocused(true);
    return () => { active.current = false; setFocused(false); };
  }, []));
  async function select(raw: string, fromCamera = false) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError('');
    setScannedContent(fromCamera ? raw : '');
    try {
      const parsedCode = parseTableCode(raw);
      setCode(parsedCode);
      const table = await lookupDiningTable(parsedCode);
      if (!active.current) return;
      setSelectedTable(table);
      router.replace('/');
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : 'Không đọc được mã bàn.');
    } finally { if (active.current) setBusy(false); }
  }
  function retry() { locked.current = false; setError(''); setScannedContent(''); }
  return <Page title="Quét QR tại bàn">
    <Label>Đưa mã QR trên bàn vào khung hình. Sau khi xác thực bàn, thực đơn sẽ tự mở để bạn chọn món.</Label>
    {!permission ? <Label>Đang kiểm tra quyền camera…</Label> : !permission.granted ? <>
      <Label>Cho phép camera để quét QR, hoặc nhập mã bàn bên dưới.</Label>
      <Action title={permission.canAskAgain ? 'Cho phép camera' : 'Mở cài đặt camera'} onPress={() => {
        void (permission.canAskAgain ? requestPermission() : Linking.openSettings()).catch(() => setError('Không mở được quyền camera. Bạn có thể nhập mã bàn.'));
      }} />
    </> : focused && !busy && !error && <View style={{ height: 270, borderRadius: 20, overflow: 'hidden' }}>
      <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => void select(data, true)} onMountError={() => setError('Không mở được camera. Hãy nhập mã bàn bên dưới.')} />
    </View>}
    {!!error && <><Label error>{error}</Label><Action title="Quét lại" onPress={retry} /></>}
    {!!error && !!scannedContent && <Label>Nội dung QR đã đọc: {JSON.stringify(scannedContent.slice(0, 300))}{scannedContent.length > 300 ? '…' : ''}</Label>}
    {busy && <Label>Đang xác thực bàn…</Label>}
    <Field placeholder="Mã bàn, ví dụ BBQ-A01" value={code} onChangeText={setCode} autoCapitalize="characters" maxLength={60} editable={!busy} />
    <Action title="Mở thực đơn tại bàn" disabled={busy || !code.trim()} onPress={() => { retry(); void select(code); }} />
    <Action title="Về thực đơn" onPress={() => router.replace('/')} />
  </Page>;
}
