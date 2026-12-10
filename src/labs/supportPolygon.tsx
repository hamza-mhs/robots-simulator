// Stage 6 foundation for advanced robots (spec 04): will it tip? Support polygon, centre of mass, slopes.
import { near, opts, pick, rng } from './circuit';
import { assess, deg, feet, down, type P2, type Pose, type Stance } from './models/stability';
import { Scene } from './Sch';
import type { LabDef } from './types';

const SPREAD = [100, 140, 180], COMX = [-30, 0, 30], H = [60, 90, 120], SLOPE = [0, 10, 20, 30];
const pose = (v: Record<string, unknown>, extra: Partial<Pose> = {}): Pose => ({
  spread: +(v.spread as number ?? 140), stance: (v.stance as Stance) ?? 'tripod', comX: +(v.comX as number ?? 0), comY: 0,
  h: +(v.h as number ?? 90), slope: +(v.slope as number ?? 0), facing: 'uphill', ...extra,
});

function TopView({ p, show = true }: { p: Pose; show?: boolean }) {
  const v = assess(p), s = 0.52, cx = 170, cy = 112;
  const S = ([x, y]: P2): [number, number] => [cx - y * s, cy - x * s]; // forward is up the screen
  const f = feet(p.spread), on = down(p.stance);
  const poly = v.poly.map(S).map(q => q.join(',')).join(' ');
  const [c0, c1] = S(v.com), [s0, s1] = S(v.shifted);
  return (
    <Scene label={`Top view: ${on.filter(Boolean).length} feet down, support polygon drawn; the point under the centre of mass ${show ? (v.stable ? `is inside, ${v.margin.toFixed(0)} mm from the nearest edge` : `is ${(-v.margin).toFixed(0)} mm outside: it tips`) : 'is marked'}. Slope ${p.slope}°, facing uphill.`} h={235}>
      <text className="k-lbl" x={cx} y={14} textAnchor="middle">front ↑ (uphill)</text>
      <polygon points={poly} className={show && !v.stable ? 'k-poly bad' : 'k-poly'} />
      <rect x={cx - 34} y={cy - 46} width={68} height={92} rx={14} className="k-body" />
      {f.map((q, i) => { const [x, y] = S(q); return <g key={i}><path className="k-wire dim" d={`M${cx} ${cy} L${x} ${y}`} /><circle cx={x} cy={y} r={6} className={on[i] ? 'k-foot' : 'k-foot up'} /></g>; })}
      <circle cx={c0} cy={c1} r={5} className="k-com" />
      {show && p.slope > 0 && <><path className="k-wire" d={`M${c0} ${c1} L${s0} ${s1}`} strokeDasharray="3 3" /><circle cx={s0} cy={s1} r={5} className={v.stable ? 'k-com shifted' : 'k-com shifted bad'} /></>}
      <text className="k-lbl" x={10} y={228}>● feet down  ○ lifted  ◉ under the CoM{p.slope > 0 ? `  → moved ${(p.h * Math.tan(p.slope * Math.PI / 180)).toFixed(0)} mm by the slope` : ''}</text>
    </Scene>
  );
}

const climbOk = (p: Pose, need: number) => assess(p).margin >= need;
export const supportPolygon: LabDef = {
  id: 'support-polygon', version: 1, title: 'Will it tip? Support polygons and slopes', minutes: 15, stage: 6, stageLink: 's6',
  objective: 'Predict whether a standing robot tips, using the support polygon and the point under its centre of mass, and design a stance that stays up on a slope.',
  prerequisites: ['One leg: put the foot there'],
  concepts: ['centre-of-mass', 'support-polygon', 'stability-margin', 'static-stability'],
  misconceptions: ['more-legs-down-is-the-only-thing-that-matters', 'heavy-parts-belong-in-the-middle-always', 'a-robot-tips-when-the-com-is-over-a-foot'],
  equipmentFree: 'All in the simulator. With a robot: find its CoM by balancing it on a pencil both ways, then tilt a board under it and measure the angle it tips at.',
  accessibility: 'Every pose is summarised as a margin in millimetres and a tipping angle; the drawing is a supplement.',
  fidelity: {
    tier: 'validated',
    model: 'Quasi-static rigid-body stability: support polygon = convex hull of the feet on the ground; on a slope θ the point under the CoM moves downhill by h·tan θ. Margin = signed distance to the polygon edge; tipping angle = atan(reach / h).',
    fixtures: ['tipping angle against a hand calculation (rear edge of the tripod, 32.8°)', 'margin changes sign within ±1° of the computed tipping angle for every spread and height', 'flat-ground margins 53.6 mm (tripod) and 99 mm (six feet), from the geometry'],
    limits: ['Standing or very slow walking only: momentum, braking and leg swings are not included', 'Feet do not slip and legs do not flex', 'The CoM height is set, not computed from the parts'],
  },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'yes',
      q: 'A hexapod walking with a tripod gait lifts three legs at once (on flat ground, weight in the middle). Does it stay up?',
      options: [{ k: 'yes', label: 'Yes: the three feet still make a triangle around its middle' }, { k: 'no', label: 'No: three legs aren\'t enough' }, { k: 'only', label: 'Only while it keeps moving' }],
      scene: () => <TopView p={pose({ stance: 'tripod' })} show={false} /> },
    { kind: 'experiment', title: 'Push it', task: 'Change the stance, spread, battery position, height and slope. Watch the margin.',
      start: { stance: 'all', spread: 140, comX: 0, h: 90, slope: 0 },
      controls: [
        { key: 'stance', label: 'Feet down', options: [{ v: 'all', label: 'All six' }, { v: 'wave', label: 'Five (one lifted)' }, { v: 'tripod', label: 'Tripod (three)' }] },
        { key: 'spread', label: 'Leg spread', options: opts(SPREAD, n => n + ' mm') },
        { key: 'comX', label: 'Battery moves the CoM', options: opts(COMX, n => (n > 0 ? '+' : '') + n + ' mm ' + (n > 0 ? 'forward' : n < 0 ? 'back' : '')) },
        { key: 'h', label: 'CoM height', options: opts(H, n => n + ' mm') },
        { key: 'slope', label: 'Climbing a slope of', options: opts(SLOPE, n => n + '°') },
      ],
      scene: v => <TopView p={pose(v)} />,
      measure: v => { const a = assess(pose(v)); return { readouts: [['Stability margin', a.margin.toFixed(0) + ' mm', true], ['Tips backwards at', a.tipAngle.toFixed(0) + '°']], warn: a.stable ? (a.margin < 15 ? 'Barely: a small bump or a leg swing would tip it.' : undefined) : 'It tips over backwards.' }; },
      mustSee: [{ label: 'tripod', when: v => v.stance === 'tripod' }, { label: 'tripod on 30°', when: v => v.stance === 'tripod' && v.slope === 30 }, { label: 'battery forward', when: v => v.comX === 30 }],
      result: () => { const a = assess(pose({ stance: 'all' })), t = assess(pose({ stance: 'tripod' })); return `All six feet: ${a.margin.toFixed(0)} mm of margin. Tripod: ${t.margin.toFixed(0)} mm, still up. Tripod on 30° tips; moving the battery forward or crouching saves it.`; } },
    { kind: 'explain', title: 'Why', plain: 'Gravity pulls straight down through the centre of mass. While the point directly below it is inside the shape the feet make (the support polygon), the robot\'s weight presses on the ground on both sides and it stays up. The distance to the nearest edge is its safety margin. Lift legs and the polygon shrinks. Tilt the ground and that point slides downhill by height × tan(slope), so a tall robot moves it further. Climbing, you want the weight forward and low.',
      misconception: { ifPredicted: 'no', text: 'Three feet are enough if they surround the point under the centre of mass. The tripod gait is designed so they always do.' },
      maths: ['On a slope θ: shift = h·tan θ, downhill.', 'It tips when the shift reaches the edge: tan θ_tip = reach / h.', 'Example: tripod, spread 140 mm, h = 90 mm. Backwards the triangle\'s edge (rear-left foot to middle-right foot) is 58 mm away, so θ_tip = atan(58/90) ≈ 33°. The margin (53.6 mm) is the distance to the nearest edge in any direction, which is smaller.'] },
    { kind: 'challenge', title: 'Climb it with a tripod gait',
      make: s => { const r = rng(s); return { slope: pick(r, [15, 20, 25, 30]), need: pick(r, [10, 20]) }; },
      prompt: p => <>Walk up a <b>{p.slope}°</b> ramp with a tripod gait (three feet down) and keep at least <b>{p.need} mm</b> of margin, for a bump or a leg swing.</>,
      controls: () => [
        { key: 'spread', label: 'Leg spread', options: opts(SPREAD, n => n + ' mm') },
        { key: 'comX', label: 'Battery', options: opts(COMX, n => (n > 0 ? '+' : '') + n + ' mm') },
        { key: 'h', label: 'CoM height', options: opts(H, n => n + ' mm') },
      ],
      start: () => ({ spread: 100, comX: -30, h: 120 }),
      scene: (p, v, checked) => <TopView p={pose(v, { stance: 'tripod', slope: +p.slope })} show={checked} />,
      grade: (p, v) => { const a = assess(pose(v, { stance: 'tripod', slope: +p.slope })); return a.margin >= +p.need ? { ok: true, title: 'It holds', msg: `${a.margin.toFixed(0)} mm of margin on ${p.slope}°.` } : a.margin > 0 ? { ok: false, title: 'Too close', msg: `Stays up, but with only ${a.margin.toFixed(0)} mm.` } : { ok: false, title: 'It tips', msg: `The point under the CoM is ${(-a.margin).toFixed(0)} mm outside the triangle.` }; },
      hints: () => ['Climbing moves the weight backwards over the rear feet: put the battery forward.', 'A lower body moves less on the same slope.', 'Wider legs make a bigger triangle.'],
      worked: p => { const ok: string[] = []; for (const spread of SPREAD) for (const comX of COMX) for (const h of H) if (climbOk({ spread, comX, h, comY: 0, stance: 'tripod', slope: +p.slope, facing: 'uphill' }, +p.need)) ok.push(`${spread} mm, battery ${comX > 0 ? '+' : ''}${comX}, height ${h}`); return `For example: ${ok.slice(0, 4).join('; ')}${ok.length > 4 ? ` (${ok.length} work)` : ''}.`; } },
    { kind: 'numeric', title: 'New situation', unit: '°', placeholder: 'e.g. 30',
      q: 'A rover\'s wheels are 200 mm apart side to side; its CoM is 100 mm high, in the middle. On a side slope, at what angle does it tip over sideways?',
      grade: n => (n >= 44 && n <= 46) ? { ok: true, title: 'Correct', msg: 'Reach 100 mm (half the track), height 100 mm: atan(100/100) = 45°.' }
        : near(n, 63.4, 0.03) ? { ok: false, title: 'Half the track', msg: 'The CoM is in the middle, so it can only move 100 mm before it is over a wheel.' }
        : { ok: false, title: 'Not quite', msg: 'tan θ = reach / height, with reach = half the track.' } },
    { kind: 'own', title: 'Explain it', q: 'In one or two sentences: why does a tall robot tip on a gentler slope than a low one?', nudge: 'Close. Mention that the point under the centre of mass moves by height × tan(slope), so it reaches the edge sooner.',
      mention: [/height|tall|high/i, /edge|outside|polygon|feet|support|shift|mov/i], model: 'On a slope the point under the centre of mass slides downhill by height × tan(slope), so a taller robot reaches the edge of its support polygon at a smaller angle.' },
  ],
  sources: [
    { label: 'McGhee & Frank (1968), "On the stability properties of quadruped creeping gaits", Mathematical Biosciences 3: the support-polygon stability margin' },
    { label: 'Siciliano & Khatib (eds.), Springer Handbook of Robotics (2nd ed.), chapter on legged robots: static stability and gaits' },
  ],
  limitations: ['Static stability only: a walking robot also needs margin for the legs\' swing and for stopping.', 'Real feet sink and slip, and servos sag under load, which shrinks the polygon.', 'The battery\'s effect on the CoM is given directly, not computed from part masses.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'A tripod still stands on flat ground, with less margin than six feet (spread 140: 53.6 mm vs 99 mm)', holds: () => { const t = assess(pose({ stance: 'tripod' })).margin, a = assess(pose({ stance: 'all' })).margin; return t > 0 && t < a && near(t, 53.6, 0.01) && near(a, 99, 0.01); } },
    { claim: 'The tipping angle is where the margin crosses zero: stable 1° below it, tipped 1° above it', holds: () => SPREAD.every(spread => H.every(h => { const t = assess(pose({ spread, h, stance: 'tripod' })).tipAngle; return assess(pose({ spread, h, stance: 'tripod', slope: t - 1 })).stable && !assess(pose({ spread, h, stance: 'tripod', slope: t + 1 })).stable; })) },
    { claim: 'The tipping angle matches a hand calculation for the worked example: rear edge crosses the centre line at x = −99 + 99·99/(99 + 140) ≈ −58 mm, θ = atan(58/90) ≈ 32.8°', holds: () => { const r = 140 * Math.SQRT1_2, x = -r + r * r / (r + 140); return near(assess(pose({ spread: 140, h: 90, stance: 'tripod' })).tipAngle, deg(Math.atan(-x / 90)), 0.005); } },
    { claim: 'Climbing, the battery forward adds margin (tripod, 20°: +30 mm gives over twice the margin of 0)', holds: () => assess(pose({ comX: 30, slope: 20 })).margin > 2 * assess(pose({ comX: 0, slope: 20 })).margin },
    { claim: 'Crouching raises the tipping angle (h 60 tips later than h 120)', holds: () => assess(pose({ h: 60 })).tipAngle > assess(pose({ h: 120 })).tipAngle + 10 },
    { claim: 'Tripod, narrow spread (100), CoM centred at 90 mm, tips on 30°', holds: () => !assess(pose({ spread: 100, slope: 30 })).stable },
  ],
};
