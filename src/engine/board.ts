// Breadboard geometry and connectivity.
// A half-size+ breadboard: 30 columns, rows a–e (top half) and f–j (bottom half),
// plus a +/− power rail pair along the top and the bottom.
//
// Connectivity rule (how a real breadboard is built inside):
//   • Each column's a–e holes share one metal clip  → strip "12T"
//   • Each column's f–j holes share another clip     → strip "12B"
//   • The centre gap separates T from B (that's where DIP chips straddle)
//   • Each rail row is one long clip along the whole board → strip "tp", "tn", "bp", "bn"

export const COLS = 30;
export const ROWS = ['tp', 'tn', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'bn', 'bp'] as const;
export type Row = (typeof ROWS)[number];
export const RAILS: Row[] = ['tp', 'tn', 'bn', 'bp'];

// SVG layout (viewBox units)
export const BOARD_X = 110;
export const PITCH = 20;
export const ROWY: Record<Row, number> = {
  tp: 46, tn: 66, a: 116, b: 136, c: 156, d: 176, e: 196,
  f: 256, g: 276, h: 296, i: 316, j: 336, bn: 386, bp: 406,
};
export const VIEW_W = BOARD_X + COLS * PITCH + 40;
export const VIEW_H = 450;

export type Hole = string; // "c:12"

export const hole = (row: Row, col: number): Hole => `${row}:${col}`;
// ── Arduino Uno headers (drawn below the breadboard when an Uno is on the bench) ──
// Holes are "uno:<name>". All GND pins share one net.
export const UNO_Y = 470; // top edge of the Uno drawing
export const UNO_TOP = ['GND1', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', '', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'];
export const UNO_BOT = ['3V3', '5V', 'GND2', 'GND3', '', '', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
const UNO_X0 = BOARD_X + 150;
export const UNO_XY: Record<string, [number, number]> = (() => {
  const m: Record<string, [number, number]> = {};
  UNO_TOP.forEach((n, i) => { if (n) m[n] = [UNO_X0 + 40 + i * PITCH, UNO_Y + 22]; });
  UNO_BOT.forEach((n, i) => { if (n) m[n] = [UNO_X0 + 120 + i * PITCH, UNO_Y + 168]; });
  return m;
})();
export const UNO_BOX = { x: UNO_X0, y: UNO_Y, w: 400, h: 190 };
export const isUno = (h: Hole) => h.startsWith('uno:');
export const unoName = (h: Hole) => h.slice(4);
export const PWM_PINS = [3, 5, 6, 9, 10, 11];
/** Arduino pin number → header name (0–13 → D0–D13, 14–19 → A0–A5). */
export const pinName = (n: number) => (n < 14 ? 'D' + n : 'A' + (n - 14));

export function parseHole(h: Hole): { row: Row; col: number } {
  const [r, c] = h.split(':');
  return { row: r as Row, col: +c };
}
export const hx = (col: number) => BOARD_X + col * PITCH;
export function holeXY(h: Hole): [number, number] {
  if (isUno(h)) return UNO_XY[unoName(h)] ?? [0, 0];
  const { row, col } = parseHole(h);
  return [hx(col), ROWY[row]];
}

/** Which internal metal strip a hole belongs to. Two holes conduct iff same strip. */
export function stripOf(h: Hole): string {
  if (isUno(h)) return unoName(h).startsWith('GND') ? 'uno:GND' : h;
  const { row, col } = parseHole(h);
  if (RAILS.includes(row)) return row;
  return col + ('abcde'.includes(row) ? 'T' : 'B');
}

/** Human description of a strip, used in hints and diagnostics. */
export function stripName(s: string): string {
  const rails: Record<string, string> = {
    tp: 'top + rail', tn: 'top − rail', bp: 'bottom + rail', bn: 'bottom − rail',
  };
  if (rails[s]) return rails[s];
  if (s.startsWith('uno:')) return `Uno pin ${s.slice(4)}`;
  const col = parseInt(s, 10);
  return `column ${col} (${s.endsWith('T') ? 'rows a–e' : 'rows f–j'})`;
}

export function allHoles(): Hole[] {
  const out: Hole[] = [];
  for (const r of ROWS) for (let c = 1; c <= COLS; c++) out.push(hole(r, c));
  return out;
}

/** Snap an SVG point to the nearest hole (or null if too far away). */
export function nearestHole(x: number, y: number): Hole | null {
  let best: Hole | null = null;
  let bd = 12 * 12;
  const col = Math.round((x - BOARD_X) / PITCH);
  if (col < 1 || col > COLS) return null;
  for (const r of ROWS) {
    const d = (ROWY[r] - y) ** 2 + (hx(col) - x) ** 2;
    if (d < bd) { bd = d; best = hole(r, col); }
  }
  return best;
}

/** The hole n columns to the right in the same row (for 3-leg parts). */
export function shiftHole(h: Hole, dc: number): Hole | null {
  if (isUno(h)) return null;
  const { row, col } = parseHole(h);
  const c = col + dc;
  return c >= 1 && c <= COLS ? hole(row, c) : null;
}
