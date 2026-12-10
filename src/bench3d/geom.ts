// Breadboard ↔ 3D coordinates. The 2D board's layout (src/engine/board.ts) uses 20 units per 2.54 mm hole
// pitch, so the 3D bench is the same board at true scale: 1 world unit = 1 mm, Y up, board top at y = 0.
import * as THREE from 'three';
import { BOARD_X, COLS, PITCH, ROWY, hx, isUno, nearestHole, parseHole, stripOf, unoName, ROWS, type Hole } from '../engine/board';

export const K = 2.54 / PITCH;              // mm per layout unit
export const CX = BOARD_X + (COLS + 1) / 2 * PITCH;   // layout centre of the hole field
export const CY = (ROWY.tp + ROWY.bp) / 2;
export const BB = { x0: (hx(1) - 26 - CX) * K, x1: (hx(COLS) + 26 - CX) * K, z0: (ROWY.tp - 26 - CY) * K, z1: (ROWY.bp + 26 - CY) * K, h: 8.5 };

// ── Arduino Uno R3 (real header positions, mm from the board's left edge with USB on the left) ──
export const UNO = { w: 68.58, d: 53.34, cx: 0, cz: BB.z1 + 8 + 53.34 / 2, pcbY: -BB.h + 2.4, headerTop: -BB.h + 2.4 + 1.6 + 8.5 };
const UNO_X: Record<string, number> = {
  GND1: 26.42, D13: 28.96, D12: 31.5, D11: 34.04, D10: 36.58, D9: 39.12, D8: 41.66,
  D7: 45.72, D6: 48.26, D5: 50.8, D4: 53.34, D3: 55.88, D2: 58.42, D1: 60.96, D0: 63.5,
  '3V3': 35.56, '5V': 38.1, GND2: 40.64, GND3: 43.18, A0: 50.8, A1: 53.34, A2: 55.88, A3: 58.42, A4: 60.96, A5: 63.5,
};
const UNO_TOPROW = new Set(['GND1', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0']);
export const UNO_PINS = Object.keys(UNO_X);
export function unoPin3(name: string): THREE.Vector3 {
  const x = UNO.cx - UNO.w / 2 + (UNO_X[name] ?? 0);
  const z = UNO.cz - UNO.d / 2 + (UNO_TOPROW.has(name) ? 2.54 : UNO.d - 2.54);
  return new THREE.Vector3(x, UNO.headerTop, z);
}

/** Top-surface point of a hole (breadboard or Uno header socket). */
export function hole3(h: Hole): THREE.Vector3 {
  if (isUno(h)) return unoPin3(unoName(h));
  const { row, col } = parseHole(h);
  return new THREE.Vector3((hx(col) - CX) * K, 0, (ROWY[row] - CY) * K);
}

/** Nearest breadboard hole to a point on the board top (null if off the hole field). */
export function holeAt(x: number, z: number): Hole | null {
  return nearestHole(x / K + CX, z / K + CY);
}
export function unoPinAt(x: number, z: number): Hole | null {
  let best: string | null = null, bd = 1.7 * 1.7;
  for (const n of UNO_PINS) { const p = unoPin3(n); const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
  return best ? 'uno:' + best : null;
}

/** Every hole on the same internal strip (what lights up when you hover). */
export function stripHoles(h: Hole): Hole[] {
  const s = stripOf(h);
  if (isUno(h)) return s === 'uno:GND' ? ['uno:GND1', 'uno:GND2', 'uno:GND3'] : [h];
  const out: Hole[] = [];
  for (const r of ROWS) for (let c = 1; c <= COLS; c++) { const x = `${r}:${c}`; if (stripOf(x) === s) out.push(x); }
  return out;
}
