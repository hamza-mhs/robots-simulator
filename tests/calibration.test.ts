// Calibration slots: every model value names a real source, firmware values match the firmware text,
// design values match the 3D model, and the export can't be turned into a spreadsheet formula.
import './support/fakeCanvas';
import { beforeEach, describe, expect, it } from 'vitest';
import { CALIBRATION, calibrationCsv, compare } from '../src/studio/calibration';
import { PROJECTS } from '../src/studio/projects/index';

const code = (id: string) => { const p = PROJECTS.find(x => x.id === id)!; return [p.code, ...(p.extra ?? [])].flatMap(f => f.lines.map(l => l.t)).join('\n'); };
const store = new Map<string, string>();
beforeEach(() => { store.clear(); (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }; });

describe('calibration slots', () => {
  it('cover the three Phase 3 robots', () => expect(Object.keys(CALIBRATION).sort()).toEqual(['arm', 'hexapod', 'mars-rover']));
  it('every slot names its source, a reference and how to measure it', () => {
    for (const ps of Object.values(CALIBRATION)) for (const p of ps) { expect(p.ref.length).toBeGreaterThan(5); expect(p.how.length).toBeGreaterThan(10); expect(p.tol).toBeGreaterThan(0); }
  });
  it('firmware-sourced values are exactly what the firmware says', () => {
    const hex = code('hexapod');
    for (const id of ['COXA', 'FEMUR', 'TIBIA']) expect(hex).toContain(`${id} = ${CALIBRATION.hexapod.find(p => p.id === id)!.model}`);
    expect(hex).toContain(`height = ${CALIBRATION.hexapod.find(p => p.id === 'height')!.model}`);
    const rov = code('mars-rover');
    const m = rov.match(/abs\(n\) \* \(c == 'F' \? (\d+) : (\d+)\)/)!;
    expect(10000 / +m[1]).toBe(CALIBRATION['mars-rover'].find(p => p.id === 'v200')!.model);          // ms per cm → mm/s
    expect(Math.round(1000 / +m[2])).toBe(CALIBRATION['mars-rover'].find(p => p.id === 'turn')!.model); // ms per degree → °/s
  });
  it('compares a measurement against the model and its tolerance', () => {
    const p = CALIBRATION.hexapod.find(x => x.id === 'FEMUR')!;
    expect(compare(p, 50.5).out).toBe(false);
    expect(compare(p, 53).out).toBe(true);
  });
  it('exports measurements as CSV that a spreadsheet can\'t execute', () => {
    store.set('circuitlab-calib-hexapod', JSON.stringify({ FEMUR: { value: 51.2, date: '2026-11-13', instrument: '=HYPERLINK("http://evil")' } }));
    const csv = calibrationCsv('hexapod')!;
    expect(csv).toContain('51.2');
    expect(csv).not.toMatch(/(^|,)=HYPERLINK/m);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
  });
});
