/**
 * FILE: member-storage.ts
 * VAI TRÒ: Lưu trữ an toàn token đăng nhập thành viên đa nền tảng (dùng Expo SecureStore trên iOS/Android và localStorage trên Web).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng xác thực thành viên; được gọi bởi services/api-client.ts, components/member-account.tsx và app/checkout.tsx.
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
const key = 'customer-token';
// Đọc token thành viên đang lưu trên thiết bị
export const getMemberToken = () => Platform.OS === 'web' ? Promise.resolve(localStorage.getItem(key)) : SecureStore.getItemAsync(key);
// Lưu token thành viên sau khi đăng nhập hoặc đăng ký thành công
export const saveMemberToken = (token: string) => Platform.OS === 'web' ? Promise.resolve(localStorage.setItem(key, token)) : SecureStore.setItemAsync(key, token);
// Xóa token thành viên khi đăng xuất hoặc khi token hết hạn (401)
export const clearMemberToken = () => Platform.OS === 'web' ? Promise.resolve(localStorage.removeItem(key)) : SecureStore.deleteItemAsync(key);
