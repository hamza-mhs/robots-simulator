// "How the code talks to this part": the pins a part is wired to (through wires and series resistors) and the
// sketch lines that use them, checked on the shipped project solutions.
import { describe, expect, it } from 'vitest';
import SOL from '../src/content/projects/solutions.json';
import { lessonById } from '../src/content';
import { codeFor, partPins } from '../src/code/pinmap';
import { projectFiles } from '../src/code/files';
import type { Part } from '../src/engine/parts';

const sol = SOL as unknown as Record<string, { parts: Part[] }>;
const codeOf = (id: string) => { const l = lessonById(id)!; return [...(l.steps ?? [])].reverse().find(s => s.code)?.code ?? l.code ?? ''; };

describe('pin map', () => {
  it('finds the Uno pin behind each traffic-light LED, through its resistor', () => {
    const parts = sol['p-traffic'].parts;
    const leds = parts.filter(p => p.kind === 'led');
    expect(leds.length).toBe(3);
    const pins = leds.map(l => partPins(l, parts));
    for (const p of pins) expect(p.length).toBe(1);
    expect(new Set(pins.map(p => p[0])).size).toBe(3); // three different pins
  });
  it('links each LED to the sketch lines that drive it', () => {
    const parts = sol['p-traffic'].parts, code = codeOf('p-traffic');
    for (const l of parts.filter(p => p.kind === 'led')) {
      const link = codeFor(partPins(l, parts), code);
      expect(link.uses.some(u => u.call === 'pinMode')).toBe(true);
      expect(link.uses.some(u => u.call === 'digitalWrite')).toBe(true);
    }
  });
  it('follows named constants and #defines', () => {
    const src = '#define BTN 2\nconst int LED = 13;\nvoid setup(){ pinMode(LED, OUTPUT); pinMode(BTN, INPUT_PULLUP); }\nvoid loop(){ digitalWrite(LED, digitalRead(BTN)); }\n';
    const l = codeFor(['D13'], src);
    expect(l.names).toEqual(['LED']);
    expect(l.lines).toEqual([2, 3, 4]);
    expect(codeFor(['D2'], src).uses.map(u => u.call)).toEqual(['pinMode', 'digitalRead']);
    expect(codeFor(['A0'], 'int v = analogRead(A0);').uses[0].call).toBe('analogRead');
  });
  it('a part on the power rails only has no Arduino pin', () => {
    const parts = sol['p-traffic'].parts;
    const bat = parts.find(p => p.kind === 'battery');
    if (bat) expect(partPins(bat, parts)).toEqual([]);
  });
});

describe('project files', () => {
  it('builds a parts list and a wiring list from the circuit', () => {
    const parts = sol['p-traffic'].parts;
    const f = projectFiles('Traffic light', 'void setup(){}\nvoid loop(){}\n', parts);
    expect(Object.keys(f)).toEqual(['sketch.ino', 'parts.csv', 'wiring.csv', 'README.md']);
    expect(f['parts.csv']).toMatch(/^qty,part,value\n/);
    expect(f['parts.csv']).toMatch(/Jumper wire/);
    expect(f['wiring.csv'].trim().split('\n').length).toBe(1 + parts.reduce((n, p) => n + p.pins.length, 0));
  });
});
