import type { ReactNode } from 'react';
import { ScrollView, Text, TextInput, Pressable, KeyboardAvoidingView, Platform, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/use-theme';

export function Page({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return <SafeAreaView style={{ flex: 1, backgroundColor: t.background }}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 100 }}>
        <Text accessibilityRole="header" style={{ color: t.text, fontSize: 26, fontWeight: '800' }}>{title}</Text>{children}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
export function Label({ children, error = false }: { children: ReactNode; error?: boolean }) {
  const t = useTheme();
  return <Text accessibilityRole={error ? 'alert' : undefined} style={{ color: error ? t.dangerText : t.text, fontSize: 16, lineHeight: 24 }}>{children}</Text>;
}
export function Action({ title, onPress, disabled = false }: { title: string; onPress: () => void; disabled?: boolean }) {
  const t = useTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ padding: 15, borderRadius: 16, backgroundColor: t.primary, opacity: disabled ? 0.5 : 1 }}>
    <Text style={{ color: '#fff', fontWeight: '700', textAlign: 'center', fontSize: 16 }}>{title}</Text>
  </Pressable>;
}
export function Field(props: TextInputProps) {
  const t = useTheme();
  return <TextInput {...props} accessibilityLabel={props.accessibilityLabel ?? props.placeholder} placeholderTextColor={t.textMuted}
    style={{ color: t.text, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 12, padding: 14, fontSize: 16 }} />;
}
