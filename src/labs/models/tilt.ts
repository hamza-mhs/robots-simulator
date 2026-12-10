// Estimating a robot's tilt from a gyro and an accelerometer (an IMU), sampled at 100 Hz.
//   gyro:  measures the rate of tilt, plus a constant bias and a little noise → integrating it drifts
//   accel: measures the tilt from gravity, plus noise, plus large errors whenever the robot accelerates
// Complementary filter:  θ̂ ← α·(θ̂ + ω_gyro·dt) + (1 − α)·θ_accel
// Sensor numbers are typical of a hobby MEMS IMU after a rough calibration, stated as estimates.
import { rng } from '../circuit';

export const DT = 0.01, T = 20;
export interface Sensors { bias: number; gyroNoise: number; accNoise: number; shake: number; seed: number }
export const DEFAULT_SENSORS: Sensors = { bias: 0.8, gyroNoise: 0.1, accNoise: 1.5, shake: 6, seed: 7 };

function gauss(r: () => number) { const u = Math.max(1e-12, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
/** The true tilt (degrees): still, a lean forward, a wobble while driving, back upright. */
export function truth(t: number): number {
  if (t < 3) return 0;
  if (t < 5) return 15 * (t - 3) / 2;
  if (t < 12) return 15 + 4 * Math.sin(2 * Math.PI * 0.8 * (t - 5));
  if (t < 14) return 15 * (1 - (t - 12) / 2);
  return 0;
}
/** Driving (5–12 s) shakes the accelerometer: its reading is off by the robot's own acceleration. */
const driving = (t: number) => t >= 5 && t < 12;

export interface Trace { t: number[]; truth: number[]; gyroOnly: number[]; accel: number[]; est: number[] }
export function run(alpha: number, s: Sensors = DEFAULT_SENSORS): Trace {
  const r = rng(s.seed);
  const out: Trace = { t: [], truth: [], gyroOnly: [], accel: [], est: [] };
  let g = 0, e = 0;
  for (let k = 0; k * DT <= T + 1e-9; k++) {
    const t = k * DT;
    const th = truth(t), rate = (truth(t + DT) - th) / DT;
    const gyro = rate + s.bias + s.gyroNoise * gauss(r);
    const acc = th + s.accNoise * gauss(r) + (driving(t) ? s.shake * Math.sin(2 * Math.PI * 7 * t) + s.shake * 0.5 * gauss(r) : 0);
    if (k === 0) { g = acc; e = acc; } else { g += gyro * DT; e = alpha * (e + gyro * DT) + (1 - alpha) * acc; }
    out.t.push(t); out.truth.push(th); out.gyroOnly.push(g); out.accel.push(acc); out.est.push(alpha >= 1 ? g : alpha <= 0 ? acc : e);
  }
  return out;
}
export function rms(a: number[], b: number[]) { return Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length); }
export const errorOf = (alpha: number, s?: Sensors) => { const tr = run(alpha, s); return { rms: rms(tr.est, tr.truth), max: Math.max(...tr.est.map((x, i) => Math.abs(x - tr.truth[i]))), end: tr.est[tr.est.length - 1] - tr.truth[tr.truth.length - 1] }; };
/** The filter's time constant: how long it trusts the gyro before the accelerometer pulls it back. */
export const timeConstant = (alpha: number) => (alpha * DT) / (1 - alpha);
export const ALPHAS = [0, 0.5, 0.9, 0.95, 0.98, 0.99, 0.995, 0.999, 1];
