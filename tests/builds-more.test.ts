// Every Phase 4 build walked end to end on the simulator with a correct circuit (the same moves a learner
// makes), so each step's check is reachable and passes.
import { describe, expect, it } from 'vitest';
import { lessonById } from '../src/content';
import { P } from '../src/content/types';
import type { Part } from '../src/engine/parts';
import { advance, newMeter, newSimState, type Ctx, type SolveResult } from '../src/engine/solver';

type Api = { W: (a: string, b: string) => void; add: (...p: Part[]) => void; del: (id: string) => void; set: (id: string, k: string, v: number) => void; run: (ms: number) => void; hold: (id: string, ms: number) => void; probe: (red: string, black: string) => void };
function walk(id: string, script: (a: Api) => void) {
  const L = lessonById(id)!;
  const steps = (L.tasks ?? []).map(t => t.check);
  const parts = L.setup!(); const st = newSimState(); const meter = newMeter(); const pressed = new Set<string>();
  let ctx: Ctx | undefined, res: SolveResult | null = null, done = 0;
  const tick = () => { while (done < steps.length) { let ok = false; try { ok = steps[done]({ parts, res, st, meter, pressed }); } catch { ok = false; } if (!ok) break; done++; } };
  const run = (ms: number) => { for (let i = 0; i < ms; i++) { const o = advance(st, { parts, meter, pressed, dt: 0.001 }, ctx); ctx = o.ctx; res = o.res; if (i % 10 === 0) tick(); } tick(); };
  script({
    W: (a, b) => parts.push(P('wire', [a, b])), add: (...ps) => parts.push(...ps),
    del: pid => { const i = parts.findIndex(p => p.id === pid); parts.splice(i, 1); },
    set: (pid, k, v) => { parts.find(p => p.id === pid)!.props[k] = v; }, run,
    hold: (pid, ms) => { pressed.add(pid); run(ms); pressed.delete(pid); },
    probe: (red, black) => { Object.assign(meter, { red, black, mode: 'V20', redJack: 'VO' }); },
  });
  return { done, total: steps.length };
}

const cases: [string, (a: Api) => void][] = [
  ['s2-555-blinker', a => {
    a.W('d:12', 'g:11'); a.run(20); a.add(P('cap', ['h:11', 'bn:11'], { uF: 10, vmax: 16 })); a.run(20);
    a.add(P('resistor', ['i:12', 'i:18'], { ohms: 470 }), P('led', ['h:18', 'h:19'])); a.W('j:19', 'bn:19'); a.run(2500);
    a.set('r2', 'ohms', 10000); a.run(1500);
  }],
  ['s2-555-oneshot', a => {
    a.add(P('cap', ['d:12', 'tn:12'], { uF: 10, vmax: 16 })); a.run(50);
    a.add(P('resistor', ['j:12', 'j:18'], { ohms: 470 }), P('led', ['i:18', 'i:19'])); a.W('j:19', 'bn:19'); a.run(100);
    a.hold('go', 60); a.run(1600);
  }],
  ['s2-comparator-alarm', a => {
    a.W('c:21', 'h:11'); a.run(20);
    a.add(P('resistor', ['bp:7', 'j:7'], { ohms: 1000 }), P('led', ['i:7', 'i:10'])); a.run(50);
    a.set('ldr', 'lux', 1); a.run(50); a.set('ldr', 'lux', 300); a.run(50);
    a.add(P('resistor', ['g:10', 'g:12'], { ohms: 100000 })); a.run(30);
  }],
  ['s2-opamp-amplifier', a => {
    a.add(P('resistor', ['g:10', 'g:11'], { ohms: 10000 }, 'rf'), P('resistor', ['i:11', 'bn:11'], { ohms: 10000 })); a.run(20);
    a.probe('j:10', 'bn:5'); a.run(20);
    a.set('rf', 'ohms', 47000); a.set('knob', 'pos', 0.3); a.run(30);
  }],
  ['s2-opamp-buffer', a => {
    a.probe('d:20', 'tn:5'); a.run(20);
    a.W('e:20', 'j:12'); a.W('g:10', 'g:11'); a.run(20);
    a.del('load'); a.add(P('resistor', ['i:10', 'bn:10'], { ohms: 1000 })); a.probe('h:10', 'tn:5'); a.run(30);
  }],
  ['s2-regulator', a => {
    a.W('a:15', 'tp:15'); a.W('a:16', 'tn:16'); a.run(20);
    a.probe('d:17', 'tn:5'); a.run(20);
    a.add(P('resistor', ['b:17', 'tn:17'], { ohms: 100 })); a.run(20);
    a.set('bat', 'volts', 6); a.run(20);
  }],
  ['s2-transistor-blinker', a => {
    a.add(P('cap', ['d:12', 'd:21'], { uF: 47, vmax: 16 })); a.run(30);
    a.add(P('cap', ['d:22', 'd:11'], { uF: 22, vmax: 16 })); a.run(5000);
  }],
  ['s2-darlington-touch', a => {
    a.hold('touch1', 100); a.W('g:15', 'g:21'); a.W('g:17', 'g:22'); a.run(20); a.hold('touch2', 100);
  }],
  ['sL-not', a => { a.W('a:10', 'tp:10'); a.W('j:16', 'bn:16'); a.run(20); a.add(P('resistor', ['j:11', 'j:22'], { ohms: 330 }), P('led', ['i:22', 'i:23'])); a.W('j:23', 'bn:23'); a.run(30); a.set('swA', 'closed', 1); a.run(30); }],
  ['sL-or', a => {
    a.W('a:10', 'tp:10'); a.W('j:16', 'bn:16'); a.run(20); a.W('j:12', 'j:22'); a.add(P('resistor', ['i:22', 'i:25'], { ohms: 330 }), P('led', ['h:25', 'h:26'])); a.W('j:26', 'bn:26');
    a.set('swA', 'closed', 1); a.run(30); a.set('swB', 'closed', 1); a.run(30); a.set('swA', 'closed', 0); a.run(30); a.set('swB', 'closed', 0); a.run(30);
  }],
  ['sL-majority', a => {
    a.W('i:12', 'a:8'); a.W('j:16', 'a:7'); a.run(20); a.W('j:21', 'j:22'); a.W('a:9', 'j:23'); a.run(20);
    for (let k = 0; k < 8; k++) { a.set('swA', 'closed', k & 1); a.set('swB', 'closed', (k >> 1) & 1); a.set('swC', 'closed', (k >> 2) & 1); a.run(30); }
  }],
  ['sL-counter', a => { a.W('i:5', 'j:12'); a.run(20); a.W('j:13', 'bn:13'); a.run(5000); }],
];

describe('Phase 4 builds complete with a correct circuit', () => {
  for (const [id, script] of cases) it(id, () => { const r = walk(id, script); expect(r.done, `${id}: ${r.done}/${r.total} steps`).toBe(r.total); });
});
describe('and do not complete themselves', () => {
  for (const [id] of cases) it(id + ' at setup', () => { const r = walk(id, a => a.run(300)); expect(r.done).toBe(0); });
});

describe('transistor state does not depend on history', () => {
  // A Darlington pair used to lock up in a stale "saturated" state if the circuit had run before the touch.
  it('the Darlington lights the LED fully whether or not the circuit ran first', () => {
    for (const pre of [0, 1, 20]) {
      const parts = lessonById('s2-darlington-touch')!.setup!();
      parts.push(P('wire', ['g:15', 'g:21']), P('wire', ['g:17', 'g:22']));
      const st = newSimState(), meter = newMeter(), pressed = new Set<string>();
      let ctx: Ctx | undefined, res: SolveResult | null = null;
      const run = (n: number) => { for (let i = 0; i < n; i++) { const o = advance(st, { parts, meter, pressed, dt: 1e-3 }, ctx); ctx = o.ctx; res = o.res; } };
      run(pre); pressed.add('touch2'); run(30);
      expect(res!.parts.l2.i, `after ${pre} ms idle`).toBeGreaterThan(0.012);
    }
  });
});
