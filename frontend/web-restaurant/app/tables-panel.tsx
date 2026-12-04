'use client';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, can, money, statuses, type DiningTable, type Sale, type User } from './sales-api';
import AreaEditor, { type Area } from './area-editor';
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

const TAKEAWAY_TAB = '__TAKEAWAY__';
const LANDMARKS_KEY = 'restaurant.floor.landmarks.v1';
const SHAPES_KEY = 'restaurant.floor.shapes.v1';

function formatElapsed(createdAt: string, now: number) {
  const diffMs = Math.max(0, now - new Date(createdAt).getTime());
  const hours = Math.floor(diffMs / 3600000);
  const mins = Math.floor(diffMs / 60000) % 60;
  return hours > 0 ? `${hours} giờ ${mins} phút` : `${mins} phút`;
}

export function shortOrderCode(code: string) {
  if (code.length <= 14) return code;
  return `${code.slice(0, 7)}…${code.slice(-4)}`;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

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
  const [areaEditing, setAreaEditing] = useState<Area | null | undefined>();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const [search, setSearch] = useState('');
  const [areas, setAreas] = useState<Area[]>([]);
  const [area, setArea] = useState('');
  const [custom, setCustom] = useState(editMode);
  const [editing, setEditing] = useState<DiningTable | null | undefined>();
  const [selectedTableId, setSelectedTableId] = useState<string>();
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [landmarksByArea, setLandmarksByArea] = useState<Record<string, FloorLandmark[]>>(() =>
    readJson<Record<string, FloorLandmark[]>>(LANDMARKS_KEY, {}),
  );
  const [tableShapes, setTableShapes] = useState<Record<string, TableShape>>(() =>
    readJson<Record<string, TableShape>>(SHAPES_KEY, {}),
  );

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

  const names = useMemo(
    () => [...new Set([...areas.map((a) => a.name), ...tables.map((t) => t.area)])],
    [areas, tables],
  );
  const isTakeaway = area === TAKEAWAY_TAB;
  const currentArea = !isTakeaway && names.includes(area) ? area : names[0] || 'Chung';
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

  const currentLandmarks = useMemo(() => {
    if (landmarksByArea[currentArea]) return landmarksByArea[currentArea];
    return defaultLandmarksForArea(currentArea, floor.columns, floor.rows);
  }, [landmarksByArea, currentArea, floor.columns, floor.rows]);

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
  const filteredTakeaway = useMemo(() => {
    const q = normalizeVi(search.trim());
    if (!q) return takeawaySales;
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

  async function removeArea() {
    if (!window.confirm('Xóa khu vực ' + currentArea + '? Khu vực phải không còn bàn.')) return;
    setBusy(true);
    setError('');
    try {
      await api('areas/' + encodeURIComponent(currentArea), 'DELETE');
      setAreas(await api<Area[]>('areas'));
      await saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không xóa được');
    } finally {
      setBusy(false);
    }
  }

  async function moveTable(tableId: string, x: number, y: number) {
    const t = tables.find((item) => item.id === tableId);
    if (!t) return;
    setBusy(true);
    setError('');
    try {
      await api('tables/' + t.id, 'PUT', { ...t, x, y });
      await saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không di chuyển được bàn');
    } finally {
      setBusy(false);
    }
  }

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

  function moveLandmark(id: string, x: number, y: number) {
    updateAreaLandmarks(currentLandmarks.map((lm) => (lm.id === id ? { ...lm, x, y } : lm)));
  }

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
                className={!isTakeaway && currentArea === name ? 'active' : ''}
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

      {isTakeaway ? (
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
        <>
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
        </>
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
                if (!window.confirm('Xóa bàn chưa sử dụng này?')) return;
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
