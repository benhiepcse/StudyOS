/** Từ `from` đến ngay trước `to`, tính bằng phút từ epoch. */
export type Span = { from: number; to: number };

export const minuteOf = (iso: string) => Date.parse(iso) / 60_000;
export const isoOf = (minute: number) => new Date(minute * 60_000).toISOString();

/** Xếp theo giờ và nối các khoảng chạm nhau. */
export function merge(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const { from, to } of spans.filter((span) => span.to > span.from).sort((a, b) => a.from - b.from)) {
    const last = out.at(-1);
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else out.push({ from, to });
  }
  return out;
}

/** `spans` trừ `holes`. Cả hai đã qua `merge`. */
export function subtract(spans: Span[], holes: Span[]): Span[] {
  const out: Span[] = [];
  let first = 0;
  for (const span of spans) {
    while (first < holes.length && holes[first]!.to <= span.from) first++;
    let from = span.from;
    for (let i = first; i < holes.length && holes[i]!.from < span.to; i++) {
      if (holes[i]!.from > from) out.push({ from, to: holes[i]!.from });
      from = Math.max(from, holes[i]!.to);
    }
    if (from < span.to) out.push({ from, to: span.to });
  }
  return out;
}

export const withinSpan = (inner: Span, outer: Span) => inner.from >= outer.from && inner.to <= outer.to;

export const clip = (spans: Span[], { from, to }: Span): Span[] =>
  spans.map((span) => ({ from: Math.max(span.from, from), to: Math.min(span.to, to) })).filter((span) => span.to > span.from);
