"use client";

/**
 * FILE: reference-menu.tsx
 * VAI TRÒ: Màn hình thực đơn chính của khách hàng trên web (hiển thị danh mục, tìm kiếm tiếng Việt không dấu, danh sách món và chọn bàn).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng xem thực đơn & chọn món; gọi fetchCategories, fetchProducts (lib/api.ts), đồng bộ tồn kho vào CartContext và mở ProductDetailDrawer hoặc TableSelectorModal.
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ChevronDown, Flame, Search, UserRound, X } from "./reference-icons";
import { ProductImage } from "@/components/product-image";
import { TableSelectorModal } from "@/components/table-selector-modal";
import { ApiErrorState } from "@/components/ui-states";
import { useCart } from "@/context/cart-context";
import { useSession } from "@/context/session-context";
import { fetchCategories, fetchProducts } from "@/lib/api";
import { cleanCategoryName, formatTableDisplayLabel, formatVnd, matchesVietnameseSearch } from "@/lib/format";
import type { CategoryItem, ProductItem } from "@/lib/types";

/**
 * Component nội dung thực đơn: tải danh mục + món ăn, lọc theo danh mục hoặc từ khóa tìm kiếm và hiển thị danh sách món.
 */
function MenuScreen() {
  // Đọc tham số query trên URL (?q=, ?categoryId=, ?categoryName=) và công cụ điều hướng Next.js
  const params = useSearchParams();
  const router = useRouter();
  // State lưu danh mục đang chọn, từ khóa tìm kiếm, đóng/mở modal chọn bàn, dữ liệu thực đơn, lỗi và số lần thử tải lại
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [tableOpen, setTableOpen] = useState(false);
  const [result, setResult] = useState<{ categories: CategoryItem[]; products: ProductItem[] }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  // Gọi useCart (context/cart-context.tsx) lấy mã/tên bàn hiện tại và hàm syncWithProducts để đồng bộ tồn kho giỏ hàng
  const { tableCode, tableName, tableArea, syncWithProducts } = useCart();
  const { session, isResolvingQrTable } = useSession();
  const [hasMemberToken, setHasMemberToken] = useState(false);

  useEffect(() => {
    const syncAuth = () => setHasMemberToken(Boolean(localStorage.getItem("customer-token")));
    syncAuth();
    window.addEventListener("customer-auth-changed", syncAuth);
    window.addEventListener("storage", syncAuth);
    return () => {
      window.removeEventListener("customer-auth-changed", syncAuth);
      window.removeEventListener("storage", syncAuth);
    };
  }, []);
  // Ưu tiên từ khóa khách đang gõ trong ô tìm kiếm, nếu chưa gõ thì lấy từ query URL (?q=)
  const search = query ?? params.get("q") ?? "";
  // Xác định ID danh mục đang chọn từ URL (?categoryId / ?categoryName) hoặc từ state người dùng bấm
  const selected = params.get("categoryId") ?? (params.get("categoryName") ? result?.categories.find(item => item.name === params.get("categoryName"))?.id : undefined) ?? category ?? "";
  // Chế độ "Món nổi bật": hiển thị banner quảng bá khi không chọn danh mục nào và không nhập từ khóa
  const featured = !selected && !search.trim();
  const categories = result?.categories ?? [];
  // [REUSE-LIST-SEARCH]: Lọc danh sách món ăn trên RAM theo danh mục đang chọn và từ khóa bằng matchesVietnameseSearch (lib/format.ts - hỗ trợ tiếng Việt không dấu)
  const products = result?.products.filter(product =>
    (!selected || product.category.id === selected) &&
    [product.name, product.category.name, product.code, product.description].some(value => matchesVietnameseSearch(value, search))
  ) ?? [];
  // Tính tiêu đề khu vực món ăn bằng cleanCategoryName (lib/format.ts)
  const heading = search.trim() ? "Kết quả tìm kiếm" : cleanCategoryName(categories.find(item => item.id === selected)?.name) || "Món nổi bật";

  // Bước 1: Gọi song song API lấy danh mục và danh sách món ăn, đồng thời cập nhật tồn kho vào giỏ hàng
  useEffect(() => {
    const controller = new AbortController();
    // [REALTIME-SYNC]: Gọi fetchCategories và fetchProducts (lib/api.ts) lấy toàn bộ danh mục và món ăn mới nhất từ server
    Promise.all([fetchCategories(controller.signal), fetchProducts(undefined, controller.signal)])
      .then(([categories, products]) => {
        // Nếu người dùng đã rời trang thì bỏ qua
        if (controller.signal.aborted) return;
        // Lưu kết quả vào state để hiển thị thực đơn và gọi syncWithProducts (context/cart-context.tsx) cập nhật tồn kho cho giỏ
        setResult({ categories, products });
        syncWithProducts(products);
      })
      .catch((error: unknown) => {
        // Nếu tải lỗi (không phải do abort) thì lưu thông báo lỗi để hiện nút Thử lại
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Không thể tải thực đơn.");
      });
    return () => controller.abort();
  }, [attempt, syncWithProducts]);

  /**
   * Chuyển danh mục thực đơn được chọn, xóa từ khóa tìm kiếm hiện tại và cập nhật query URL.
   */
  function selectCategory(id: string) {
    // Cập nhật danh mục đang chọn, xóa ô tìm kiếm và đồng bộ tham số ?categoryId lên thanh địa chỉ
    setCategory(id);
    setQuery("");
    router.replace(id ? `/?categoryId=${encodeURIComponent(id)}` : '/');
  }

  return <><header className="app-header"><div className="header-row"><button className="mode-pill" onClick={() => setTableOpen(true)}>{isResolvingQrTable ? 'Đang nhận bàn…' : tableCode ? formatTableDisplayLabel(tableName, tableCode, tableArea) : 'Mang đi'} <ChevronDown size={15} /></button><div className="search-box"><Search size={19} /><input value={search} onChange={(event) => { setQuery(event.target.value); setCategory(''); router.replace('/') }} placeholder="Tìm nhanh món ăn, đồ uống..." aria-label="Tìm nhanh món ăn, đồ uống" />{search && <button aria-label="Xóa tìm kiếm" onClick={() => setQuery('')}><X size={16} /></button>}</div><Link href="/account" className="mode-pill shrink-0" aria-label="Tài khoản thành viên"><UserRound size={15} /><span className="hidden sm:inline">{hasMemberToken ? 'Thành viên' : 'Đăng nhập'}</span></Link></div>
    {tableCode && (
      <div className="mx-3 mb-1.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
        <span>
          <strong>{session.entrySource === "qr" ? "Đã quét QR tại bàn:" : "Đang gọi món tại:"}</strong>{" "}
          {formatTableDisplayLabel(tableName, tableCode, tableArea)}
        </span>
        <button type="button" onClick={() => setTableOpen(true)} className="font-semibold text-emerald-700 underline">
          Đổi bàn
        </button>
      </div>
    )}
  </header>
    <div className="menu-layout"><aside className="categories" aria-label="Danh mục thực đơn">{[{id: '', name: 'Món nổi bật'}, ...categories].map((item, index) => <button key={item.id} className={selected === item.id ? 'category active' : 'category'} aria-pressed={selected === item.id} onClick={() => selectCategory(item.id)}>{index === 0 && <span className="category-icon"><Flame size={19} fill="currentColor" /></span>}<span>{cleanCategoryName(item.name)}</span></button>)}</aside>
      <section className="menu-content"><div className="menu-heading"><h1>{search ? 'Kết quả tìm kiếm' : heading}</h1><span className="menu-count">{products.length} món</span></div>
      {featured && <div className="feature-banner"><div className="banner-copy"><span>NGON TỪ BẾP LỬA</span><strong>Ăn ngon<br />vui hết nấc!</strong><p>Đậm vị nướng, đậm niềm vui.</p></div></div>}
      <div className="list-heading"><h2>{featured ? 'Món ngon nhà mình' : 'Chọn món bạn thích'}</h2><span>Được yêu thích</span></div>
      <div className="dish-list">
        {error ? <ApiErrorState message={error} onRetry={() => { setError(""); setAttempt(value => value + 1); }} />
          : !result ? <p className="no-results" role="status">Đang tải thực đơn…</p>
          : products.map(dish => {
            const href = `/menu/${encodeURIComponent(dish.id)}`;
            return <article className="dish-row" key={dish.id}>
              <Link className="dish-image-button" href={href} scroll={false} aria-label={`Xem ${dish.name}`}>
                <ProductImage imageUrl={dish.imageUrl} categoryName={dish.category.name} alt={dish.name} dimmed={!dish.inStock} className="dish-thumb" />
              </Link>
              <Link className="dish-info" href={href} scroll={false}>
                <span className="dish-name">{dish.name}</span>
                {!dish.inStock && <span className="sold-out">Tạm hết</span>}
                <strong className="dish-price tabular-nums">{formatVnd(dish.sellingPrice)} / {dish.unit.symbol}</strong>
              </Link>
              {dish.inStock && <Link className="plus-button" aria-label={`Thêm ${dish.name}`} href={href} scroll={false}>+</Link>}
            </article>;
          })}
        {result && !products.length && <div className="no-results">Không tìm thấy món phù hợp.<br />Thử tìm kiếm món khác nhé!</div>}
      </div>
      <div className="menu-end">Nướng bằng lửa, phục vụ bằng cả trái tim <Flame size={14} /></div></section></div>{tableOpen && <TableSelectorModal open onClose={() => setTableOpen(false)} />}
  </>;
}

/**
 * Component trang Thực đơn chính (bọc Suspense để hỗ trợ useSearchParams).
 */
export default function MenuPage() {
  return <Suspense fallback={<p className="no-results px-4" role="status">Đang tải thực đơn…</p>}><MenuScreen /></Suspense>;
}
