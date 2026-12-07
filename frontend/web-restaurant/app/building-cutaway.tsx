'use client';
/**
 * FILE: building-cutaway.tsx
 * VAI TRÒ: Mô hình tòa nhà nhà hàng dạng lát cắt kiến trúc 3D (Isometric Diorama) với các điểm chạm
 *          tương tác trực tiếp theo từng tầng/khu vực và hiệu ứng bay zoom GPU 60fps vào đúng vị trí khu vực.
 */
import { useState } from 'react';
import { normalizeVi } from './lookup-picker-modal';
import type { Area } from './area-editor';
import type { DiningTable, Sale } from './sales-api';

type ZoneAnchor = { x: number; y: number; floorCode: string; floorLabel: string; order: number };

function getZoneAnchor(areaName: string, index: number): ZoneAnchor {
  const n = normalizeVi(areaName);
  if (n.includes('san thuong') || n.includes('rooftop')) {
    return { x: 47, y: 25, floorCode: 'ST', floorLabel: 'Sân thượng', order: 3 };
  }
  if (n.includes('phong nhom')) {
    return { x: 41, y: 47, floorCode: 'T2', floorLabel: 'Tầng 2 · VIP & Nhóm', order: 2 };
  }
  if (n.includes('tang 2') || n.includes('vip')) {
    return { x: 66, y: 48, floorCode: 'T2', floorLabel: 'Tầng 2 · VIP & Nhóm', order: 2 };
  }
  if (n.includes('hien ngoai')) {
    return { x: 27, y: 72, floorCode: 'T1', floorLabel: 'Tầng 1 · Sảnh & Bếp mở', order: 1 };
  }
  if (n.includes('quay bar') || n.includes('bep mo')) {
    return { x: 66, y: 67, floorCode: 'T1', floorLabel: 'Tầng 1 · Sảnh & Bếp mở', order: 1 };
  }
  if (n.includes('sanh chinh')) {
    return { x: 49, y: 76, floorCode: 'T1', floorLabel: 'Tầng 1 · Sảnh & Bếp mở', order: 1 };
  }
  // Fallback cho khu vực tùy biến do người dùng tạo thêm
  return {
    x: 32 + ((index * 17) % 38),
    y: 32 + ((index * 19) % 42),
    floorCode: 'T1',
    floorLabel: 'Tầng 1 · Sảnh & Bếp mở',
    order: 1,
  };
}

export default function BuildingCutaway({
  names,
  areas,
  tables,
  openSales,
  search,
  onEnterZone,
}: {
  names: string[];
  areas: Area[];
  tables: DiningTable[];
  openSales: Sale[];
  search: string;
  onEnterZone: (zoneName: string) => void;
}) {
  const [flyingTarget, setFlyingTarget] = useState<{ name: string; x: number; y: number } | null>(null);
  const [hoveredZone, setHoveredZone] = useState<string | null>(null);

  const q = normalizeVi(search.trim());

  const zoneItems = names.map((zoneName, idx) => {
    const anchor = getZoneAnchor(zoneName, idx);
    const info = areas.find((a) => a.name === zoneName);
    const zoneTables = tables.filter((t) => t.area === zoneName);
    const activeCount = zoneTables.filter((t) => t.status === 'ACTIVE').length;
    const busyCount = zoneTables.filter(
      (t) => t.status === 'ACTIVE' && openSales.some((s) => s.tableId === t.id),
    ).length;
    const hasMatch = !!q && zoneTables.some((t) => normalizeVi(t.name).includes(q));
    return {
      zoneName,
      shortName: zoneName.replace(/^BBQ\s*-\s*/i, ''),
      color: info?.color || '#42688b',
      activeCount,
      busyCount,
      hasMatch,
      anchor,
    };
  });

  // Gom cho thanh điều hướng nhanh bên phải (từ trên xuống: ST -> T2 -> T1)
  const floorGroups = Array.from(
    zoneItems.reduce((map, item) => {
      const grp = map.get(item.anchor.floorCode) ?? {
        code: item.anchor.floorCode,
        label: item.anchor.floorLabel,
        order: item.anchor.order,
        items: [] as typeof zoneItems,
      };
      grp.items.push(item);
      map.set(item.anchor.floorCode, grp);
      return map;
    }, new Map<string, { code: string; label: string; order: number; items: typeof zoneItems }>()).values(),
  ).sort((a, b) => b.order - a.order);

  function triggerFlyIn(item: (typeof zoneItems)[number]) {
    if (flyingTarget) return;
    setFlyingTarget({ name: item.zoneName, x: item.anchor.x, y: item.anchor.y });
    window.setTimeout(() => {
      onEnterZone(item.zoneName);
    }, 260);
  }

  return (
    <div className="cutaway-scene">
      {/* Mô hình tòa nhà lát cắt 3D Isometric */}
      <div className="cutaway-diorama-frame" aria-label="Mô hình tòa nhà nhà hàng 3 tầng">
        <div
          className={`cutaway-diorama-wrap ${flyingTarget ? 'is-flying' : ''}`}
          style={
            flyingTarget
              ? { transformOrigin: `${flyingTarget.x}% ${flyingTarget.y}%` }
              : undefined
          }
        >
          <img
            src="/bbq-building-cutaway.jpg"
            alt="Mô hình lát cắt 3D tòa nhà nhà hàng bbqHouse"
            className="cutaway-diorama-img"
            draggable={false}
          />

          {/* Các điểm chạm tương tác gắn đúng vị trí từng khu vực trên tòa nhà */}
          {zoneItems.map((item) => {
            const isHovered = hoveredZone === item.zoneName;
            return (
              <button
                key={item.zoneName}
                type="button"
                className={`diorama-pin ${item.busyCount > 0 ? 'is-busy' : ''} ${isHovered ? 'is-hovered' : ''} ${item.hasMatch ? 'has-match' : ''}`}
                style={
                  {
                    left: `${item.anchor.x}%`,
                    top: `${item.anchor.y}%`,
                    '--pin-color': item.color,
                  } as React.CSSProperties
                }
                onMouseEnter={() => setHoveredZone(item.zoneName)}
                onMouseLeave={() => setHoveredZone((prev) => (prev === item.zoneName ? null : prev))}
                onClick={() => triggerFlyIn(item)}
              >
                <span className="diorama-pin-dot" />
                <span className="diorama-pin-label">{item.shortName}</span>
                <span className="diorama-pin-count">
                  {item.busyCount}/{item.activeCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Thanh điều hướng nhanh theo tầng bên phải */}
      <aside className="cutaway-sidebar">
        <div className="cutaway-sidebar-head">
          <strong>Bản đồ tòa nhà</strong>
          <small>Bấm trực tiếp lên tòa nhà hoặc chọn khu vực để bay vào</small>
        </div>
        <div className="cutaway-sidebar-list">
          {floorGroups.map((group) => (
            <div key={group.code} className="cutaway-sidebar-group">
              <div className="cutaway-sidebar-floor">
                <span>{group.code}</span>
                {group.label}
              </div>
              {group.items.map((item) => (
                <button
                  key={item.zoneName}
                  type="button"
                  className={`cutaway-nav-item ${hoveredZone === item.zoneName ? 'is-hovered' : ''}`}
                  onMouseEnter={() => setHoveredZone(item.zoneName)}
                  onMouseLeave={() => setHoveredZone((prev) => (prev === item.zoneName ? null : prev))}
                  onClick={() => triggerFlyIn(item)}
                >
                  <span className="cutaway-nav-dot" style={{ background: item.color }} />
                  <span className="cutaway-nav-name">{item.shortName}</span>
                  <span className={`cutaway-nav-count ${item.busyCount > 0 ? 'busy' : ''}`}>
                    {item.busyCount}/{item.activeCount}
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
