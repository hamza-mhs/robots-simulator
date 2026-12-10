// The 74HC chip lessons, walked through end to end on the simulator, plus the physical pinout they rely on.
// A real DIP chip seen from above with its notch on the left has pin 1 bottom-left, pins 1–7 running left to
// right along the bottom row, and 8–14 coming back along the top row (anticlockwise). On this board the
// bottom row next to the centre gap is row f, the top one row e.
import { describe, expect, it } from 'vitest';
import { lessonById } from '../src/content';
import { P } from '../src/content/types';
import { dipPins, type Part } from '../src/engine/parts';
import { advance, newMeter, newSimState, type Ctx, type SolveResult } from '../src/engine/solver';
import { holeXY } from '../src/engine/board';

type Api = { W: (a: string, b: string) => void; add: (...p: Part[]) => void; set: (id: string, k: string, v: number) => void; run: (ms: number) => void; press: (id: string, ms?: number) => void; pressed: Set<string> };
function walk(id: string, script: (a: Api) => void) {
  const L = lessonById(id)!;
  const steps = L.steps ?? (L.tasks ?? []).map(t => ({ title: t.text, check: t.check, body: [] }));
  const parts = L.setup!(); const st = newSimState(); const meter = newMeter(); const pressed = new Set<string>();
  let ctx: Ctx | undefined, res: SolveResult | null = null, done = 0;
  const tick = () => { while (done < steps.length) { const s = steps[done]; if (!s.check) { done++; continue; } let ok = false; try { ok = s.check({ parts, res, st, meter, pressed }); } catch { ok = false; } if (!ok) break; done++; } };
  const run = (ms: number) => { for (let i = 0; i < ms; i++) { const o = advance(st, { parts, meter, pressed, dt: 0.001 }, ctx); ctx = o.ctx; res = o.res; if (i % 10 === 0) tick(); } };
  script({
    W: (a, b) => parts.push(P('wire', [a, b])), add: (...ps) => parts.push(...ps), pressed,
    set: (pid, k, v) => { parts.find(p => p.id === pid)!.props[k] = v; }, run,
    press: (pid, ms = 150) => { pressed.add(pid); run(ms); pressed.clear(); run(80); },
  });
  return { done, total: steps.length };
}

describe('DIP-14 pinout matches a real chip seen from above', () => {
  it('pin 1 is bottom-left and the pins run anticlockwise', () => {
    const p = dipPins(10).map(holeXY); // layout y grows downwards, so "bottom" = larger y
    expect(p[0][1]).toBeGreaterThan(p[13][1]);            // pin 1 below pin 14
    expect(p[0][0]).toBeLessThan(p[6][0]);                 // 1 → 7 runs left to right
    expect(p[7][0]).toBeGreaterThan(p[13][0]);             // 8 → 14 runs right to left
    expect(p[0][0]).toBe(p[13][0]);                        // 1 and 14 share the notch end
    expect(dipPins(10)[0]).toBe('f:10'); expect(dipPins(10)[13]).toBe('e:10');
  });
});

describe('logic chip lessons complete with a correct build', () => {
  const cases: [string, (a: Api) => void][] = [
    ['sL-and-chip', a => {
      a.W('a:10', 'tp:10'); a.W('j:16', 'bn:16'); a.run(30);
      a.W('j:12', 'j:22'); a.add(P('resistor', ['i:22', 'i:25'], { ohms: 330 }), P('led', ['h:25', 'h:26'], {}, 'l')); a.W('j:26', 'bn:26');
      a.set('swA', 'closed', 1); a.set('swB', 'closed', 1); a.run(50); a.set('swB', 'closed', 0); a.run(50);
    }],
    ['sL-nand', a => { a.W('i:12', 'i:13'); a.W('h:13', 'h:14'); a.run(30); a.W('g:15', 'g:22'); a.set('swA', 'closed', 1); a.set('swB', 'closed', 1); a.run(50); a.set('swB', 'closed', 0); a.run(50); a.set('swA', 'closed', 0); a.run(50); }],
    ['sL-half-adder', a => {
      a.W('a:22', 'i:2'); a.W('d:22', 'i:12'); a.W('a:25', 'h:3'); a.W('d:25', 'h:13'); a.W('g:4', 'g:21'); a.W('g:14', 'g:26');
      a.set('swA', 'closed', 1); a.run(40); a.set('swA', 'closed', 0); a.set('swB', 'closed', 1); a.run(40); a.set('swA', 'closed', 1); a.run(40);
    }],
    ['sL-latch-build', a => { a.W('j:12', 'j:13'); a.W('j:15', 'j:11'); a.run(30); a.pressed.add('set'); a.run(60); a.pressed.clear(); a.run(60); a.press('rst'); a.run(60); }],
    ['p-staircase', a => {
      a.W('a:12', 'tp:12'); a.W('j:18', 'bn:18'); a.run(30); a.W('j:4', 'j:12'); a.W('i:7', 'i:13'); a.run(20); a.W('j:14', 'i:22'); a.run(20);
      a.set('swA', 'closed', 1); a.run(30); a.set('swB', 'closed', 1); a.run(30); a.set('swA', 'closed', 0); a.run(30);
    }],
    ['p-full-adder', a => {
      a.W('a:25', 'j:1'); a.W('d:25', 'j:9'); a.W('e:27', 'j:2'); a.W('d:27', 'j:10'); a.run(20);
      a.W('i:3', 'i:4'); a.W('c:29', 'i:5'); a.W('i:6', 'i:24');
      const combos = ['000', '100', '010', '001', '110', '011', '101', '111'];
      const setc = (s: string) => { a.set('swA', 'closed', +s[0]); a.set('swB', 'closed', +s[1]); a.set('swC', 'closed', +s[2]); a.run(40); };
      combos.forEach(setc);
      a.W('h:3', 'h:12'); a.W('d:29', 'h:13'); a.W('h:11', 'h:17'); a.W('g:14', 'g:18'); a.W('h:19', 'a:24'); a.run(30);
      combos.forEach(setc);
    }],
  ];
  for (const [id, script] of cases) it(id, () => { const r = walk(id, script); expect(r.done).toBe(r.total); });
});
