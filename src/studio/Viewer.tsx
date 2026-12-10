import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BuildPart } from '../models/assembly';
import { WIRE_HEX, pinLabel, pinWorld, powerStep, resolve, splitPin, stepOfParts, stepOfWires } from './core';
import { calm, governor } from '../bench3d/perf';
import { wireKind } from './electric';
import { archOf, cableTie, findBundles, memberPoints, planLoom, tiePlaces, type LoomPlan } from './loom';
import { studioBackdrop, studioEnv } from '../bench3d/look';
import type { Built3D, PartInfo, ProjectDef } from './types';

export type Mode = 'build' | 'run' | 'explode';
export interface Hover { kind: 'part' | 'wire'; id: string; key?: string; x: number; y: number; w?: number; h?: number }
export type CanvasTheme = 'studio' | 'dark' | 'gray' | 'blue';
export type CamView = 'hero' | 'front' | 'side' | 'top';
export interface ViewerApi { fit(): void; built: Built3D; setTheme(t: CanvasTheme): void; setStudio(on: boolean): void; view(v: CamView): void }
const THEMES: Record<CanvasTheme, { bg: number; floor: number; major: number; minor: number; gridOp: number; hemi: number }> = {
  studio: { bg: 0x101012, floor: 0x16161a, major: 0x303036, minor: 0x202024, gridOp: 0, hemi: 0.55 },
  dark: { bg: 0x0d0d0f, floor: 0x16161a, major: 0x303036, minor: 0x202024, gridOp: 0.7, hemi: 1.05 },
  gray: { bg: 0xa9acb2, floor: 0xb7babf, major: 0x8d9097, minor: 0x9da0a6, gridOp: 0.85, hemi: 1.0 },
  blue: { bg: 0x101c2c, floor: 0x24568a, major: 0xd6e6f7, minor: 0x7fa6cf, gridOp: 0.55, hemi: 1.1 },
};
const pref = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };
/** Canvas floor/grid theme and the extra studio light, remembered per browser. */
export const canvasTheme = (): CanvasTheme => { const t = pref('cl.canvasTheme2', ''); return t === 'gray' || t === 'blue' || t === 'dark' || t === 'studio' ? t : 'studio'; };
export const studioLight = () => pref('cl.studio', '1') === '1';

const hlCache = new Map<THREE.Material, THREE.Material>();
const newCache = new Map<THREE.Material, THREE.Material>();
const variant = (c: Map<THREE.Material, THREE.Material>, m: THREE.Material, f: (x: THREE.MeshStandardMaterial) => void) => { if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m; let v = c.get(m); if (!v) { const x = (m as THREE.MeshStandardMaterial).clone(); x.onBeforeCompile = m.onBeforeCompile; x.customProgramCacheKey = m.customProgramCacheKey; f(x); c.set(m, v = x); } return v; }; // keeps shader tweaks (FDM layer lines)
const hl = (m: THREE.Material) => variant(hlCache, m, x => { x.emissive = new THREE.Color(0xffffff); x.emissiveIntensity = 0.35; });
const fresh = (m: THREE.Material) => variant(newCache, m, x => { x.emissive = new THREE.Color(0xffffff); x.emissiveIntensity = 0; x.userData.fresh = true; });
const freshMats = () => newCache.values();
const ghostCache = new Map<THREE.Material, THREE.Material>();
const ghost = (m: THREE.Material) => variant(ghostCache, m, x => { x.transparent = true; x.opacity = 0.14; x.depthWrite = false; x.emissive = new THREE.Color(0x8fc8ff); x.emissiveIntensity = 0.12; });
/** Enclosures, lids, shells: what X-ray makes see-through. Explicit `shell` wins; otherwise guess from the name. */
export const isShell = (key: string, info?: PartInfo) => info?.shell ?? (info?.cat === 'printed' && /(case|shell|enclosure|box|cover|lid|hull|housing|body|head|torso|skull|canopy|dome|hood|base)/i.test(key + ' ' + info.name));
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

function textSprite(text: string, color = '#ffffff', bg = 'rgba(12,12,14,0.88)') {
  const cv = document.createElement('canvas'); const g = cv.getContext('2d')!;
  const font = '600 44px Inter, Arial, sans-serif'; g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 36, h = 64;
  cv.width = w; cv.height = h; g.font = font;
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, 14); g.fill();
  g.strokeStyle = color; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#ffffff'; g.textBaseline = 'middle'; g.fillText(text, 18, h / 2 + 2);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.renderOrder = 10; sp.userData.aspect = w / h; sp.center.set(0.5, -0.25);
  return sp;
}

interface WireObj { id: string; group: THREE.Group; tube: THREE.Mesh; flow: THREE.Mesh; flowTex: THREE.Texture; speed: number; len: number; ends: THREE.Mesh[]; a: THREE.Vector3; b: THREE.Vector3; labels: THREE.Sprite[]; mat: THREE.MeshStandardMaterial; ok: boolean; sig?: number }

/** Stripes for the "current flow" overlay: long soft dashes for power, short sharp blips for signals. */
function stripeTex(kind: 'power' | 'ground' | 'signal') {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 4; const g = cv.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, 64, 4);
  const grad = g.createLinearGradient(0, 0, 64, 0);
  if (kind === 'signal') { grad.addColorStop(0, '#000'); grad.addColorStop(0.82, '#000'); grad.addColorStop(0.9, '#fff'); grad.addColorStop(0.97, '#000'); }
  else { grad.addColorStop(0, '#000'); grad.addColorStop(0.45, '#000'); grad.addColorStop(0.62, '#fff'); grad.addColorStop(0.78, '#000'); grad.addColorStop(1, '#000'); }
  g.fillStyle = grad; g.fillRect(0, 0, 64, 4);
  const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; return t;
}

export function Viewer({ project, mode, step, explode, params, highlight, onHover, onStatus, api, height, flow = true, callouts = true, onPick, xray = false, ghosts, spin = false }: {
  project: ProjectDef; mode: Mode; step: number; explode: number; params: Record<string, number>; highlight: string | null; flow?: boolean; callouts?: boolean; onPick?: (h: Hover | null) => void; xray?: boolean; ghosts?: Set<string>; spin?: boolean;
  onHover: (h: Hover | null) => void; onStatus?: (s: { status: string; load: number }) => void; api?: (a: ViewerApi) => void; height?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ mode, step, explode, params, highlight, onHover, onStatus, flow, callouts, onPick, xray, ghosts, spin });
  live.current = { mode, step, explode, params, highlight, onHover, onStatus, flow, callouts, onPick, xray, ghosts, spin };

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', `3D model of the ${project.name}. Drag to turn it; hover a part for its name.`);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d0d0f);
    // image-based studio light: what makes printed plastic, anodised metal and rubber read as different materials
    scene.environment = studioEnv(renderer); scene.environmentIntensity = 0.55;
    const backdrop = studioBackdrop('#24252a', '#0c0c0e');
    scene.fog = new THREE.Fog(0x0d0d0f, 2200, 5000);
    const built = project.build();
    const { asm } = built;
    scene.add(asm.root);
    // printed stickers on mirror-built parts (e.g. left legs) would read backwards: flip them back
    asm.root.updateMatrixWorld(true); asm.root.traverse(o => { if (o.userData.sticker && o.matrixWorld.determinant() < 0) o.scale.x *= -1; });
    if (built.props) { scene.add(built.props); built.props.visible = false; }
    const cam = new THREE.PerspectiveCamera(35, 1, 2, 9000);
    cam.position.set(...built.camera);
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.enableDamping = true; ctl.target.set(...built.target);
    ctl.maxPolarAngle = Math.PI * 0.97; // you can look from underneath
    ctl.minDistance = 30; ctl.maxDistance = 3000;
    // panning: right-drag (OrbitControls default), middle-drag, or hold Space and left-drag
    ctl.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
    const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };
    const onKeyDown = (e: KeyboardEvent) => { if (e.code !== 'Space' || typing(e)) return; e.preventDefault(); if (ctl.mouseButtons.LEFT !== THREE.MOUSE.PAN) { ctl.mouseButtons.LEFT = THREE.MOUSE.PAN; renderer.domElement.style.cursor = 'grab'; } };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code !== 'Space') return; ctl.mouseButtons.LEFT = THREE.MOUSE.ROTATE; renderer.domElement.style.cursor = ''; };
    const onBlur = () => { ctl.mouseButtons.LEFT = THREE.MOUSE.ROTATE; renderer.domElement.style.cursor = ''; };
    window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp); window.addEventListener('blur', onBlur);
    const hemi = new THREE.HemisphereLight(0xeef0f5, 0x2a2a2e, 1.05); scene.add(hemi);
    // studio light: a soft key from straight above plus a cool rim from behind, so dark parts and metal read
    const key = new THREE.SpotLight(0xffffff, 0, 1400, 0.55, 0.7, 0); key.position.set(0, 600, 0); scene.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xbcd6ff, 0); rim.position.set(-300, 260, 0); scene.add(rim, rim.target);
    const setStudio = (on: boolean) => { key.intensity = on ? 2.4 : 0; rim.intensity = on ? 1.1 : 0; save('cl.studio', on ? '1' : '0'); };
    setStudio(studioLight());
    const sun = new THREE.DirectionalLight(0xffffff, 2.0);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004;
    Object.assign(sun.shadow.camera, { left: -500, right: 500, top: 500, bottom: -500, near: 10, far: 2400 });
    scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0xc8d6ff, 0.6); fill.position.set(-400, 250, -300); scene.add(fill);
    const under = new THREE.DirectionalLight(0xffffff, 0.35); under.position.set(0, -400, 0); scene.add(under);
    const ground = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 1, transparent: true, opacity: 0.92 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    const makeGrid = (t: CanvasTheme) => { const T = THEMES[t]; const g = new THREE.GridHelper(9000, 450, T.major, T.minor); (g.material as THREE.Material).transparent = true; (g.material as THREE.Material).opacity = T.gridOp; g.position.y = 0.05; return g; };
    let grid = makeGrid('dark');
    scene.add(ground, grid);
    // canvas theme: dark (default), soft gray, or a dark-blue "sim" floor; remembered per browser
    const plainGround = ground.material as THREE.MeshStandardMaterial;
    const catcher = new THREE.ShadowMaterial({ opacity: 0.42 });
    const applyTheme = (t: CanvasTheme) => {
      const T = THEMES[t];
      if (t === 'studio') { scene.background = backdrop; (scene.fog as THREE.Fog).color.set(T.bg); ground.material = catcher; }
      else { scene.background = new THREE.Color(T.bg); (scene.fog as THREE.Fog).color.set(T.bg); ground.material = plainGround; plainGround.color.set(T.floor); }
      hemi.intensity = T.hemi;
      scene.remove(grid); grid.geometry.dispose(); (grid.material as THREE.Material).dispose(); grid = makeGrid(t); grid.visible = t !== 'studio'; scene.add(grid);
      save('cl.canvasTheme2', t);
    };
    applyTheme(canvasTheme());

    const partStep = stepOfParts(project, asm), wireStep = stepOfWires(project), pStep = powerStep(project);
    const fromOff = new Map<BuildPart, THREE.Vector3>(), spinning = new Set<BuildPart>();
    project.steps.forEach((s, i) => {
      for (const [ref, v] of Object.entries(s.from ?? {})) for (const bp of resolve(asm, ref)) if (partStep.get(bp) === i) fromOff.set(bp, new THREE.Vector3(...v));
      for (const ref of s.spin ?? []) for (const bp of resolve(asm, ref)) if (partStep.get(bp) === i) spinning.add(bp);
    });
    for (const bp of asm.parts) bp.obj.userData.homeQ = bp.obj.quaternion.clone();
    const spinQ = new THREE.Quaternion(), upY = new THREE.Vector3(0, 1, 0);
    const meshPart = new Map<THREE.Mesh, BuildPart>(), orig = new Map<THREE.Mesh, THREE.Material>();
    for (const p of asm.parts) p.obj.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !o.userData.decor) { meshPart.set(m, p); orig.set(m, m.material as THREE.Material); } });

    // ── exploded-view callouts: one label per important part type, leader line to the part
    const CAT_RANK: Record<string, number> = { brain: 0, sensor: 1, screen: 2, motor: 3, power: 4, printed: 5, hardware: 6 };
    const callList: { bp: BuildPart; local: THREE.Vector3; name: string; cat: string; el: HTMLDivElement; line: SVGPathElement; dot: SVGCircleElement }[] = [];
    const overlay = document.createElement('div'); overlay.className = 'sv-callouts';
    const svgNS = 'http://www.w3.org/2000/svg';
    const csvg = document.createElementNS(svgNS, 'svg'); overlay.appendChild(csvg);
    {
      asm.root.updateMatrixWorld(true);
      const seen = new Set<string>();
      const cands = asm.parts.filter(bp => !bp.obj.userData.decor && project.parts[bp.key])
        .sort((a, b) => (CAT_RANK[project.parts[a.key].cat] ?? 9) - (CAT_RANK[project.parts[b.key].cat] ?? 9));
      for (const bp of cands) {
        if (seen.has(bp.key) || callList.length >= 12) continue;
        const box = new THREE.Box3().setFromObject(bp.obj); if (box.isEmpty()) continue;
        if (box.getSize(new THREE.Vector3()).length() < 6) continue;
        seen.add(bp.key);
        const info = project.parts[bp.key];
        const el = document.createElement('div'); el.className = 'sv-co c-' + info.cat;
        el.innerHTML = `<b></b><span></span>`;
        (el.firstChild as HTMLElement).textContent = (info.qty && info.qty > 1 ? info.qty + ' × ' : '') + info.name;
        (el.lastChild as HTMLElement).textContent = info.what.length > 70 ? info.what.slice(0, 68) + '…' : info.what;
        overlay.appendChild(el);
        const line = document.createElementNS(svgNS, 'path'); const dot = document.createElementNS(svgNS, 'circle'); dot.setAttribute('r', '3.5');
        csvg.append(line, dot);
        callList.push({ bp, local: bp.obj.worldToLocal(box.getCenter(new THREE.Vector3())), name: info.name, cat: info.cat, el, line, dot });
      }
    }
    el.appendChild(overlay);
    const coTmp = new THREE.Vector3();
    const drawCallouts = (alpha: number) => {
      overlay.style.opacity = String(alpha);
      overlay.style.display = alpha > 0.01 ? '' : 'none';
      if (alpha <= 0.01) return;
      const w = el.clientWidth, h = el.clientHeight;
      csvg.setAttribute('width', String(w)); csvg.setAttribute('height', String(h));
      const pts = callList.map(c => { coTmp.copy(c.local); c.bp.obj.localToWorld(coTmp); const v = coTmp.project(cam); return { c, x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, ok: v.z < 1 && c.bp.obj.visible }; });
      const cx = pts.filter(p => p.ok).reduce((s, p) => s + p.x, 0) / Math.max(1, pts.filter(p => p.ok).length);
      const narrow = w < 700;
      for (const side of [0, 1]) {
        const col = pts.filter(p => p.ok && ((p.x < cx) === (side === 0)));
        col.sort((a, b) => a.y - b.y);
        const top = 92, bot = h - 100, gap = narrow ? 30 : 40;
        let y = top; const ys = col.map(p => { y = Math.max(y, Math.min(bot, p.y)); const r = y; y += gap; return r; });
        // push back up if we overflowed the bottom
        for (let i = ys.length - 1, lim = bot; i >= 0; i--) { ys[i] = Math.min(ys[i], lim); lim = ys[i] - gap; }
        col.forEach((p, i) => {
          const lw = narrow ? 120 : 190, lx = side === 0 ? 14 : w - 14 - lw;
          p.c.el.style.display = ''; p.c.el.style.width = lw + 'px';
          p.c.el.style.transform = `translate(${lx}px, ${ys[i] - 14}px)`;
          p.c.el.classList.toggle('r', side === 1);
          const ex = side === 0 ? lx + lw + 6 : lx - 6, elbow = side === 0 ? ex + 24 : ex - 24;
          p.c.line.setAttribute('d', `M${ex},${ys[i]} L${elbow},${ys[i]} L${p.x},${p.y}`);
          p.c.dot.setAttribute('cx', String(p.x)); p.c.dot.setAttribute('cy', String(p.y));
          p.c.line.style.display = p.c.dot.style.display = '';
        });
      }
      for (const p of pts) if (!p.ok) { p.c.el.style.display = 'none'; p.c.line.style.display = p.c.dot.style.display = 'none'; }
    };

    // ── wires
    const wireGroup = new THREE.Group(); scene.add(wireGroup);
    const wires: WireObj[] = project.wires.map(w => {
      const mat = new THREE.MeshStandardMaterial({ color: WIRE_HEX[w.color], roughness: 0.45, transparent: true });
      const g = new THREE.Group();
      const tube = new THREE.Mesh(new THREE.BufferGeometry(), mat); tube.castShadow = true; tube.userData.wire = w.id;
      const endMat = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.6 });
      const ends = [0, 1].map(() => { const e = new THREE.Mesh(new THREE.BoxGeometry(2.6, 7, 2.6), endMat); e.userData.wire = w.id; return e; });
      const labels = [textSprite(pinLabel(w.from), '#' + WIRE_HEX[w.color].toString(16).padStart(6, '0')), textSprite(pinLabel(w.to), '#' + WIRE_HEX[w.color].toString(16).padStart(6, '0'))];
      const kind = wireKind(w), flowTex = stripeTex(kind);
      const flowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(WIRE_HEX[w.color]).lerp(new THREE.Color(0xffffff), kind === 'ground' ? 0.55 : 0.6), alphaMap: flowTex, transparent: true, depthWrite: false, opacity: kind === 'signal' ? 0.7 : 0.55, blending: THREE.AdditiveBlending });
      const flowMesh = new THREE.Mesh(new THREE.BufferGeometry(), flowMat); flowMesh.renderOrder = 2; flowMesh.raycast = () => {};
      // direction: power flows away from the supply end, ground back toward it
      const score = (ref: string) => { const sp = splitPin(asm, ref); if (!sp) return 0; const info = project.parts[sp.part.key]; return (info?.cat === 'power' ? 2 : 0) + (/^(3V3|5V|OUT\+|OUT-|VBUS|\+|-|P\d|N\d)$/.test(sp.pin) ? 1 : 0); };
      let dir = 1;
      if (kind !== 'signal') { const sa = score(w.from), sb = score(w.to); if (sb > sa) dir = -1; if (kind === 'ground') dir = -dir; }
      const amps = w.amps ?? (kind === 'signal' ? 0 : 0.02);
      const speed = dir * (kind === 'signal' ? 260 : 18 + 70 * Math.log10(1 + amps * 20));
      g.add(tube, flowMesh, ...ends, ...labels);
      wireGroup.add(g);
      return { id: w.id, group: g, tube, flow: flowMesh, flowTex, speed, len: 1, ends, labels, mat, a: new THREE.Vector3(1e9, 0, 0), b: new THREE.Vector3(1e9, 0, 0), ok: false };
    });
    const wireById = new Map(wires.map(w => [w.id, w]));
    // looms: wires between the same two parts run together as a ribbon held by cable ties
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.55 });
    const looms = findBundles(project.wires, ref => splitPin(asm, ref)?.part.id ?? null).map(members => {
      const g = new THREE.Group(); g.name = 'loom'; wireGroup.add(g);
      const ties = [0, 1, 2, 3].map(() => { const t = cableTie(members.length, tieMat); t.traverse(o => { o.castShadow = true; }); g.add(t); return t; });
      return { members, g, ties, sig: NaN, plan: null as LoomPlan | null, ends: [] as { a: THREE.Vector3; b: THREE.Vector3 }[] };
    });
    const loomOf = new Map<number, (typeof looms)[number]>(); looms.forEach(l => l.members.forEach(i => loomOf.set(i, l)));
    const ZF = new THREE.Vector3(0, 0, 1);
    const refreshLoom = (l: (typeof looms)[number]) => {
      const ends = l.members.map(i => { const d = project.wires[i]; const a = pinWorld(asm, d.from), b = pinWorld(asm, d.to); return a && b ? { a, b } : null; });
      if (ends.some(e => !e)) { l.plan = null; return; }
      const es = ends as { a: THREE.Vector3; b: THREE.Vector3 }[];
      const sig = es.reduce((s2, e) => s2 + e.a.x * 1.3 + e.a.y * 2.1 + e.a.z * 3.7 + e.b.x * 0.7 + e.b.y * 1.9 + e.b.z * 2.3, 0);
      if (sig === l.sig) return;
      l.sig = sig; l.ends = es;
      l.plan = planLoom(es, project.wireLift ?? 40, Math.min(8, project.wireLift ?? 8));
      const spots = tiePlaces(l.plan);
      l.ties.forEach((t, k) => {
        t.visible = k < spots.length; if (!t.visible) return;
        t.position.copy(spots[k].pos); t.quaternion.setFromUnitVectors(ZF, spots[k].dir);
        // keep the ribbon's width along the loom's side direction
        const sideNow = new THREE.Vector3(1, 0, 0).applyQuaternion(t.quaternion);
        const ang = Math.atan2(sideNow.clone().cross(l.plan!.side).dot(spots[k].dir), sideNow.dot(l.plan!.side));
        t.rotateZ(ang);
      });
    };
    const stubEnd = (ref: string) => { const sp = splitPin(asm, ref); return sp && sp.pin === 'plug' && sp.part.obj.userData.stubLead; };
    const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
    const updateWire = (wo: WireObj, i: number) => {
      const def = project.wires[i];
      const A = pinWorld(asm, def.from, tmpA), B = pinWorld(asm, def.to, tmpB);
      if (!A || !B) { wo.ok = false; return; }
      wo.ok = true;
      const loom = loomOf.get(i);
      if (loom) refreshLoom(loom);
      const V = (def.via ?? []).map(r => pinWorld(asm, r)).filter((v): v is THREE.Vector3 => !!v);
      const sig = loom?.plan ? loom.sig : V.reduce((s2, v) => s2 + v.x * 1.3 + v.y * 2.1 + v.z * 3.7, 0);
      if (A.distanceToSquared(wo.a) < 0.1 && B.distanceToSquared(wo.b) < 0.1 && Math.abs(sig - (wo.sig ?? 0)) < 0.05) return;
      wo.a.copy(A); wo.b.copy(B); wo.sig = sig;
      const stubA = !!stubEnd(def.from), stubB = !!stubEnd(def.to);
      let curve: THREE.CatmullRomCurve3;
      if (loom?.plan) {
        // in a loom: up out of the pin, into its lane of the ribbon, along with the others, out to the other pin
        curve = new THREE.CatmullRomCurve3(memberPoints(loom.plan, loom.members.indexOf(i), loom.members.length, A, B), false, 'centripetal');
      } else if (V.length) {
        // routed: straight out of each end, through every waypoint
        const pts = [A.clone()];
        if (!stubA) pts.push(A.clone().add(new THREE.Vector3(0, 6, 0)));
        pts.push(...V.map(v => v.clone()));
        if (!stubB) pts.push(B.clone().add(new THREE.Vector3(0, 6, 0)));
        pts.push(B.clone());
        curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      } else {
        const { lift, top } = archOf(A, B, project.wireLift ?? 40, Math.min(8, project.wireLift ?? 8));
        const mid = A.clone().add(B).multiplyScalar(0.5); mid.y = top;
        curve = new THREE.CatmullRomCurve3([A.clone(), A.clone().add(new THREE.Vector3(0, lift * 0.55, 0)), mid, B.clone().add(new THREE.Vector3(0, lift * 0.55, 0)), B.clone()]);
      }
      wo.ends[0].visible = !stubA; wo.ends[1].visible = !stubB;
      wo.tube.geometry.dispose(); wo.flow.geometry.dispose();
      const segs = Math.max(16, Math.round(curve.getLength() / 3));
      wo.tube.geometry = new THREE.TubeGeometry(curve, segs, 0.75, 6, false);
      wo.flow.geometry = new THREE.TubeGeometry(curve, segs, 0.85, 6, false);
      wo.len = curve.getLength(); wo.flowTex.repeat.set(Math.max(1, Math.round(wo.len / 150)), 1);
      wo.ends[0].position.copy(A).add(new THREE.Vector3(0, 3.5, 0)); wo.ends[1].position.copy(B).add(new THREE.Vector3(0, 3.5, 0));
      wo.labels[0].position.copy(A).add(new THREE.Vector3(0, 8, 0)); wo.labels[1].position.copy(B).add(new THREE.Vector3(0, 8, 0));
    };

    // ── camera helpers
    let tween: { t: number; fc: THREE.Vector3; ft: THREE.Vector3; tc: THREE.Vector3; tt: THREE.Vector3 } | null = null;
    const frameBox = (box: THREE.Box3, smooth = true, minR = 70) => {
      if (box.isEmpty()) return;
      const c = box.getCenter(new THREE.Vector3()), r = Math.max(minR, box.getSize(new THREE.Vector3()).length() / 2);
      const half = Math.min(cam.fov / 2, (Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) * 180) / Math.PI);
      const dist = r / Math.sin((half * Math.PI) / 180) * 1.02;
      const dir = cam.position.clone().sub(ctl.target).normalize();
      const tc = c.clone().addScaledVector(dir, dist);
      if (!smooth) { cam.position.copy(tc); ctl.target.copy(c); tween = null; return; }
      tween = { t: 0, fc: cam.position.clone(), ft: ctl.target.clone(), tc, tt: c };
    };
    const visibleBox = () => { const b = new THREE.Box3(); asm.root.updateMatrixWorld(true); for (const p of asm.parts) if (p.obj.visible && !p.obj.userData.decor) b.expandByObject(p.obj); return b; };
    // box of the middle 90% of part centres: one far-flung part shouldn't shrink everything
    const robustBox = () => {
      const xs: number[] = [], ys: number[] = [], zs: number[] = [], v = new THREE.Vector3();
      const pb = new THREE.Box3();
      for (const p of asm.parts) if (p.obj.visible && !p.obj.userData.decor) { pb.setFromObject(p.obj); if (pb.isEmpty()) continue; pb.getCenter(v); xs.push(v.x); ys.push(v.y); zs.push(v.z); }
      if (!xs.length) return visibleBox();
      const q = (a: number[], f: number) => { const b = [...a].sort((m, n) => m - n); return b[Math.min(b.length - 1, Math.max(0, Math.round(f * (b.length - 1))))]; };
      const b = new THREE.Box3(new THREE.Vector3(q(xs, 0.05), q(ys, 0.05), q(zs, 0.05)), new THREE.Vector3(q(xs, 0.95), q(ys, 0.95), q(zs, 0.95)));
      return b.expandByScalar(Math.max(30, b.getSize(v).length() * 0.18));
    };
    const view = (v: CamView) => {
      const box = visibleBox(); if (box.isEmpty()) return;
      const dir = v === 'front' ? new THREE.Vector3(1, 0.08, 0.0001) : v === 'side' ? new THREE.Vector3(0.0001, 0.08, 1) : v === 'top' ? new THREE.Vector3(0.0001, 1, 0.02) : new THREE.Vector3(1, 0.62, 0.85);
      const c = box.getCenter(new THREE.Vector3()), r = Math.max(70, box.getSize(new THREE.Vector3()).length() / 2);
      const half = Math.min(cam.fov / 2, (Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) * 180) / Math.PI);
      const dist = r / Math.sin((half * Math.PI) / 180) * 1.02;
      tween = { t: 0, fc: cam.position.clone(), ft: ctl.target.clone(), tc: c.clone().addScaledVector(dir.normalize(), dist), tt: c };
    };
    api?.({ fit: () => frameBox(visibleBox()), built, setTheme: applyTheme, setStudio, view });
    if (import.meta.env.DEV) (window as unknown as { __view: unknown }).__view = { look: (p: number[], t: number[]) => { cam.position.set(p[0], p[1], p[2]); ctl.target.set(t[0], t[1], t[2]); tween = null; ctl.update(); } };

    const isGhost = (bp: BuildPart) => { const L = live.current; return !!(L.ghosts?.has(bp.inst ?? bp.id) || (L.xray && isShell(bp.key, project.parts[bp.key]))); };
    // ── hover
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let hoverKey: string | null = null, lastMove = 0;
    const visibleChain = (o: THREE.Object3D | null) => { while (o) { if (!o.visible) return false; o = o.parent; } return true; };
    const pick = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
      const targets: THREE.Object3D[] = [];
      for (const wo of wires) if (wo.group.visible) targets.push(wo.tube, ...wo.ends);
      for (const [m, bp] of meshPart) if (visibleChain(m) && !isGhost(bp)) targets.push(m);
      const hit = ray.intersectObjects(targets, false)[0];
      if (!hit) return null;
      const wid = hit.object.userData.wire as string | undefined;
      if (wid) return { kind: 'wire' as const, id: wid, x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
      const bp = meshPart.get(hit.object as THREE.Mesh)!;
      return { kind: 'part' as const, id: bp.inst ?? bp.id, key: bp.key, x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    };
    const onMove = (e: PointerEvent) => {
      if (e.buttons) return;
      const now = performance.now(); if (now - lastMove < 45) return; lastMove = now;
      const h = pick(e);
      hoverKey = h ? h.kind + ':' + h.id : null;
      renderer.domElement.style.cursor = h ? 'help' : '';
      live.current.onHover(h);
    };
    const onLeave = () => { hoverKey = null; live.current.onHover(null); };
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerleave', onLeave);
    let downAt: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => { downAt = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => { if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 5 && e.button === 0) live.current.onPick?.(pick(e)); downAt = null; };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    const resize = () => { const w = el.clientWidth || 800, h = el.clientHeight || 500; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    const gov = governor(renderer, el, resize);

    // initial framing on the finished robot
    asm.root.updateMatrixWorld(true);
    frameBox(new THREE.Box3().setFromObject(asm.root), false);

    let exFramed = false;
    let raf = 0, last = performance.now(), lastMode: Mode | null = null, lastStep = -1, stepT = 0, simT = 0, lastStatus = 0;
    const prevRoot = new THREE.Vector3();
    const loop = (now: number) => {
      const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
      gov.frame(raw);
      if (!gov.visible()) { raf = requestAnimationFrame(loop); return; } // scrolled away or tab hidden: skip the work
      const L = live.current;
      if (L.mode !== lastMode) {
        if (lastMode === 'run') { built.run.rest?.(); asm.root.position.set(0, 0, 0); asm.root.rotation.set(0, 0, 0); }
        if (L.mode !== 'explode') built.setExplode?.(0);
        lastMode = L.mode; lastStep = -1; prevRoot.copy(asm.root.position);
        if (built.props) built.props.visible = L.mode === 'run';
        // Run mode with scenery (a track, an arena): pull back far enough to see the robot in its surroundings
        if (L.mode !== 'build') { asm.root.updateMatrixWorld(true); frameBox(new THREE.Box3().setFromObject(asm.root), true, L.mode === 'run' && built.props ? 260 : 70); }
      }
      if (L.mode === 'build' && L.step !== lastStep) { lastStep = L.step; stepT = 0; }
      stepT += dt;
      // parts
      for (const p of asm.parts) {
        if (p.obj.userData.decor) { p.obj.visible = false; continue; }
        const s = partStep.get(p);
        if (L.mode === 'build') {
          p.obj.visible = s != null && s <= L.step;
          const flying = s === L.step && !L.spin; // the Overview shows the finished robot: nothing flies in
          const off = fromOff.get(p) ?? (p.ex.lengthSq() > 1 ? p.ex : new THREE.Vector3(0, 80, 0));
          const k = flying ? 1 - ease(stepT / 1.4) : 0;
          p.obj.position.copy(p.home).addScaledVector(off, k);
          if (spinning.has(p)) p.obj.quaternion.copy(p.obj.userData.homeQ).multiply(spinQ.setFromAxisAngle(upY, k * Math.PI * 8));
        } else {
          p.obj.visible = true;
          let k = 0;
          if (L.mode === 'explode') { const d = 0.45 * (1 - (s ?? 0) / Math.max(1, project.steps.length - 1)); k = ease(Math.min(1, Math.max(0, (L.explode - d) / (1 - d)))) * 1.35; }
          p.obj.position.copy(p.home).addScaledVector(p.ex, k);
          if (spinning.has(p)) p.obj.quaternion.copy(p.obj.userData.homeQ);
        }
      }
      if (L.mode === 'explode') {
        built.setExplode?.(L.explode);
        if (L.explode > 0.98 && !exFramed) { exFramed = true; asm.root.updateMatrixWorld(true); frameBox(robustBox()); }
        if (L.explode < 0.5) exFramed = false;
      }
      if (L.mode === 'run') {
        simT += dt;
        const st = built.run.frame({ t: simT, dt, params: L.params });
        if (now - lastStatus > 250) { lastStatus = now; L.onStatus?.(st); }
        const d = asm.root.position.clone().sub(prevRoot); prevRoot.copy(asm.root.position); if (!built.followY) d.y = 0;
        if (d.length() < 200) { ctl.target.add(d); cam.position.add(d); if (tween) { tween.tt.add(d); tween.tc.add(d); } }
      }
      // camera focus on the new step (after parts are positioned at their final place)
      if (L.mode === 'build' && stepT === dt) {
        asm.root.updateMatrixWorld(true);
        const box = new THREE.Box3();
        for (const p of asm.parts) if (partStep.get(p) === L.step && !p.obj.userData.decor) { const keep = p.obj.position.clone(); p.obj.position.copy(p.home); p.obj.updateMatrixWorld(true); box.expandByObject(p.obj); p.obj.position.copy(keep); }
        project.steps[L.step]?.wires?.forEach(id => { const d = project.wires.find(w => w.id === id); if (!d) return; const a = pinWorld(asm, d.from), b = pinWorld(asm, d.to); if (a) box.expandByPoint(a); if (b) box.expandByPoint(b); });
        frameBox(box.isEmpty() ? visibleBox() : box, true, 90);
      }
      asm.root.updateMatrixWorld(true);
      // looks: hovered / highlighted / new-in-this-step
      const focusKey = hoverKey ?? (L.highlight ? (L.highlight.startsWith('wire:') ? L.highlight : 'part:' + L.highlight) : null);
      for (const [m, p] of meshPart) {
        const o = orig.get(m)!;
        const isFocus = focusKey === 'part:' + (p.inst ?? p.id) || (L.highlight != null && L.highlight === p.key);
        const g = isGhost(p);
        m.material = g ? ghost(o) : isFocus ? hl(o) : L.mode === 'build' && partStep.get(p) === L.step ? fresh(o) : o;
        if (m.userData.cs0 === undefined) m.userData.cs0 = m.castShadow; m.castShadow = g ? false : m.userData.cs0;
      }
      const pulse = L.mode === 'build' ? Math.max(0, 1 - stepT / 4) * (0.06 + 0.06 * Math.sin(stepT * 6)) : 0;
      for (const m of freshMats()) (m as THREE.MeshStandardMaterial).emissiveIntensity = pulse;
      // wires
      const showFlow = L.flow && (L.mode === 'run' || (L.mode === 'build' && pStep >= 0 && L.step >= pStep));
      const curWires = new Set(L.mode === 'build' ? project.steps[L.step]?.wires ?? [] : []);
      wires.forEach((wo, i) => {
        const ws = wireStep.get(wo.id);
        const vis = L.mode === 'run' || (L.mode === 'build' && ws != null && ws <= L.step);
        wo.group.visible = vis;
        if (!vis) return;
        updateWire(wo, i);
        if (!wo.ok) { wo.group.visible = false; return; }
        const isFocus = focusKey === 'wire:' + wo.id;
        const isNew = curWires.has(wo.id);
        const grow = isNew ? ease(stepT / 1.1 - 0.4) : 1;
        wo.tube.geometry.setDrawRange(0, Math.floor((wo.tube.geometry.index?.count ?? 0) * grow));
        wo.mat.opacity = isFocus || isNew || L.mode === 'run' ? 1 : 0.55;
        wo.mat.emissive.setHex(isFocus ? 0x444444 : 0x000000);
        wo.flow.visible = showFlow && grow > 0.95;
        if (wo.flow.visible) { wo.flowTex.offset.x -= (dt * wo.speed / wo.len) * wo.flowTex.repeat.x; wo.flow.geometry.setDrawRange(0, wo.flow.geometry.index?.count ?? 0); }
        const showLabels = isFocus || (isNew && curWires.size <= 8);
        for (const lb of wo.labels) {
          lb.visible = showLabels && grow > 0.95;
          const dist = lb.position.distanceTo(cam.position);
          const hgt = dist * 0.017; lb.scale.set(hgt * lb.userData.aspect, hgt, 1);
        }
      });
      void wireById;
      for (const l of looms) l.g.visible = !!l.plan && l.members.every(i => wires[i].group.visible && wires[i].ok && !(curWires.has(wires[i].id) && stepT < 1.2));
      // camera tween, grid follow, light follow
      if (tween) { tween.t = Math.min(1, tween.t + dt / 0.8); const k = ease(tween.t); cam.position.lerpVectors(tween.fc, tween.tc, k); ctl.target.lerpVectors(tween.ft, tween.tt, k); if (tween.t >= 1) tween = null; }
      const gx = Math.round(ctl.target.x / 20) * 20, gz = Math.round(ctl.target.z / 20) * 20;
      ground.position.set(gx, 0, gz); grid.position.set(gx, 0.05, gz);
      ground.visible = cam.position.y > 0;
      sun.target.position.copy(ctl.target); sun.position.set(ctl.target.x + 350, 700, ctl.target.z + 300);
      key.target.position.copy(ctl.target); key.position.set(ctl.target.x, ctl.target.y + 600, ctl.target.z); rim.target.position.copy(ctl.target); rim.position.set(ctl.target.x - 300, ctl.target.y + 260, ctl.target.z - 120);
      ctl.autoRotate = !!live.current.spin && !tween && !calm(); ctl.autoRotateSpeed = 0.7;
      ctl.update();
      renderer.render(scene, cam);
      drawCallouts(L.mode === 'explode' && L.callouts ? Math.min(1, Math.max(0, (L.explode - 0.55) / 0.3)) : 0);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); gov.dispose(); ctl.dispose();
      window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur);
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
      renderer.dispose(); el.removeChild(renderer.domElement); overlay.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);

  return <div className="sv" style={{ height }} ref={host} />;
}

/** Offscreen render of the finished robot for project cards. */
const thumbs = new Map<string, string>();
export function projectThumb(p: ProjectDef, w = 560, h = 360): string {
  const hit = thumbs.get(p.id); if (hit) return hit;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false); renderer.setPixelRatio(1); renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x141417);
  const built = p.build();
  built.run.frame({ t: 0.8, dt: 0.016, params: Object.fromEntries((built.run.controls ?? []).map(c => [c.id, c.value])) });
  built.asm.root.position.set(0, 0, 0);
  for (const bp of built.asm.parts) if (bp.obj.userData.decor) bp.obj.visible = false;
  scene.add(built.asm.root, new THREE.HemisphereLight(0xeef0f5, 0x2a2a2e, 1.05));
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(350, 700, 300); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -500, right: 500, top: 500, bottom: -500, near: 10, far: 2400 });
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.MeshStandardMaterial({ color: 0x18181c, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  built.asm.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built.asm.root);
  const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
  const cam = new THREE.PerspectiveCamera(32, w / h, 2, 9000);
  const dir = new THREE.Vector3(...built.camera).sub(new THREE.Vector3(...built.target)).normalize();
  cam.position.copy(c).addScaledVector(dir, (r / Math.sin((32 * Math.PI) / 360)) * 0.66); cam.lookAt(c);
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/jpeg', 0.85);
  scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
  renderer.dispose(); renderer.forceContextLoss();
  thumbs.set(p.id, url);
  return url;
}
