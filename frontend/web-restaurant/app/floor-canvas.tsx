'use client';
/**
 * FILE: floor-canvas.tsx
 * VAI TRÒ: Vẽ sơ đồ mặt bằng nhà hàng tương tác 2D bằng thư viện react-konva (bàn ăn, ghế, điểm mốc, kéo thả, thu phóng).
 * LUỒNG NGHIỆP VỤ: Được nhúng động (client-only) bên trong `tables-panel.tsx`; trả sự kiện click mở/tạo đơn và sự kiện kéo thả bàn/điểm mốc về component cha.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Arc, Circle, Group, Layer, Line, Rect, Stage, Text } from 'react-konva';
import type Konva from 'konva';
import { money, type DiningTable, type Sale } from './sales-api';
import { normalizeVi } from './lookup-picker-modal';

export type LandmarkKind = 'entrance' | 'counter' | 'kitchen' | 'window' | 'divider';

export interface FloorLandmark {
  id: string;
  kind: LandmarkKind;
  label: string;
  x: number; // grid column (can be float)
  y: number; // grid row (can be float)
  w: number; // width in grid cells
  h: number; // height in grid cells
}

export type TableShape = 'rect4' | 'rect6' | 'round';

export const LANDMARK_PRESETS: Record<
  LandmarkKind,
  { label: string; w: number; h: number; fill: string; stroke: string; text: string }
> = {
  entrance: {
    label: 'Lối vào',
    w: 1.4,
    h: 0.45,
    fill: '#dcfce7',
    stroke: '#16a34a',
    text: '#166534',
  },
  counter: {
    label: 'Quầy thu ngân / Bar',
    w: 2.2,
    h: 0.65,
    fill: '#e2e8f0',
    stroke: '#475569',
    text: '#1e293b',
  },
  kitchen: {
    label: 'Khu bếp / Ra món',
    w: 2.0,
    h: 0.65,
    fill: '#fef3c7',
    stroke: '#d97706',
    text: '#92400e',
  },
  window: {
    label: 'Cửa sổ / Ban công',
    w: 2.2,
    h: 0.32,
    fill: '#dbeafe',
    stroke: '#3b82f6',
    text: '#1d4ed8',
  },
  divider: {
    label: 'Vách ngăn',
    w: 0.25,
    h: 2.0,
    fill: '#cbd5e1',
    stroke: '#64748b',
    text: '#334155',
  },
};

/**
 * Tạo danh sách điểm mốc mặc định (Lối vào, Quầy thu ngân, Khu bếp hoặc Ban công) dựa theo tên và kích thước khu vực.
 */
export function defaultLandmarksForArea(areaName: string, cols: number, rows: number): FloorLandmark[] {
  const lower = areaName.toLocaleLowerCase('vi');
  const safeCols = Math.max(4, cols);
  const safeRows = Math.max(3, rows);
  const items: FloorLandmark[] = [
    {
      id: 'default-entrance',
      kind: 'entrance',
      label: 'Lối vào',
      x: Math.max(0.5, safeCols / 2 - 0.7),
      y: safeRows - 0.35,
      w: 1.4,
      h: 0.42,
    },
    {
      id: 'default-counter',
      kind: 'counter',
      label: 'Quầy thu ngân',
      x: Math.max(0.2, safeCols - 2.3),
      y: -0.22,
      w: 2.1,
      h: 0.52,
    },
  ];
  if (lower.includes('hiên') || lower.includes('ngoài')) {
    items.push({
      id: 'default-window',
      kind: 'window',
      label: 'Ban công / Mặt tiền',
      x: 0.3,
      y: -0.18,
      w: Math.min(3, safeCols - 3),
      h: 0.32,
    });
  } else {
    items.push({
      id: 'default-kitchen',
      kind: 'kitchen',
      label: 'Khu bếp / Ra món',
      x: 0.2,
      y: -0.22,
      w: 2.0,
      h: 0.52,
    });
  }
  return items;
}

const CELL = 128;
const PAD = 56;

// Định dạng rút gọn thời gian ngồi của bàn để hiển thị vừa bên trong ô bàn trên canvas (ví dụ: "1g 20p")
function formatElapsedShort(createdAt: string, now: number) {
  const diffMs = Math.max(0, now - new Date(createdAt).getTime());
  const hours = Math.floor(diffMs / 3600000);
  const mins = Math.floor(diffMs / 60000) % 60;
  return hours > 0 ? `${hours}g ${mins}p` : `${mins}p`;
}

interface FloorCanvasProps {
  areaName: string;
  columns: number;
  rows: number;
  color: string;
  tables: DiningTable[];
  openSales: Sale[];
  landmarks: FloorLandmark[];
  tableShapes: Record<string, TableShape>;
  custom: boolean;
  selectedTableId?: string;
  selectedLandmarkId?: string;
  search: string;
  occupancy: string;
  canCreate: boolean;
  busy: boolean;
  now: number;
  onSelectTable: (id: string | undefined) => void;
  onSelectLandmark: (id: string | undefined) => void;
  onMoveTable: (tableId: string, x: number, y: number) => void;
  onMoveLandmark: (landmarkId: string, x: number, y: number) => void;
  onOpenSale: (sale: Sale) => void;
  onCreateSale: (tableId: string) => void;
}

/**
 * Component Canvas 2D vẽ sơ đồ khu vực, lưới tọa độ, điểm mốc không gian và toàn bộ bàn phục vụ.
 */
export default function FloorCanvas({
  areaName,
  columns,
  rows,
  color,
  tables,
  openSales,
  landmarks,
  tableShapes,
  custom,
  selectedTableId,
  selectedLandmarkId,
  search,
  occupancy,
  canCreate,
  busy,
  now,
  onSelectTable,
  onSelectLandmark,
  onMoveTable,
  onMoveLandmark,
  onOpenSale,
  onCreateSale,
}: FloorCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(960);
  const [zoom, setZoom] = useState(1);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const worldWidth = columns * CELL + PAD * 2;
  const worldHeight = rows * CELL + PAD * 2;

  // Bước 1: Theo dõi chiều rộng khung chứa bằng ResizeObserver để tự co giãn sơ đồ vừa màn hình
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const nextWidth = Math.max(320, Math.floor(el.clientWidth));
      setStageWidth(nextWidth);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Bước 2: Tính tỷ lệ thu phóng vừa khung (fitScale) kết hợp mức zoom người dùng chọn
  const fitScale = useMemo(() => {
    const maxW = Math.max(320, stageWidth - 24);
    const maxH = 540;
    return Math.min(1, maxW / worldWidth, maxH / worldHeight);
  }, [stageWidth, worldWidth, worldHeight]);

  const effectiveScale = Math.max(0.55, Math.min(1.5, fitScale * zoom));
  const canvasW = Math.max(stageWidth, Math.ceil(worldWidth * effectiveScale) + 24);
  const canvasH = Math.max(460, Math.ceil(worldHeight * effectiveScale) + 24);
  const offsetX = Math.max(12, (canvasW - worldWidth * effectiveScale) / 2);
  const offsetY = Math.max(12, (canvasH - worldHeight * effectiveScale) / 2);

  const visibleTables = useMemo(
    () => tables.filter((t) => custom || t.status === 'ACTIVE'),
    [tables, custom],
  );

  // Đổi kiểu con trỏ chuột trên stage Konva khi rê vào bàn hoặc điểm mốc
  function setCursor(e: Konva.KonvaEventObject<MouseEvent>, cursor: string) {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  }

  return (
    <div className="floor-canvas-shell" ref={containerRef}>
      <div className="floor-canvas-topbar">
        <div className="floor-canvas-title">
          <span className="floor-dot" style={{ background: color }} />
          <strong>{areaName}</strong>
          <small>
            {columns} × {rows} ô · {visibleTables.length} bàn
          </small>
        </div>
        <div className="floor-canvas-zoom" aria-label="Thu phóng sơ đồ">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.7, Math.round((z - 0.15) * 100) / 100))}
            title="Thu nhỏ"
          >
            −
          </button>
          <span>{Math.round(effectiveScale * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, Math.round((z + 0.15) * 100) / 100))}
            title="Phóng to"
          >
            +
          </button>
          <button type="button" onClick={() => setZoom(1)} title="Vừa khung">
            Vừa khung
          </button>
        </div>
      </div>

      <div className="floor-canvas-scroll">
        <Stage
          width={canvasW}
          height={canvasH}
          onMouseDown={(e) => {
            if (e.target === e.target.getStage() || e.target.name() === 'floor-bg') {
              onSelectTable(undefined);
              onSelectLandmark(undefined);
            }
          }}
        >
          <Layer x={offsetX} y={offsetY} scaleX={effectiveScale} scaleY={effectiveScale}>
            {/* Nền phòng & tường bao kiến trúc */}
            <Rect
              name="floor-bg"
              x={PAD - 14}
              y={PAD - 14}
              width={columns * CELL + 28}
              height={rows * CELL + 28}
              fill="#f8fafc"
              stroke="#94a3b8"
              strokeWidth={4}
              cornerRadius={16}
              shadowColor="#0f172a"
              shadowBlur={14}
              shadowOpacity={0.06}
              shadowOffsetY={4}
            />

            {/* Lưới ô tọa độ tinh tế */}
            {Array.from({ length: columns + 1 }, (_, i) => (
              <Line
                key={`v-${i}`}
                points={[PAD + i * CELL, PAD, PAD + i * CELL, PAD + rows * CELL]}
                stroke={custom ? '#cbd5e1' : '#e2e8f0'}
                strokeWidth={1}
                dash={custom ? [4, 4] : [2, 6]}
                listening={false}
              />
            ))}
            {Array.from({ length: rows + 1 }, (_, j) => (
              <Line
                key={`h-${j}`}
                points={[PAD, PAD + j * CELL, PAD + columns * CELL, PAD + j * CELL]}
                stroke={custom ? '#cbd5e1' : '#e2e8f0'}
                strokeWidth={1}
                dash={custom ? [4, 4] : [2, 6]}
                listening={false}
              />
            ))}

            {/* Điểm mốc không gian (Cửa ra vào, Quầy thu ngân, Bếp, Cửa sổ, Vách ngăn) */}
            {landmarks.map((lm) => {
              const preset = LANDMARK_PRESETS[lm.kind] || LANDMARK_PRESETS.counter;
              const px = PAD + lm.x * CELL;
              const py = PAD + lm.y * CELL;
              const pw = lm.w * CELL;
              const ph = lm.h * CELL;
              const isSelected = custom && selectedLandmarkId === lm.id;

              return (
                <Group
                  key={lm.id}
                  x={px}
                  y={py}
                  draggable={custom && !busy}
                  onMouseEnter={(e) => setCursor(e, custom ? 'grab' : 'default')}
                  onMouseLeave={(e) => setCursor(e, 'default')}
                  onClick={(e) => {
                    if (!custom) return;
                    e.cancelBubble = true;
                    onSelectTable(undefined);
                    onSelectLandmark(lm.id);
                  }}
                  onDragEnd={(e) => {
                    if (!custom) return;
                    const gx = Math.round(((e.target.x() - PAD) / CELL) * 4) / 4;
                    const gy = Math.round(((e.target.y() - PAD) / CELL) * 4) / 4;
                    const clampedX = Math.max(-0.3, Math.min(columns - lm.w + 0.3, gx));
                    const clampedY = Math.max(-0.35, Math.min(rows - lm.h + 0.35, gy));
                    e.target.position({ x: PAD + clampedX * CELL, y: PAD + clampedY * CELL });
                    onMoveLandmark(lm.id, clampedX, clampedY);
                  }}
                >
                  <Rect
                    width={pw}
                    height={ph}
                    fill={preset.fill}
                    stroke={isSelected ? '#2563eb' : preset.stroke}
                    strokeWidth={isSelected ? 2.5 : 1.5}
                    cornerRadius={8}
                    shadowColor="#0f172a"
                    shadowBlur={isSelected ? 8 : 3}
                    shadowOpacity={0.08}
                  />
                  {lm.kind === 'entrance' && (
                    <Arc
                      x={pw / 2}
                      y={0}
                      innerRadius={0}
                      outerRadius={22}
                      angle={180}
                      rotation={180}
                      fill="#bbf7d0"
                      stroke="#16a34a"
                      strokeWidth={1}
                      opacity={0.75}
                      listening={false}
                    />
                  )}
                  <Text
                    text={lm.label}
                    width={pw}
                    height={ph}
                    align="center"
                    verticalAlign="middle"
                    fontSize={12}
                    fontStyle="bold"
                    fill={preset.text}
                    padding={4}
                    listening={false}
                  />
                </Group>
              );
            })}

            {/* Các bàn phục vụ */}
            {visibleTables.map((t) => {
              const active = openSales.find((s) => s.tableId === t.id);
              const hasDraft = !!active?.lines.some((l) => !l.sentAt);
              const shape: TableShape = tableShapes[t.id] || 'rect4';
              const isSelected = custom && selectedTableId === t.id;
              const isHovered = hoveredId === t.id;
              const dimmed =
                !custom &&
                (!normalizeVi(t.name).includes(normalizeVi(search.trim())) ||
                  (occupancy === 'FREE' && !!active) ||
                  (occupancy === 'BUSY' && !active));

              const cx = PAD + t.x * CELL + CELL / 2;
              const cy = PAD + t.y * CELL + CELL / 2;

              const isInactive = t.status !== 'ACTIVE';
              const fill = isInactive
                ? '#f1f5f9'
                : active
                  ? '#fffbeb'
                  : isHovered
                    ? '#f0fdf4'
                    : '#ffffff';
              const stroke = isSelected
                ? '#2563eb'
                : isInactive
                  ? '#cbd5e1'
                  : active
                    ? hasDraft
                      ? '#d97706'
                      : '#f59e0b'
                    : isHovered
                      ? '#16a34a'
                      : '#94a3b8';
              const chairFill = isInactive
                ? '#e2e8f0'
                : active
                  ? '#fde68a'
                  : isHovered
                    ? '#bbf7d0'
                    : '#e2e8f0';
              const chairStroke = isInactive ? '#cbd5e1' : active ? '#d97706' : '#94a3b8';

              const tw = shape === 'rect6' ? 106 : 92;
              const th = 72;

              return (
                <Group
                  key={t.id}
                  x={cx}
                  y={cy}
                  opacity={dimmed ? 0.22 : 1}
                  draggable={custom && !busy}
                  onMouseEnter={(e) => {
                    setHoveredId(t.id);
                    const clickable = custom || !!active || canCreate;
                    setCursor(e, custom ? 'grab' : clickable ? 'pointer' : 'not-allowed');
                  }}
                  onMouseLeave={(e) => {
                    setHoveredId(null);
                    setCursor(e, 'default');
                  }}
                  onClick={(e) => {
                    e.cancelBubble = true;
                    if (busy) return;
                    if (custom) {
                      onSelectLandmark(undefined);
                      onSelectTable(t.id);
                    } else if (active) {
                      onOpenSale(active);
                    } else if (canCreate) {
                      onCreateSale(t.id);
                    }
                  }}
                  onDragEnd={(e) => {
                    if (!custom) return;
                    const gx = Math.round((e.target.x() - PAD - CELL / 2) / CELL);
                    const gy = Math.round((e.target.y() - PAD - CELL / 2) / CELL);
                    const clampedX = Math.max(0, Math.min(columns - 1, gx));
                    const clampedY = Math.max(0, Math.min(rows - 1, gy));
                    e.target.position({
                      x: PAD + clampedX * CELL + CELL / 2,
                      y: PAD + clampedY * CELL + CELL / 2,
                    });
                    if (clampedX !== t.x || clampedY !== t.y) {
                      onMoveTable(t.id, clampedX, clampedY);
                    }
                  }}
                >
                  {/* Ghế xung quanh bàn */}
                  {shape === 'round' ? (
                    <>
                      {[0, 90, 180, 270].map((deg) => {
                        const rad = (deg * Math.PI) / 180;
                        return (
                          <Circle
                            key={deg}
                            x={Math.cos(rad) * 49}
                            y={Math.sin(rad) * 49}
                            radius={8}
                            fill={chairFill}
                            stroke={chairStroke}
                            strokeWidth={1.2}
                            listening={false}
                          />
                        );
                      })}
                      <Circle
                        radius={44}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSelected ? 3 : 2}
                        shadowColor="#0f172a"
                        shadowBlur={isHovered || isSelected ? 12 : 6}
                        shadowOpacity={isHovered ? 0.14 : 0.08}
                        shadowOffsetY={2}
                      />
                    </>
                  ) : (
                    <>
                      {/* Ghế hàng trên & dưới */}
                      {(shape === 'rect6' ? [-32, 0, 32] : [-22, 22]).map((dx) => (
                        <Group key={dx} listening={false}>
                          <Rect
                            x={dx - 11}
                            y={-th / 2 - 10}
                            width={22}
                            height={7}
                            cornerRadius={3}
                            fill={chairFill}
                            stroke={chairStroke}
                            strokeWidth={1}
                          />
                          <Rect
                            x={dx - 11}
                            y={th / 2 + 3}
                            width={22}
                            height={7}
                            cornerRadius={3}
                            fill={chairFill}
                            stroke={chairStroke}
                            strokeWidth={1}
                          />
                        </Group>
                      ))}
                      <Rect
                        x={-tw / 2}
                        y={-th / 2}
                        width={tw}
                        height={th}
                        cornerRadius={12}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSelected ? 3 : 2}
                        shadowColor="#0f172a"
                        shadowBlur={isHovered || isSelected ? 12 : 6}
                        shadowOpacity={isHovered ? 0.14 : 0.08}
                        shadowOffsetY={2}
                      />
                    </>
                  )}

                  {/* Chấm trạng thái ở góc */}
                  <Circle
                    x={shape === 'round' ? 28 : tw / 2 - 12}
                    y={shape === 'round' ? -28 : -th / 2 + 12}
                    radius={5}
                    fill={
                      isInactive ? '#94a3b8' : active ? (hasDraft ? '#ea580c' : '#f59e0b') : '#22c55e'
                    }
                    listening={false}
                  />

                  {/* Tên bàn */}
                  <Text
                    text={t.name}
                    x={-tw / 2 + 6}
                    y={active ? -24 : -16}
                    width={tw - 12}
                    align="center"
                    fontSize={14}
                    fontStyle="bold"
                    fill="#0f172a"
                    ellipsis
                    listening={false}
                  />

                  {/* Trạng thái / Tổng tiền */}
                  <Text
                    text={
                      isInactive ? 'Ngừng dùng' : active ? money(active.total) : 'Trống'
                    }
                    x={-tw / 2 + 4}
                    y={active ? -4 : 4}
                    width={tw - 8}
                    align="center"
                    fontSize={active ? 12 : 11}
                    fontStyle={active ? 'bold' : 'normal'}
                    fill={isInactive ? '#64748b' : active ? '#b45309' : '#15803d'}
                    listening={false}
                  />

                  {/* Thời gian ngồi */}
                  {active && (
                    <Text
                      text={
                        hasDraft
                          ? `${formatElapsedShort(active.createdAt, now)} · Nháp`
                          : formatElapsedShort(active.createdAt, now)
                      }
                      x={-tw / 2 + 4}
                      y={14}
                      width={tw - 8}
                      align="center"
                      fontSize={10.5}
                      fill={hasDraft ? '#c2410c' : '#78716c'}
                      listening={false}
                    />
                  )}
                </Group>
              );
            })}
          </Layer>
        </Stage>
      </div>
    </div>
  );
}
