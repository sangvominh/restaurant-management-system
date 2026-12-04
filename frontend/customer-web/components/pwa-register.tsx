"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/context/session-context";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "rms_pwa_install_dismissed_v1";

export function PwaRegister() {
  const { session } = useSession();
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("/sw.js?production").catch(() => {});
      } else {
        // A previous worker can serve stale development chunks and break hydration.
        void navigator.serviceWorker.getRegistration("/").then(async (registration) => {
          const worker = registration?.active ?? registration?.waiting ?? registration?.installing;
          if (worker && new URL(worker.scriptURL).pathname === "/sw.js") {
            await registration?.unregister();
          }
        }).catch(() => {});
      }
    }

    const initTimer = window.setTimeout(() => {
      try {
        const wasDismissed = window.localStorage.getItem(DISMISS_KEY) === "1";
        setDismissed(wasDismissed);
      } catch {
        setDismissed(false);
      }
    }, 0);

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    setShowIosGuide(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  };

  const handleInstallAndroid = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    handleDismiss();
  };

  // Không hiện banner nếu đã cài PWA hoặc đang dùng desktop
  if (
    dismissed ||
    session.device.isStandalonePwa ||
    !session.device.isMobile
  ) {
    return null;
  }

  const isIosSafari =
    (session.device.os === "iOS" || session.device.os === "iPadOS") &&
    session.device.browser === "Safari";

  if (!deferredPrompt && !isIosSafari) {
    return null;
  }

  return (
    <>
      {showIosGuide ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-3"
          onClick={() => setShowIosGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Hướng dẫn thêm vào màn hình chính iPhone"
        >
          <div
            className="surface-sheet w-full max-w-md rounded-[28px] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-black/15" />
            <h3 className="text-[17px] font-semibold tracking-tight text-foreground">
              Thêm bbqhouse vào Màn hình chính
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
              Trải nghiệm toàn màn hình mượt mà như ứng dụng gốc trên iOS:
            </p>
            <ol className="mt-3.5 space-y-2.5 text-[13px] text-foreground">
              <li className="flex items-start gap-2.5">
                <span className="flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full bg-brand/12 text-xs font-bold text-brand">
                  1
                </span>
                <span>
                  Chạm biểu tượng <strong>Chia sẻ (Share)</strong> ở thanh dưới
                  cùng của Safari.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full bg-brand/12 text-xs font-bold text-brand">
                  2
                </span>
                <span>
                  Cuộn xuống và chọn{" "}
                  <strong>Thêm vào MH chính (Add to Home Screen)</strong>.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={handleDismiss}
              className="mt-4 flex h-11 w-full items-center justify-center rounded-2xl bg-foreground text-[14px] font-semibold text-white active:scale-[0.98]"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      ) : null}

      <div className="mx-auto w-full max-w-[1440px] px-3.5 pt-2 sm:px-6 lg:hidden">
        <div className="surface-card flex items-center justify-between gap-2.5 rounded-2xl px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-brand text-white shadow-sm">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
              </svg>
            </span>
            <p className="truncate font-medium text-foreground">
              Cài ứng dụng đặt món nhanh
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {deferredPrompt ? (
              <button
                type="button"
                onClick={handleInstallAndroid}
                className="rounded-full bg-brand px-3 py-1 text-[11.5px] font-semibold text-white active:scale-95"
              >
                Cài đặt
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowIosGuide(true)}
                className="rounded-full bg-foreground px-3 py-1 text-[11.5px] font-semibold text-white active:scale-95"
              >
                Hướng dẫn
              </button>
            )}
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Ẩn gợi ý cài đặt ứng dụng"
              className="flex h-6 w-6 items-center justify-center rounded-full text-muted hover:bg-black/5"
            >
              ×
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
