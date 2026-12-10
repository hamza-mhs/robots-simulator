// Static + live checks that explain WHY a circuit isn't doing what you expect.
import { pinName, stripOf, stripName } from './board';
import { CHIPS, SPECS, chipType, type Part } from './parts';
import { joined, type SimState, type SolveResult } from './solver';

export interface Finding { level: 'error' | 'warn' | 'tip'; text: string; partId?: string }

export function diagnose(parts: Part[], res: SolveResult | null, st: SimState): Finding[] {
  const out: Finding[] = [];
  const name = (p: Part) => SPECS[p.kind].name;
  const bats = parts.filter(p => p.kind === 'battery');
  const uno = parts.some(p => p.kind === 'uno');
  if (!bats.length && !uno) {
    if (parts.length) out.push({ level: 'tip', text: 'No power source on the board. Add a battery and connect its leads to the rails.' });
    return out;
  }

  // strip usage
  const use: Record<string, { p: Part; pin: number }[]> = {};
  parts.forEach(p => p.pins.forEach((h, pin) => (use[stripOf(h)] ??= []).push({ p, pin })));

  for (const p of parts) {
    const S = p.pins.map(stripOf);
    // both legs of a 2-leg part in the same strip → bypassed
    if (p.pins.length === 2 && S[0] === S[1] && p.kind !== 'wire') {
      out.push({ level: 'error', partId: p.id, text: `${name(p)}: both legs are in ${stripName(S[0])}. They're joined by the same metal clip, so the part is short-circuited and nothing flows through it. Turn it to span two different columns, or straddle the centre gap.` });
    }
    // dangling legs
    if (p.kind === 'ic') {
      const chip = CHIPS[String(p.props.chip)];
      if (chipType(chip) === 'logic') chip?.gates.forEach(g => {
        if ((use[stripOf(p.pins[g.out - 1])]?.length ?? 0) < 2) return; // gate not used
        g.ins.forEach(n => {
          if ((use[stripOf(p.pins[n - 1])]?.length ?? 0) < 2) out.push({ level: 'warn', partId: p.id, text: `${p.props.chip} pin ${n} is a floating input. CMOS inputs never "default" to 0 or 1: they drift and can make the output flicker and the chip heat. Tie every used gate's inputs to a signal, + or −.` });
        });
      });
    }
    p.pins.forEach((h, i) => {
      const s = stripOf(h);
      if (s.startsWith('uno:') || p.kind === 'ic') return;
      if ((use[s]?.length ?? 0) === 1 && p.kind !== 'wire') {
        out.push({ level: 'warn', partId: p.id, text: `${name(p)} leg "${SPECS[p.kind].pinNames[i]}" sits alone in ${stripName(s)}. Nothing else connects there, so no current can flow through this part: it's an open circuit.` });
      } else if ((use[s]?.length ?? 0) === 1 && p.kind === 'wire') {
        out.push({ level: 'warn', partId: p.id, text: `A jumper wire ends in ${stripName(s)}, but nothing else is plugged into that strip.` });
      }
    });
  }

  // rail halves (a classic: power on the top rail, parts on the bottom one)
  const touches = (s: string) => (use[s]?.length ?? 0) > 0;
  const batOn = new Set(bats.flatMap(b => b.pins.map(stripOf)));
  for (const [a, b] of [['tp', 'bp'], ['tn', 'bn']] as const) {
    const fed = batOn.has(a) ? a : batOn.has(b) ? b : null;
    const other = fed === a ? b : a;
    if (fed && touches(other) && !parts.some(w => w.kind === 'wire' && [stripOf(w.pins[0]), stripOf(w.pins[1])].sort().join() === [a, b].sort().join())) {
      out.push({ level: 'warn', text: `The battery feeds the ${stripName(fed)}, but parts use the ${stripName(other)}. The top and bottom rails are separate clips. Bridge them with a jumper wire.` });
    }
  }

  // Uno + separate battery: grounds must be joined
  if (uno && bats.length) {
    const links = parts.filter(p => p.kind === 'wire' || p.kind === 'fuse' || (p.kind === 'switch' && +p.props.closed));
    const seen = new Set(['uno:GND']), q = ['uno:GND'];
    while (q.length) { const s = q.shift()!; for (const w of links) { const S = w.pins.map(stripOf); if (S.includes(s)) for (const x of S) if (!seen.has(x)) { seen.add(x); q.push(x); } } }
    if (bats.some(b => !seen.has(stripOf(b.pins[1])))) out.push({ level: 'warn', text: 'The Uno\'s GND isn\'t connected to the battery\'s − terminal. With no common ground, the Uno\'s 5 V signals have no reference in the battery circuit: a pin\'s "HIGH" means nothing there. Wire Uno GND to the battery − rail.' });
  }
  if (!res || !res.powered) return out;
  if (res.mcu) {
    for (let n = 0; n < 20; n++) {
      const name = pinName(n);
      if (st.damage['uno:' + name]) { out.push({ level: 'error', text: `Uno pin ${name} is dead (over-current). Fix the circuit, then select the Uno and press Replace board.` }); continue; }
      const i = Math.abs(res.mcu.pinIpk[n] ?? 0);
      if (i > 0.022) out.push({ level: 'warn', text: `Uno pin ${name} is carrying ${(i * 1000).toFixed(0)} mA: above the 20 mA recommended limit (40 mA kills it). Add or increase a series resistor, or switch the load with a transistor.` });
    }
    if (!res.mcu.powered) out.push({ level: 'error', text: 'USB polyfuse has tripped: the Uno is unpowered until it cools. Remove whatever is drawing > 500 mA (a short, a motor, a servo bank).' });
    else if (res.mcu.supplyI > 0.35) out.push({ level: 'warn', text: `The Uno is supplying ${(res.mcu.supplyI * 1000).toFixed(0)} mA from USB, close to the ~500 mA polyfuse limit.` });
  }

  for (const p of parts) {
    const r = res.parts[p.id];
    if (!r) continue;
    const dmg = st.damage[p.id];
    if (dmg) {
      out.push({ level: 'error', partId: p.id, text: `${name(p)} is ${dmg === 'shorted' ? 'destroyed (failed short)' : dmg}. Select it and press Replace once the cause is fixed.` });
      continue;
    }
    switch (p.kind) {
      case 'led':
        if (r.v < -0.5) out.push({ level: 'warn', partId: p.id, text: `LED is reversed: its cathode is at the higher voltage (${r.v.toFixed(2)} V across it). Diodes only conduct anode → cathode. Swap its legs (long leg toward +).` });
        else if (r.i > 0.025) out.push({ level: 'warn', partId: p.id, text: `LED current is ${(r.i * 1000).toFixed(0)} mA, above the 20 mA rating. Increase the series resistor: R = (Vsupply − Vf) / 0.015.` });
        break;
      case 'resistor':
        if (r.hot) out.push({ level: 'warn', partId: p.id, text: `Resistor is dissipating ${r.p.toFixed(2)} W: over its ${p.props.watts} W rating and getting hot.` });
        break;
      case 'cap':
        if (r.v < -0.3) out.push({ level: 'warn', partId: p.id, text: 'Electrolytic capacitor is reverse-biased. The − stripe must face the lower voltage.' });
        break;
      case 'nmos': {
        const g = stripOf(p.pins[0]);
        if ((use[g]?.length ?? 0) <= 1) out.push({ level: 'warn', partId: p.id, text: 'MOSFET gate is floating. A gate is a tiny capacitor, so a floating gate picks up noise and the MOSFET half-turns-on and heats. Add a 10 kΩ pull-down from gate to source.' });
        if (r.mode === 'partly on' && Math.abs(r.i) > 0.05) out.push({ level: 'warn', partId: p.id, text: `MOSFET is only partly on (Vgs = ${(r.vgs ?? 0).toFixed(2)} V), so it acts like a resistor and wastes power as heat. Drive the gate harder or use a logic-level part.` });
        break;
      }
      case 'npn': case 'pnp':
        if (r.mode === 'active' && Math.abs(r.ic ?? 0) > 0.01) out.push({ level: 'tip', partId: p.id, text: `Transistor is in the ACTIVE region (Vce = ${(r.vce ?? 0).toFixed(2)} V): it's amplifying, not switching, and burns ${(r.p * 1000).toFixed(0)} mW. For a switch, lower the base resistor so it saturates (Vce ≈ 0.1 V).` });
        break;
      case 'motor': {
        const sw = parts.some(q => (q.kind === 'npn' || q.kind === 'pnp' || q.kind === 'nmos') && q.pins.some(h => p.pins.some(m => stripOf(m) === stripOf(h))));
        const fly = parts.some(d => d.kind === 'diode' && d.pins.every(h => p.pins.some(m => stripOf(m) === stripOf(h))));
        if (sw && !fly) out.push({ level: 'warn', partId: p.id, text: 'Motor is switched by a transistor but has no flyback diode across it. Every time it switches off, the coil fires a high-voltage spike into the transistor.' });
        break;
      }
      case 'ic': {
        const c = CHIPS[String(p.props.chip)];
        const need = chipType(c) === 'timer' ? 4.5 : chipType(c) === 'logic' || chipType(c) === 'counter' ? 1.5 : 3;
        if (r.v < need) out.push({ level: 'warn', partId: p.id, text: `${p.props.chip} has no usable power (${r.v.toFixed(1)} V). It needs VCC on pin ${c?.vccPin ?? 14} and GND on pin ${c?.gndPin ?? 7}${chipType(c) === 'timer' ? ', at least 4.5 V' : ''}, even though the schematic symbol doesn't show them.` });
        if (chipType(c) === 'timer' && r.v >= need && (r.mode ?? '').includes('LOW')) {
          const rst = stripOf(p.pins[3]);
          if ((use[rst]?.length ?? 0) < 2) out.push({ level: 'warn', partId: p.id, text: 'NE555 pin 4 (RESET) is floating. Tie it to + : left open it can read as LOW and hold the output off.' });
        }
        break;
      }
      case 'vreg':
        if ((r.mode ?? '').startsWith('dropout')) out.push({ level: 'warn', partId: p.id, text: `The 7805 needs about 2 V more on IN than it gives out. With ${(r.v ?? 0).toFixed(2)} V out it is in dropout: feed it at least 7 V.` });
        if ((r.p ?? 0) > 2) out.push({ level: 'warn', partId: p.id, text: `The 7805 is burning ${(r.p ?? 0).toFixed(1)} W as heat. Without a heatsink a TO-220 runs about 50 °C hotter per watt, so above ~2 W it shuts itself down. Lower the input voltage, reduce the load, or add a heatsink.` });
        break;
      case 'servo': {
        const sv = st.servo[p.id];
        const S = p.pins.map(stripOf);
        if (r.v < 3.5) out.push({ level: 'warn', partId: p.id, text: `Servo has no usable power (${r.v.toFixed(2)} V between red and brown). It needs 4.8–6 V from a supply that can deliver its stall current.` });
        else if (sv && !sv.signal) {
          const gnd = joined(parts, S[0], 'uno:GND', ['wire', 'fuse']);
          out.push({ level: 'warn', partId: p.id, text: !gnd ? 'Servo is powered but its GND (brown) isn\'t joined to the Uno\'s GND, so it can\'t read the signal pulses. Connect the grounds.' : 'Servo is powered but sees no control pulses. Check that the orange wire goes to the pin you attach() in code, and that the sketch is uploaded.' });
        }
        if (sv?.stalled) out.push({ level: 'error', partId: p.id, text: `Servo is STALLED: the load (${p.props.load} kg·cm) is more than it can lift, so it draws its full stall current (${(r.i * 1000).toFixed(0)} mA) and heats up. It burns out after a few seconds.` });
        if (joined(parts, S[1], 'uno:5V', ['wire'])) out.push({ level: 'tip', partId: p.id, text: 'This servo is powered from the Uno\'s 5V pin. That works for one small servo with no load. Several servos, or any real load, exceed the USB fuse: give servos their own 5–6 V supply.' });
        break;
      }
      case 'battery':
        if (-r.i > 2.5) out.push({ level: 'error', partId: p.id, text: `SHORT CIRCUIT: ${(-r.i).toFixed(1)} A. There is a near-zero-resistance path from + to −. The terminal voltage has collapsed to ${r.v.toFixed(2)} V.` });
        else if (r.v < +p.props.volts * 0.85 && -r.i > 0.05) out.push({ level: 'tip', partId: p.id, text: `Battery sagging to ${r.v.toFixed(2)} V under ${(-r.i * 1000).toFixed(0)} mA: its internal resistance (${p.props.rint} Ω) eats ${(-r.i * +p.props.rint).toFixed(2)} V.` });
        break;
    }
  }
  if (!res.converged) out.push({ level: 'tip', text: 'The solver could not settle on a stable state. The circuit may be oscillating between states. Try simplifying it.' });
  return dedupe(out);
}

function dedupe(f: Finding[]) {
  const seen = new Set<string>();
  return f.filter(x => (seen.has(x.text) ? false : (seen.add(x.text), true)));
}
