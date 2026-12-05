export interface OrderHistoryEntry {
  code: string;
  createdAt?: string;
  total?: string;
  trackingLabel?: string;
}

export function decodeOrderHistory(raw: string | null, legacyCode: string | null): OrderHistoryEntry[] {
  let entries: OrderHistoryEntry[] = [];
  try {
    const value: unknown = JSON.parse(raw ?? '[]');
    if (Array.isArray(value)) entries = value.filter((entry): entry is OrderHistoryEntry =>
      !!entry && typeof entry === 'object' && typeof entry.code === 'string' && !!entry.code.trim()
      && ['createdAt', 'total', 'trackingLabel'].every(key => entry[key] === undefined || typeof entry[key] === 'string'));
  } catch { /* Recover the previous version's latest order if possible. */ }
  const unique = entries.filter((entry, index) => entries.findIndex(other => other.code === entry.code) === index);
  if (legacyCode?.trim() && !unique.some(entry => entry.code === legacyCode)) unique.push({ code: legacyCode });
  return unique;
}

export function mergeOrderHistory(entries: OrderHistoryEntry[], order: OrderHistoryEntry): OrderHistoryEntry[] {
  return [order, ...entries.filter(entry => entry.code !== order.code)].sort((a, b) =>
    (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0));
}
