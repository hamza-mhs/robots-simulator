import type { Kind } from '../engine/parts';

// Schematic symbols: the toolbox teaches the symbol alongside the physical part.
const S: Record<Kind, string> = {
  uno: 'M4 5h20v14H4z M9 9h10v6H9z M7 5v-3 M11 5v-3 M15 5v-3 M19 5v-3 M7 19v3 M11 19v3 M15 19v3 M19 19v3',
  ic: 'M7 3h14v18H7z M12 3a2 2 0 0 0 4 0 M3 7h4 M3 12h4 M3 17h4 M21 7h4 M21 12h4 M21 17h4',
  ntc: 'M2 12h5 l2 -4 l3 8 l3 -8 l3 8 l3 -8 l2 4 h5 M7 20l14 -16 M21 4h-3',
  sonar: 'M3 6h22v12H3z M9 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M19 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  servo: 'M4 7h16v10H4z M20 12h4 M22 9v6 M7 17v4 M10 17v4 M13 17v4',
  hbridge: 'M5 3h18v18H5z M9 3v18 M19 3v18 M9 8h10 M9 16h10 M14 10v4',
  battery: 'M2 12h10 M12 5v14 M16 8v8 M16 12h10 M5 4h4 M7 2v4',
  resistor: 'M2 12h5 l2 -5 l3 10 l3 -10 l3 10 l3 -10 l2 5 h5',
  led: 'M2 12h7 M9 6l8 6-8 6z M17 6v12 M17 12h7 M18 4l3 -3 M21 6l3 -3',
  diode: 'M2 12h7 M9 6l8 6-8 6z M17 6v12 M17 12h7',
  zener: 'M2 12h7 M9 6l8 6-8 6z M15 5l2 1v12l2 1 M17 12h7',
  wire: 'M2 12h24',
  switch: 'M2 12h6 M8 12l11 -6 M20 12h6',
  button: 'M2 16h6 M20 16h6 M7 12h14 M14 12v-6 M10 6h8',
  pot: 'M2 14h4 l2 -4 l3 8 l3 -8 l3 8 l3 -8 l2 4 h4 M14 2v8 M11 7l3 3 3-3',
  cap: 'M2 12h9 M11 5v14 M16 5v14 M16 12h10 M5 7h3 M6.5 5.5v3',
  fuse: 'M2 12h5 M7 9h14v6H7z M7 12h14 M21 12h5',
  npn: 'M14 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M2 12h8 M10 7v10 M10 9l7 -6 M10 15l7 6 M15 18l2 3-3 0',
  pnp: 'M14 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M2 12h8 M10 7v10 M10 9l7 -6 M10 15l7 6 M11.5 16.3l2.3 0.3 M11.5 16.3l0.9 2.3', // arrow on the emitter points IN
  vreg: 'M7 6h14v12H7z M2 10h5 M21 10h5 M14 18v4 M10 13h2 M16 13h2',
  nmos: 'M2 16h7 M9 8v8 M12 6v4 M12 11v2 M12 14v4 M12 8h8v-6 M12 16h8v6 M12 12h4 M16 12l-2 -2 M16 12l-2 2',
  motor: 'M14 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0 M2 12h4 M22 12h4 M11 15v-6l3 4 3-4v6',
  buzzer: 'M2 16h6 M20 16h6 M8 16v-8h12v8 M8 8a6 6 0 0 1 12 0',
  ldr: 'M2 12h5 l2 -4 l3 8 l3 -8 l3 8 l3 -8 l2 4 h5 M6 2l4 4 M10 2l4 4',
};

export default function Symbol({ kind, size = 28 }: { kind: Kind; size?: number }) {
  return (
    <svg viewBox="0 0 28 24" width={size} height={size * 24 / 28} className="sym" aria-hidden>
      <path d={S[kind]} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
