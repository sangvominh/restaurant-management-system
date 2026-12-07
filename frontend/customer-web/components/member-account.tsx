"use client";
/**
 * FILE: member-account.tsx
 * VAI TRÒ: Giao diện đăng nhập, đăng ký, quản lý hồ sơ và đăng xuất tài khoản thành viên trên customer-web.
 * LUỒNG NGHIỆP VỤ: Gọi /api/customer/auth/* và /api/customer/profile qua requestPublicApi (lib/api.ts), lưu token vào localStorage và phát sự kiện đồng bộ toàn app.
 */
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { requestPublicApi } from "@/lib/api";

export interface MemberProfile {
  name: string;
  phone: string;
  city: string;
  address: string;
}

const CITIES = ["TP.HCM", "Hà Nội", "Đà Nẵng", "Hải Phòng", "Cần Thơ", "Huế"];

function emitAuthChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("customer-auth-changed"));
  }
}

export function MemberAccount() {
  const [member, setMember] = useState<MemberProfile | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [city, setCity] = useState("TP.HCM");
  const [address, setAddress] = useState("");
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  function populate(value: MemberProfile) {
    setMember(value);
    setName(value.name);
    setPhone(value.phone);
    setCity(value.city || "TP.HCM");
    setAddress(value.address || "");
  }

  useEffect(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("customer-token") : null;
    if (!token) {
      setLoadingSession(false);
      return;
    }
    void requestPublicApi<MemberProfile>("/api/customer/auth/me")
      .then((profile) => {
        populate(profile);
      })
      .catch(() => {
        localStorage.removeItem("customer-token");
        emitAuthChanged();
      })
      .finally(() => setLoadingSession(false));
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);

    try {
      if (member) {
        const updated = await requestPublicApi<MemberProfile>("/api/customer/profile", {
          method: "PUT",
          body: { name: name.trim(), city: city.trim(), address: address.trim() },
        });
        populate(updated);
        setMessage({ type: "success", text: "Đã cập nhật thông tin hồ sơ thành viên." });
        emitAuthChanged();
      } else if (mode === "register") {
        const result = await requestPublicApi<{ token: string; customer: MemberProfile }>(
          "/api/customer/auth/register",
          {
            method: "POST",
            body: {
              name: name.trim(),
              phone: phone.trim(),
              password,
              city: city.trim(),
              address: address.trim(),
            },
          },
        );
        localStorage.setItem("customer-token", result.token);
        populate(result.customer);
        setPassword("");
        setMessage({ type: "success", text: "Đăng ký thành công! Chào mừng bạn đến với bbqHouse." });
        emitAuthChanged();
      } else {
        const result = await requestPublicApi<{ token: string; customer: MemberProfile }>(
          "/api/customer/auth/login",
          {
            method: "POST",
            body: { phone: phone.trim(), password },
          },
        );
        localStorage.setItem("customer-token", result.token);
        populate(result.customer);
        setPassword("");
        setMessage({ type: "success", text: "Đăng nhập thành công." });
        emitAuthChanged();
      }
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Không xử lý được yêu cầu. Vui lòng thử lại.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    try {
      await requestPublicApi("/api/customer/auth/logout", { method: "POST" });
    } catch {
      // Local logout works offline
    } finally {
      localStorage.removeItem("customer-token");
      setMember(null);
      setPassword("");
      setMessage({ type: "success", text: "Bạn đã đăng xuất." });
      setBusy(false);
      emitAuthChanged();
    }
  }

  if (loadingSession) {
    return (
      <section id="member-profile" className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
        <p className="text-center text-sm text-neutral-500" role="status">
          Đang kiểm tra phiên đăng nhập…
        </p>
      </section>
    );
  }

  const initials = (member?.name || "KH")
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <section
      id="member-profile"
      className="overflow-hidden rounded-2xl border border-black/10 bg-white shadow-sm"
    >
      {member ? (
        <div className="bg-gradient-to-r from-[#d93025] to-[#b71c1c] p-5 text-white">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/20 text-base font-bold backdrop-blur-sm">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-wider text-white/80">
                Thành viên bbqHouse
              </p>
              <h2 className="truncate text-lg font-bold">{member.name}</h2>
              <p className="text-sm text-white/90">{member.phone}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/orders"
              className="inline-flex items-center rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#b71c1c] transition hover:bg-white/90"
            >
              Xem đơn hàng của tôi
            </Link>
            <Link
              href="/"
              className="inline-flex items-center rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/25"
            >
              Đặt món ngay
            </Link>
          </div>
        </div>
      ) : (
        <div className="border-b border-black/8 bg-neutral-50 p-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-200/70 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setMessage(null);
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === "login"
                  ? "bg-white text-[#d93025] shadow-sm"
                  : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setMessage(null);
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === "register"
                  ? "bg-white text-[#d93025] shadow-sm"
                  : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              Đăng ký mới
            </button>
          </div>
          <p className="mt-3 text-center text-xs text-neutral-500">
            {mode === "login"
              ? "Đăng nhập bằng số điện thoại để lưu lịch sử đơn và nhận ưu đãi thành viên."
              : "Tạo tài khoản nhanh trong 30 giây để tích điểm và tự động điền thông tin đặt món."}
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid gap-3.5 p-5">
        {(mode === "register" || member) && (
          <label className="grid gap-1.5 text-sm font-medium text-neutral-700">
            <span>Họ và tên</span>
            <input
              className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-[#d93025] focus:ring-2 focus:ring-[#d93025]/15"
              required
              maxLength={100}
              placeholder="Ví dụ: Nguyễn Minh Anh"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}

        <label className="grid gap-1.5 text-sm font-medium text-neutral-700">
          <span>Số điện thoại</span>
          <input
            className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-[#d93025] focus:ring-2 focus:ring-[#d93025]/15 disabled:bg-neutral-100 disabled:text-neutral-500"
            type="tel"
            required
            disabled={Boolean(member)}
            placeholder="09xx xxx xxx"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>

        {!member && (
          <label className="grid gap-1.5 text-sm font-medium text-neutral-700">
            <span>Mật khẩu</span>
            <div className="relative">
              <input
                className="w-full rounded-xl border border-neutral-300 bg-white py-2.5 pl-3.5 pr-16 text-sm text-neutral-900 outline-none transition focus:border-[#d93025] focus:ring-2 focus:ring-[#d93025]/15"
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                maxLength={128}
                placeholder="Tối thiểu 6 ký tự"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-semibold text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
              >
                {showPassword ? "Ẩn" : "Hiện"}
              </button>
            </div>
          </label>
        )}

        {(mode === "register" || member) && (
          <>
            <label className="grid gap-1.5 text-sm font-medium text-neutral-700">
              <span>Tỉnh / Thành phố</span>
              <input
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-[#d93025] focus:ring-2 focus:ring-[#d93025]/15"
                list="member-cities"
                required
                maxLength={100}
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
              <datalist id="member-cities">
                {CITIES.map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </label>

            <label className="grid gap-1.5 text-sm font-medium text-neutral-700">
              <span>Địa chỉ (không bắt buộc)</span>
              <input
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-[#d93025] focus:ring-2 focus:ring-[#d93025]/15"
                maxLength={300}
                placeholder="Số nhà, tên đường, phường/xã..."
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
          </>
        )}

        {message && (
          <div
            role="status"
            className={`rounded-xl px-3.5 py-2.5 text-sm font-medium ${
              message.type === "error"
                ? "border border-red-200 bg-red-50 text-red-700"
                : "border border-emerald-200 bg-emerald-50 text-emerald-700"
            }`}
          >
            {message.text}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-1 w-full rounded-xl bg-[#d93025] py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#b71c1c] disabled:opacity-60"
        >
          {busy
            ? "Đang xử lý…"
            : member
              ? "Lưu thay đổi hồ sơ"
              : mode === "register"
                ? "Tạo tài khoản thành viên"
                : "Đăng nhập"}
        </button>

        {member && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLogout()}
            className="w-full rounded-xl border border-neutral-200 bg-neutral-50 py-2.5 text-sm font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:opacity-60"
          >
            Đăng xuất
          </button>
        )}
      </form>
    </section>
  );
}
