import * as THREE from 'three';
import type { Block } from '../content/types';

export type BomCat = 'actuator' | 'controller' | 'sensor' | 'power' | 'printed' | 'hardware' | 'wiring' | 'mechanical';
export interface BomItem {
  key: string;
  name: string;
  qty: number;
  spec: string;
  why: string;
  mass: number; // grams each
  cat: BomCat;
  print?: { material: string; infill: string; supports: string; orient: string; time: string };
}
export interface AsmStep { title: string; add: string[]; body: Block[]; tools?: string[]; fasteners?: string; check?: string }
export interface Wire { from: string; to: string; signal: string; color: string; note?: string }

export interface BuildPart { id: string; key: string; obj: THREE.Object3D; home: THREE.Vector3; ex: THREE.Vector3; step: number; inst?: string }

/** An assembly: a scene graph plus a registry of BOM-tagged parts with their exploded offsets and assembly step. */
export class Asm {
  root = new THREE.Group();
  parts: BuildPart[] = [];
  private n = 0;
  /** Register `obj` (already positioned in `parent`'s frame) as an instance of BOM item `key`. `ex` = exploded offset in the parent frame. */
  add<T extends THREE.Object3D>(parent: THREE.Object3D, key: string, obj: T, step: number, ex: [number, number, number] = [0, 0, 0], inst?: string): T {
    parent.add(obj);
    const id = `${key}#${this.n++}`;
    obj.userData.partId = id;
    obj.userData.bomKey = key;
    if (inst) obj.userData.inst = inst;
    this.parts.push({ id, key, obj, home: obj.position.clone(), ex: new THREE.Vector3(...ex), step, inst });
    return obj;
  }
  setExplode(t: number) { for (const p of this.parts) p.obj.position.copy(p.home).addScaledVector(p.ex, t); }
}

export interface RobotDef {
  id: string;
  name: string;
  tagline: string;
  difficulty: string;
  time: string;
  cost: string;
  specs: [string, string][];
  overview: Block[];
  bom: BomItem[];
  steps: AsmStep[];
  wiring: Wire[];
  power: Block[];
  firmware: { file: string; code: string; explain: Block[]; libs: string[] };
  testing: Block[];
  subsystems?: { id: string; title: string }[]; // simulator projects that rehearse parts of this robot
  physics?: boolean;
  build: () => Built;
}
export interface Built {
  asm: Asm;
  /** Advance an animation (walking legs, sweeping sensor). */
  animate?: (dt: number, on: boolean) => void;
  /** Called with the explode amount so articulated parts (legs, arm links) can straighten out. */
  setExplode?: (t: number) => void;
  /** Articulated robots: direct access to joints for simulations that drive the pose themselves. */
  rig?: { body: THREE.Object3D; joints: { coxa: THREE.Object3D; femur: THREE.Object3D; tibia: THREE.Object3D }[]; standY: number;
    /** Feet planted: move/rotate the body (t in mm, from the standing pose) and solve all six legs. `air[i]` = a lifted foot's target (m) in the same ground-fixed frame as `feet0`. Returns false if any foot is out of reach. */
    bodyPose?: (t: THREE.Vector3, e: THREE.Euler, air?: ([number, number, number] | null)[]) => boolean;
    /** The standing foot targets in the body's IK frame (m). */
    feet0?: [number, number, number][] };
  camera: [number, number, number];
  target: [number, number, number];
}

/** Orient an object so its local +X points along `x` and local +Y along `y` (both in the parent frame). */
export function orient(o: THREE.Object3D, x: [number, number, number], y: [number, number, number]) {
  const X = new THREE.Vector3(...x).normalize(), Y = new THREE.Vector3(...y).normalize();
  const Z = new THREE.Vector3().crossVectors(X, Y).normalize();
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  return o;
}
