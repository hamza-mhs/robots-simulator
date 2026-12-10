// Calibrated parameter slots (spec 04/09): what the model assumes, where that number comes from, and a
// place to record what YOUR build measures. Measurements are stored in this browser with date and
// instrument, compared with the model, and exported with the project pack. The simulator keeps using
// the model values: one measured specimen is evidence about your build, not a re-tuned model (spec 04).

export type CalSource = 'datasheet' | 'firmware' | 'design' | 'estimate';
export interface CalParam { id: string; label: string; unit: string; model: number; source: CalSource; ref: string; how: string; tol: number }
export interface Measurement { value: number; date: string; instrument: string }

export const CALIBRATION: Record<string, CalParam[]> = {
  arm: [
    { id: 'L1', label: 'Upper arm, shoulder to elbow axis', unit: 'mm', model: 105, source: 'design', ref: 'arm model L1', how: 'Calipers between the two servo shaft centres.', tol: 0.02 },
    { id: 'L2', label: 'Forearm, elbow axis to gripper pivot', unit: 'mm', model: 100, source: 'design', ref: 'arm model L2', how: 'Calipers between the elbow shaft centre and the gripper pivot.', tol: 0.02 },
    { id: 'elbow90', label: 'Elbow angle when the code writes 90°', unit: '°', model: 90, source: 'design', ref: 'horn fitted at a right angle (armPose)', how: 'Protractor between upper arm and forearm after uploading with all joints at 90°.', tol: 0.05 },
    { id: 'speed', label: 'MG996R speed at 6 V', unit: 's/60°', model: 0.14, source: 'datasheet', ref: 'TowerPro MG996R: 0.17 s/60° at 4.8 V, 0.14 s/60° at 6 V', how: 'Film a 90° move at 240 fps and count frames.', tol: 0.2 },
    { id: 'supply', label: 'Servo supply while two joints move', unit: 'V', model: 6, source: 'estimate', ref: '6 V adapter, no sag modelled', how: 'Meter on the terminal block while sweeping the shoulder and elbow together.', tol: 0.05 },
  ],
  hexapod: [
    { id: 'COXA', label: 'Coxa, hip axis to femur axis', unit: 'mm', model: 30, source: 'firmware', ref: 'const float COXA = 30', how: 'Calipers between the two shaft centres on the hip bracket.', tol: 0.03 },
    { id: 'FEMUR', label: 'Femur, femur axis to knee axis', unit: 'mm', model: 50, source: 'firmware', ref: 'const float FEMUR = 50', how: 'Calipers between the horn screw centres on the femur bar.', tol: 0.02 },
    { id: 'TIBIA', label: 'Tibia, knee axis to foot tip', unit: 'mm', model: 75, source: 'firmware', ref: 'const float TIBIA = 75', how: 'Ruler from the knee shaft centre to the foot tip.', tol: 0.03 },
    { id: 'height', label: 'Body height standing', unit: 'mm', model: 60, source: 'firmware', ref: 'float height = 60', how: 'Ruler from the table to the underside of the bottom plate, standing still.', tol: 0.08 },
    { id: 'stall', label: 'MG90S stall torque at 6 V', unit: 'kg·cm', model: 2.2, source: 'datasheet', ref: 'TowerPro MG90S: 1.8 kg·cm at 4.8 V, 2.2 kg·cm at 6 V', how: 'Hang a known mass on a known lever until the horn stalls (kg × cm).', tol: 0.2 },
    { id: 'ubec', label: 'Servo rail while walking', unit: 'V', model: 6, source: 'estimate', ref: 'UBEC set to 6 V, no sag modelled', how: 'Meter on board A\'s V+ terminal during a walk.', tol: 0.05 },
  ],
  'mars-rover': [
    { id: 'wheelD', label: 'Wheel diameter over the grousers', unit: 'mm', model: 56, source: 'design', ref: 'rover model R = 28 mm', how: 'Calipers across the wheel.', tol: 0.03 },
    { id: 'rpm', label: 'N20 speed, no load, 7.4 V', unit: 'rpm', model: 100, source: 'datasheet', ref: 'the N20 variant you buy (100 rpm here)', how: 'Mark a wheel, count turns for 30 s with the rover lifted.', tol: 0.15 },
    { id: 'v200', label: 'Forward speed at PWM 200', unit: 'mm/s', model: 250, source: 'firmware', ref: 'motors.ino: 40 ms per cm (physics estimate with load: ~200 mm/s)', how: 'Time a 1 m run on the floor you\'ll use. The firmware\'s "F 100" timing depends on this.', tol: 0.1 },
    { id: 'turn', label: 'Turn rate at PWM 180', unit: '°/s', model: 83, source: 'firmware', ref: 'motors.ino: 12 ms per degree', how: 'Time a full 360° turn on the spot.', tol: 0.15 },
    { id: 'batt', label: 'Battery under load', unit: 'V', model: 7.4, source: 'estimate', ref: '2S LiPo nominal', how: 'Meter on the switch output while driving.', tol: 0.08 },
  ],
};

const KEY = (id: string) => `circuitlab-calib-${id}`;
export function loadMeasurements(projectId: string): Record<string, Measurement> {
  try { const o = JSON.parse(localStorage.getItem(KEY(projectId)) || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; }
}
export function saveMeasurements(projectId: string, m: Record<string, Measurement>) { try { localStorage.setItem(KEY(projectId), JSON.stringify(m)); } catch { /* storage unavailable */ } }

/** Relative difference of a measurement from the model, and whether it's outside the stated tolerance. */
export const compare = (p: CalParam, v: number) => { const d = (v - p.model) / p.model; return { d, out: Math.abs(d) > p.tol }; };

export function calibrationCsv(projectId: string): string | null {
  const params = CALIBRATION[projectId]; if (!params) return null;
  const m = loadMeasurements(projectId);
  const q = (x: unknown) => { const s = String(x ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
  const rows = [['Parameter', 'Unit', 'Model value', 'Source', 'Reference', 'Measured', 'Date', 'Instrument', 'Difference', 'Within tolerance']];
  for (const p of params) { const x = m[p.id]; const c = x ? compare(p, x.value) : null; rows.push([p.label, p.unit, String(p.model), p.source, p.ref, x ? String(x.value) : '', x?.date ?? '', x?.instrument ?? '', c ? (c.d * 100).toFixed(1) + ' %' : '', c ? (c.out ? 'no' : 'yes') : '']); }
  return rows.map(r => r.map(q).join(',')).join('\n') + '\n';
}

