/**
 * Minimal ESC/POS encoder for 80 mm thermal printers (Epson/Star compatible).
 * Receipts are plain text with a few formatting commands, so the same bytes work on a real
 * printer (TCP port 9100) and in the virtual printer used for training.
 */
const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

export interface EscPosOptions {
  /** Index of the first lines to print big and bold (business name, document title). */
  headlineLines?: number;
  cut?: boolean;
  openDrawer?: boolean;
}

/** Printers speak a code page, not Unicode: keep ASCII and swap common symbols. */
function toPrinterAscii(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00d7/g, 'x')
    .replace(/\u2026/g, '...')
    .replace(/\u00a3/g, 'GBP ')
    .replace(/\u20ac/g, 'EUR ')
    .replace(/[^\x20-\x7e\n]/g, '?');
}

export function escposFromText(text: string, opts: EscPosOptions = {}): Uint8Array {
  const bytes: number[] = [ESC, 0x40]; // initialise
  const push = (...b: number[]) => bytes.push(...b);
  const lines = toPrinterAscii(text).split('\n');
  const headline = opts.headlineLines ?? 0;

  lines.forEach((line, i) => {
    const big = i < headline;
    if (big) push(ESC, 0x45, 1, GS, 0x21, 0x11); // bold + double width/height
    for (const ch of line) push(ch.charCodeAt(0));
    push(LF);
    if (big) push(ESC, 0x45, 0, GS, 0x21, 0x00);
  });

  push(LF, LF, LF); // feed past the cutter
  if (opts.cut !== false) push(GS, 0x56, 0x42, 0x00); // partial cut
  if (opts.openDrawer) push(ESC, 0x70, 0x00, 0x19, 0xfa); // drawer kick on pin 2
  return Uint8Array.from(bytes);
}

/** Kick the cash drawer without printing. */
export function escposOpenDrawer(): Uint8Array {
  return Uint8Array.from([ESC, 0x40, ESC, 0x70, 0x00, 0x19, 0xfa]);
}

/** Strips control sequences so a virtual printer can show what would be printed. */
export function escposToText(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] as number;
    if (b === ESC) {
      i += bytes[i + 1] === 0x40 ? 1 : bytes[i + 1] === 0x70 ? 4 : 2;
    } else if (b === GS) {
      i += bytes[i + 1] === 0x56 ? 3 : 2;
    } else if (b === LF) {
      out += '\n';
    } else if (b >= 0x20 && b < 0x7f) {
      out += String.fromCharCode(b);
    }
  }
  return out.replace(/\n{3,}$/g, '\n').trimEnd();
}
