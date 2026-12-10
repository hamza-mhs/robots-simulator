// Stage 3: a diode conducts one way. As reverse-polarity protection it costs ~0.7 V and saves the board.
import { MNA_FIDELITY } from '../content/fidelity';
import { P, e12, fmtOhm, fmtV, fmtmA, near, opts, pick, rng, run, vBetween } from './circuit';
import { Battery, Cap, Diode, Dot, Flow, Gnd, Led, Resistor, Scene, Wire } from './Sch';
import type { LabDef } from './types';

/** Battery → (diode | bypass wire) → VCC rail (col 8) → 100 µF cap + LED with resistor. */
export function board(V: number, backwards: boolean, diode: boolean, R = 470, color = 'green') {
  return [
    P('battery', backwards ? ['tn:1', 'tp:1'] : ['tp:1', 'tn:1'], { volts: V, rint: 0.01 }, 'bat'),
    diode ? P('diode', ['tp:5', 'a:8'], {}, 'd') : P('wire', ['tp:5', 'a:8'], {}, 'bypass'),
    P('cap', ['b:8', 'tn:8'], { uF: 100, vmax: 16 }, 'c'),
    P('resistor', ['c:8', 'c:12'], { ohms: R }, 'r'),
    P('led', ['d:12', 'tn:12'], { color }, 'led'),
  ];
}
export function power(V: number, backwards: boolean, diode: boolean) {
  const parts = board(V, backwards, diode);
  const { st, res } = run(parts, 1, { dt: 0.005 });
  return { vcc: vBetween(res, 'e:8', 'tn:30'), iled: Math.abs(res.parts.led?.i ?? 0), capDead: !!st.damage.c, ledDead: !!st.damage.led };
}
/** Settled LED current (50 ms run: the 100 µF capacitor charges in well under a millisecond). */
export const ledCurrent = (V: number, R: number, color: string) => Math.abs(run(board(V, false, true, R, color), 0.05, { dt: 0.001 }).res.parts.led.i);

function BoardScene({ V, backwards, diode, s }: { V: number; backwards: boolean; diode: boolean; s?: ReturnType<typeof power> }) {
  const lit = s ? Math.min(1, s.iled / 0.01) : 0;
  return (
    <Scene label={`${V} V battery ${backwards ? 'backwards' : 'the right way round'}, ${diode ? 'through a protection diode' : 'with the diode bypassed'}, feeding a capacitor and an LED.`}>
      <Wire d="M50 82 V40 H90 M140 40 H300 V60 M300 120 V160 H50 V118 M210 40 V80 M210 120 V160" />
      {!diode && <Wire d="M90 40 H140" />}
      <Flow d="M50 82 V40 H300 V160 H50 Z" ma={s ? s.iled * 1000 : 0} />
      <Battery at={[50, 100]} v={V} flipped={backwards} /><Gnd at={[50, 160]} />
      {diode ? <Diode a={[90, 40]} b={[140, 40]} label="1N4007" /> : <text className="k-lbl" x={115} y={28} textAnchor="middle">bypassed</text>}
      <Cap a={[210, 80]} b={[210, 120]} label="100 µF" side={-1} dead={s?.capDead} />
      <Resistor a={[300, 60]} b={[300, 92]} label="470 Ω" />
      <Led a={[300, 92]} b={[300, 132]} bright={lit} dead={s?.ledDead} />
      <Wire d="M300 132 V160" />
      <Dot at={[210, 40]} /><Dot at={[210, 160]} />
    </Scene>
  );
}

export const diodeProtect: LabDef = {
  id: 'diode-protect', version: 1, title: 'A diode that saves your board', minutes: 10, stage: 3, stageLink: 's2',
  objective: 'Use a diode\'s one-way conduction to protect a circuit from a backwards battery, and account for its voltage drop.',
  prerequisites: ['LED and resistor', 'Capacitor polarity'],
  concepts: ['diode', 'forward-voltage', 'reverse-polarity-protection'],
  misconceptions: ['diode-free-of-loss', 'reversed-supply-harmless'],
  equipmentFree: 'All in the simulator. Never reverse a real electrolytic capacitor on purpose: it can vent.',
  accessibility: 'Damage is reported in words ("capacitor blown") as well as the red cross.',
  fidelity: { ...MNA_FIDELITY, limits: [...MNA_FIDELITY.limits, 'The 1N4007 is a 0.65 V knee plus 0.3 Ω; reverse leakage and breakdown are not modelled'] },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'safe',
      q: 'The battery is clipped on backwards, with the protection diode in place. What happens?',
      options: [{ k: 'lights', label: 'The LED still lights' }, { k: 'safe', label: 'Nothing lights, nothing is damaged' }, { k: 'diode', label: 'The diode burns out' }],
      scene: () => <BoardScene V={9} backwards diode /> },
    { kind: 'experiment', title: 'Test it', task: 'Flip the battery and bypass the diode. Each setting runs for one second.',
      start: { back: false, diode: true },
      controls: [{ key: 'back', label: 'Battery', options: [{ v: false, label: 'Right way' }, { v: true, label: 'Backwards' }] }, { key: 'diode', label: 'Diode', options: [{ v: true, label: 'In place' }, { v: false, label: 'Bypassed' }] }],
      scene: v => <BoardScene V={9} backwards={!!v.back} diode={!!v.diode} s={power(9, !!v.back, !!v.diode)} />,
      measure: v => { const s = power(9, !!v.back, !!v.diode); return { readouts: [['Board supply', fmtV(s.vcc), true], ['LED current', fmtmA(s.iled)], ['Capacitor', s.capDead ? 'blown' : 'fine']], warn: s.capDead ? 'The electrolytic capacitor was reversed and blew. Real ones bulge, leak or vent.' : undefined }; },
      mustSee: [{ label: 'Right way, diode in place', when: v => !v.back && !!v.diode }, { label: 'Backwards, diode in place', when: v => !!v.back && !!v.diode }, { label: 'Backwards, diode bypassed', when: v => !!v.back && !v.diode }],
      result: () => `Right way: the board gets ${fmtV(power(9, false, true).vcc)}, about 0.7 V less than the battery. Backwards with the diode: 0 V, nothing harmed. Backwards without it: the capacitor sees −9 V and fails.` },
    { kind: 'explain', title: 'Why', plain: 'A diode lets current through in one direction only, from its anode to the band on its cathode. The right way round it conducts, but it always keeps about 0.7 V for itself. Backwards, it blocks, so the board simply sees 0 V. That costs you 0.7 V and a little heat all the time, which is why low-voltage designs often use a P-channel MOSFET wired as an "ideal diode" instead.',
      misconception: { ifPredicted: 'diode', text: 'Blocking costs the diode almost nothing: with no current through it, it dissipates no power. A 1N4007 can block up to 1000 V.' },
      maths: ['Board voltage ≈ V_battery − V_diode ≈ 9 − 0.7 = 8.3 V (the model\'s knee is 0.65 V plus 0.3 Ω).', 'Diode power while conducting: P = V_F × I ≈ 0.7 V × 15 mA ≈ 10 mW here; at 1 A it would be 0.7 W.', 'Electrolytic capacitors must never see more than about 1 V backwards.'] },
    { kind: 'challenge', title: 'Size the LED resistor',
      make: s => { const r = rng(s); return { V: pick(r, [5, 6, 9, 12]), color: pick(r, ['red', 'green']) }; },
      prompt: p => <>A <b>{p.V} V</b> supply with the protection diode, and a <b>{p.color}</b> LED. Pick the resistor for <b>5 to 10 mA</b>.</>,
      controls: () => [{ key: 'R', label: 'Resistor', options: opts(e12(100, 4700), fmtOhm) }],
      start: () => ({ R: 100 }),
      scene: (p) => <BoardScene V={+p.V} backwards={false} diode />,
      grade: (p, v) => { const i = ledCurrent(+p.V, +v.R, String(p.color)); const ro: [string, string, boolean?][] = [['LED current', fmtmA(i), true]]; return i > 0.010 ? { ok: false, title: 'Too much current', msg: `${fmtmA(i)}. Pick a bigger resistor.`, readouts: ro } : i < 0.005 ? { ok: false, title: 'Too little current', msg: `${fmtmA(i)}. Pick a smaller resistor.`, readouts: ro } : { ok: true, title: 'Good', msg: `${fmtmA(i)} through the LED.`, readouts: ro }; },
      hints: p => ['The diode and the LED both keep some voltage for themselves.', `The resistor gets V − 0.7 (diode) − ${p.color === 'red' ? '1.8' : '2.0'} (LED).`, `${p.V} − 0.7 − ${p.color === 'red' ? '1.8' : '2.0'} = ${(+p.V - 0.7 - (p.color === 'red' ? 1.8 : 2.0)).toFixed(1)} V. Divide by 0.010 A for the smallest resistor, by 0.005 A for the largest.`],
      worked: p => { const ok = e12(100, 4700).filter(R => { const i = ledCurrent(+p.V, R, String(p.color)); return i >= 0.005 && i <= 0.010; }); return `Any of ${ok.map(fmtOhm).join(', ')} gives 5–10 mA.`; } },
    { kind: 'numeric', title: 'New situation', unit: 'V', placeholder: 'e.g. 3.0', q: 'A 3.3 V supply goes through a series protection diode that drops about 0.7 V. How much voltage is left for the circuit?',
      grade: n => (n >= 2.5 && n <= 2.75) ? { ok: true, title: 'Correct', msg: '3.3 − 0.7 ≈ 2.6 V. That\'s too low for many 3.3 V chips, which is why ideal-diode MOSFETs exist.' }
        : near(n, 3.3, 0.02) ? { ok: false, title: 'The diode isn\'t free', msg: 'A conducting diode keeps about 0.7 V for itself.' }
        : near(n, 0.7, 0.1) ? { ok: false, title: 'That\'s the diode\'s share', msg: 'The question asks what\'s left for the circuit.' }
        : { ok: false, title: 'Not quite', msg: 'Subtract the diode\'s drop from the supply.' } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: how does a series diode protect against a backwards battery?', nudge: 'Close. Mention the direction current can flow.',
      mention: [/one way|direction|block|backward|revers/i, /current|flow|conduct/i], model: 'A diode only lets current flow one way, so with the battery backwards it blocks and the circuit sees no voltage.' },
  ],
  sources: [{ label: '1N4001–1N4007 datasheet (e.g. onsemi): V_F ≈ 0.93 V max at 1 A, V_RRM 1000 V for the 1N4007', href: 'https://www.onsemi.com/pdf/datasheet/1n4001-d.pdf' }, { label: 'Reverse-polarity protection with diodes and MOSFETs (TI application report SLVA139)' }],
  limitations: ['Diode: 0.65 V knee + 0.3 Ω. A real 1N4007 drops ~0.7 V at 10 mA and up to 0.93 V at 1 A.', 'Capacitor failure is a time-over-threshold rule (about 0.3 s beyond −1 V).', 'Ideal battery and wires.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'Right way round: the board gets 9 V minus about 0.66 V', holds: () => { const s = power(9, false, true); return s.vcc > 8.25 && s.vcc < 8.4 && s.iled > 0.01; } },
    { claim: 'Backwards with the diode: the board sees ~0 V and nothing is damaged', holds: () => { const s = power(9, true, true); return Math.abs(s.vcc) < 0.05 && !s.capDead && s.iled < 1e-6; } },
    { claim: 'Backwards without the diode: the capacitor blows within 1 s', holds: () => power(9, true, false).capDead },
    { claim: 'LED current = (V − diode − LED knee) / (R + 10 Ω + 0.3 Ω) within 2 %', holds: () => near(ledCurrent(9, 470, 'green'), (9 - 0.65 - 2.0) / (470 + 10 + 0.3), 0.02) },
  ],
};
