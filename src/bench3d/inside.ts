// What's inside a component: each model is a set of labelled pieces with an "explode" direction, so the
// explorer can pull the part apart (and a cutaway where a shell would hide everything). Dimensions follow
// the common package drawings (5 mm LED, 6.3 × 11 mm electrolytic, 1/4 W resistor, 6 mm tactile switch,
// DIP-14); internal proportions are representative, not from one manufacturer.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAT, canvasTex, own, pbr } from './look';
import { INSIDE_TITLES, type InsideKey } from './insideKeys';

export interface Piece { obj: THREE.Object3D; label: string; note: string; dir: THREE.Vector3; anchor: THREE.Vector3 }
export interface Inside { group: THREE.Group; pieces: Piece[]; size: number; facts: [string, string][] }
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// Each mesh gets its own copy of the material so the explorer can highlight one piece without lighting up
// every other part on the site that shares the cached material.
const m = (g: THREE.BufferGeometry, mat: THREE.Material) => { const x = new THREE.Mesh(g, own(mat.clone())); x.castShadow = true; x.receiveShadow = true; return x; };
function piece(list: Piece[], group: THREE.Group, obj: THREE.Object3D, label: string, note: string, dir: THREE.Vector3, anchor = v(0, 0, 0)) {
  group.add(obj); list.push({ obj, label, note, dir, anchor }); obj.userData.base = obj.position.clone();
}
const lead = (from: THREE.Vector3, to: THREE.Vector3, r = 0.25) => m(new THREE.TubeGeometry(new THREE.LineCurve3(from, to), 1, r, 10), MAT.lead());

function led(): Inside {
  const g = new THREE.Group(), P: Piece[] = [];
  const prof: THREE.Vector2[] = [[0, 0], [2.9, 0], [2.9, 1], [2.5, 1], [2.5, 5.6]].map(([x, y]) => new THREE.Vector2(x, y));
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; prof.push(new THREE.Vector2(Math.max(0.001, 2.5 * Math.cos(a)), 5.6 + 2.5 * Math.sin(a))); }
  const lens = m(new THREE.LatheGeometry(prof, 40, 0, Math.PI * 1.5), own(new THREE.MeshPhysicalMaterial({ color: 0xff3b30, roughness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide, clearcoat: 1 })));
  lens.position.y = 0;
  piece(P, g, lens, 'Epoxy lens', 'Coloured, clear plastic that holds everything and shapes the beam. Cut away here.', v(0, 0.6, -1));
  const anvil = new THREE.Group();
  anvil.add(m(new THREE.BoxGeometry(1.6, 3, 0.5), MAT.steel())); const cup = m(new THREE.CylinderGeometry(0.75, 0.55, 0.6, 20), MAT.steel()); cup.position.set(0, 1.7, 0); anvil.add(cup);
  anvil.add(lead(v(0, -1.5, 0), v(0, -18, 0), 0.25)); anvil.position.set(0.9, 2.4, 0);
  piece(P, g, anvil, 'Anvil (cathode, −)', 'The bigger internal piece, with a reflector cup. The flat on the rim and the shorter leg are on this side.', v(1, 0, 0));
  const die = m(new THREE.BoxGeometry(0.5, 0.2, 0.5), own(new THREE.MeshStandardMaterial({ color: 0xffd2a0, emissive: 0xff6a00, emissiveIntensity: 1.2 })));
  die.position.set(0.9, 4.45, 0); (die.material as THREE.Material).userData.glow = true;
  piece(P, g, die, 'LED die', 'A 0.25 mm chip of semiconductor where the light is made. Everything else exists to feed it current and get its light out.', v(0.2, 1, 0));
  const post = new THREE.Group(); post.add(m(new THREE.BoxGeometry(0.6, 3.2, 0.5), MAT.steel())); post.add(lead(v(0, -1.6, 0), v(0, -20, 0), 0.25)); post.position.set(-0.9, 2.5, 0);
  piece(P, g, post, 'Post (anode, +)', 'The smaller piece and the longer leg. Current goes in here.', v(-1, 0, 0));
  const bond = m(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(v(-0.9, 4.1, 0), v(0, 5.4, 0), v(0.9, 4.5, 0)), 24, 0.06, 6), MAT.gold());
  piece(P, g, bond, 'Bond wire', 'Gold wire 25 µm thick: thinner than a hair. Too much current melts it: that is how an LED without a resistor dies.', v(0, 1.4, 0));
  return { group: g, pieces: P, size: 30, facts: [['Forward voltage', 'red ≈ 1.8–2.0 V, blue/white ≈ 3.0–3.2 V'], ['Typical current', '10–20 mA (absolute max ≈ 30 mA)'], ['Reverse voltage', '5 V max']] };
}

function electrolytic(): Inside {
  const g = new THREE.Group(), P: Piece[] = [];
  const can = m(new THREE.CylinderGeometry(3.15, 3.15, 11, 40, 1, true, 0, Math.PI * 1.4), own(new THREE.MeshPhysicalMaterial({ color: 0x1b3a8a, roughness: 0.35, side: THREE.DoubleSide, clearcoat: 0.6 })));
  can.position.y = 5.5;
  const top = m(new THREE.CylinderGeometry(3.15, 3.15, 0.3, 40), MAT.alu()); top.position.y = 5.5; can.add(top);
  for (const a of [0, Math.PI / 2]) { const vent = m(new THREE.BoxGeometry(4, 0.08, 0.18), own(new THREE.MeshStandardMaterial({ color: 0x6e737b, metalness: 1, roughness: 0.5 }))); vent.position.y = 5.67; vent.rotation.y = a + Math.PI / 4; can.add(vent); }
  const stripe = m(new THREE.CylinderGeometry(3.17, 3.17, 10.4, 40, 1, true, Math.PI * 0.95, Math.PI * 0.32), own(new THREE.MeshStandardMaterial({ color: 0xc9d3ea, roughness: 0.4, side: THREE.DoubleSide }))); stripe.position.y = -0.1; can.add(stripe);
  piece(P, g, can, 'Aluminium can + sleeve', 'The can is the negative side. The printed stripe on the sleeve marks the − leg. Cut open here so you can see the roll.', v(0.9, 0, -1.4));
  const roll = new THREE.Group();
  for (let i = 0; i < 6; i++) { const r = 0.6 + i * 0.4; const t = m(new THREE.CylinderGeometry(r, r, 8.6, 32, 1, true), pbr(i % 2 ? 'foilB' : 'foilA', { color: i % 2 ? 0xd9c9a3 : 0xbfc4cc, rough: i % 2 ? 0.8 : 0.3, metal: i % 2 ? 0 : 0.9, side: THREE.DoubleSide })); roll.add(t); }
  roll.position.y = 5.6; piece(P, g, roll, 'Foil roll', 'Two aluminium foils separated by paper soaked in electrolyte, rolled up. The oxide on the + foil is the insulator, only nanometres thick: that is how so much capacitance fits.', v(0, 1, 0));
  const bung = m(new THREE.CylinderGeometry(3, 3, 1.2, 32), pbr('rubber', { color: 0x111111, rough: 0.95 })); bung.position.y = 0.6;
  piece(P, g, bung, 'Rubber bung', 'Seals the electrolyte in. The scored cross on top is a safety vent: reversed or over-volted, it bulges and pops open here.', v(0, -1, 0));
  const lp = lead(v(-1.25, 0, 0), v(-1.25, -16, 0), 0.3), ln = lead(v(1.25, 0, 0), v(1.25, -14, 0), 0.3);
  const legs = new THREE.Group(); legs.add(lp, ln); piece(P, g, legs, 'Leads (long = +)', 'Polarised: the longer leg is +. Put it in backwards and it heats, bulges and can burst.', v(0, -1.6, 0));
  return { group: g, pieces: P, size: 34, facts: [['Capacitance', '1 µF – 10 000 µF (±20 %)'], ['Voltage rating', 'printed on the sleeve: never exceed it'], ['Polarity', 'stripe and short leg = −']] };
}

class Helix extends THREE.Curve<THREE.Vector3> {
  constructor() { super(); }
  getPoint(t: number, o = new THREE.Vector3()) { const a = t * Math.PI * 2 * 7; return o.set(-2 + 4 * t, 0.88 * Math.cos(a), 0.88 * Math.sin(a)); }
}
function resistor(): Inside {
  const g = new THREE.Group(), P: Piece[] = [];
  const core = m(new THREE.CylinderGeometry(0.85, 0.85, 4.2, 28), pbr('ceramic2', { color: 0xf1ede4, rough: 0.6 })); core.rotation.z = Math.PI / 2;
  piece(P, g, core, 'Ceramic core', 'Holds the resistive film and carries the heat away.', v(0, -1, 0));
  const helix = new Helix();
  const spiral = m(new THREE.TubeGeometry(helix, 400, 0.16, 6), pbr('carbon', { color: 0x262626, rough: 0.7 }));
  piece(P, g, spiral, 'Carbon film, cut into a spiral', 'A thin film with a groove cut round it. The longer the spiral, the higher the resistance: the factory trims it to value.', v(0, 0.8, 0));
  const caps = new THREE.Group(); for (const s of [-1, 1]) { const c = m(new THREE.CylinderGeometry(1.05, 1.05, 1.0, 28), MAT.tin()); c.rotation.z = Math.PI / 2; c.position.x = s * 2.3; caps.add(c); caps.add(lead(v(s * 2.8, 0, 0), v(s * 14, 0, 0), 0.3)); }
  piece(P, g, caps, 'End caps and leads', 'Pressed on over the film ends; the leads are welded to them.', v(0, 0, 1));
  const coat = m(new THREE.CylinderGeometry(1.2, 1.2, 6.3, 28, 1, true, 0, Math.PI), own(new THREE.MeshPhysicalMaterial({ color: 0xd8c39a, roughness: 0.55, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }))); coat.rotation.z = Math.PI / 2;
  [0x8b4a1c, 0x111111, 0xd02020, 0xc8a24a].forEach((c, i) => { const b = m(new THREE.CylinderGeometry(1.22, 1.22, 0.45, 28, 1, true, 0, Math.PI), own(new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, side: THREE.DoubleSide }))); b.position.y = [-1.9, -1.1, -0.3, 1.9][i]; coat.add(b); });
  piece(P, g, coat, 'Paint and colour bands', 'Insulating lacquer, with the value painted on in colour bands (brown, black, red = 1 kΩ, gold ±5 %). Half of it is cut away here.', v(0, 0, -1.4));
  return { group: g, pieces: P, size: 24, facts: [['Value', 'colour bands: 2 digits, multiplier, tolerance'], ['Power', '¼ W: keep it under about 0.15 W'], ['Tolerance', 'gold ±5 %, brown ±1 %']] };
}

function tactile(): Inside {
  const g = new THREE.Group(), P: Piece[] = [];
  const base = new THREE.Group(); const body = m(new RoundedBoxGeometry(6, 2.2, 6, 2, 0.3), MAT.blackPlastic()); body.position.y = 1.1; base.add(body);
  for (const x of [-2.25, 2.25]) for (const z of [-3.1, 3.1]) { const lg = m(new THREE.BoxGeometry(0.7, 4.2, 0.3), MAT.tin()); lg.position.set(x, -1, z); base.add(lg); }
  piece(P, g, base, 'Base with 4 legs', 'Legs come in two joined pairs: the two on the same side as each other are always connected. Pressing joins the pairs.', v(0, -1, 0));
  const contacts = new THREE.Group(); for (const x of [-2, 2]) { const c = m(new THREE.BoxGeometry(0.6, 0.15, 4), MAT.tin()); c.position.set(x, 2.25, 0); contacts.add(c); }
  const centre = m(new THREE.CylinderGeometry(0.9, 0.9, 0.15, 24), MAT.tin()); centre.position.y = 2.25; contacts.add(centre);
  piece(P, g, contacts, 'Contacts', 'The outer contact belongs to one leg pair, the centre one to the other. Nothing joins them until the dome is pushed down.', v(0, -0.2, 1));
  const dome = m(new THREE.SphereGeometry(2.1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 4), pbr('domeSteel', { color: 0xd4d7dd, metal: 1, rough: 0.2, side: THREE.DoubleSide })); dome.position.y = 0.95;
  piece(P, g, dome, 'Snap dome', 'A spring-steel dome. It collapses with a click and bridges the contacts; let go and it springs back. That click is also why buttons bounce for a few milliseconds.', v(0, 1, 0));
  const plunger = m(new THREE.CylinderGeometry(1.75, 1.75, 2.4, 28), pbr('btnCap', { color: 0x222326, rough: 0.6 })); plunger.position.y = 4.4;
  piece(P, g, plunger, 'Plunger', 'What your finger presses.', v(0, 2, 0));
  const plate = m(new THREE.BoxGeometry(6.2, 0.25, 6.2), MAT.steel()); plate.position.y = 3.2;
  piece(P, g, plate, 'Cover plate', 'Holds the plunger and dome in place.', v(0, 1.4, 0));
  return { group: g, pieces: P, size: 20, facts: [['Rating', '12 V, 50 mA: a signal switch, not a power switch'], ['Bounce', 'a few ms of on-off chatter per press'], ['Legs', 'same-side pairs are always joined']] };
}

function dip14(): Inside {
  const g = new THREE.Group(), P: Piece[] = [];
  const lid = m(new RoundedBoxGeometry(19, 1.6, 6.35, 2, 0.3), own(new THREE.MeshPhysicalMaterial({ color: 0x1c1c1f, roughness: 0.45, transparent: true, opacity: 0.55 }))); lid.position.y = 2.6;
  const label = m(new THREE.PlaneGeometry(14, 3), own(new THREE.MeshStandardMaterial({ map: canvasTex(512, 110, c => { c.clearRect(0, 0, 512, 110); c.fillStyle = '#a8acb3'; c.font = '600 64px Arial'; c.textAlign = 'center'; c.fillText('74HC08N', 256, 78); }), transparent: true, opacity: 0.9 }))); label.rotation.x = -Math.PI / 2; label.rotation.z = Math.PI; label.position.y = 3.41; lid.add(label); label.position.set(0, 0.81, 0);
  piece(P, g, lid, 'Plastic body (top half)', 'Black epoxy moulded around everything. Lifted off here.', v(0, 2.2, 0));
  const bottom = m(new RoundedBoxGeometry(19, 1.6, 6.35, 2, 0.3), MAT.epoxy()); bottom.position.y = 1;
  piece(P, g, bottom, 'Plastic body (bottom half)', 'The notch at one end marks pin 1\'s end.', v(0, -1.2, 0));
  const frame = new THREE.Group();
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
    const x = -7.62 + i * 2.54;
    const f = m(new THREE.BoxGeometry(0.5, 0.2, 2.6), MAT.tin()); f.position.set(x, 1.85, s * 2.2); frame.add(f);
    const legM = m(new THREE.BoxGeometry(0.5, 4, 0.25), MAT.tin()); legM.position.set(x, -0.2, s * 3.8); frame.add(legM);
    const sh = m(new THREE.BoxGeometry(0.5, 0.25, 1.2), MAT.tin()); sh.position.set(x, 1.85, s * 3.3); frame.add(sh);
  }
  const pad = m(new THREE.BoxGeometry(4.5, 0.2, 3), MAT.tin()); pad.position.y = 1.85; frame.add(pad);
  piece(P, g, frame, 'Lead frame (14 pins)', 'One stamped sheet of metal becomes all 14 pins and the pad the chip sits on.', v(0, 0, 0));
  const die = m(new THREE.BoxGeometry(3, 0.3, 2.4), own(new THREE.MeshStandardMaterial({ color: 0x5b6b8c, metalness: 0.6, roughness: 0.25, map: canvasTex(128, 128, c => { c.fillStyle = '#4a5878'; c.fillRect(0, 0, 128, 128); c.strokeStyle = '#8fa2c8'; for (let k = 0; k < 14; k++) { c.strokeRect(8 + (k % 4) * 30, 8 + Math.floor(k / 4) * 30, 22, 22); } }) })));
  die.position.y = 2.1; piece(P, g, die, 'Silicon die', 'The actual circuit: four AND gates made of about 24 transistors, on a chip of silicon about 1.5 mm across.', v(0, 2.6, 0));
  const wires = new THREE.Group();
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const x = -7.62 + i * 2.54; const c = new THREE.QuadraticBezierCurve3(v(x * 0.12, 2.26, s * 0.7), v(x * 0.6, 3, s * 1.5), v(x, 1.95, s * 1.4)); wires.add(m(new THREE.TubeGeometry(c, 12, 0.04, 5), MAT.gold())); }
  piece(P, g, wires, 'Bond wires', 'Fourteen gold wires join the die\'s pads to the pins.', v(0, 2.8, 0));
  return { group: g, pieces: P, size: 36, facts: [['Supply', '2–6 V on pin 14, GND on pin 7'], ['Output', 'about ±25 mA per pin'], ['Inputs', 'never leave them floating']] };
}

export const INSIDE: Record<InsideKey, { title: string; make: () => Inside }> = {
  led: { title: INSIDE_TITLES.led, make: led },
  cap: { title: INSIDE_TITLES.cap, make: electrolytic },
  resistor: { title: INSIDE_TITLES.resistor, make: resistor },
  button: { title: INSIDE_TITLES.button, make: tactile },
  ic: { title: INSIDE_TITLES.ic, make: dip14 },
};
