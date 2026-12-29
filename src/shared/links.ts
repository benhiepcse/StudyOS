/** Một đoạn chữ thường, hoặc một địa chỉ bấm được. */
export type Piece = { text: string; href?: string };

const ADDRESS = /https?:\/\/[^\s<>"“”]+|(?<![\w@.\/-])(?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|app|vn|edu|me|co)(?:\/[^\s<>"“”]*)?(?![\w@.-]*@)/giu;

/** Tách địa chỉ khỏi chữ người ta gõ. Chữ hiện ra luôn chính là địa chỉ, nên không ai giấu được một địa chỉ sau một chữ khác. */
export function splitLinks(text: string): Piece[] {
  const pieces: Piece[] = [];
  let from = 0;
  for (const match of text.matchAll(ADDRESS)) {
    let shown = match[0].replace(/[.,;:!?'’…]+$/u, "");
    // Dấu ngoặc đóng thuộc về câu, trừ khi địa chỉ có cả ngoặc mở.
    while (/[)\]}]$/.test(shown) && !/[([{]/.test(shown)) shown = shown.slice(0, -1).replace(/[.,;:!?'’…]+$/u, "");
    const href = /^https?:/i.test(shown) ? shown : `https://${shown}`;
    if (!URL.canParse(href)) continue;
    if (match.index > from) pieces.push({ text: text.slice(from, match.index) });
    pieces.push({ text: shown, href });
    from = match.index + shown.length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from) });
  return pieces;
}
