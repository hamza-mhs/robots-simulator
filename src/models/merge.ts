// Merge part geometries but remember where each piece came from (one geometry group per input). Rendering
// is unchanged (a single material ignores groups); exporters use the groups to write each closed piece as
// its own manifold object (3MF requires that; see studio/printcheck.ts partShells).
import type * as THREE from 'three';
import { mergeGeometries as merge } from 'three/addons/utils/BufferGeometryUtils.js';

export function mergeGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = merge(geometries, true)!;
  g.userData.pieces = true; // its groups are separate closed pieces (not, as in ExtrudeGeometry, caps and sides)
  return g;
}
