// Small helpers shared by the advanced projects: common wiring patterns and common parts info.
import type { PartInfo, Rail, WireDef } from '../types';

type C = WireDef['color'];
export const W = (id: string, from: string, to: string, color: C, carries: string, why: string, o: Partial<WireDef> = {}): WireDef => ({ id, from, to, color, carries, why, ...o });
/** + and − from a supply pair to a load pair */
export function power(id: string, plus: [string, string], minus: [string, string], what: string, volts: number, amps: number, awg?: number): WireDef[] {
  return [W(id + '+', plus[0], plus[1], 'red', what, 'Power for this part.', { volts, amps, awg }), W(id + '-', minus[0], minus[1], 'black', 'Ground', 'Return path.', { volts: 0, awg })];
}
/** one I²C device on the ESP32 (3.3 V): VCC, GND, SDA (D21), SCL (D22) */
export function i2c(id: string, dev: string, name: string, o: { vcc?: string; gnd?: string; sda?: string; scl?: string; mcu?: string; v?: string; g?: string } = {}): WireDef[] {
  const m = o.mcu ?? 'esp32';
  return [
    W(id + 'v', `${m}.${o.v ?? '3V3'}`, `${dev}.${o.vcc ?? 'VCC'}`, 'orange', `3.3 V for the ${name}`, 'Logic power from the ESP32\'s 3.3 V regulator.', { volts: 3.3 }),
    W(id + 'g', `${m}.${o.g ?? 'GND2'}`, `${dev}.${o.gnd ?? 'GND'}`, 'black', 'Ground', 'Shared ground.', { volts: 0 }),
    W(id + 'd', `${m}.D21`, `${dev}.${o.sda ?? 'SDA'}`, 'blue', `I²C data (${name})`, 'All I²C devices share these two wires; each answers to its own address.', { volts: 3.3 }),
    W(id + 'c', `${m}.D22`, `${dev}.${o.scl ?? 'SCL'}`, 'yellow', `I²C clock (${name})`, 'Same bus.', { volts: 3.3 }),
  ];
}
export const ESP32: PartInfo = { logic: 3.3, pinMaxmA: 20, name: 'ESP32 DevKit', cat: 'brain', what: 'A small dual-core computer with Wi-Fi and Bluetooth.', why: 'Fast enough for the maths, with Wi-Fi for a phone or laptop link.', without: 'No brain.', specs: [['Logic', '3.3 V (not 5 V safe)'], ['Power in', '5 V on VIN']], amps: 0.08, runAmps: 0.15, rail: 'logic', vin: [4.5, 12] };
export const PCA: PartInfo = { logic: 3.3, tol5: true, name: 'PCA9685 servo board', cat: 'brain', what: 'Makes steady pulses for up to 16 servos.', why: 'The ESP32 sends angles over two wires; this board does the exact timing for every servo.', without: 'Jittery servos and not enough pins.', amps: 0.006, rail: '3v3' };
export const BUCK: PartInfo = { name: 'Buck converter 5 V', cat: 'power', what: 'A small switching regulator.', why: 'Clean 5 V for the brain, separate from the motors.', without: 'The brain resets when the motors start.' };
export const SWITCH: PartInfo = { name: 'Power switch', cat: 'power', what: 'An on/off switch.', why: 'Cuts the battery\'s + so everything is truly off.', without: 'Unplug the battery every time.' };
export const LIPO2: PartInfo = { name: '2S LiPo 2200 mAh', cat: 'power', what: '7.4 V rechargeable pack.', why: 'Light and able to give large currents.', without: 'No power.', specs: [['Voltage', '7.4 V (8.4 full)']] };
export const r3v3: Rail = { id: '3v3', name: '3.3 V (ESP32 regulator)', volts: 3.3, capA: 0.6, from: 'logic', kind: 'linear', dropout: 1.1 };
export const logic5 = (from = 'batt'): Rail => ({ id: 'logic', name: 'Logic 5 V (buck)', volts: 5, capA: 2, from, kind: 'buck', vinMax: 28 });
export const batt2s = (mAh = 2200): Rail => ({ id: 'batt', name: `2S LiPo ${mAh} mAh`, volts: 7.4, capA: (mAh / 1000) * 20, from: '', kind: 'battery', cells: 2, mAh });
