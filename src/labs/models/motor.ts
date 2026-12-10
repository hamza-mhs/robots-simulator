// A small gear motor with an encoder, under a speed controller running on a microcontroller.
//
// Plant (first order, the usual model once the motor's electrical time constant is ignored):
//   τ·dω/dt = Kv·V·u − ω − load        ω in rpm at the output shaft, u = PWM / 255 (0…1, no reverse)
// Measurement: encoder counts over each control period (integer counts, so speed is quantised).
// Controller: every DT seconds, PID on the measured speed, output clamped to 0…255. The new PWM
// takes effect for the next period (a one-period delay, as on a real board).
// Numbers are a plausible 6 V hobby gear motor, stated as estimates: not a specific part.
export const MOTOR = { V: 6, Kv: 30, tau: 0.08, cpr: 350, DT: 0.02, load: 45 } as const;
export const MAX_RPM = MOTOR.Kv * MOTOR.V; // 180 rpm with no load

export interface Gains { kp: number; ki: number; kd: number }
export interface Run { t: number[]; w: number[]; meas: number[]; pwm: number[] }

/** Simulate `T` seconds; target steps from 0 at t = 0; extra load from `loadAt` seconds. */
export function simulate(target: number, g: Gains, T = 2, loadAt = 1.2, antiWindup = true): Run {
  const { V, Kv, tau, cpr, DT, load } = MOTOR;
  const h = 0.001, per = Math.round(DT / h);
  let w = 0, pos = 0, lastCount = 0, integ = 0, prevMeas = 0, pwm = 0, meas = 0;
  const out: Run = { t: [], w: [], meas: [], pwm: [] };
  const steps = Math.round(T / h);
  for (let k = 0; k <= steps; k++) {
    const t = k * h;
    if (k % per === 0) {
      const count = Math.floor(pos * cpr);
      meas = k === 0 ? 0 : ((count - lastCount) / cpr) / DT * 60;
      lastCount = count;
      const e = target - meas;
      const deriv = k === 0 ? 0 : (meas - prevMeas) / DT;
      prevMeas = meas;
      const trial = g.kp * e + g.ki * (integ + e * DT) - g.kd * deriv;
      // anti-windup: only integrate when the output is not pinned against a limit in the same direction
      if (!antiWindup || (trial > 0 && trial < 255) || (trial >= 255 && e < 0) || (trial <= 0 && e > 0)) integ += e * DT;
      pwm = Math.max(0, Math.min(255, Math.round(g.kp * e + g.ki * integ - g.kd * deriv)));
      out.t.push(t); out.w.push(w); out.meas.push(meas); out.pwm.push(pwm);
    }
    const L = t >= loadAt ? load : 0;
    w += (Kv * V * (pwm / 255) - w - L) * (h / tau);
    if (w < 0) w = 0;
    pos += (w / 60) * h;
  }
  return out;
}

export interface Metrics { steady: number; errPct: number; overshootPct: number; settle: number | null; recovered: boolean; oscillating: boolean; saturated: boolean }
/** Step-response numbers from the true speed (what the wheel does, not the noisy measurement). */
export function metrics(target: number, r: Run, loadAt = 1.2): Metrics {
  const before = r.t.map((t, i) => [t, r.w[i]] as const).filter(([t]) => t > loadAt - 0.3 && t <= loadAt);
  const after = r.t.map((t, i) => [t, r.w[i]] as const).filter(([t]) => t > r.t[r.t.length - 1] - 0.3);
  const mean = (xs: readonly (readonly [number, number])[]) => xs.reduce((s, x) => s + x[1], 0) / xs.length;
  const steady = mean(before);
  const peak = Math.max(...r.w.filter((_, i) => r.t[i] <= loadAt));
  const band = 0.05 * target;
  // settle: first time after which the speed stays within ±5 % until the load step
  let settle: number | null = null;
  for (let i = 0; i < r.t.length && r.t[i] <= loadAt; i++) {
    if (r.t.slice(i).every((t, j) => t > loadAt || Math.abs(r.w[i + j] - target) <= band)) { settle = r.t[i]; break; }
  }
  const late = before.map(x => x[1]);
  const swing = Math.max(...late) - Math.min(...late);
  return {
    steady, errPct: (100 * (target - steady)) / target,
    overshootPct: Math.max(0, (100 * (peak - target)) / target),
    settle,
    recovered: Math.abs(mean(after) - target) <= band,
    oscillating: swing > 0.1 * target,
    saturated: r.pwm.filter((_, i) => r.t[i] > loadAt - 0.3 && r.t[i] <= loadAt).every(p => p >= 255),
  };
}
