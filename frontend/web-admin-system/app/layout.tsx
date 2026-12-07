import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import './shadcn.css';
import './admin.css';
import { ConfirmHost } from './confirm-dialog';
export const metadata: Metadata = {
  title: 'bbqHouse · Quản trị hệ thống',
  description: 'Quản lý tài khoản, vai trò và người sử dụng',
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="vi" className={`${GeistSans.variable} ${GeistMono.variable}`}><body>{children}<ConfirmHost /></body></html>;
}
