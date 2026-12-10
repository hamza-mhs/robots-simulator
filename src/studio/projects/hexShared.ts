import * as THREE from 'three';
import { footForces, SERVOS, supportMargin } from '../../physics/hexapodSim';
import { remote, remoteSend } from '../remote';
import type { Built } from '../../models/assembly';
import type { PartInfo, RunHooks } from '../types';
import { actions } from './actions';

export const HEX_PARTS: Record<string, PartInfo> = {
  mg90s: { vin: [4.8, 6], peakAmps: 0.4, name: 'MG90S servo', cat: 'motor', qty: 18, what: 'A small motor with gears and a sensor inside. You tell it an angle, it goes there and holds.', why: 'Each leg joint needs to move to exact angles. Metal gears survive the bumps of walking.', without: 'That joint goes floppy, and the leg can\'t hold the body up.', spot: 'One per joint: hip, thigh, knee.', specs: [['Voltage', '4.8–6 V'], ['Current', '≈ 90 mA moving freely, ≈ 0.2 A holding the robot up, 0.75–0.86 A stalled (datasheet)'], ['Strength', '2.2 kg·cm at 6 V'], ['Weight', '13.4 g']], amps: 0.01, runAmps: 0.2, rail: 'servo' },
  horn: { name: 'Servo horn', cat: 'hardware', qty: 18, what: 'A little plastic arm that pushes onto the servo\'s shaft.', why: 'It connects the turning shaft to the next part of the leg.', without: 'The servo turns, but the leg doesn\'t.' },
  pca9685: { logic: 3.3, tol5: true, name: 'PCA9685 servo board', cat: 'brain', qty: 2, what: 'A helper board that makes the pulses for up to 16 servos.', why: 'The ESP32 tells it angles over just two wires; it does the timing for every servo, perfectly steady.', without: 'You\'d need 18 pulse pins on the ESP32 and the timing would jitter.', spot: 'On the top plate, close to the servo cables.', specs: [['Address', '0x40 (A) / 0x41 (B)'], ['Logic', '3.3 V on VCC'], ['Servo power', '6 V on V+']], amps: 0.006, rail: '3v3' },
  esp32: { logic: 3.3, pinMaxmA: 20, name: 'ESP32 DevKit', cat: 'brain', what: 'A small computer with Wi-Fi. It runs your code.', why: 'Walking needs lots of quick maths (angles for 18 joints, 50 times a second). The ESP32 is fast enough.', without: 'Nothing decides where the legs go.', spot: 'Up on its own deck, away from noisy servo power.', specs: [['Logic', '3.3 V (not 5 V safe)'], ['Power in', '5 V on VIN']], amps: 0.06, rail: 'logic' },
  mpu6050: { logic: 3.3, name: 'MPU-6050 tilt sensor', cat: 'sensor', what: 'Feels gravity and turning, like your inner ear.', why: 'So the robot knows if it has tipped over and can stop.', without: 'It would keep walking on its side.', spot: 'Flat, near the middle of the body.', specs: [['Address', '0x68'], ['Bus', 'I²C']], amps: 0.004, rail: '3v3' },
  hcsr04: { logic: 5, outs: ['ECHO'], vin: [4.5, 5.5], name: 'HC-SR04 ultrasonic sensor', cat: 'sensor', what: 'Two little speakers: one clicks, one listens for the echo, like a bat.', why: 'Echo time tells distance, so the robot stops before walls.', without: 'It walks straight into things.', spot: 'On the front of the head, facing forward.', specs: [['Range', '2–400 cm'], ['Power', '5 V'], ['Echo pin', '5 V: needs a divider for the ESP32']], amps: 0.015, rail: 'logic' },
  lipo: { name: '2S LiPo battery', cat: 'power', what: 'A rechargeable battery, 7.4 V.', why: 'LiPos give big currents without being heavy: 18 servos need that.', without: 'No energy, no robot.', spot: 'Under the body, low down, so the robot is stable.', specs: [['Voltage', '7.4 V (8.4 full)'], ['Capacity', '1500 mAh']] },
  ubec: { name: 'UBEC 6 V regulator', cat: 'power', what: 'Turns battery voltage into a steady 6 V.', why: 'Servos want 6 V max, and the battery gives up to 8.4 V.', without: 'Servos would get too much voltage and burn.', specs: [['Out', '6 V, 5 A']] },
  buck: { name: 'Buck converter (5 V)', cat: 'power', what: 'A tiny regulator that makes clean 5 V.', why: 'The brain gets its own supply that servo spikes can\'t disturb.', without: 'The ESP32 would reset every time the legs push hard.', specs: [['Out', '5 V (adjust the knob)']] },
  rocker: { name: 'Power switch', cat: 'power', what: 'An on/off switch.', why: 'Cuts the battery\'s + so everything is truly off.', without: 'You\'d have to unplug the battery every time.' },
  plateBottom: { name: 'Bottom plate', cat: 'printed', what: '3D-printed base plate.', why: 'Holds the six hip servos in a circle.', without: 'Nothing to build on.', printed: { material: 'PETG', infill: '30%', time: '1 h 50 m' } },
  plateTop: { name: 'Top plate', cat: 'printed', what: '3D-printed lid.', why: 'Traps the servos and carries the electronics.', without: 'Servos wobble.', printed: { material: 'PETG', infill: '30%', time: '1 h 40 m' } },
  coxa: { name: 'Hip bracket', cat: 'printed', qty: 6, what: 'Printed bracket on each hip.', why: 'Holds the thigh servo sideways.', without: 'Nowhere to mount the thigh servo.', printed: { material: 'PETG', infill: '40%', time: '25 m each' } },
  femur: { name: 'Thigh bar', cat: 'printed', qty: 6, what: 'Printed bar between thigh and knee.', why: 'Sets the thigh length: 50 mm, the same number used in the code.', without: 'Leg geometry and code disagree.', printed: { material: 'PETG', infill: '40%', time: '20 m each' } },
  tibia: { name: 'Lower leg', cat: 'printed', qty: 6, what: 'Printed lower leg that wraps the knee servo.', why: '75 mm long, matching TIBIA in the code.', without: 'No leg.', printed: { material: 'PETG', infill: '40%', time: '35 m each' } },
  foot: { name: 'Rubber foot', cat: 'printed', qty: 6, what: 'Soft printed foot tip.', why: 'Grips smooth floors and softens each step.', without: 'Slipping.', printed: { material: 'TPU', infill: '100%', time: '8 m each' } },
  deck: { name: 'Electronics deck', cat: 'printed', what: 'A small printed shelf.', why: 'Lifts the ESP32 away from servo wires.', without: 'More electrical noise near the brain.', printed: { material: 'PETG', infill: '20%', time: '35 m' } },
  head: { name: 'Sensor head', cat: 'printed', what: 'Printed bracket at the front.', why: 'Holds the ultrasonic sensor upright and facing forward.', without: 'The sensor would look at the floor.', printed: { material: 'PETG', infill: '30%', time: '20 m' } },
  standoff21: { name: 'Brass post 21 mm', cat: 'hardware', qty: 6, what: 'Metal spacer.', why: 'Sets the gap between plates to the servo height.', without: 'Wobbly body.' },
  standoff20: { name: 'Brass post 20 mm', cat: 'hardware', qty: 4, what: 'Metal spacer.', why: 'Lifts the deck.', without: 'No deck.' },
  nylon5: { name: 'Nylon spacer', cat: 'hardware', qty: 8, what: 'Plastic spacer.', why: 'Keeps board solder joints off the plate.', without: 'Possible short circuits.' },
  m3screw: { name: 'M3 screw', cat: 'hardware', qty: 20, what: 'Small screw.', why: 'Holds plates and posts together.', without: 'It falls apart.' },
  m2screw: { name: 'M2 × 8 self-tapping screw', cat: 'hardware', qty: 36, what: 'A tiny screw that cuts its own thread in plastic.', why: 'Two per servo, through its ears.', without: 'Servos rattle loose.' },
  hornScrew: { name: 'Horn screw', cat: 'hardware', qty: 18, what: 'The little screw in the middle of a horn.', why: 'Keeps the horn from slipping off the spline.', without: 'A leg falls off mid-walk.' },
  strap: { name: 'Battery strap', cat: 'hardware', what: 'Velcro strap.', why: 'Battery swaps without tools.', without: 'Loose battery.' },
};

const sm = (x: number) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
const G = 9.81, STALL = SERVOS.MG90S.torque; // N·m at 6 V
/**
 * Run-mode for every 18-servo hexapod. Body moves (dance, wave, look) keep the planted feet fixed on the floor and solve the
 * legs with IK, the way real hexapod firmware does. Each frame it also works out the centre of mass, the support polygon
 * (feet on the floor), how the weight shares out over those feet, and the static torque on every femur and tibia servo.
 * `extra` = additional masses carried by the body (e.g. a head), as kg + the object they sit on.
 */
export function hexRun(b: Built, extra: { kg: number; at: THREE.Object3D }[] = []): RunHooks {
  let px = 0, pz = 0, h = 0, spd = 0, hudT = 0, telT = 0;
  let midStride = false; // stopped mid-step: hold the legs exactly where they are
  const acts = actions([
    { id: 'turn', label: 'Turn around', dur: 4 }, { id: 'wave', label: 'Wave a leg', dur: 4.2 },
    { id: 'dance', label: 'Body dance', dur: 6 }, { id: 'look', label: 'Look around', dur: 3.4 },
  ]);
  const rig = b.rig;
  const root = b.asm.root;
  // ── balance overlay (not a part: no physics check, no explode)
  const ov = new THREE.Group(); ov.name = 'balanceOverlay'; root.add(ov);
  const polyGeo = new THREE.BufferGeometry(); polyGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(7 * 3), 3));
  const polyMat = new THREE.LineBasicMaterial({ color: 0x43c25c, transparent: true, opacity: 0.9, depthTest: false });
  const poly = new THREE.LineLoop(polyGeo, polyMat); poly.renderOrder = 10; ov.add(poly);
  const fillMat = new THREE.MeshBasicMaterial({ color: 0x43c25c, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
  const fill = new THREE.Mesh(new THREE.BufferGeometry(), fillMat); ov.add(fill);
  const comM = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false })); comM.renderOrder = 11; ov.add(comM);
  const dropGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const drop = new THREE.Line(dropGeo, new THREE.LineDashedMaterial({ color: 0xffd23f, dashSize: 4, gapSize: 3, depthTest: false })); drop.renderOrder = 11; ov.add(drop);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(5, 24), new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false, transparent: true, opacity: 0.9 })); dot.rotation.x = -Math.PI / 2; dot.renderOrder = 11; ov.add(dot);
  // ── floating telemetry (lime): a panel above the robot + one load tag per leg
  const hudSprite = (w: number, h2: number, sx: number) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h2; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); sp.scale.set(sx, sx * h2 / w, 1); sp.renderOrder = 20; return { sp, cv, tex }; };
  const hud = hudSprite(330, 112, 64); const tel = new THREE.Group(); tel.name = 'telemetry'; tel.add(hud.sp); root.add(tel);
  const tags = Array.from({ length: 6 }, () => { const t = hudSprite(132, 40, 22); tel.add(t.sp); return t; });
  const paint = (t: { cv: HTMLCanvasElement; tex: THREE.CanvasTexture }, lines: { s: string; c?: string }[], big = false) => {
    const g = t.cv.getContext('2d')!; const W = t.cv.width, H = t.cv.height; g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(6,12,4,0.62)'; g.strokeStyle = 'rgba(166,255,60,0.55)'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(1, 1, W - 2, H - 2, 8); g.fill(); g.stroke();
    const fs = big ? 20 : 22; g.font = `600 ${fs}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`; g.textBaseline = 'top';
    lines.forEach((l, k) => { g.fillStyle = l.c ?? '#b8ff4a'; g.fillText(l.s, 10, 8 + k * (fs + 4)); });
    t.tex.needsUpdate = true;
  };
  ov.traverse(o => { o.userData.noPhys = true; }); tel.traverse(o => { o.userData.noPhys = true; });
  ov.visible = false; tel.visible = false;
  // per-leg mass points (kg): femur servo + coxa bracket at the femur pivot, tibia servo + femur bar at the knee, tibia + foot half-way down
  const LEG_KG = { hip: 0.019, knee: 0.018, shin: 0.010 }, BODY_KG = 0.38 + 6 * 0.0134;
  const feetOf = rig ? b.asm.parts.filter(p => p.key === 'foot').map(p => p.obj) : [];
  const W = new THREE.Vector3(), V2 = new THREE.Vector3();
  let restFootY = NaN;
  const balance = () => {
    if (!rig) return null;
    root.updateMatrixWorld(true);
    const feet = feetOf.map(o => o.getWorldPosition(new THREE.Vector3()));
    if (Number.isNaN(restFootY)) restFootY = Math.min(...feet.map(f => f.y));
    const ground = Math.min(...feet.map(f => f.y));
    const on = feet.map(f => f.y - ground < 1.5);
    // centre of mass (world, mm)
    let m = BODY_KG; const c = rig.body.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 12, 0)).multiplyScalar(BODY_KG);
    rig.joints.forEach((j, i) => {
      const hip = j.femur.getWorldPosition(W).clone(), knee = j.tibia.getWorldPosition(V2).clone(), shin = knee.clone().lerp(feet[i], 0.5);
      c.addScaledVector(hip, LEG_KG.hip).addScaledVector(knee, LEG_KG.knee).addScaledVector(shin, LEG_KG.shin); m += LEG_KG.hip + LEG_KG.knee + LEG_KG.shin;
    });
    for (const e of extra) { c.addScaledVector(e.at.getWorldPosition(W), e.kg); m += e.kg; }
    c.multiplyScalar(1 / m);
    const sup = feet.filter((_, i) => on[i]).map(f => [f.x / 1000, f.z / 1000] as [number, number]);
    const margin = supportMargin(sup, [c.x / 1000, c.z / 1000]) * 1000;
    const N = footForces(feet.map(f => [f.x / 1000, f.z / 1000] as [number, number]), on, c.x / 1000, c.z / 1000, m * G);
    // static torque on the femur and tibia servos of each loaded leg: foot force × horizontal lever arm
    let worst = 0, worstName = '';
    const legLoad = rig.joints.map(() => 0);
    rig.joints.forEach((j, i) => {
      if (!on[i]) return;
      const hip = j.femur.getWorldPosition(W), knee = j.tibia.getWorldPosition(V2);
      const tf = N[i] * Math.hypot(feet[i].x - hip.x, feet[i].z - hip.z) / 1000, tt = N[i] * Math.hypot(feet[i].x - knee.x, feet[i].z - knee.z) / 1000;
      const LN = ['RF', 'RM', 'RR', 'LR', 'LM', 'LF'][i];
      if (tf / STALL > worst) { worst = tf / STALL; worstName = `${LN} femur`; }
      if (tt / STALL > worst) { worst = tt / STALL; worstName = `${LN} tibia`; }
      legLoad[i] = Math.max(tf, tt) / STALL;
    });
    // draw (root-local)
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const gy = ground - 5.5; // foot points are the boot centres; the floor is just under them
    const cen = sup.reduce((s2, q) => [s2[0] + q[0] / sup.length, s2[1] + q[1] / sup.length], [0, 0]);
    const ring = feet.filter((_, i) => on[i]).sort((u, v) => Math.atan2(u.z / 1000 - cen[1], u.x / 1000 - cen[0]) - Math.atan2(v.z / 1000 - cen[1], v.x / 1000 - cen[0]));
    const pos = polyGeo.attributes.position as THREE.BufferAttribute;
    ring.forEach((f, k) => { const q = new THREE.Vector3(f.x, gy + 0.6, f.z).applyMatrix4(inv); pos.setXYZ(k, q.x, q.y, q.z); });
    polyGeo.setDrawRange(0, ring.length); pos.needsUpdate = true;
    if (ring.length >= 3) { const pts = ring.map(f => new THREE.Vector3(f.x, gy + 0.5, f.z).applyMatrix4(inv)); const tri: number[] = []; for (let k = 1; k < pts.length - 1; k++) tri.push(...pts[0].toArray(), ...pts[k].toArray(), ...pts[k + 1].toArray()); fill.geometry.dispose(); fill.geometry = new THREE.BufferGeometry(); fill.geometry.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3)); }
    const col = margin < 0 ? 0xe2483d : margin < 15 ? 0xf2a33a : 0x43c25c; polyMat.color.set(col); fillMat.color.set(col);
    const cl = c.clone().applyMatrix4(inv), gl = new THREE.Vector3(c.x, gy + 0.7, c.z).applyMatrix4(inv);
    comM.position.copy(cl); dot.position.copy(gl);
    (dropGeo.attributes.position as THREE.BufferAttribute).setXYZ(0, cl.x, cl.y, cl.z); (dropGeo.attributes.position as THREE.BufferAttribute).setXYZ(1, gl.x, gl.y, gl.z); dropGeo.attributes.position.needsUpdate = true; drop.computeLineDistances();
    return { margin, worst, worstName, feetDown: on.filter(Boolean).length, kg: m, legLoad, com: c };
  };
  const T = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
  // firmware-convention angles (degrees, before the left side's DIR mirroring): hip = coxa, thigh = femur, knee = tibia + 90
  const LEG_IDS = ['RF', 'RM', 'RR', 'LR', 'LM', 'LF'];
  const deg = (r: number) => (r * 180) / Math.PI;
  const joints = () => {
    const out: Record<string, number> = {};
    rig?.joints?.forEach((j: { coxa: THREE.Object3D; femur: THREE.Object3D; tibia: THREE.Object3D }, i: number) => {
      out[`${LEG_IDS[i]}.coxa`] = deg(-j.coxa.rotation.y);
      out[`${LEG_IDS[i]}.femur`] = deg(j.femur.rotation.z);
      out[`${LEG_IDS[i]}.tibia`] = deg(j.tibia.rotation.z) + 90;
    });
    return out;
  };
  return {
    joints,
    rest: () => { px = pz = h = spd = 0; midStride = false; root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); acts.reset(); if (rig) { rig.bodyPose ? rig.bodyPose(T.set(0, 0, 0), E.set(0, 0, 0)) : (rig.body.position.y = rig.standY, rig.body.rotation.set(0, 0, 0)); } b.setExplode?.(0); ov.visible = false; },
    controls: [{ id: 'walk', label: 'Walk', kind: 'toggle', value: 1 }, { id: 'speed', label: 'Speed', kind: 'slider', min: 0.3, max: 1.6, step: 0.1, value: 1 }, ...acts.controls, { id: 'balance', label: 'Show balance (centre of mass, feet on the floor, servo load)', kind: 'toggle', value: 1 }, { id: 'telemetry', label: 'Floating telemetry (position, heading, loads)', kind: 'toggle', value: 1 }],
    frame: ({ dt, params: p0 }) => {
      // the phone remote (if connected) adds button presses and overrides the walk with its joystick
      const params: Record<string, number> = { ...p0 };
      for (const [id, n] of Object.entries(remote.pulses)) params[id] = (params[id] ?? 0) + n;
      for (const [id, v] of Object.entries(remote.toggles)) params[id] = v ? 1 : 0;
      const phone = remote.connected(), drv = remote.drive();
      const a = acts.tick(dt, params);
      const posing = a && a.id !== 'turn';
      const v = phone ? drv.v : params.walk > 0 ? 1 : 0, w = phone ? drv.w : 0;
      const moving = !posing && (Math.abs(v) > 0.05 || Math.abs(w) > 0.05);
      const on = moving || a?.id === 'turn';
      if (on) midStride = true; else if (posing) midStride = false;
      const hold = !on && !posing && midStride; // let go of the stick (or Walk off) → freeze the gait where it is, raised legs stay raised
      if (!hold) b.animate?.(dt * params.speed * (v < -0.05 ? -1 : 1) * (moving ? Math.max(Math.abs(v), Math.abs(w) * 0.8) : 1), on);
      let reach = true;
      if (rig && rig.bodyPose && rig.feet0) {
        T.set(0, 0, 0); E.set(0, 0, 0);
        let air: ([number, number, number] | null)[] = [];
        if (a?.id === 'dance') {
          // sway in a circle, bob twice per sway, roll/pitch with the sway and a slow twist: the feet never move
          const w = 2.2, t = a.t, k = a.env;
          T.set(14 * Math.sin(w * t) * k, (-6 + 7 * Math.sin(2 * w * t)) * k, 14 * Math.cos(w * t) * k);
          E.set(0.09 * Math.cos(w * t) * k, 0.22 * Math.sin(0.5 * w * t) * k, -0.09 * Math.sin(w * t) * k);
        }
        if (a?.id === 'wave') {
          // 1) lean away from the front-right foot so the other five carry the weight, 2) lift it, 3) wave, 4) put it back
          const u = a.t / 4.2, shift = sm(u / 0.18) * sm((1 - u) / 0.12), lift = sm((u - 0.2) / 0.14) * sm((0.86 - u) / 0.12);
          T.set(-16 * shift, -5 * shift, -16 * shift); E.set(-0.05 * shift, 0, 0.04 * shift);
          const f = rig.feet0[0], wv = Math.sin((u - 0.3) * 2 * Math.PI * 3.2) * sm((u - 0.3) / 0.06);
          air = [[f[0] + 0.018 * lift, f[1] + 0.055 * lift, f[2] + 0.004 * lift + 0.022 * wv * lift], null, null, null, null, null];
        }
        if (a?.id === 'look') E.set(0, 0.3 * Math.sin(a.t * 2.2) * a.env, 0.04 * Math.sin(a.t * 4.4) * a.env);
        if (posing || (!on && !hold)) reach = rig.bodyPose(T, E, air);
        else { rig.body.position.set(0, rig.standY, 0); rig.body.rotation.set(0, 0, 0); }
      }
      // integrate position (no wrap-around: it keeps walking and the camera follows)
      let vNow = 0;
      if (a?.id === 'turn') h += dt * (Math.PI / 4) * a.env * 1.15;
      else if (moving) { vNow = v * 42 * params.speed; h -= w * 0.7 * params.speed * dt; px += Math.cos(h) * vNow * dt; pz -= Math.sin(h) * vNow * dt; }
      spd += (Math.abs(vNow) - spd) * Math.min(1, dt * 4);
      root.position.set(px, 0, pz); root.rotation.y = h;
      ov.visible = params.balance > 0;
      const bal = balance();
      // telemetry panel + leg tags (repainted ~8×/s)
      tel.visible = (params.telemetry ?? 1) > 0;
      hudT += dt;
      if (tel.visible && bal && rig) {
        const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
        const top = rig.body.getWorldPosition(new THREE.Vector3()); hud.sp.position.copy(top.applyMatrix4(inv)).add(new THREE.Vector3(0, 105, 0));
        rig.joints.forEach((j, i) => tags[i].sp.position.copy(j.femur.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv)).add(new THREE.Vector3(0, 26, 0)));
        if (hudT > 0.12) {
          hudT = 0; const hdg = ((-h * 180 / Math.PI) % 360 + 360) % 360;
          const extra = (root.userData.hud as (() => string[]) | undefined)?.() ?? [];
          paint(hud, [
            { s: `X ${(px / 1000).toFixed(2)} Z ${(pz / 1000).toFixed(2)} m ${hdg.toFixed(0)}°` },
            { s: `${(spd / 10).toFixed(1)} cm/s · ${bal.feetDown} feet · ±${bal.margin.toFixed(0)} mm`, c: bal.margin < 0 ? '#ff5a4a' : bal.margin < 15 ? '#ffc23a' : undefined },
            { s: `peak ${bal.worstName || '—'} ${(bal.worst * 100).toFixed(0)}%`, c: bal.worst > 0.9 ? '#ff5a4a' : bal.worst > 0.6 ? '#ffc23a' : undefined },
            ...extra.slice(0, 1).map(s2 => ({ s: s2 })),
          ], true);
          ['RF', 'RM', 'RR', 'LR', 'LM', 'LF'].forEach((n, i) => { const L = bal.legLoad[i]; paint(tags[i], [{ s: L > 0 ? `${n} ${(L * 100).toFixed(0)}%` : `${n} up`, c: L > 0.9 ? '#ff5a4a' : L > 0.6 ? '#ffc23a' : undefined }]); });
        }
      }
      // telemetry back to the phone
      telT += dt;
      if (phone && telT > 0.25) { telT = 0; remoteSend({ kind: 'telemetry', robot: '', x: px / 1000, z: pz / 1000, hdg: ((-h * 180 / Math.PI) % 360 + 360) % 360, status: '', lines: bal ? [`${bal.feetDown} feet down · margin ${bal.margin.toFixed(0)} mm`, `peak ${bal.worstName} ${(bal.worst * 100).toFixed(0)}% of stall`] : [] }, 'sim'); }
      const what = a ? ({ turn: 'Turning on the spot: legs on each side step in opposite directions', wave: 'Wave: body leans away first, so five feet hold it; then the front-right leg lifts', dance: 'Body dance: all six feet stay planted; IK moves only the body', look: 'Looking around: body yaw on planted feet' } as Record<string, string>)[a.id]
        : moving ? `${phone ? 'Driven from the phone' : 'Walking'} · tripod gait · ≈ ${(spd / 10).toFixed(1)} cm/s` : hold ? 'Paused mid-step: legs held where they stopped' : phone ? 'Phone remote connected · standing' : 'Standing still, holding its weight';
      const bTxt = bal ? ` · ${bal.feetDown} feet down, balance margin ${bal.margin.toFixed(0)} mm${bal.margin < 0 ? ' (TIPPING)' : ''} · busiest servo ${bal.worstName} ${(bal.worst * 100).toFixed(0)}% of stall` : '';
      return { status: what + bTxt + (reach ? '' : ' · a foot is out of reach'), load: bal ? Math.min(1, bal.worst * 2) : a ? 0.8 : on ? params.speed : 0.4 };
    },
  };
}
