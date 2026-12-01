import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Native credentials stay in the device keychain; web credentials last for this tab.
export async function readStorage(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(key);
  return SecureStore.getItemAsync(key);
}
export async function writeStorage(key: string, value: string | null) {
  if (Platform.OS === 'web') {
    if (typeof sessionStorage !== 'undefined') {
      if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value);
    }
  } else if (value === null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}
