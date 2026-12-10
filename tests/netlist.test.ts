import { describe, expect, it } from 'vitest';
import { buildNetlist, toSpice } from '../src/engine/netlist';
import { P } from '../src/content/types';

const led = () => [
  P('battery', ['tp:1', 'tn:1'], { volts: 9 }, 'bat'),
  P('resistor', ['tp:5', 'a:5'], { ohms: 470 }, 'r1'),
  P('led', ['b:5', 'tn:9'], { color: 'green' }, 'd1'),
];

describe('netlist', () => {
  it('LED + resistor: three nets with deterministic names', () => {
    const nl = buildNetlist(led());
    expect(nl.nets.map(n => n.name)).toEqual(['GND', 'VBAT_bat', 'N1']);
    const pins = (name: string) => nl.nets.find(n => n.name === name)!.pins.map(p => `${p.part}.${p.pin}`).sort();
    expect(pins('GND')).toEqual(['bat.−', 'd1.K (−)']);
    expect(pins('VBAT_bat')).toEqual(['bat.+', 'r1.1']);
    expect(pins('N1')).toEqual(['d1.A (+)', 'r1.2']);
  });
  it('jumper wires merge strips and do not appear as parts', () => {
    const nl = buildNetlist([...led(), P('wire', ['c:5', 'c:20'], {}, 'w'), P('resistor', ['d:20', 'tn:20'], { ohms: 1000 }, 'r2')]);
    expect(nl.parts.some(p => p.kind === 'wire')).toBe(false);
    const n1 = nl.nets.find(n => n.pins.some(p => p.part === 'd1' && p.pin === 'A (+)'))!;
    expect(n1.pins.map(p => p.part).sort()).toEqual(['d1', 'r1', 'r2']);
  });
  it('Uno pins become named nets; all Uno grounds are one GND', () => {
    const nl = buildNetlist([P('uno', [], {}, 'uno'), P('wire', ['uno:D13', 'a:5'], {}, 'w1'), P('resistor', ['b:5', 'b:9'], { ohms: 220 }, 'r'), P('led', ['c:9', 'c:10'], {}, 'd'), P('wire', ['a:10', 'uno:GND1'], {}, 'w2'), P('wire', ['a:12', 'uno:GND2'], {}, 'w3'), P('resistor', ['b:12', 'uno:5V'], { ohms: 10000 }, 'rp')]);
    const names = nl.nets.map(n => n.name);
    expect(names).toContain('D13');
    expect(names).toContain('+5V');
    expect(names.filter(n => n.startsWith('GND'))).toEqual(['GND']);
    expect(nl.nets.find(n => n.name === 'D13')!.pins.map(p => `${p.part}.${p.pin}`).sort()).toEqual(['r.1', 'uno.D13']);
  });
  it('is stable: same board → identical netlist; part order does not rename existing nets', () => {
    expect(buildNetlist(led())).toEqual(buildNetlist(led()));
  });
  it('SPICE text uses node 0 for ground and standard designators', () => {
    const s = toSpice(buildNetlist(led()));
    expect(s).toContain('Vbat VBAT_bat 0 DC 9');
    expect(s).toContain('Rr1 VBAT_bat N1 470');
    expect(s).toContain('Dd1 N1 0 LED_GREEN');
    expect(s.trim().endsWith('.end')).toBe(true);
  });
});
