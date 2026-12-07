'use client';
/**
 * FILE: order-menu.tsx
 * VAI TRÒ: Hiển thị lưới thực đơn chọn món bên trái màn hình POS kèm tìm kiếm tiếng Việt không dấu, lọc danh mục và lọc món còn bán.
 * LUỒNG NGHIỆP VỤ: Nằm trong `sale-editor.tsx`; nhận danh sách `products` và số lượng `selected` đang chọn, gọi `add(product)` khi nhân viên bấm món.
 */
import { useState } from 'react';
import { fmt, money, resolveAssetUrl, type Product } from './sales-api';
import { normalizeVi } from './lookup-picker-modal';

/**
 * Component thực đơn chọn món cho màn hình gọi món POS.
 */
export default function OrderMenu({
  products,
  selected,
  disabled,
  full,
  add,
}: {
  products: Product[];
  selected: Record<string, number>;
  disabled: boolean;
  full: boolean;
  add: (product: Product) => void;
}) {
  // search = từ khóa tìm món; category = tên nhóm món đang lọc (rỗng = tất cả); onlyReady = chỉ hiện món còn tồn > 0
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [onlyReady, setOnlyReady] = useState(true);

  // Bước 1: Lấy danh sách nhóm món duy nhất từ prop products và chuẩn hóa từ khóa bằng normalizeVi() từ lookup-picker-modal.tsx
  const categories = [...new Set(products.map((p) => p.category.name))].sort((a, b) =>
    a.localeCompare(b, 'vi'),
  );
  const query = normalizeVi(search.trim());
  // Bước 2: Lọc món theo tồn còn bán, danh mục (bỏ qua lọc danh mục khi người dùng đang gõ từ khóa tìm) và từ khóa không dấu
  // [REUSE-LIST-SEARCH]: Lọc mảng prop products đã tải trên RAM và ưu tiên sắp xếp món còn bán lên đầu
  const shown = products
    .filter(
      (p) =>
        (!onlyReady || Number(p.available) > 0) &&
        (query !== '' || !category || category === p.category.name) &&
        normalizeVi(`${p.name} ${p.code}`).includes(query),
    )
    .sort(
      (a, b) =>
        Number(Number(b.available) > 0) - Number(Number(a.available) > 0) ||
        a.name.localeCompare(b.name, 'vi'),
    );

  return (
    <section className="pos-menu" aria-label="Chọn món">
      <div className="pos-menu-toolbar">
        <input
          type="search"
          autoComplete="off"
          aria-label="Tìm món"
          placeholder="Tìm tên hoặc mã món trong mọi danh mục…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="order-stock-toggle">
          <input
            type="checkbox"
            checked={onlyReady}
            onChange={(e) => setOnlyReady(e.target.checked)}
          />
          Chỉ món còn bán
        </label>
      </div>

      <div className="pos-categories" aria-label="Nhóm món">
        <button
          type="button"
          className={!category ? 'is-active' : ''}
          aria-pressed={!category}
          onClick={() => setCategory('')}
        >
          Tất cả ({products.filter((p) => !onlyReady || Number(p.available) > 0).length})
        </button>
        {categories.map((c) => (
          <button
            type="button"
            key={c}
            className={category === c ? 'is-active' : ''}
            aria-pressed={category === c}
            onClick={() => setCategory(c)}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="pos-menu-grid">
        {/* Duyệt mảng shown đã lọc; tính lượng còn lại (remaining = available - choosing từ prop selected) và định dạng bằng fmt()/money() từ sales-api.ts */}
        {shown.map((p) => {
          const choosing = selected[p.id] || 0;
          const remaining = Math.max(0, Math.round((Number(p.available) - choosing) * 1000) / 1000);
          const unavailable = disabled || remaining <= 0 || (full && !choosing);
          const thumb = resolveAssetUrl(p.imageUrl);
          return (
            <button
              type="button"
              key={p.id}
              className={'pos-menu-item' + (choosing ? ' is-choosing' : '')}
              disabled={unavailable}
              onClick={() => add(p)}
              aria-label={'Thêm ' + p.name + ', còn ' + fmt(remaining) + ' ' + p.unit.symbol}
            >
              <div className="menu-item-thumb">
                {thumb ? (
                  <img src={thumb} alt={p.name} loading="lazy" />
                ) : (
                  <span className="menu-item-placeholder" aria-hidden="true">
                    {p.name.trim().slice(0, 1).toUpperCase()}
                  </span>
                )}
                {choosing > 0 && <span className="menu-chosen-count">×{fmt(choosing)}</span>}
              </div>
              <div className="menu-item-body">
                <div className="menu-item-top">
                  <span className="menu-item-category">{p.category.name}</span>
                  <strong>{p.name}</strong>
                </div>
                <div className="menu-item-bottom">
                  <span className="menu-item-price">
                    {money(p.sellingPrice)} <small>/{p.unit.symbol}</small>
                  </span>
                  <small className={remaining > 0 ? 'menu-ready' : 'menu-out'}>
                    {Number(p.available) <= 0
                      ? 'Hết hàng'
                      : remaining <= 0
                        ? 'Đã chọn hết'
                        : `Còn ${fmt(remaining)}`}
                  </small>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {!shown.length && (
        <div className="pos-empty">
          <p>
            {search || category
              ? 'Không tìm thấy món phù hợp.'
              : onlyReady
                ? 'Cửa hàng hiện chưa có món còn bán.'
                : 'Chưa có món trên thực đơn.'}
          </p>
          {(search || category || onlyReady) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategory('');
                setOnlyReady(false);
              }}
            >
              Xem toàn bộ thực đơn
            </button>
          )}
        </div>
      )}
    </section>
  );
}
