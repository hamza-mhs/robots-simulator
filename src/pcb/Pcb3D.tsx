// 3D inspection of a board: FR-4, solder mask, exposed pads, holes, tracks under the mask, silkscreen
// and simple part bodies at their datasheet sizes. It shows shape and placement only; it is not an
// electrical simulation (spec 05).
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Board } from './board';
import { buildBoardScene } from './pcbScene';

export function Pcb3D({ board, label }: { board: Board; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e0e10);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x303038, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-20, 40, 25); scene.add(sun);
    const g = buildBoardScene(board);
    g.position.set(-board.w / 2, 0, -board.h / 2);
    scene.add(g);
    const cam = new THREE.PerspectiveCamera(35, 1, 0.5, 2000);
    const R = Math.max(board.w, board.h) * 1.6;
    cam.position.set(R * 0.35, R * 0.85, R * 0.75);
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.target.set(0, 0, 0); ctl.enableDamping = true; ctl.minDistance = 8; ctl.maxDistance = R * 4;
    let raf = 0;
    const size = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / Math.max(1, h); cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(size); ro.observe(el); size();
    const loop = () => { ctl.update(); renderer.render(scene, cam); raf = requestAnimationFrame(loop); };
    loop();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose();
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach(x => x.dispose()); });
      renderer.dispose(); el.removeChild(renderer.domElement);
    };
  }, [board]);
  return <div className="pcb-3d" ref={host} role="img" aria-label={label}><span className="pcb-3d-note">3D shape and placement only, not an electrical simulation. Drag to turn.</span></div>;
}
export default Pcb3D;
