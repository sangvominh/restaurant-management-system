/**
 * FILE: member-account.tsx
 * VAI TRÒ: Component đăng nhập, đăng ký, quản lý hồ sơ và đăng xuất tài khoản thành viên trên ứng dụng di động khách hàng.
 * LUỒNG NGHIỆP VỤ: Gọi /api/customer/auth/* và /api/customer/profile qua services/api-client.ts, lưu token bằng services/member-storage.ts.
 */

import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiRequest } from '@/services/api-client';
import { clearMemberToken, getMemberToken, saveMemberToken } from '@/services/member-storage';
import { useTheme } from '@/hooks/use-theme';

interface Member {
  name: string;
  phone: string;
  city: string;
  address: string;
}

const CITIES = ['TP.HCM', 'Hà Nội', 'Đà Nẵng', 'Hải Phòng', 'Cần Thơ', 'Huế'];

export function MemberAccount() {
  const theme = useTheme();
  const [member, setMember] = useState<Member | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    password: '',
    city: 'TP.HCM',
    address: '',
  });
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  function populate(value: Member) {
    setMember(value);
    setForm({
      name: value.name,
      phone: value.phone,
      city: value.city || 'TP.HCM',
      address: value.address || '',
      password: '',
    });
  }

  useEffect(() => {
    void getMemberToken()
      .then((token) =>
        token ? apiRequest<Member>('/api/customer/auth/me').then(populate) : undefined,
      )
      .catch(() => {
        void clearMemberToken();
      })
      .finally(() => setLoadingSession(false));
  }, []);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      if (member) {
        const updated = await apiRequest<Member>('/api/customer/profile', {
          method: 'PUT',
          body: {
            name: form.name.trim(),
            city: form.city.trim(),
            address: form.address.trim(),
          },
        });
        populate(updated);
        setMessage({ type: 'success', text: 'Đã cập nhật hồ sơ thành viên.' });
      } else if (mode === 'register') {
        const result = await apiRequest<{ token: string; customer: Member }>(
          '/api/customer/auth/register',
          {
            method: 'POST',
            body: {
              name: form.name.trim(),
              phone: form.phone.trim(),
              password: form.password,
              city: form.city.trim(),
              address: form.address.trim(),
            },
          },
        );
        await saveMemberToken(result.token);
        populate(result.customer);
        setMessage({ type: 'success', text: 'Đăng ký thành công!' });
      } else {
        const result = await apiRequest<{ token: string; customer: Member }>(
          '/api/customer/auth/login',
          {
            method: 'POST',
            body: {
              phone: form.phone.trim(),
              password: form.password,
            },
          },
        );
        await saveMemberToken(result.token);
        populate(result.customer);
        setMessage({ type: 'success', text: 'Đăng nhập thành công!' });
      }
    } catch (error) {
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Không xử lý được yêu cầu.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest('/api/customer/auth/logout', { method: 'POST' });
    } catch {
      // Local logout works offline
    } finally {
      await clearMemberToken();
      setMember(null);
      setForm((prev) => ({ ...prev, password: '' }));
      setMessage({ type: 'success', text: 'Đã đăng xuất tài khoản.' });
      setBusy(false);
    }
  }

  if (loadingSession) {
    return (
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ActivityIndicator color={theme.primary} />
        <Text style={[styles.helperText, { color: theme.textSecondary, textAlign: 'center' }]}>
          Đang kiểm tra tài khoản…
        </Text>
      </View>
    );
  }

  const fields = (['name', 'phone', 'password', 'city', 'address'] as const).filter((key) =>
    member ? key !== 'password' : mode === 'register' || key === 'phone' || key === 'password',
  );

  const labels: Record<(typeof fields)[number], string> = {
    name: 'Họ và tên',
    phone: 'Số điện thoại',
    password: 'Mật khẩu',
    city: 'Tỉnh / Thành phố',
    address: 'Địa chỉ (không bắt buộc)',
  };

  const placeholders: Record<(typeof fields)[number], string> = {
    name: 'Ví dụ: Nguyễn Minh Anh',
    phone: '09xx xxx xxx',
    password: 'Tối thiểu 6 ký tự',
    city: 'TP.HCM',
    address: 'Số nhà, tên đường...',
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {member ? (
        <View style={[styles.memberBanner, { backgroundColor: theme.primary }]}>
          <Text style={styles.memberBadge}>THÀNH VIÊN BBQHOUSE</Text>
          <Text style={styles.memberName}>{member.name}</Text>
          <Text style={styles.memberPhone}>{member.phone}</Text>
        </View>
      ) : (
        <View style={styles.tabGroup}>
          <Pressable
            onPress={() => {
              setMode('login');
              setMessage(null);
            }}
            style={[
              styles.tabButton,
              mode === 'login' && { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                { color: mode === 'login' ? theme.primary : theme.textSecondary },
              ]}
            >
              Đăng nhập
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setMode('register');
              setMessage(null);
            }}
            style={[
              styles.tabButton,
              mode === 'register' && { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                { color: mode === 'register' ? theme.primary : theme.textSecondary },
              ]}
            >
              Đăng ký mới
            </Text>
          </Pressable>
        </View>
      )}

      {fields.map((key) => (
        <View key={key} style={styles.fieldGroup}>
          <Text style={[styles.label, { color: theme.text }]}>{labels[key]}</Text>
          <View style={styles.inputRow}>
            <TextInput
              accessibilityLabel={labels[key]}
              value={form[key]}
              placeholder={placeholders[key]}
              placeholderTextColor={theme.textSecondary}
              onChangeText={(value) => setForm((prev) => ({ ...prev, [key]: value }))}
              secureTextEntry={key === 'password' && !showPassword}
              keyboardType={key === 'phone' ? 'phone-pad' : 'default'}
              editable={!busy && !(member && key === 'phone')}
              autoCapitalize={key === 'password' ? 'none' : 'sentences'}
              maxLength={key === 'password' ? 128 : 300}
              style={[
                styles.input,
                {
                  color: theme.text,
                  borderColor: theme.border,
                  backgroundColor: member && key === 'phone' ? theme.backgroundElement : theme.background,
                },
              ]}
            />
            {key === 'password' && (
              <Pressable
                onPress={() => setShowPassword((prev) => !prev)}
                style={styles.togglePasswordBtn}
              >
                <Text style={[styles.togglePasswordText, { color: theme.primary }]}>
                  {showPassword ? 'Ẩn' : 'Hiện'}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      ))}

      {(member || mode === 'register') && (
        <View style={styles.cityChips}>
          {CITIES.map((value) => {
            const active = form.city === value;
            return (
              <Pressable
                key={value}
                onPress={() => setForm((prev) => ({ ...prev, city: value }))}
                style={[
                  styles.cityChip,
                  {
                    borderColor: active ? theme.primary : theme.border,
                    backgroundColor: active ? `${theme.primary}15` : theme.background,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.cityChipText,
                    { color: active ? theme.primary : theme.textSecondary },
                  ]}
                >
                  {value}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {message && (
        <View
          style={[
            styles.alertBox,
            {
              backgroundColor: message.type === 'error' ? '#FEF2F2' : '#ECFDF5',
              borderColor: message.type === 'error' ? '#FECACA' : '#A7F3D0',
            },
          ]}
        >
          <Text
            accessibilityLiveRegion="polite"
            style={{
              color: message.type === 'error' ? '#B91C1C' : '#047857',
              fontSize: 13,
              fontWeight: '600',
            }}
          >
            {message.text}
          </Text>
        </View>
      )}

      <Pressable
        disabled={busy}
        onPress={() => void submit()}
        style={[styles.primaryButton, { backgroundColor: theme.primary, opacity: busy ? 0.65 : 1 }]}
      >
        <Text style={styles.primaryButtonText}>
          {busy
            ? 'Đang xử lý…'
            : member
              ? 'Lưu thay đổi hồ sơ'
              : mode === 'register'
                ? 'Tạo tài khoản thành viên'
                : 'Đăng nhập'}
        </Text>
      </Pressable>

      {member && (
        <Pressable
          disabled={busy}
          onPress={() => void logout()}
          style={[styles.secondaryButton, { borderColor: theme.border }]}
        >
          <Text style={[styles.secondaryButtonText, { color: theme.text }]}>Đăng xuất</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 18,
    gap: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  memberBanner: {
    borderRadius: 14,
    padding: 16,
    gap: 4,
  },
  memberBadge: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  memberName: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },
  memberPhone: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 14,
  },
  tabGroup: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.06)',
    borderRadius: 12,
    padding: 4,
    gap: 6,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  inputRow: {
    position: 'relative',
    justifyContent: 'center',
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  togglePasswordBtn: {
    position: 'absolute',
    right: 12,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  togglePasswordText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cityChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  cityChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  cityChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  alertBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  primaryButton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  helperText: {
    fontSize: 13,
  },
});
