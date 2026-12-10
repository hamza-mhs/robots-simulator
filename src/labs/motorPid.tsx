// Stage 10 (motion and control): keep a motor at a set speed with an encoder and PID, against a load.
import { near, opts, pick, rng } from './circuit';
import { MAX_RPM, MOTOR, metrics, simulate, type Gains, type Metrics, type Run } from './models/motor';
import { Plot } from './Plot';
import { Scene } from './Sch';
import type { LabDef } from './types';

const KP = [0.5, 1, 2, 3, 5, 8, 12], KI = [0, 10, 20, 40, 80], KD = [0, 0.02, 0.05];
const LOAD_AT = 1.2;
const memo = new Map<string, { r: Run; m: Metrics }>();
function run(target: number, g: Gains): { r: Run; m: Metrics } {
  const k = `${target}|${g.kp}|${g.ki}|${g.kd}`;
  const hit = memo.get(k); if (hit) return hit;
  const r = simulate(target, g, 2, LOAD_AT), m = metrics(target, r, LOAD_AT);
  const out = { r, m }; memo.set(k, out); return out;
}
const gains = (v: Record<string, unknown>): Gains => ({ kp: +(v.kp as number), ki: +(v.ki as number), kd: +(v.kd as number) });
/** The challenge's objective, also used by the experiment's verdict line. */
function meets(target: number, g: Gains) {
  const { m } = run(target, g);
  return m.settle !== null && m.settle <= 0.5 && m.overshootPct <= 10 && !m.oscillating && m.recovered;
}

function SpeedScene({ target, g, show = true }: { target: number; g: Gains; show?: boolean }) {
  const { r, m } = run(target, g);
  const yMax = 200;
  return (
    <Scene label={`Target ${target} rpm with Kp ${g.kp}, Ki ${g.ki}, Kd ${g.kd}: settles near ${m.steady.toFixed(0)} rpm, overshoot ${m.overshootPct.toFixed(0)} %, ${m.oscillating ? 'oscillating' : 'steady'}; load added at ${LOAD_AT} s.`} h={200}>
      <Plot x1={2} y0={0} y1={yMax} h={150} yTicks={[[0, '0'], [100, '100'], [200, '200 rpm']]} xLabel="2 s" marks={[{ x: LOAD_AT, label: 'load' }]}
        series={[
          { pts: [[0, target], [2, target]], cls: 'old' },
          ...(show ? [{ pts: r.t.map((t, i) => [t, r.pwm[i] / 255 * yMax] as [number, number]), cls: 'faint', step: true }, { pts: r.t.map((t, i) => [t, r.w[i]] as [number, number]) }] : []),
        ]} />
      <text className="k-lbl" x={44} y={192}>— speed   - - target   ▭ PWM (0–255, scaled)</text>
    </Scene>
  );
}

const P_ONLY: Gains = { kp: 3, ki: 0, kd: 0 };
export const motorPid: LabDef = {
  id: 'motor-pid', version: 1, title: 'Hold a motor\'s speed with PID', minutes: 18, stage: 10, stageLink: 's4',
  objective: 'Tune a PID speed controller against a stated objective, and explain what P, I and D each do, including what none of them can fix.',
  prerequisites: ['Dimming with PWM', 'Switch a motor with a transistor'],
  concepts: ['feedback', 'pid', 'steady-state-error', 'sampling', 'saturation'],
  misconceptions: ['more-gain-is-always-better', 'p-alone-reaches-the-target', 'controller-can-exceed-actuator-limits'],
  equipmentFree: 'All in the simulator. With a kit: a 6 V gear motor with a Hall encoder, a motor driver and an Uno running the same PID every 20 ms.',
  accessibility: 'Every run is summarised in numbers (steady speed, error, overshoot, settling time, recovery after the load); the plot is a supplement.',
  fidelity: {
    tier: 'behavioral',
    model: `First-order motor (τ = ${MOTOR.tau} s, ${MAX_RPM} rpm at full PWM with no load), a ${MOTOR.load} rpm load from ${LOAD_AT} s, a ${MOTOR.cpr}-count encoder read every ${MOTOR.DT * 1000} ms, PID with anti-windup and output clamped to 0–255, applied one period late.`,
    limits: ['Motor numbers are plausible estimates for a 6 V hobby gear motor, not a specific part', 'No electrical time constant, friction stiction or gearbox backlash', 'Load is a constant drag, not inertia'],
  },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'below',
      q: 'The controller sets PWM = Kp × (target − speed), with Kp = 3 and a target of 120 rpm. Where does the speed end up?',
      options: [{ k: 'exact', label: 'Exactly 120 rpm' }, { k: 'below', label: 'Steady, but below 120 rpm' }, { k: 'above', label: 'Above 120, then back down to 120' }],
      scene: () => <SpeedScene target={120} g={P_ONLY} show={false} /> },
    { kind: 'experiment', title: 'Tune it', task: 'Target 120 rpm. A load arrives at 1.2 s. Try P alone, a big P, then add I.',
      start: { kp: 3, ki: 0, kd: 0 },
      controls: [
        { key: 'kp', label: 'Kp (PWM per rpm of error)', options: opts(KP, String) },
        { key: 'ki', label: 'Ki (PWM per rpm·s)', options: opts(KI, String) },
        { key: 'kd', label: 'Kd (PWM per rpm/s)', options: opts(KD, String) },
      ],
      scene: v => <SpeedScene target={120} g={gains(v)} />,
      measure: v => { const g = gains(v), { m } = run(120, g); return { readouts: [['Steady speed', m.steady.toFixed(0) + ' rpm', true], ['Error', m.errPct.toFixed(1) + ' %'], ['Overshoot', m.overshootPct.toFixed(0) + ' %'], ['Settles (±5 %)', m.settle === null ? 'never' : m.settle.toFixed(2) + ' s'], ['After the load', m.recovered ? 'back on target' : 'off target']], warn: m.oscillating ? 'It hunts: the speed keeps swinging.' : undefined, good: meets(120, g) ? 'Meets the objective: on target in 0.5 s, ≤ 10 % overshoot, steady, recovers.' : undefined }; },
      mustSee: [{ label: 'P only', when: v => v.ki === 0 && v.kd === 0 }, { label: 'Kp 12, P only', when: v => v.kp === 12 && v.ki === 0 }, { label: 'some I', when: v => +v.ki > 0 }],
      result: () => `P only (Kp 3) settles at ${run(120, P_ONLY).m.steady.toFixed(0)} rpm. Kp 12 swings. Kp 2 with Ki 40 sits on 120 and recovers from the load.` },
    { kind: 'explain', title: 'Why', plain: 'With P alone the motor needs some PWM to keep turning, and P only gives PWM when there is an error. So it settles where the error is just big enough: always short of the target. More Kp shrinks that gap, but the controller only sees the speed every 20 ms, a period late and in encoder steps, so a big Kp over-reacts and hunts. I adds up the error over time and keeps pushing until it is gone, which is also what fights the load. D reacts to how fast the speed changes; on a coarse encoder that is mostly the steps, so here it adds jitter more than damping.',
      misconception: { ifPredicted: 'exact', text: 'If the speed reached 120, the error would be 0, so P would give 0 PWM and the motor would slow down. P alone always settles a little short.' },
      maths: ['P only, steady state: speed = 180 rpm × Kp·(target − speed)/255.', 'Solve: speed = target × G/(1 + G), with G = 180·Kp/255. Kp 3: G ≈ 2.1, so about 68 % of the target.', 'I: integral += error × 0.02 s each period; PWM = Kp·e + Ki·integral − Kd·(Δspeed/0.02 s).', 'Anti-windup: stop integrating while the PWM is pinned at 0 or 255, or the I term overshoots badly afterwards.'] },
    { kind: 'challenge', title: 'Meet the spec',
      make: s => ({ target: pick(rng(s), [60, 80, 100, 120]) }),
      prompt: p => <>Hold <b>{p.target} rpm</b>: reach ±5 % within <b>0.5 s</b>, overshoot at most <b>10 %</b>, no hunting, and get back on target after the load.</>,
      controls: () => [{ key: 'kp', label: 'Kp', options: opts(KP, String) }, { key: 'ki', label: 'Ki', options: opts(KI, String) }, { key: 'kd', label: 'Kd', options: opts(KD, String) }],
      start: () => ({ kp: 3, ki: 0, kd: 0 }),
      scene: (p, v, checked) => <SpeedScene target={+p.target} g={gains(v)} show={checked} />,
      grade: (p, v) => {
        const g = gains(v), { m } = run(+p.target, g);
        if (meets(+p.target, g)) return { ok: true, title: 'Meets the spec', msg: `On target in ${m.settle!.toFixed(2)} s with ${m.overshootPct.toFixed(0)} % overshoot, and it recovers from the load.` };
        const why = m.oscillating ? 'it hunts' : !m.recovered ? 'it doesn\'t get back on target after the load' : m.settle === null ? 'it never settles within ±5 %' : m.settle > 0.5 ? `it takes ${m.settle.toFixed(2)} s to settle` : `it overshoots by ${m.overshootPct.toFixed(0)} %`;
        return { ok: false, title: 'Not yet', msg: `Close, but ${why}.` };
      },
      hints: () => ['P alone always settles short of the target: you need some I.', 'Large Kp makes this motor hunt; stay at Kp 2 or below and let I do the steady work.', 'Try Kp 1 or 2 with Ki 20–40, Kd 0.'],
      worked: p => { const ok: string[] = []; for (const kp of KP) for (const ki of KI) for (const kd of KD) if (meets(+p.target, { kp, ki, kd })) ok.push(`Kp ${kp}, Ki ${ki}, Kd ${kd}`); return `These all meet it: ${ok.slice(0, 6).join('; ')}${ok.length > 6 ? ` and ${ok.length - 6} more` : ''}.`; } },
    { kind: 'numeric', title: 'New situation', unit: 'rpm', placeholder: 'e.g. 90',
      q: 'Same motor (180 rpm at full PWM, no load), P only with Kp = 4, target 120 rpm. Using the steady-state formula, what speed does it settle at?',
      grade: n => (n >= 85 && n <= 92) ? { ok: true, title: 'Correct', msg: 'G = 180 × 4 / 255 ≈ 2.8, so speed ≈ 120 × 2.8 / 3.8 ≈ 89 rpm.' }
        : near(n, 120, 0.02) ? { ok: false, title: 'P alone can\'t get there', msg: 'At 120 the error is 0, so PWM would be 0. Find where error × gain gives just enough PWM.' }
        : { ok: false, title: 'Not quite', msg: 'speed = target × G / (1 + G), with G = 180 × Kp / 255.' } },
    { kind: 'choice', title: 'What can\'t a controller fix?', evidence: 'transfer',
      q: 'Set the target to 150 rpm. With the load on, this motor tops out near 135 rpm at full PWM. Which gains hold 150 rpm under load?',
      options: [{ k: 'none', label: 'None: the motor can\'t, whatever the gains' }, { k: 'bigi', label: 'A large Ki' }, { k: 'bigp', label: 'A large Kp' }],
      correct: 'none', after: 'A controller can only ask for up to 100 % PWM. If the motor can\'t reach the speed at full power, no tuning will: you need a stronger motor, a higher supply voltage or a different gear ratio.',
      reveal: () => { let best = 0; for (const kp of KP) for (const ki of KI) best = Math.max(best, run(150, { kp, ki, kd: 0 }).r.w.at(-1)!); return { readouts: [['Best speed under load, any gains', best.toFixed(0) + ' rpm', true]] }; } },
    { kind: 'own', title: 'Explain it', q: 'In one or two sentences: why does adding I fix what P alone can\'t?', nudge: 'Close. Mention that P needs an error to give power, and that I builds up while any error remains.',
      mention: [/error|short|below|gap/i, /add|accumul|build|integr|over time|sum/i], model: 'P only gives power when there is an error, so it settles short of the target; I keeps adding up the remaining error over time, so it keeps raising the power until the error is gone, even under a load.' },
  ],
  sources: [
    { label: 'Åström & Murray, Feedback Systems (2nd ed.), ch. 10–11: PID control, integral windup', href: 'https://fbswiki.org/' },
    { label: 'Arduino PID Library by Brett Beauregard: "Improving the Beginner\'s PID" series (derivative on measurement, windup)', href: 'http://brettbeauregard.com/blog/2011/04/improving-the-beginners-pid-introduction/' },
  ],
  limitations: ['The motor and encoder numbers are estimates chosen to behave like a small 6 V gear motor; your motor\'s time constant and speed will differ, so expect different best gains.', 'Real motors have friction that needs a minimum PWM to start turning; this model has none.', 'The encoder is ideal apart from counting whole steps.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'P only settles short of the target, and the shortfall shrinks as Kp rises (Kp 1 > Kp 3 > Kp 5 > 0)', holds: () => { const e = [1, 3, 5].map(kp => run(120, { kp, ki: 0, kd: 0 }).m.errPct); return e[0] > e[1] && e[1] > e[2] && e[2] > 5; } },
    { claim: 'P-only steady speed matches the analytic G/(1+G) within 6 % (Kp 1, 2, 3)', holds: () => [1, 2, 3].every(kp => { const G = MAX_RPM * kp / 255; return near(run(120, { kp, ki: 0, kd: 0 }).m.steady, 120 * G / (1 + G), 0.06); }) },
    { claim: 'A large Kp (12) makes the loop hunt', holds: () => run(120, { kp: 12, ki: 0, kd: 0 }).m.oscillating },
    { claim: 'Kp 2 with Ki 40 removes the error (< 2 %) and recovers from the load', holds: () => { const { m } = run(120, { kp: 2, ki: 40, kd: 0 }); return Math.abs(m.errPct) < 2 && m.recovered && !m.oscillating; } },
    { claim: 'No gains hold 150 rpm under load: the motor is saturated (≈ 135 rpm max)', holds: () => KP.every(kp => KI.every(ki => !run(150, { kp, ki, kd: 0 }).m.recovered)) },
    { claim: 'On this coarse encoder, D (0.05) turns a steady PI (Kp 3, Ki 40) into a hunting one', holds: () => !run(120, { kp: 3, ki: 40, kd: 0 }).m.oscillating && run(120, { kp: 3, ki: 40, kd: 0.05 }).m.oscillating },
  ],
};
