/**
 * Đồng bộ chế độ hiển thị nền sáng ấm (`light`) với `customer-web` (`color-scheme: light`)
 * để tránh nhảy sang nền tối khi trình duyệt bật Dark Mode và đảm bảo SSR hydration đồng nhất.
 */
export function useColorScheme(): 'light' | 'dark' {
  return 'light';
}
