// Minimal DOM canvas for building 3D models in Node: label textures draw into a context that ignores
// every call. Tests that use it check geometry, IDs and anchors, never pixels.
const ctx: unknown = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }) : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern' ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
const canvas = () => ({ width: 64, height: 64, style: {}, getContext: () => ctx, toDataURL: () => 'data:,', addEventListener() {}, removeEventListener() {} });
const g = globalThis as Record<string, unknown>;
if (!g.document) g.document = { createElement: (t: string) => (t === 'canvas' ? canvas() : { style: {}, setAttribute() {}, appendChild() {} }), createElementNS: () => canvas() };
if (!g.window) g.window = globalThis;
