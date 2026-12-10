// Stage 5 (time and state): a real button chatters; a sketch must decide what counts as one press.
import { near, opts, pick, rng } from './circuit';
import { count, flips, level, type Method, type Presses } from './models/bounce';
import { Plot } from './Plot';
import { Scene } from './Sch';
import type { LabDef } from './types';

const D = [0, 2, 5, 10, 20, 50, 100];
const METHODS: { v: Method; label: string }[] = [
  { v: 'naive', label: 'Count every change to LOW' },
  { v: 'lockout', label: 'Accept a change, then ignore the pin for D ms' },
  { v: 'stable', label: 'Accept a change once the pin has been steady for D ms' },
];
const NORMAL: Presses = { at: [20, 270, 520, 770, 1020], holdMs: 120, bounceMs: 6, seed: 3 };
const FAST: Presses = { at: [20, 100, 180, 260, 340], holdMs: 40, bounceMs: 6, seed: 3 };

function BounceScene({ p, method, d, show = true }: { p: Presses; method: Method; d: number; show?: boolean }) {
  const fl = flips(p), r = count(p, method, d);
  // zoom on the first press: 10 ms before to 30 ms after
  const t0 = p.at[0] - 5, t1 = p.at[0] + 35;
  const pts: [number, number][] = [];
  for (let t = t0; t <= t1; t += 0.05) pts.push([t, level(fl, t)]);
  const lat = r.latency[0];
  return (
    <Scene label={`First press, zoomed to 40 ms: the contact chatters for up to ${p.bounceMs} ms. ${show ? `This method counted ${r.counted} presses for ${p.at.length} real ones; the first was counted ${Number.isFinite(lat) ? lat + ' ms' : 'never'} after the first touch.` : ''}`} h={205}>
      <Plot x0={t0} x1={t1} y0={-0.2} y1={1.2} top={20} h={110} yTicks={[[1, 'HIGH'], [0, 'LOW']]} xLabel="40 ms"
        marks={show ? r.at.filter(t => t >= t0 && t <= t1).map((t, i) => ({ x: t, label: i ? '+1' : 'count' })) : []}
        series={[{ pts, step: true }]} />
      <text className="k-lbl" x={170} y={160} textAnchor="middle">{p.at.length} real presses, {p.holdMs} ms each, {p.at[1] - p.at[0]} ms apart</text>
      {show && <text className="k-lbl" x={170} y={182} textAnchor="middle" style={{ fontSize: 15, fontWeight: 700 }}>counted: {r.counted}</text>}
    </Scene>
  );
}

export const buttonBounce: LabDef = {
  id: 'button-bounce', version: 1, title: 'One press, many clicks: debouncing', minutes: 14, stage: 5, stageLink: 's3',
  objective: 'Explain contact bounce, compare two debounce methods, and choose a debounce time that neither double-counts nor misses presses.',
  prerequisites: ['Buttons, pull-ups and floating inputs'],
  concepts: ['contact-bounce', 'debounce', 'state', 'latency', 'sampling'],
  misconceptions: ['a-press-is-one-clean-edge', 'longer-debounce-is-always-safer'],
  equipmentFree: 'All in the simulator. With a kit: a push button to GND on pin 2 with INPUT_PULLUP, and a sketch that counts presses on the Serial Monitor.',
  accessibility: 'Counts and delays are printed for every setting; the zoomed waveform is a supplement.',
  fidelity: {
    tier: 'behavioral',
    model: 'The pin is sampled every 1 ms. Each press and release chatters 2–6 extra times within the bounce time (seeded, so runs repeat), then settles. Three counting methods run on the samples.',
    limits: ['Bounce time and pattern are illustrative. Ganssle measured an average of about 1.6 ms across many switches, but one pushbutton bounced for 157 ms; wear changes it too', 'No electrical noise or slow edges', 'Polling only; interrupts are not modelled'],
  },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'more',
      q: 'A sketch adds 1 every time the pin goes from HIGH to LOW. You press the button 5 times. The count will be…',
      options: [{ k: 'five', label: 'Exactly 5' }, { k: 'more', label: 'More than 5' }, { k: 'fewer', label: 'Fewer than 5' }],
      scene: () => <BounceScene p={NORMAL} method="naive" d={0} show={false} /> },
    { kind: 'experiment', title: 'Count the presses', task: 'Five presses. Try counting every edge, then each debounce method with different times. Watch the count and the delay.',
      start: { method: 'naive', d: 0, fast: false },
      controls: [
        { key: 'method', label: 'Method', options: METHODS.map(m => ({ v: m.v, label: m.label })) },
        { key: 'd', label: 'D (ms)', options: opts(D, d => d + ' ms') },
        { key: 'fast', label: 'Presses', options: [{ v: false, label: 'Normal (250 ms apart)' }, { v: true, label: 'Quick taps (80 ms apart, 40 ms long)' }] },
      ],
      scene: v => <BounceScene p={v.fast ? FAST : NORMAL} method={v.method as Method} d={+v.d} />,
      measure: v => { const p = v.fast ? FAST : NORMAL, r = count(p, v.method as Method, +v.d); const worst = Math.max(...r.latency); return { readouts: [['Counted', `${r.counted} of ${p.at.length}`, true], ['Slowest response', Number.isFinite(worst) ? worst + ' ms' : 'a press was missed']], good: r.counted === p.at.length ? 'Every press counted once.' : undefined, warn: r.counted > p.at.length ? 'Bounces counted as extra presses.' : r.counted < p.at.length ? 'Presses missed.' : undefined }; },
      mustSee: [{ label: 'every edge', when: v => v.method === 'naive' }, { label: 'stable, 20 ms', when: v => v.method === 'stable' && v.d === 20 }, { label: 'quick taps, stable 50 ms', when: v => v.method === 'stable' && v.d === 50 && v.fast === true }],
      result: () => `Every edge: ${count(NORMAL, 'naive', 0).counted} for 5 presses. Stable for 20 ms: 5, each about ${Math.max(...count(NORMAL, 'stable', 20).latency)} ms late. Quick taps with 50 ms: ${count(FAST, 'stable', 50).counted}, because each tap is shorter than 50 ms.` },
    { kind: 'explain', title: 'Why', plain: 'Metal contacts don\'t close cleanly: they hit, spring apart and hit again for a few milliseconds. The Uno samples far faster than that, so it sees every chatter as a new press. Debouncing means deciding when the pin has really changed. "Steady for D ms" waits until the chatter stops, which adds delay. "Accept, then ignore for D ms" reacts at once and ignores the chatter that follows. Either way, D must be longer than the bounce and shorter than the quickest real press or gap.',
      misconception: { ifPredicted: 'five', text: 'One press is not one clean edge. At 1 ms sampling the chatter looks like several presses.' },
      maths: ['Wait-until-steady: delay = bounce time + D (here up to 6 + 20 = 26 ms).', 'Accept-then-ignore: reacts on the first touch, but D must outlast the bounce on both press and release.', 'Both: bounce < D < shortest press (and shortest gap between presses).'] },
    { kind: 'challenge', title: 'Pick a debounce',
      make: s => { const r = rng(s); const gap = pick(r, [60, 80, 120, 200]); return { bounce: pick(r, [3, 5, 8, 12]), gap, hold: Math.round(gap * 0.45), limit: pick(r, [15, 30]), seed: s }; },
      prompt: p => <>This button bounces for up to <b>{p.bounce} ms</b>. A player taps as fast as <b>every {p.gap} ms</b>, each tap {p.hold} ms long. Count every tap exactly once, and respond within <b>{p.limit} ms</b> of the first touch.</>,
      controls: () => [{ key: 'method', label: 'Method', options: METHODS.map(m => ({ v: m.v, label: m.label })) }, { key: 'd', label: 'D', options: opts(D, d => d + ' ms') }],
      start: () => ({ method: 'naive', d: 0 }),
      scene: (p, v, checked) => <BounceScene p={pres(p)} method={v.method as Method} d={+v.d} show={checked} />,
      grade: (p, v) => {
        const r = count(pres(p), v.method as Method, +v.d), worst = Math.max(...r.latency);
        if (r.counted === 5 && worst <= +p.limit) return { ok: true, title: 'Clean', msg: `5 of 5, slowest response ${worst} ms.` };
        if (r.counted > 5) return { ok: false, title: 'Double counts', msg: `${r.counted} counted: D is shorter than the bounce.` };
        if (r.counted < 5) return { ok: false, title: 'Missed taps', msg: `${r.counted} counted: D is longer than a tap or a gap.` };
        return { ok: false, title: 'Too slow', msg: `All 5 counted, but the slowest took ${worst} ms (limit ${p.limit} ms). Wait-until-steady adds the bounce time plus D.` };
      },
      hints: p => ['D has to be longer than the bounce.', `D also has to be shorter than a tap (${p.hold} ms).`, `Wait-until-steady responds after bounce + D; accept-then-ignore responds at the first touch.`],
      worked: p => { const ok = METHODS.flatMap(m => D.filter(d => { const r = count(pres(p), m.v, d); return r.counted === 5 && Math.max(...r.latency) <= +p.limit; }).map(d => `${m.v === 'lockout' ? 'accept-then-ignore' : m.v === 'stable' ? 'wait-until-steady' : 'every edge'} ${d} ms`)); return `These work: ${ok.join(', ')}.`; } },
    { kind: 'numeric', title: 'New situation', unit: 'ms', placeholder: 'e.g. 20',
      q: 'A button bounces for up to 8 ms. You debounce with "wait until steady for 15 ms". What is the longest delay from first touch to the press being counted?',
      grade: n => (n >= 22 && n <= 24) ? { ok: true, title: 'Correct', msg: 'Up to 8 ms of chatter, then 15 ms of steady: about 23 ms.' }
        : near(n, 15, 0.05) ? { ok: false, title: 'Almost', msg: 'The 15 ms only starts once the chatter has stopped.' }
        : near(n, 8, 0.05) ? { ok: false, title: 'Almost', msg: 'Then it still has to stay steady for 15 ms.' }
        : { ok: false, title: 'Not quite', msg: 'Delay = bounce time + steady time.' } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: why does a button need debouncing, and what limits the debounce time?', nudge: 'Close. Mention the contacts bouncing, and that D must sit between the bounce time and the quickest press.',
      mention: [/bounc|chatter|spring/i, /longer|shorter|between|quick|fast|miss|delay/i], model: 'The contacts bounce for a few milliseconds, which the board sees as several presses, so you ignore changes for longer than the bounce but shorter than the quickest real press.' },
  ],
  sources: [{ label: 'Jack Ganssle, "A Guide to Debouncing" (measured bounce on real switches)', href: 'https://www.ganssle.com/debouncing.htm' }, { label: 'Arduino example: Debounce on a Pushbutton', href: 'https://docs.arduino.cc/built-in-examples/digital/Debounce/' }],
  limitations: ['Bounce patterns are generated, not recorded from a switch; measure your own with a scope or a fast sampling sketch.', 'Real presses vary in length; the challenge uses evenly spaced taps.', 'Hardware debouncing (RC filter + Schmitt trigger) is not covered here.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'Counting every edge counts far more than 5 presses (bounce on press and release)', holds: () => count(NORMAL, 'naive', 0).counted > 5 },
    { claim: 'Wait-until-steady 20 ms counts exactly 5, each within bounce + 20 ms (≤ 26 ms)', holds: () => { const r = count(NORMAL, 'stable', 20); return r.counted === 5 && Math.max(...r.latency) <= 26 && Math.min(...r.latency) >= 20; } },
    { claim: 'Accept-then-ignore 20 ms counts exactly 5 and reacts at the first touch (0 ms)', holds: () => { const r = count(NORMAL, 'lockout', 20); return r.counted === 5 && Math.max(...r.latency) === 0; } },
    { claim: 'A debounce longer than the taps (50 ms vs 40 ms taps) misses them', holds: () => count(FAST, 'stable', 50).counted < 5 },
    { claim: 'A debounce shorter than the bounce (2 ms vs 6 ms) still double-counts', holds: () => count(NORMAL, 'lockout', 2).counted > 5 && count(NORMAL, 'stable', 2).counted > 5 },
  ],
};
const pres = (p: Record<string, unknown>): Presses => ({ at: Array.from({ length: 5 }, (_, i) => 20 + i * +(p.gap as number)), holdMs: +(p.hold as number), bounceMs: +(p.bounce as number), seed: +(p.seed as number) });
