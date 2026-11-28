/** Helpers for fixed-width (thermal printer style) text layouts. */
export function makeLayout(width: number) {
  const center = (s: string) =>
    s.length >= width ? s : ' '.repeat(Math.floor((width - s.length) / 2)) + s;
  const row = (left: string, right: string) => {
    const room = width - right.length - 1;
    const l = left.length > room ? `${left.slice(0, Math.max(0, room - 2))}..` : left;
    return l + ' '.repeat(Math.max(1, width - l.length - right.length)) + right;
  };
  const rule = (ch = '-') => ch.repeat(width);
  const wrap = (s: string, w = width): string[] => {
    const lines: string[] = [];
    let cur = '';
    for (const word of s.split(/\s+/).filter(Boolean)) {
      if (cur && cur.length + 1 + word.length > w) {
        lines.push(cur);
        cur = word;
      } else {
        cur = cur ? `${cur} ${word}` : word;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  };
  return { center, row, rule, wrap };
}
