'use client';
/**
 * FILE: tables-panel.tsx
 * VAI TRÒ: Màn hình chính khu vực Phục vụ — quản lý sơ đồ bàn theo khu vực, đơn mang đi và chế độ chỉnh sửa bố cục mặt bằng.
 * LUỒNG NGHIỆP VỤ: Gọi API `areas`, `tables`; nhúng `FloorCanvas` (Konva 2D) và `AreaEditor`; mở `SaleEditor` khi nhân viên bấm vào bàn/đơn mang đi.
 */
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, can, money, statuses, type DiningTable, type Sale, type User } from './sales-api';
import AreaEditor, { type Area } from './area-editor';
import BuildingCutaway from './building-cutaway';
import { confirmDialog } from './confirm-dialog';
import { TableQrModal } from './table-qr-modal';
import { Drawer } from './document-ui';
import { normalizeVi } from './lookup-picker-modal';
import {
  LANDMARK_PRESETS,
  defaultLandmarksForArea,
  type FloorLandmark,
  type LandmarkKind,
  type TableShape,
} from './floor-canvas';

const FloorCanvas = dynamic(() => import('./floor-canvas'), {
  ssr: false,
  loading: () => <p className="empty">Đang khởi tạo sơ đồ mặt bằng…</p>,
});

const OVERVIEW_TAB = '__OVERVIEW__';
const TAKEAWAY_TAB = '__TAKEAWAY__';
const LANDMARKS_KEY = 'restaurant.floor.landmarks.v1';
const SHAPES_KEY = 'restaurant.floor.shapes.v1';

// Định dạng thời gian khách đã ngồi tại bàn / mở đơn mang đi (ví dụ: "1 giờ 15 phút")
function formatElapsed(createdAt: string, now: number) {
  const diffMs = Math.max(0, now - new Date(createdAt).getTime());
  const hours = Math.floor(diffMs / 3600000);
  const mins = Math.floor(diffMs / 60000) % 60;
  return hours > 0 ? `${hours} giờ ${mins} phút` : `${mins} phút`;
}

// Rút gọn mã đơn hàng dài để hiển thị gọn trên thẻ đơn mang đi
export function shortOrderCode(code: string) {
  if (code.length <= 14) return code;
  return `${code.slice(0, 7)}…${code.slice(-4)}`;
}

// Đọc an toàn cấu hình JSON (điểm mốc/kiểu bàn) từ localStorage
function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Component khu vực Phục vụ & tùy chỉnh sơ đồ mặt bằng nhà hàng.
 */
export default function TablesPanel({
  tables,
  sales,
  user,
  loading,
  saved,
  open,
  create,
  editMode = false,
}: {
  tables: DiningTable[];
  sales: Sale[];
  user: User;
  loading: boolean;
  saved: () => Promise<void>;
  open: (sale: Sale) => void;
  create: (id: string) => void;
  editMode?: boolean;
}) {
  // areaEditing = mở hộp thoại AreaEditor (null = tạo khu vực mới, Area = sửa); now = mốc giờ hiện tại tính thời gian ngồi
  const [areaEditing, setAreaEditing] = useState<Area | null | undefined>();
  const [now, setNow] = useState(Date.now());
  // Cập nhật đồng hồ 30 giây/lần để tính lại thời gian khách đã ngồi (formatElapsed)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // search = từ khóa lọc bàn/đơn mang đi; areas = cấu hình lưới khu vực từ DB; custom = chế độ kéo thả sửa sơ đồ
  const [search, setSearch] = useState('');
  const [areas, setAreas] = useState<Area[]>([]);
  const [area, setArea] = useState(editMode ? '' : OVERVIEW_TAB);
  const [custom, setCustom] = useState(editMode);
  const [editing, setEditing] = useState<DiningTable | null | undefined>();
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrInitialTableId, setQrInitialTableId] = useState<string | undefined>();
  const [selectedTableId, setSelectedTableId] = useState<string>();
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Khôi phục vị trí điểm mốc không gian và kiểu bàn đã tùy chỉnh từ localStorage qua readJson()
  const [landmarksByArea, setLandmarksByArea] = useState<Record<string, FloorLandmark[]>>(() =>
    readJson<Record<string, FloorLandmark[]>>(LANDMARKS_KEY, {}),
  );
  const [tableShapes, setTableShapes] = useState<Record<string, TableShape>>(() =>
    readJson<Record<string, TableShape>>(SHAPES_KEY, {}),
  );

  // Tải danh sách khu vực (tên, màu, số cột/hàng lưới) từ Backend qua api('areas') (sales-api.ts) khi mở màn hình
  useEffect(() => {
    let alive = true;
    api<Area[]>('areas')
      .then((a) => {
        if (alive) setAreas(a);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : 'Không tải được khu vực');
      });
    return () => {
      alive = false;
    };
  }, []);

  // Gom tên tất cả khu vực từ API areas và từ danh sách bàn; tính danh sách bàn thuộc khu vực hiện tại (own)
  const names = useMemo(
    () => [...new Set([...areas.map((a) => a.name), ...tables.map((t) => t.area)])],
    [areas, tables],
  );
  const isOverview = !editMode && area === OVERVIEW_TAB;
  const isTakeaway = area === TAKEAWAY_TAB;
  const currentArea = !isOverview && !isTakeaway && names.includes(area) ? area : names[0] || 'Chung';
  const own = useMemo(
    () => tables.filter((t) => t.area === currentArea),
    [tables, currentArea],
  );
  const floor = areas.find((a) => a.name === currentArea) || {
    name: currentArea,
    columns: 8,
    rows: 4,
    color: '#42688b',
  };

  // Lấy điểm mốc đã lưu cho khu vực hiện tại, nếu chưa có thì sinh mặc định bằng defaultLandmarksForArea() từ floor-canvas.tsx
  const currentLandmarks = useMemo(() => {
    if (landmarksByArea[currentArea]) return landmarksByArea[currentArea];
    return defaultLandmarksForArea(currentArea, floor.columns, floor.rows);
  }, [landmarksByArea, currentArea, floor.columns, floor.rows]);

  // Lưu danh sách điểm mốc không gian (lối vào, quầy thu ngân, bếp...) của khu vực hiện tại vào localStorage
  function updateAreaLandmarks(next: FloorLandmark[]) {
    setLandmarksByArea((prev) => {
      const updated = { ...prev, [currentArea]: next };
      try {
        window.localStorage.setItem(LANDMARKS_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage quota errors
      }
      return updated;
    });
  }

  // Lưu kiểu hình dáng bàn (4 ghế, 6 ghế, tròn) vào localStorage
  function updateTableShape(tableId: string, shape: TableShape) {
    setTableShapes((prev) => {
      const updated = { ...prev, [tableId]: shape };
      try {
        window.localStorage.setItem(SHAPES_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage quota errors
      }
      return updated;
    });
  }

  const openSales = useMemo(
    () => sales.filter((s) => ['DRAFT', 'CONFIRMED'].includes(s.status)),
    [sales],
  );
  const takeawaySales = useMemo(
    () =>
      openSales
        .filter((s) => !s.tableId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [openSales],
  );
  // Lọc danh sách đơn mang đi đang mở (takeawaySales) theo từ khóa không dấu dùng normalizeVi() từ lookup-picker-modal.tsx
  const filteredTakeaway = useMemo(() => {
    const q = normalizeVi(search.trim());
    if (!q) return takeawaySales;
    // [REUSE-LIST-SEARCH]: Lọc mảng đơn mang đi trên RAM theo mã đơn, khách hàng, nhân viên hoặc tên món
    return takeawaySales.filter((s) => {
      const haystack = normalizeVi(
        `${s.code} ${s.customer?.name || ''} ${s.customer?.phone || ''} ${s.createdBy.name} ${s.lines.map((l) => l.productName).join(' ')}`,
      );
      return haystack.includes(q);
    });
  }, [takeawaySales, search]);

  const activeTablesCount = tables.filter(
    (t) => t.status === 'ACTIVE' && openSales.some((s) => s.tableId === t.id),
  ).length;
  const totalActiveTables = tables.filter((t) => t.status === 'ACTIVE').length;
  const occupancyPct = totalActiveTables
    ? Math.round((activeTablesCount / totalActiveTables) * 100)
    : 0;
  const openTotalAmount = useMemo(
    () => openSales.reduce((sum, s) => sum + Number(s.total), 0),
    [openSales],
  );
  const draftOrdersCount = useMemo(
    () => openSales.filter((s) => s.lines.some((l) => !l.sentAt)).length,
    [openSales],
  );

  // Xóa khu vực hiện tại qua api('areas/:name', 'DELETE') từ sales-api.ts (chỉ thành công nếu khu vực không còn bàn nào)
  async function removeArea() {
    if (!(await confirmDialog('Xóa khu vực ' + currentArea + '? Khu vực phải không còn bàn.'))) return;
    setBusy(true);
    setError('');
    try {
      // Bước 1: Gọi api() từ sales-api.ts xóa khu vực hiện tại
      await api('areas/' + encodeURIComponent(currentArea), 'DELETE');
      // [REALTIME-SYNC]: Tải lại danh sách khu vực và gọi callback saved() của sales-app.tsx để đồng bộ dữ liệu bàn mới nhất từ DB
      setAreas(await api<Area[]>('areas'));
      await saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không xóa được');
    } finally {
      setBusy(false);
    }
  }

  // Lưu tọa độ (x, y) mới của bàn qua api('tables/:id', 'PUT') từ sales-api.ts sau khi kéo thả trên FloorCanvas
  async function moveTable(tableId: string, x: number, y: number) {
    const t = tables.find((item) => item.id === tableId);
    if (!t) return;
    setBusy(true);
    setError('');
    try {
      await api('tables/' + t.id, 'PUT', { ...t, x, y });
      // [REALTIME-SYNC]: Gọi callback saved() đồng bộ lại vị trí bàn từ DB sau khi cập nhật
      await saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không di chuyển được bàn');
    } finally {
      setBusy(false);
    }
  }

  // Thêm một điểm mốc không gian mới (preset từ LANDMARK_PRESETS trong floor-canvas.tsx) vào giữa sơ đồ khu vực hiện tại
  function addLandmark(kind: LandmarkKind) {
    const preset = LANDMARK_PRESETS[kind];
    const item: FloorLandmark = {
      id: `lm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      label: preset.label,
      x: Math.max(0.2, Math.floor(floor.columns / 2) - preset.w / 2),
      y: Math.max(0.2, Math.floor(floor.rows / 2) - preset.h / 2),
      w: preset.w,
      h: preset.h,
    };
    updateAreaLandmarks([...currentLandmarks, item]);
    setSelectedTableId(undefined);
    setSelectedLandmarkId(item.id);
  }

  // Cập nhật tọa độ điểm mốc khi kéo thả trên canvas
  function moveLandmark(id: string, x: number, y: number) {
    updateAreaLandmarks(currentLandmarks.map((lm) => (lm.id === id ? { ...lm, x, y } : lm)));
  }

  // Xóa điểm mốc đang được chọn
  function removeSelectedLandmark() {
    if (!selectedLandmarkId) return;
    updateAreaLandmarks(currentLandmarks.filter((lm) => lm.id !== selectedLandmarkId));
    setSelectedLandmarkId(undefined);
  }

  const selectedTable = tables.find((t) => t.id === selectedTableId);
  const selectedLandmark = currentLandmarks.find((lm) => lm.id === selectedLandmarkId);

  return (
    <section className="panel service-hub service-hub-full">
      {/* Thanh điều hướng khu vực + Tìm kiếm tinh tế + CTA gọn 1 hàng */}
      <div className="floor-toolbar floor-toolbar-compact">
        <div className="floor-areas" aria-label="Khu vực phục vụ">
          {!editMode && (
            <button
              type="button"
              className={isOverview ? 'active' : ''}
              onClick={() => {
                setArea(OVERVIEW_TAB);
                setCustom(false);
                setSelectedTableId(undefined);
                setSelectedLandmarkId(undefined);
              }}
            >
              Toàn cảnh
              <span className={`area-badge ${openSales.some((s) => s.tableId) ? 'busy' : ''}`}>
                {tables.filter((t) => t.status === 'ACTIVE' && openSales.some((s) => s.tableId === t.id)).length}/
                {tables.filter((t) => t.status === 'ACTIVE').length}
              </span>
            </button>
          )}
          {names.map((name) => {
            const areaBusyCount = tables.filter(
              (t) =>
                t.area === name &&
                t.status === 'ACTIVE' &&
                openSales.some((s) => s.tableId === t.id),
            ).length;
            const areaTotal = tables.filter(
              (t) => t.area === name && t.status === 'ACTIVE',
            ).length;
            return (
              <button
                type="button"
                className={!isOverview && !isTakeaway && currentArea === name ? 'active' : ''}
                key={name}
                onClick={() => {
                  setArea(name);
                  setSelectedTableId(undefined);
                  setSelectedLandmarkId(undefined);
                }}
              >
                {name}
                <span className={`area-badge ${areaBusyCount > 0 ? 'busy' : ''}`}>
                  {areaBusyCount}/{areaTotal}
                </span>
              </button>
            );
          })}
          {!editMode && (
            <button
              type="button"
              className={isTakeaway ? 'active' : ''}
              onClick={() => {
                setArea(TAKEAWAY_TAB);
                setCustom(false);
                setSelectedTableId(undefined);
                setSelectedLandmarkId(undefined);
              }}
            >
              Mang đi
              {takeawaySales.length > 0 && (
                <span className="area-badge takeaway">{takeawaySales.length}</span>
              )}
            </button>
          )}
        </div>

        <div className="floor-toolbar-right">
          <input
            className="floor-inline-search"
            aria-label="Tìm bàn hoặc đơn mang đi"
            placeholder={isTakeaway ? 'Tìm đơn mang đi…' : 'Tìm bàn…'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {!editMode && can(user, 'sale:create') && (
            <button type="button" className="primary service-takeaway-cta" onClick={() => create('')}>
              + Mang đi
            </button>
          )}
          {editMode && !isTakeaway && can(user, 'dining:manage') && (
            <button
              type="button"
              className={custom ? 'primary' : ''}
              onClick={() => {
                setCustom(!custom);
                setSelectedTableId(undefined);
                setSelectedLandmarkId(undefined);
              }}
            >
              {custom ? 'Đang sửa sơ đồ' : 'Bật sửa sơ đồ'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {isOverview ? (
        <BuildingCutaway
          names={names}
          areas={areas}
          tables={tables}
          openSales={openSales}
          search={search}
          onEnterZone={(zoneName) => {
            setArea(zoneName);
            setSelectedTableId(undefined);
            setSelectedLandmarkId(undefined);
          }}
        />
      ) : isTakeaway ? (
        loading ? (
          <p role="status">Đang tải đơn mang đi…</p>
        ) : filteredTakeaway.length === 0 ? (
          <div className="takeaway-empty">
            <p className="empty">
              {takeawaySales.length === 0
                ? 'Hiện chưa có đơn mang đi nào đang mở.'
                : 'Không tìm thấy đơn mang đi phù hợp với từ khóa.'}
            </p>
            {takeawaySales.length === 0 && can(user, 'sale:create') && (
              <button type="button" className="primary" onClick={() => create('')}>
                + Mở đơn mang đi mới
              </button>
            )}
          </div>
        ) : (
          <div className="takeaway-grid">
            {filteredTakeaway.map((sale) => {
              const activeLines = sale.lines.filter((l) => Number(l.quantity) > 0);
              const draftCount = sale.lines.filter((l) => !l.sentAt).length;
              return (
                <button
                  type="button"
                  key={sale.id}
                  className="takeaway-card"
                  onClick={() => open(sale)}
                >
                  <div className="takeaway-card-top">
                    <strong title={sale.code}>{shortOrderCode(sale.code)}</strong>
                    <span className={`sales-state ${sale.status.toLowerCase()}`}>
                      {statuses[sale.status] || sale.status}
                    </span>
                  </div>
                  <div className="takeaway-card-meta">
                    <span className="takeaway-customer">
                      {sale.customer
                        ? `${sale.customer.name} · ${sale.customer.phone}`
                        : 'Khách lẻ'}
                    </span>
                    <small>
                      {activeLines.length} món · {sale.createdBy.name} ·{' '}
                      {formatElapsed(sale.createdAt, now)}
                    </small>
                    {draftCount > 0 && (
                      <small className="sales-warning">
                        {draftCount} dòng nháp chưa gửi bếp
                      </small>
                    )}
                  </div>
                  <div className="takeaway-card-footer">
                    <strong>{money(sale.total)}</strong>
                    <span>Mở gọi món →</span>
                  </div>
                </button>
              );
            })}
          </div>
        )
      ) : (
        <div className="floor-zoom-stage" key={currentArea}>
          <div className={custom ? 'floor-editor-layout' : ''}>
            {custom && (
              <aside className="floor-settings">
                <h2>Tùy chỉnh mặt bằng</h2>
                <div className="area-overview">
                  <strong>{currentArea}</strong>
                  <span style={{ background: floor.color }} />
                  <small>
                    {floor.columns} cột × {floor.rows} hàng · Kéo thả trực tiếp trên sơ đồ
                  </small>
                </div>

                <div className="floor-settings-group">
                  <small className="floor-settings-label">Khu vực & Bàn</small>
                  <button type="button" disabled={busy} onClick={() => setEditing(null)}>
                    + Thêm bàn vào {currentArea}
                  </button>
                  <button type="button" disabled={busy} onClick={() => setAreaEditing(null)}>
                    + Thêm khu vực mới
                  </button>
                  <button
                    type="button"
                    disabled={busy || !areas.length}
                    onClick={() => setAreaEditing(floor)}
                  >
                    Đổi tên, màu & kích thước
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={busy || !areas.length}
                    onClick={() => void removeArea()}
                  >
                    Xóa khu vực
                  </button>
                </div>

                {selectedTable && (
                  <div className="floor-settings-group floor-selected-box">
                    <small className="floor-settings-label">
                      Đang chọn: {selectedTable.name}
                    </small>
                    <label>
                      Kiểu bàn hiển thị
                      <select
                        value={tableShapes[selectedTable.id] || 'rect4'}
                        onChange={(e) =>
                          updateTableShape(selectedTable.id, e.target.value as TableShape)
                        }
                      >
                        <option value="rect4">Bàn chữ nhật (4 ghế)</option>
                        <option value="rect6">Bàn dài (6 ghế)</option>
                        <option value="round">Bàn tròn (4 ghế)</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setQrInitialTableId(selectedTable.id);
                        setQrModalOpen(true);
                      }}
                    >
                      Xem / In mã QR bàn này
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setEditing(selectedTable)}
                    >
                      Sửa tên / xóa bàn
                    </button>
                  </div>
                )}

                <div className="floor-settings-group">
                  <small className="floor-settings-label">Điểm mốc không gian</small>
                  <div className="landmark-chips">
                    {(Object.keys(LANDMARK_PRESETS) as LandmarkKind[]).map((kind) => (
                      <button key={kind} type="button" onClick={() => addLandmark(kind)}>
                        + {LANDMARK_PRESETS[kind].label}
                      </button>
                    ))}
                  </div>
                  {selectedLandmark && (
                    <button
                      type="button"
                      className="danger"
                      onClick={removeSelectedLandmark}
                    >
                      Xóa điểm mốc “{selectedLandmark.label}”
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      updateAreaLandmarks(
                        defaultLandmarksForArea(currentArea, floor.columns, floor.rows),
                      )
                    }
                  >
                    Khôi phục điểm mốc mặc định
                  </button>
                </div>
              </aside>
            )}

            {loading ? (
              <p role="status">Đang tải sơ đồ…</p>
            ) : (
              <FloorCanvas
                areaName={currentArea}
                columns={floor.columns}
                rows={floor.rows}
                color={floor.color}
                tables={own}
                openSales={openSales}
                landmarks={currentLandmarks}
                tableShapes={tableShapes}
                custom={custom}
                selectedTableId={selectedTableId}
                selectedLandmarkId={selectedLandmarkId}
                search={search}
                occupancy=""
                canCreate={can(user, 'sale:create')}
                busy={busy}
                now={now}
                onSelectTable={setSelectedTableId}
                onSelectLandmark={setSelectedLandmarkId}
                onMoveTable={(id, x, y) => void moveTable(id, x, y)}
                onMoveLandmark={moveLandmark}
                onOpenSale={open}
                onCreateSale={create}
              />
            )}
          </div>

          {!own.length && !loading && (
            <p className="empty">
              {custom
                ? 'Bấm “+ Thêm bàn” ở cột trái rồi kéo thả vị trí trên mặt bằng.'
                : 'Khu vực chưa có bàn. Mở Tùy chỉnh sơ đồ để thêm.'}
            </p>
          )}
        </div>
      )}

      {editing !== undefined && (
        <TableEditor
          table={editing}
          areas={names}
          initialArea={currentArea}
          saved={saved}
          close={() => setEditing(undefined)}
        />
      )}
      {qrModalOpen && (
        <TableQrModal
          tables={tables}
          initialTableId={qrInitialTableId}
          onClose={() => setQrModalOpen(false)}
        />
      )}
      {areaEditing !== undefined && (
        <AreaEditor
          area={areaEditing}
          close={() => setAreaEditing(undefined)}
          saved={async () => {
            const a = await api<Area[]>('areas');
            setAreas(a);
            await saved();
          }}
        />
      )}
    </section>
  );
}

/**
 * Hộp thoại thêm mới, chỉnh sửa tên/khu vực/trạng thái hoặc xóa một bàn ăn.
 */
function TableEditor({
  table,
  areas,
  initialArea,
  saved,
  close,
}: {
  table: DiningTable | null;
  areas: string[];
  initialArea: string;
  saved: () => Promise<void>;
  close: () => void;
}) {
  const [name, setName] = useState(table?.name || '');
  const [area, setArea] = useState(table?.area || initialArea);
  const [status, setStatus] = useState(table?.status || 'ACTIVE');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Gửi yêu cầu tạo mới hoặc cập nhật thông tin bàn lên Backend
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(table ? 'tables/' + table.id : 'tables', table ? 'PUT' : 'POST', {
        name,
        area,
        status,
      });
      // [REALTIME-SYNC]: Tải lại danh sách bàn mới nhất từ DB sau khi lưu
      await saved();
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được bàn');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer title={table ? 'Sửa bàn' : 'Thêm bàn'} onClose={close} locked={busy} form>
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <label>
            Tên bàn
            <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Khu vực
            <select value={area} onChange={(e) => setArea(e.target.value)}>
              {areas.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <label>
            Trạng thái
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ACTIVE">Sử dụng</option>
              <option value="INACTIVE">Ngừng sử dụng</option>
            </select>
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button type="button" onClick={close}>
              Hủy
            </button>
            <button className="primary">{busy ? 'Đang lưu…' : 'Lưu bàn'}</button>
          </div>
          {table && (
            <button
              className="danger"
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!(await confirmDialog('Xóa bàn chưa sử dụng này?'))) return;
                setBusy(true);
                try {
                  await api('tables/' + table.id, 'DELETE');
                  await saved();
                  close();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Không xóa được');
                } finally {
                  setBusy(false);
                }
              }}
            >
              Xóa bàn
            </button>
          )}
        </fieldset>
      </form>
    </Drawer>
  );
}
