import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import { CustomerShell } from "@/components/customer-shell";

import { PwaRegister } from "@/components/pwa-register";
import { CartProvider } from "@/context/cart-context";
import { SessionProvider } from "@/context/session-context";
import './globals.css';
import './bbq-reference.css';

export const metadata: Metadata = {
  title: "bbqHouse — Đặt món nhanh tại bàn",
  description:
    "Quét mã QR đặt món tại bàn hoặc mang đi, tối ưu cho điện thoại iOS & Android PWA.",
  applicationName: "bbqHouse",
  appleWebApp: {
    capable: true,
    title: "bbqHouse",
    statusBarStyle: "default",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F5F5F7",
};

export default function RootLayout({ children, dish }: LayoutProps<"/"> & { dish: ReactNode }) {
  return (
    <html lang="vi" className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans text-foreground">
        <CartProvider>
          <Suspense fallback={null}>
            <SessionProvider>
              <PwaRegister />
              <CustomerShell dish={dish}>{children}</CustomerShell>
            </SessionProvider>
          </Suspense>
        </CartProvider>
      </body>
    </html>
  );
}
