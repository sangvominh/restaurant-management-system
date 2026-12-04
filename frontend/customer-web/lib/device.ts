import type { DeviceEnvironmentInfo, DevicePlatform } from "./types";

export const DEFAULT_DEVICE_ENV: DeviceEnvironmentInfo = {
  os: "Unknown",
  osVersion: "",
  browser: "Web",
  isMobile: true,
  isStandalonePwa: false,
  isInAppCameraBrowser: false,
  screenLabel: "",
};

/**
 * Tự động nhận diện hệ điều hành (iOS / iPadOS / Android / Desktop), trình duyệt và chế độ PWA
 * ngay khi khách dùng camera điện thoại quét mã QR vào trang đặt món.
 */
export function detectDeviceEnvironment(): DeviceEnvironmentInfo {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return DEFAULT_DEVICE_ENV;
  }

  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  let os: DevicePlatform = "Unknown";
  let osVersion = "";

  // iPadOS 13+ báo cáo là MacIntel nhưng có cảm ứng đa điểm
  const isIpadOs =
    /iPad/i.test(ua) || (platform === "MacIntel" && maxTouchPoints > 1);
  const isIphoneOrIpod = /iPhone|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);

  if (isIpadOs) {
    os = "iPadOS";
    const match = ua.match(/OS (\d+)[_.](\d+)/i);
    if (match) osVersion = `${match[1]}.${match[2]}`;
  } else if (isIphoneOrIpod) {
    os = "iOS";
    const match = ua.match(/OS (\d+)[_.](\d+)/i);
    if (match) osVersion = `${match[1]}.${match[2]}`;
  } else if (isAndroid) {
    os = "Android";
    const match = ua.match(/Android (\d+(?:\.\d+)?)/i);
    if (match) osVersion = match[1];
  } else if (/Mac OS X/i.test(ua)) {
    os = "macOS";
    const match = ua.match(/Mac OS X (\d+)[_.](\d+)/i);
    if (match) osVersion = `${match[1]}.${match[2]}`;
  } else if (/Windows/i.test(ua)) {
    os = "Windows";
    if (/Windows NT 10\.0/i.test(ua)) osVersion = "10/11";
  } else if (/Linux/i.test(ua)) {
    os = "Linux";
  }

  let browser = "Trình duyệt";
  let isInAppCameraBrowser = false;

  if (/Zalo/i.test(ua)) {
    browser = "Zalo";
    isInAppCameraBrowser = true;
  } else if (/FBAN|FBAV|Messenger/i.test(ua)) {
    browser = "Facebook / Messenger";
    isInAppCameraBrowser = true;
  } else if (/Line\//i.test(ua)) {
    browser = "LINE";
    isInAppCameraBrowser = true;
  } else if (/CriOS|Chrome/i.test(ua) && !/Edg|OPR/i.test(ua)) {
    browser = "Chrome";
  } else if (/Safari/i.test(ua) && !/Chrome|CriOS|FxiOS/i.test(ua)) {
    browser = "Safari";
  } else if (/Edg/i.test(ua)) {
    browser = "Edge";
  } else if (/Firefox|FxiOS/i.test(ua)) {
    browser = "Firefox";
  }

  const standaloneMedia =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone =
    "standalone" in navigator &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const isStandalonePwa = standaloneMedia || iosStandalone;

  const isMobile =
    os === "iOS" ||
    os === "Android" ||
    os === "iPadOS" ||
    window.innerWidth < 768;

  const screenLabel = `${window.innerWidth}×${window.innerHeight}`;

  return {
    os,
    osVersion,
    browser,
    isMobile,
    isStandalonePwa,
    isInAppCameraBrowser,
    screenLabel,
  };
}

/**
 * Rung phản hồi nhẹ (Haptic Feedback) cho các thao tác thêm món/gửi đơn trên Android.
 */
export function triggerHaptic(pattern: number | number[] = 12): void {
  if (typeof navigator === "undefined") return;
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // Bỏ qua nếu thiết bị hoặc trình duyệt không hỗ trợ rung
  }
}

/**
 * Định dạng thời điểm vào bàn gọn đẹp theo giờ Việt Nam (ví dụ: 18:52).
 */
export function formatEntryClock(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return "";
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Định dạng ngày giờ đầy đủ theo chuẩn Việt Nam (ví dụ: 18:52 · 03/12).
 */
export function formatOrderTimestamp(
  isoTimestamp: string | null | undefined,
): string {
  if (!isoTimestamp) return "";
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const day = date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
  });
  return `${time} · ${day}`;
}

/**
 * Nhãn ngắn gọn cho Hệ điều hành (ví dụ: "iOS 18.2", "Android 15").
 */
export function formatDeviceBadge(device: DeviceEnvironmentInfo): string {
  if (device.os === "Unknown") return device.browser || "Thiết bị di động";
  return device.osVersion ? `${device.os} ${device.osVersion}` : device.os;
}
