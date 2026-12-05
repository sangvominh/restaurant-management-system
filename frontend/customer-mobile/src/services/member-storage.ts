import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
const key = 'customer-token';
export const getMemberToken = () => Platform.OS === 'web' ? Promise.resolve(localStorage.getItem(key)) : SecureStore.getItemAsync(key);
export const saveMemberToken = (token: string) => Platform.OS === 'web' ? Promise.resolve(localStorage.setItem(key, token)) : SecureStore.setItemAsync(key, token);
export const clearMemberToken = () => Platform.OS === 'web' ? Promise.resolve(localStorage.removeItem(key)) : SecureStore.deleteItemAsync(key);
