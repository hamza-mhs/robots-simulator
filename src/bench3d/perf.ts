// Keeps every 3D view smooth on slow laptops and phones, and idle when nobody can see it.
//  · Adaptive resolution: if frames take longer than ~33 ms for a second and a half, render fewer pixels
//    (down to 0.6× the device ratio); when there's headroom again for a few seconds, step back up.
//  · Off-screen and hidden tabs: skip rendering entirely while the canvas is scrolled out of view or the tab is
//    in the background (the simulation keeps its own clock, so nothing jumps when you come back).
//  · Reduced motion: views ask `calm()` before auto-spinning or easing the camera.
import type * as THREE from 'three';

export const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface Governor { visible: () => boolean; frame: (dtSeconds: number) => void; dispose: () => void; ratio: () => number }
export function governor(r: THREE.WebGLRenderer, el: HTMLElement, onResize?: () => void): Governor {
  const max = r.getPixelRatio(), min = Math.max(0.6, max * 0.5);
  let ratio = max, slow = 0, fast = 0, onScreen = true;
  const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(es => { onScreen = es.some(e => e.isIntersecting); }, { rootMargin: '100px' }) : null;
  io?.observe(el);
  const set = (v: number) => { ratio = v; r.setPixelRatio(v); onResize?.(); };
  return {
    visible: () => onScreen && (typeof document === 'undefined' || document.visibilityState !== 'hidden'),
    ratio: () => ratio,
    frame: dt => {
      if (dt <= 0 || dt > 3 || document.visibilityState === 'hidden') return; // tab switches say nothing about speed
      if (dt > 0.033) { slow += dt; fast = 0; } else if (dt < 0.02) { fast += dt; slow = Math.max(0, slow - dt); } else { slow = Math.max(0, slow - dt * 0.5); }
      if (slow > 1.5 && ratio > min) { set(Math.max(min, ratio * 0.8)); slow = 0; }
      if (fast > 4 && ratio < max) { set(Math.min(max, ratio * 1.15)); fast = 0; }
    },
    dispose: () => io?.disconnect(),
  };
}
