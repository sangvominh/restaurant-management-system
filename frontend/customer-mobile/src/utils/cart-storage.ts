import type { CartItem, DiningTableInfo } from '../types/menu';

export interface SavedCart { items: CartItem[]; selectedTable: DiningTableInfo | null; orderNote: string }
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export function decodeCart(raw: string | null): SavedCart | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || !Array.isArray(value.items)) return null;
    const items = value.items.filter((item): item is CartItem => {
      if (!isRecord(item)) return false;
      return ['productId', 'code', 'name', 'unitPrice', 'unitSymbol', 'unitName', 'categoryId', 'categoryName', 'available', 'note'].every(key => typeof item[key] === 'string')
        && typeof item.inStock === 'boolean' && typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0
        && Number.isFinite(Number(item.unitPrice)) && Number(item.unitPrice) >= 0
        && Number.isFinite(Number(item.available))
        && (item.description === null || typeof item.description === 'string')
        && (item.imageUrl === null || typeof item.imageUrl === 'string');
    }).slice(0, 50).map(item => ({ ...item, note: item.note.slice(0, 300) }));
    const table = value.selectedTable;
    const selectedTable = isRecord(table) && ['id', 'code', 'name', 'area'].every(key => typeof table[key] === 'string')
      ? table as unknown as DiningTableInfo : null;
    return { items, selectedTable, orderNote: typeof value.orderNote === 'string' ? value.orderNote.slice(0, 500) : '' };
  } catch { return null; }
}

/** Keep older asynchronous writes from overwriting a newer cart snapshot. */
export function createWriteQueue(write: (value: string) => Promise<void>) {
  let tail = Promise.resolve();
  return (value: string) => {
    const next = tail.then(() => write(value));
    tail = next.catch(() => {});
    return next;
  };
}
