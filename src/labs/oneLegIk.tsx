// Stage 9/10 prerequisite for the hexapod: one leg's femur and tibia, "put the foot HERE" → two angles.
// Uses the same two-link solver as the hexapod firmware and simulator (validated by IK fixtures).
import { lessonFidelity } from '../content/fidelity';
import { ik2 } from '../physics/hexapodSim';
import { near, opts, pick, rng } from './circuit';
import { Scene } from './Sch';
import type { LabDef, Vals } from './types';

export const FEMUR = 50, TIBIA = 75; // mm, the hexapod firmware's constants
const deg = (r: number) => (r * 180) / Math.PI, rad = (d: number) => (d * Math.PI) / 180;
/** Firmware convention: thigh = degrees(t1), knee servo = degrees(t2) + 90. */
export function solve(x: number, z: number) {
  const [t1, t2, ok] = ik2(x, z, FEMUR, TIBIA);
  return { thigh: deg(t1), knee: deg(t2) + 90, ok, dist: Math.hypot(x, z) };
}
/** Forward kinematics from firmware angles: where the foot actually goes. */
export function foot(thigh: number, knee: number) {
  const a = rad(thigh), b = rad(knee - 90);
  const kx = FEMUR * Math.cos(a), kz = FEMUR * Math.sin(a);
  return { kx, kz, x: kx + TIBIA * Math.cos(a + b), z: kz + TIBIA * Math.sin(a + b) };
}

// side view: femur pivot at (90, 60); +x right (outwards), +z up; 1 mm = 1.3 px
const S = 1.3, OX = 90, OY = 60;
const P = (x: number, z: number) => [OX + x * S, OY - z * S] as const;
function LegScene({ thigh, knee, target, reach = true, label }: { thigh: number; knee: number; target?: [number, number]; reach?: boolean; label: string }) {
  const f = foot(thigh, knee), [hx, hy] = P(0, 0), [kx, ky] = P(f.kx, f.kz), [fx, fy] = P(f.x, f.z);
  return (
    <Scene label={label} h={230}>
      {reach && <>
        <circle cx={hx} cy={hy} r={(FEMUR + TIBIA) * S} className="k-reach" />
        <circle cx={hx} cy={hy} r={(TIBIA - FEMUR) * S} className="k-reach in" />
      </>}
      <rect x={hx - 40} y={hy - 12} width={40} height={24} rx={4} className="k-part" />
      <text className="k-pm" x={hx - 20} y={hy + 4} textAnchor="middle">body</text>
      <path className="k-limb" d={`M${hx} ${hy} L${kx} ${ky}`} />
      <path className="k-limb tib" d={`M${kx} ${ky} L${fx} ${fy}`} />
      <circle cx={hx} cy={hy} r={5} className="k-joint" /><circle cx={kx} cy={ky} r={5} className="k-joint" /><circle cx={fx} cy={fy} r={3.5} className="k-foot" />
      {target && <g className="k-target"><circle cx={P(...target)[0]} cy={P(...target)[1]} r={7} /><path d={`M${P(...target)[0] - 11} ${P(...target)[1]} h22 M${P(...target)[0]} ${P(...target)[1] - 11} v22`} /></g>}
      <text className="k-lbl" x={(hx + kx) / 2} y={(hy + ky) / 2 - 8} textAnchor="middle">femur 50</text>
      <text className="k-lbl" x={(kx + fx) / 2 + 8} y={(ky + fy) / 2} >tibia 75</text>
    </Scene>
  );
}

const XS = [20, 40, 60, 80, 100, 120], ZS = [-100, -80, -60, -40, -20, 0, 20];
/** Challenge targets: only ones the leg can really reach, with at least 10 mm to spare at both ends. */
export const CHALLENGE_TARGETS: [number, number][] = [60, 70, 80, 90, 100].flatMap(x => [-80, -70, -60, -50, -40].map(z => [x, z] as [number, number])).filter(([x, z]) => { const d = Math.hypot(x, z); return d <= FEMUR + TIBIA - 10 && d >= TIBIA - FEMUR + 10; });
const ANG = Array.from({ length: 33 }, (_, k) => -80 + k * 5);

export const oneLegIk: LabDef = {
  id: 'one-leg-ik', version: 1, title: 'One leg: put the foot there', minutes: 14, stage: 9, stageLink: 's6',
  objective: 'Turn a foot position into two joint angles with the cosine rule, spot targets the leg can\'t reach, and read the angles the hexapod\'s firmware sends.',
  prerequisites: ['Right-angled triangles and sin/cos', 'What a servo angle is'],
  concepts: ['inverse-kinematics', 'cosine-rule', 'workspace', 'servo-angle-convention'],
  misconceptions: ['every-target-reachable', 'one-solution-only', 'clamping-is-success'],
  equipmentFree: 'All in the simulator. With a hexapod: upload the firmware, send one leg to the targets here and measure where the foot lands.',
  accessibility: 'Angles and distances are printed; targets are chosen from lists, so no dragging is needed.',
  fidelity: { ...lessonFidelity({ id: 'x', widget: 'ik2' }), limits: ['Planar: the hip swing (coxa) is left out until the hexapod project', 'Links are ideal lines; no servo backlash or horn spline offset'] },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'open',
      q: 'The foot is 80 mm out and 60 mm below the hip. Move the target further out, to 110 mm. The knee will…',
      options: [{ k: 'open', label: 'Open up (straighter)' }, { k: 'bend', label: 'Bend more' }, { k: 'same', label: 'Stay the same; only the thigh moves' }],
      scene: () => { const s = solve(80, -60); return <LegScene thigh={s.thigh} knee={s.knee} target={[110, -60]} label="One leg reaching for a foot target 80 mm out, 60 mm down." />; } },
    { kind: 'experiment', title: 'Try targets', task: 'Choose where the foot should go. The leg solves for itself; watch both angles and the grey reach zone.',
      start: { x: 80, z: -60 },
      controls: [{ key: 'x', label: 'Out from the hip', options: opts(XS, v => v + ' mm') }, { key: 'z', label: 'Up / down', options: opts(ZS, v => (v > 0 ? '+' : '') + v + ' mm') }],
      scene: (v: Vals) => { const s = solve(+v.x, +v.z); return <LegScene thigh={s.thigh} knee={s.knee} target={[+v.x, +v.z]} label={`Target ${v.x} mm out, ${v.z} mm. ${s.ok ? 'Reachable' : 'Out of reach'}: thigh ${s.thigh.toFixed(0)}°, knee servo ${s.knee.toFixed(0)}°.`} />; },
      measure: v => { const s = solve(+v.x, +v.z); return { readouts: [['Thigh servo', s.thigh.toFixed(1) + '°', true], ['Knee servo', s.knee.toFixed(1) + '°', true], ['Hip to target', s.dist.toFixed(0) + ' mm']], warn: s.ok ? undefined : `Out of reach: ${s.dist.toFixed(0)} mm is ${s.dist > FEMUR + TIBIA ? `more than femur + tibia (${FEMUR + TIBIA} mm)` : `less than tibia − femur (${TIBIA - FEMUR} mm)`}. The leg points as close as it can, but the foot isn't there.` }; },
      mustSee: [{ label: 'Standing: 80 mm out, 60 mm down', when: v => v.x === 80 && v.z === -60 }, { label: 'Further out: 100 or 120 mm', when: v => +v.x >= 100 && solve(+v.x, +v.z).ok }, { label: 'A target the leg can\'t reach', when: v => !solve(+v.x, +v.z).ok }],
      result: () => `Further out, the knee opens: at 80 mm the knee servo reads ${solve(80, -60).knee.toFixed(0)}°, at 100 mm ${solve(100, -60).knee.toFixed(0)}°. Past ${FEMUR + TIBIA} mm nothing works: the leg is fully straight and still short.` },
    { kind: 'explain', title: 'Why', plain: 'Hip, knee and foot make a triangle. Two sides are fixed (femur 50 mm, tibia 75 mm) and the third is the distance from hip to target. Three sides fix every angle of a triangle, so the cosine rule gives the knee angle straight away. The thigh angle is then the direction to the target minus the triangle\'s corner at the hip. If the third side is longer than femur + tibia, no triangle exists: the target is out of reach, and honest code says so instead of pretending.',
      misconception: { ifPredicted: 'same', text: 'Moving the foot changes the triangle\'s third side, so both angles change. The knee opens as the target moves away.' },
      maths: ['d² = x² + z² (hip to target).', 'cos(knee) = (d² − femur² − tibia²) / (2 · femur · tibia); the firmware takes knee = −acos(…) so the knee bends up.', 'thigh = atan2(z, x) − atan2(tibia·sin(knee), femur + tibia·cos(knee)).', 'The servo needs knee + 90°, because the tibia horn is fitted with the knee at 90° when the servo sits at its 1500 µs centre.', 'Reachable only if |femur − tibia| ≤ d ≤ femur + tibia: 25 mm to 125 mm here.'] },
    { kind: 'challenge', title: 'Place the foot',
      make: s => { const r = rng(s); const [x, z] = pick(r, CHALLENGE_TARGETS); return { x, z }; },
      prompt: p => <>Set the two servos yourself so the foot lands within <b>8 mm</b> of the target: <b>{p.x} mm out, {p.z} mm</b>.</>,
      controls: () => [{ key: 'thigh', label: 'Thigh servo', options: opts(ANG, a => a + '°') }, { key: 'knee', label: 'Knee servo', options: opts(ANG, a => a + '°') }],
      start: () => ({ thigh: 0, knee: 0 }),
      scene: (p, v) => <LegScene thigh={+v.thigh} knee={+v.knee} target={[+p.x, +p.z]} reach={false} label={`Thigh ${v.thigh}°, knee ${v.knee}°; target ${p.x} mm out, ${p.z} mm.`} />,
      grade: (p, v) => { const f = foot(+v.thigh, +v.knee), e = Math.hypot(f.x - +p.x, f.z - +p.z); return e <= 8 ? { ok: true, title: 'On target', msg: `${e.toFixed(1)} mm away.`, readouts: [['Miss', e.toFixed(1) + ' mm', true]] } : { ok: false, title: 'Not there yet', msg: `The foot is ${e.toFixed(0)} mm from the target.`, readouts: [['Miss', e.toFixed(0) + ' mm', true]] }; },
      hints: p => ['Work out the knee first: it only depends on how far the target is.', `Distance d = √(${p.x}² + ${p.z}²) ≈ ${Math.hypot(+p.x, +p.z).toFixed(0)} mm. Use the cosine rule for the knee, then add 90° for the servo.`, `Here the knee servo should be about ${solve(+p.x, +p.z).knee.toFixed(0)}°. Now swing the thigh until the foot lands on the target.`],
      worked: p => { const s = solve(+p.x, +p.z); return `Thigh ≈ ${s.thigh.toFixed(0)}°, knee servo ≈ ${s.knee.toFixed(0)}° (nearest 5°: ${Math.round(s.thigh / 5) * 5}° and ${Math.round(s.knee / 5) * 5}°).`; } },
    { kind: 'choice', title: 'Spot the bug', button: 'Check',
      q: 'Old firmware had no clamp: knee = −acos(c). A target 140 mm away makes c = 1.43. What does the servo get?', correct: 'nan',
      options: [{ k: 'limit', label: 'It goes to its end stop' }, { k: 'nan', label: 'acos(1.43) is NaN, so a garbage pulse' }, { k: 'straight', label: 'The leg simply straightens' }],
      after: 'acos only accepts −1…1. Outside that it returns NaN, and NaN turned into a pulse width is undefined behaviour: the servo can twitch or slam. The hexapod firmware now clamps c to −1…1 and limits every pulse to 600–2400 µs.' },
    { kind: 'numeric', title: 'New situation', unit: '°', placeholder: 'e.g. 20', q: 'Femur 50 mm, tibia 75 mm, and the target is exactly 100 mm from the hip. What does the knee SERVO get (degrees(knee) + 90)?',
      grade: n => (n >= 13 && n <= 16) ? { ok: true, title: 'Correct', msg: 'cos(knee) = (100² − 50² − 75²) / (2·50·75) = 0.25, knee = −75.5°, servo = 14.5°.' }
        : near(n, -75.5, 0.03) ? { ok: false, title: 'Almost', msg: 'That\'s the knee angle. The servo needs knee + 90°.' }
        : near(n, 75.5, 0.03) ? { ok: false, title: 'Check the sign', msg: 'The firmware bends the knee up: knee = −acos(c), then add 90°.' }
        : near(n, 165.5, 0.02) ? { ok: false, title: 'Check the sign', msg: 'Use knee = −acos(c), not +acos(c), before adding 90°.' }
        : { ok: false, title: 'Not quite', msg: 'Cosine rule first: c = (d² − femur² − tibia²) / (2·femur·tibia).' } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: why can\'t the leg reach a target 140 mm away?', nudge: 'Close. Compare the distance with the two link lengths.',
      mention: [/femur|tibia|link|leg|125|50|75/i, /long|short|reach|far|triangle|distance/i], model: 'The two links together are only 125 mm long, so no triangle with a 140 mm side exists: even fully straight, the foot falls short.' },
  ],
  sources: [{ label: 'Two-link planar inverse kinematics (Lynch & Park, Modern Robotics, §6.1)', href: 'http://hades.mech.northwestern.edu/index.php/Modern_Robotics' }, { label: 'Fixtures: 2-link IK on a 600-target grid, both elbow branches, tip residual ≤ 0.1 mm (tests/fixtures/ik.test.ts)' }],
  limitations: ['Planar: only the femur and tibia; the hip swing comes in the hexapod project.', 'Ideal links and servos: no backlash, no horn-spline offset.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'Forward kinematics of the solved angles lands on every reachable target within 0.1 mm', holds: () => XS.every(x => ZS.every(z => { const s = solve(x, z); if (!s.ok) return true; const f = foot(s.thigh, s.knee); return Math.hypot(f.x - x, f.z - z) < 0.1; })) },
    { claim: 'Targets beyond 125 mm or nearer than 25 mm are flagged unreachable', holds: () => !solve(120, -60).ok && !solve(10, -10).ok && solve(80, -60).ok },
    { claim: 'The knee opens as the target moves out', holds: () => solve(100, -60).knee > solve(80, -60).knee },
    { claim: 'Every challenge target is reachable with at least 10 mm to spare', holds: () => CHALLENGE_TARGETS.length >= 10 && CHALLENGE_TARGETS.every(([x, z]) => solve(x, z).ok && Math.hypot(x, z) <= 115) },
    { claim: 'Standing targets give servo angles inside the firmware\'s ±81° limit', holds: () => [60, 80, 100].every(x => { const s = solve(x, -60); return Math.abs(s.thigh) <= 81 && Math.abs(s.knee) <= 81; }) },
  ],
};
