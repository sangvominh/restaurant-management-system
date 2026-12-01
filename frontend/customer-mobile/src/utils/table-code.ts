/** Accept a printed table code, or a QR menu/deep link with a table query parameter. Never navigate to the scanned host. */
export function parseTableCode(raw: string): string {
  if (raw.length > 2048) throw new Error('Mã QR không hợp lệ.');
  // Copy/paste from rich text can introduce invisible characters or quote wrappers.
  let code = raw.normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').trim();
  const quotePairs = [['"', '"'], ["'", "'"], ['“', '”'], ['‘', '’']];
  if (quotePairs.some(([start, end]) => code.startsWith(start) && code.endsWith(end))) {
    code = code.slice(1, -1).trim();
  }
  if (code.includes('://')) {
    let url: URL;
    try { url = new URL(code); } catch { throw new Error('Đường dẫn QR không hợp lệ.'); }
    if (!['http:', 'https:', 'customermobile:', 'exp:', 'exps:'].includes(url.protocol)) throw new Error('Định dạng QR không được hỗ trợ.');
    code = (url.searchParams.get('table') ?? url.searchParams.get('tableCode') ?? '').trim();
    if (!code) throw new Error('QR chứa đường dẫn nhưng chưa có mã bàn. Hãy tạo QR dạng văn bản BBQ-A01 hoặc link có ?table=BBQ-A01.');
  }
  if (!code || code.length > 60 || /[\s/?#<>]/.test(code)) throw new Error('QR phải chứa mã bàn hoặc đường dẫn có ?table=MÃ_BÀN.');
  return code;
}
