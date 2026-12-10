// Phase 6 robots: each runs on a Rapier world. These tests drive the same worlds headless and check the
// behaviour each project page claims, with the numbers the pages quote.
import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { ConveyorSim, GripperSim, MG996R, PowerRoverSim, ReactionWheelSim, ServoJointSim, fsrCounts } from '../src/physics/rigs';

beforeAll(async () => { await RAPIER.init(); });
const deg = (r: number) => r * 180 / Math.PI;
const run = (n: number, f: (i: number) => void) => { for (let i = 0; i < n; i++) f(i); };

describe('servo joint rig (MG996R)', () => {
  it('holds 200 g at 10 cm level, within 1°, drawing 0.5–0.9 A', () => {
    const s = new ServoJointSim(RAPIER); run(180, () => s.step(1 / 60, { target: 0, payload: 0.2, dist: 0.1 }));
    expect(Math.abs(deg(s.angle))).toBeLessThan(1); expect(s.saturated).toBe(false);
    expect(s.amps).toBeGreaterThan(0.5); expect(s.amps).toBeLessThan(0.9);
  });
  it('1 kg at 12 cm needs more than its 0.92 N·m: it stalls and droops to where gravity\'s pull equals stall torque', () => {
    const s = new ServoJointSim(RAPIER); run(480, () => s.step(1 / 60, { target: 0, payload: 1, dist: 0.12 }));
    const need0 = 9.81 * (s.armMass * s.L / 2 + 1 * 0.12), expect0 = -deg(Math.acos(MG996R.stall / need0));
    expect(s.saturated).toBe(true); expect(Math.abs(deg(s.angle) - expect0)).toBeLessThan(2.5); expect(s.amps).toBeCloseTo(MG996R.stallA, 1);
  });
});

describe('reaction-wheel pendulum', () => {
  it('catches a 3.4° lean, settles within 0.5°, and bleeds the wheel speed back down', () => {
    const r = new ReactionWheelSim(RAPIER, 0.06); run(600, () => r.step(1 / 60));
    expect(r.fallen).toBe(false); expect(Math.abs(deg(r.theta))).toBeLessThan(0.5); expect(Math.abs(r.wheelSpeed)).toBeLessThan(60);
  });
  it('recovers from a push', () => {
    const r = new ReactionWheelSim(RAPIER, 0); run(120, () => r.step(1 / 60)); r.nudge(); run(480, () => r.step(1 / 60));
    expect(r.fallen).toBe(false); expect(Math.abs(deg(r.theta))).toBeLessThan(0.5);
  });
  it('with the motor off it falls over', () => {
    const r = new ReactionWheelSim(RAPIER, 0.06); r.enabled = false; run(240, () => r.step(1 / 60));
    expect(r.fallen).toBe(true);
  });
});

describe('force-sensing gripper (FSR 402 + MG90S)', () => {
  it('a sponge is squeezed to the 4 N target within 15 %, and takes travel to get there', () => {
    const g = new GripperSim(RAPIER, 'sponge'); run(200, () => g.step(1 / 60, { close: true, targetN: 4, lift: false }));
    expect(g.holding).toBe(true); expect(Math.abs(g.force - 4) / 4).toBeLessThan(0.15); expect(g.gap).toBeLessThan(0.03);
  });
  it('a rigid block overshoots the target (it stops the servo a moment too late), then lifts with it', () => {
    const g = new GripperSim(RAPIER, 'block'); run(150, () => g.step(1 / 60, { close: true, targetN: 1, lift: false }));
    expect(g.force).toBeGreaterThan(1.2);
    run(120, () => g.step(1 / 60, { close: true, targetN: 1, lift: true }));
    expect(g.objectY).toBeGreaterThan(0.05);
  });
  it('opening drops the object back to the table', () => {
    const g = new GripperSim(RAPIER, 'block'); run(150, () => g.step(1 / 60, { close: true, targetN: 3, lift: false })); run(150, () => g.step(1 / 60, { close: true, targetN: 3, lift: true }));
    run(120, () => g.step(1 / 60, { close: false, targetN: 3, lift: false }));
    expect(g.objectY).toBeLessThan(0.02);
  });
  it('the FSR divider reads more counts as force rises (ESP32 12-bit)', () => { expect(fsrCounts(0)).toBeLessThan(5); expect(fsrCounts(1)).toBeLessThan(fsrCounts(4)); expect(fsrCounts(10)).toBeLessThan(4095); });
});

describe('weight-sorting conveyor (HX711 load cell)', () => {
  it('weighs four items within ±1.5 g and sorts them by the 60 g threshold', () => {
    const c = new ConveyorSim(RAPIER); const masses = [30, 90, 45, 110]; let k = 0;
    run(60 * 40, i => { if (k < masses.length && i === k * 60 * 7) c.add(masses[k++] / 1000); c.step(1 / 60); });
    c.items.forEach((it, i) => { expect(Math.abs(it.measured! - masses[i]), `item ${i}`).toBeLessThan(1.5); expect(it.landed).toBe(masses[i] >= 60 ? 'heavy' : 'light'); });
    expect(c.sorted).toEqual({ light: 2, heavy: 2 });
  });
});

describe('power-aware rover (INA219)', () => {
  it('patrols over the ramp and back twice in 40 s', () => {
    const r = new PowerRoverSim(RAPIER); let turns = 0, last = r.leg;
    run(60 * 40, () => { r.step(1 / 60, { ...r.autopilot(), powerSaver: false }); if (r.leg !== last) { if (r.leg.startsWith('turn')) turns++; last = r.leg; } });
    expect(turns).toBeGreaterThanOrEqual(3); expect(Math.abs(deg(r.pitch))).toBeLessThan(25);
  });
  it('power-saver keeps the whole rover near its 3.5 W budget, even on the ramp', () => {
    // judged on the same 0.25 s average the firmware uses (start-up spikes are shorter than that)
    const r = new PowerRoverSim(RAPIER); let peak = 0;
    run(60 * 20, i => { r.step(1 / 60, { ...r.autopilot(), powerSaver: true }); if (i > 30) peak = Math.max(peak, r.avgW); });
    expect(peak).toBeLessThan(3.9);
    const n = new PowerRoverSim(RAPIER); let peakN = 0;
    run(60 * 20, i => { n.step(1 / 60, { ...n.autopilot(), powerSaver: false }); if (i > 30) peakN = Math.max(peakN, n.avgW); });
    expect(peakN).toBeGreaterThan(peak + 1);
  });
  it('power-saver halves peak current but costs slightly more energy per metre (the electronics run longer)', () => {
    const go = (saver: boolean) => { const r = new PowerRoverSim(RAPIER); let pa = 0; run(60 * 60, i => { r.step(1 / 60, { ...r.autopilot(), powerSaver: saver }); if (i > 30) pa = Math.max(pa, r.amps); }); return { jpm: r.energy / r.odo, pa }; };
    const n = go(false), s = go(true);
    expect(s.pa).toBeLessThan(n.pa * 0.7); expect(s.jpm).toBeGreaterThan(n.jpm); expect(s.jpm).toBeLessThan(n.jpm * 1.15);
  });
  it('below 6.4 V it stops the motors to protect the cells', () => {
    const r = new PowerRoverSim(RAPIER); r.soc = 0.02; run(120, () => r.step(1 / 60, { drive: 1, turn: 0, powerSaver: false }));
    expect(r.mode).toBe('low'); expect(Math.abs(r.duty[0]) + Math.abs(r.duty[1])).toBeLessThan(0.02);
  });
});
