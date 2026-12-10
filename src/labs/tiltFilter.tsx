// Elective (estimation): combine a drifting gyro and a shaky accelerometer into one good tilt estimate.
import { near, opts, pick, rng } from './circuit';
import { ALPHAS, DEFAULT_SENSORS, errorOf, run, timeConstant, type Sensors } from './models/tilt';
import { Plot } from './Plot';
import { Scene } from './Sch';
import type { LabDef } from './types';

const memo = new Map<string, ReturnType<typeof errorOf>>();
const err = (a: number, s: Sensors = DEFAULT_SENSORS) => { const k = `${a}|${s.bias}|${s.accNoise}|${s.shake}|${s.seed}`; let v = memo.get(k); if (!v) { v = errorOf(a, s); memo.set(k, v); } return v; };
const aLabel = (a: number) => (a === 0 ? '0 (accelerometer only)' : a === 1 ? '1 (gyro only)' : String(a));

function TiltScene({ alpha, s = DEFAULT_SENSORS, show = true }: { alpha: number; s?: Sensors; show?: boolean }) {
  const tr = run(alpha, s), e = err(alpha, s);
  const every = <T,>(xs: T[]) => xs.filter((_, i) => i % 5 === 0);
  const ts = every(tr.t);
  return (
    <Scene label={`True tilt and the estimate with α = ${alpha} over 20 s: RMS error ${e.rms.toFixed(2)}°, worst ${e.max.toFixed(1)}°. Driving shakes the accelerometer from 5 to 12 s.`} h={210}>
      <Plot x1={20} y0={-8} y1={32} h={150} yTicks={[[0, '0°'], [15, '15°']]} xLabel="20 s" marks={[{ x: 5, label: 'driving' }, { x: 12, label: 'stop' }]}
        series={[
          ...(show ? [{ pts: ts.map((t, i) => [t, every(tr.accel)[i]] as [number, number]), cls: 'faint thin' }] : []),
          { pts: ts.map((t, i) => [t, every(tr.truth)[i]] as [number, number]), cls: 'old' },
          ...(show ? [{ pts: ts.map((t, i) => [t, every(tr.est)[i]] as [number, number]) }] : []),
        ]} />
      <text className="k-lbl" x={44} y={200}>— estimate   - - true tilt   grey: accelerometer alone</text>
    </Scene>
  );
}

export const tiltFilter: LabDef = {
  id: 'tilt-filter', version: 1, title: 'Which way is up? Fusing a gyro and an accelerometer', minutes: 16, stage: 13, stageLink: 's6',
  objective: 'Explain why neither an accelerometer nor a gyro alone gives a good tilt, and tune a complementary filter for a stated sensor and error limit.',
  prerequisites: ['A light sensor and the ADC', 'Hold a motor\'s speed with PID'],
  concepts: ['sensor-fusion', 'complementary-filter', 'drift', 'noise', 'time-constant'],
  misconceptions: ['the-accelerometer-measures-tilt-directly', 'integrating-a-gyro-is-exact', 'more-filtering-is-always-better'],
  equipmentFree: 'All in the simulator. With a kit: an MPU-6050 breakout on I²C; read raw gyro and accelerometer values and run the same filter at 100 Hz.',
  accessibility: 'RMS and worst-case errors are printed for every setting; the plot is a supplement.',
  fidelity: {
    tier: 'behavioral',
    model: 'A scripted true tilt (still, lean, wobble while driving, upright) sampled at 100 Hz. Gyro = true rate + constant bias + noise; accelerometer angle = true tilt + noise + an acceleration error while driving.',
    limits: ['Sensor numbers are typical of a hobby MEMS IMU after rough calibration, not a specific part', 'One axis only; no cross-axis coupling, temperature drift or magnetometer', 'The driving disturbance is a simplified shake, not a full vehicle model'],
  },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'drift',
      q: 'You estimate tilt by adding up the gyro\'s rate every 10 ms. Its reading is 0.8 °/s too high, always. After 20 s standing still the estimate is…',
      options: [{ k: 'right', label: 'Still right: the errors average out' }, { k: 'drift', label: 'About 16° off, and growing' }, { k: 'noisy', label: 'Noisy, but centred on the right value' }],
      scene: () => <TiltScene alpha={1} show={false} /> },
    { kind: 'experiment', title: 'Blend them', task: 'α is how much the estimate trusts the gyro each step. Try both extremes, then something in between.',
      start: { alpha: 1 },
      controls: [{ key: 'alpha', label: 'α', options: opts(ALPHAS, aLabel), kind: 'slider' }],
      scene: v => <TiltScene alpha={+v.alpha} />,
      measure: v => { const a = +v.alpha, e = err(a); return { readouts: [['RMS error', e.rms.toFixed(2) + '°', true], ['Worst error', e.max.toFixed(1) + '°'], ['Time constant', a <= 0 ? '0 (accelerometer only)' : a >= 1 ? '∞ (gyro only)' : timeConstant(a).toFixed(2) + ' s']] }; },
      mustSee: [{ label: 'gyro only', when: v => v.alpha === 1 }, { label: 'accelerometer only', when: v => v.alpha === 0 }, { label: '0.98', when: v => v.alpha === 0.98 }],
      result: () => `Gyro only: ${err(1).rms.toFixed(1)}° RMS, drifting. Accelerometer only: ${err(0).rms.toFixed(1)}°, worst while driving. α = 0.98: ${err(0.98).rms.toFixed(2)}°.` },
    { kind: 'explain', title: 'Why', plain: 'An accelerometer feels gravity, so it knows which way is down, but it also feels every bump and turn: right on average, wrong moment to moment. A gyro measures how fast you rotate. Adding that up is smooth and fast, but any small bias adds up too, so it drifts. The complementary filter trusts the gyro over short times and lets the accelerometer slowly pull it back. α sets where "short" ends: the time constant.',
      misconception: { ifPredicted: 'right', text: 'A bias doesn\'t average out: it adds the same amount every step. 0.8 °/s for 20 s is 16°.' },
      maths: ['θ̂ ← α·(θ̂ + ω·Δt) + (1 − α)·θ_accel, every Δt = 0.01 s.', 'Time constant τ = α·Δt / (1 − α). α = 0.98 → τ ≈ 0.49 s.', 'A gyro bias b leaves a steady error of about b·τ (0.8 °/s × 0.49 s ≈ 0.4°).', 'Shakes faster than 1/τ are smoothed out; slower ones get through. That is the trade-off.'] },
    { kind: 'challenge', title: 'Tune it for this sensor',
      make: s => { const r = rng(s); const sens = { bias: pick(r, [0.4, 0.8, 1.5, 2.5]), accNoise: pick(r, [1, 1.5, 2.5]), shake: pick(r, [3, 6, 10]) }; const best = Math.min(...ALPHAS.map(a => err(a, { ...sens, gyroNoise: 0.1, seed: s }).rms)); return { ...sens, seed: s, limit: Math.ceil(best * 1.35 * 10) / 10 }; },
      prompt: p => <>This IMU\'s gyro is off by <b>{p.bias} °/s</b>; its accelerometer has <b>{p.accNoise}°</b> of noise and shakes by about <b>{p.shake}°</b> while driving. Keep the RMS tilt error under <b>{p.limit}°</b>.</>,
      controls: () => [{ key: 'alpha', label: 'α', options: opts(ALPHAS, aLabel), kind: 'slider' }],
      start: () => ({ alpha: 1 }),
      scene: (p, v, checked) => <TiltScene alpha={+v.alpha} s={sens(p)} show={checked} />,
      grade: (p, v) => {
        const e = err(+v.alpha, sens(p));
        if (e.rms <= +p.limit) return { ok: true, title: 'Within the limit', msg: `${e.rms.toFixed(2)}° RMS (limit ${p.limit}°).` };
        const lo = err(Math.max(0, ALPHAS[ALPHAS.indexOf(+v.alpha) - 1] ?? 0), sens(p)).rms, hi = err(ALPHAS[ALPHAS.indexOf(+v.alpha) + 1] ?? 1, sens(p)).rms;
        return { ok: false, title: 'Too much error', msg: `${e.rms.toFixed(2)}° RMS. ${hi < lo ? 'Trust the gyro a little more (higher α).' : 'Trust the accelerometer a little more (lower α).'}` };
      },
      hints: p => ['Neither 0 nor 1: both sensors are needed.', `A bigger gyro bias (${p.bias} °/s) needs a shorter time constant, so a lower α.`, 'A shakier accelerometer needs a longer time constant, so a higher α.'],
      worked: p => { const ok = ALPHAS.filter(a => err(a, sens(p)).rms <= +p.limit); return `α = ${ok.join(' or ')} keep${ok.length === 1 ? 's' : ''} it under ${p.limit}°.`; } },
    { kind: 'numeric', title: 'New situation', unit: 's', placeholder: 'e.g. 0.5',
      q: 'Your filter runs at 100 Hz with α = 0.99. What is its time constant?',
      grade: n => (n >= 0.9 && n <= 1.1) ? { ok: true, title: 'Correct', msg: 'τ = 0.99 × 0.01 / 0.01 ≈ 0.99 s, about one second.' }
        : near(n, 0.01, 0.1) ? { ok: false, title: 'That\'s the step', msg: '0.01 s is Δt. Use τ = α·Δt / (1 − α).' }
        : near(n, 99, 0.05) ? { ok: false, title: 'Units', msg: 'Right ratio; now multiply by Δt = 0.01 s.' }
        : { ok: false, title: 'Not quite', msg: 'τ = α·Δt / (1 − α).' } },
    { kind: 'own', title: 'Explain it', q: 'In one or two sentences: why combine a gyro and an accelerometer instead of using one?', nudge: 'Close. Mention that the gyro drifts over time and the accelerometer is noisy or disturbed moment to moment.',
      mention: [/drift|bias|add(s)? up|integrat/i, /nois|shak|bump|disturb|vibrat|accelerat/i], model: 'The gyro is smooth over short times but its bias makes the angle drift, while the accelerometer is right on average but noisy and thrown off by motion, so the filter uses the gyro short-term and the accelerometer long-term.' },
  ],
  sources: [
    { label: 'Shane Colton, "The Balance Filter" (2007), linked from his self-balancing projects page', href: 'https://scolton.blogspot.com/p/self-balancing-things.html' },
    { label: 'AHRS library documentation: complementary filter equations', href: 'https://ahrs.readthedocs.io/en/stable/filters/complementary.html' },
    { label: 'TDK InvenSense MPU-6000/6050 product specification: gyro zero-rate offset and accelerometer noise' },
  ],
  limitations: ['Sensor numbers are illustrative; measure your own IMU\'s bias by averaging the gyro while it sits still.', 'A Kalman filter can adapt its blend to the noise; it is the next step, not covered here.', 'Single axis; a real robot needs all three, and yaw needs a magnetometer or another reference.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'Gyro only drifts by about bias × time: the error after 20 s is within 15 % of 0.8 °/s × 20 s = 16°', holds: () => near(Math.abs(err(1).end), DEFAULT_SENSORS.bias * 20, 0.15) },
    { claim: 'Accelerometer only is worst while driving and has over 3× the RMS error of α = 0.98', holds: () => err(0).rms > 3 * err(0.98).rms },
    { claim: 'α = 0.98 is at least 5× better than either sensor alone', holds: () => err(0.98).rms * 5 < err(0).rms && err(0.98).rms * 5 < err(1).rms },
    { claim: 'Standing still, the error settles at bias × τ (0.8 °/s × 0.49 s ≈ 0.39°): mean of the last 4 s over 8 noise seeds, within 15 %', holds: () => {
      const means = [1, 2, 3, 4, 5, 6, 7, 8].map(seed => { const tr = run(0.98, { ...DEFAULT_SENSORS, seed }); const n = 400; return tr.est.slice(-n).reduce((a, x, i) => a + x - tr.truth.slice(-n)[i], 0) / n; });
      return near(means.reduce((a, b) => a + b, 0) / means.length, DEFAULT_SENSORS.bias * timeConstant(0.98), 0.15);
    } },
    { claim: 'A bigger gyro bias moves the best α lower (bias 2.5 °/s, small shake vs bias 0.4 °/s, big shake)', holds: () => { const best = (s: Sensors) => ALPHAS.reduce((b, a) => (err(a, s).rms < err(b, s).rms ? a : b), 0.5); return best({ bias: 2.5, gyroNoise: 0.1, accNoise: 1, shake: 3, seed: 4 }) < best({ bias: 0.4, gyroNoise: 0.1, accNoise: 1, shake: 10, seed: 7 }); } },
  ],
};
const sens = (p: Record<string, unknown>): Sensors => ({ bias: +(p.bias as number), gyroNoise: 0.1, accNoise: +(p.accNoise as number), shake: +(p.shake as number), seed: +(p.seed as number) });
