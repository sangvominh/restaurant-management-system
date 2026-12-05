"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ChevronDown, Flame, Search, X } from "./reference-icons";
import { ProductImage } from "@/components/product-image";
import { TableSelectorModal } from "@/components/table-selector-modal";
import { ApiErrorState } from "@/components/ui-states";
import { useCart } from "@/context/cart-context";
import { fetchCategories, fetchProducts } from "@/lib/api";
import { cleanCategoryName, formatTableDisplayLabel, formatVnd, matchesVietnameseSearch } from "@/lib/format";
import type { CategoryItem, ProductItem } from "@/lib/types";

function MenuScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [tableOpen, setTableOpen] = useState(false);
  const [result, setResult] = useState<{ categories: CategoryItem[]; products: ProductItem[] }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { tableCode, tableName, syncWithProducts } = useCart();
  const search = query ?? params.get("q") ?? "";
  const selected = params.get("categoryId") ?? (params.get("categoryName") ? result?.categories.find(item => item.name === params.get("categoryName"))?.id : undefined) ?? category ?? "";
  const featured = !selected && !search.trim();
  const categories = result?.categories ?? [];
  const products = result?.products.filter(product =>
    (!selected || product.category.id === selected) &&
    [product.name, product.category.name, product.code, product.description].some(value => matchesVietnameseSearch(value, search))
  ) ?? [];
  const heading = search.trim() ? "Kết quả tìm kiếm" : cleanCategoryName(categories.find(item => item.id === selected)?.name) || "Món nổi bật";

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchCategories(controller.signal), fetchProducts(undefined, controller.signal)])
      .then(([categories, products]) => {
        if (controller.signal.aborted) return;
        setResult({ categories, products });
        syncWithProducts(products);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Không thể tải thực đơn.");
      });
    return () => controller.abort();
  }, [attempt, syncWithProducts]);

  function selectCategory(id: string) {
    setCategory(id);
    setQuery("");
    router.replace(id ? `/?categoryId=${encodeURIComponent(id)}` : '/');
  }

  return <><header className="app-header"><div className="header-row"><button className="mode-pill" onClick={() => setTableOpen(true)}>{tableCode ? formatTableDisplayLabel(tableName, tableCode) : 'Mang đi'} <ChevronDown size={15} /></button><div className="search-box"><Search size={19} /><input value={search} onChange={(event) => { setQuery(event.target.value); setCategory(''); router.replace('/') }} placeholder="Tìm nhanh món ăn, đồ uống..." aria-label="Tìm nhanh món ăn, đồ uống" />{search && <button aria-label="Xóa tìm kiếm" onClick={() => setQuery('')}><X size={16} /></button>}</div></div></header>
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

export default function MenuPage() {
  return <Suspense fallback={<p className="no-results px-4" role="status">Đang tải thực đơn…</p>}><MenuScreen /></Suspense>;
}
