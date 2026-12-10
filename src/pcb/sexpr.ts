// KiCad files are S-expressions: (name arg arg (child …) …). A small, bounded reader and writer.
// Bounded because imports are untrusted: a hostile or broken file must fail fast, not hang the tab
// or eat memory (spec 09 security matrix: "import bombs").
export type SNode = string | SList;
export interface SList extends Array<SNode> { quoted?: boolean[] }

export const LIMITS = { maxBytes: 8 * 1024 * 1024, maxDepth: 64, maxNodes: 600_000, maxAtom: 4096 };

export class SexprError extends Error {}

export function parseSexpr(text: string): SList {
  if (text.length > LIMITS.maxBytes) throw new SexprError(`File is ${(text.length / 1e6).toFixed(1)} MB; the limit is ${LIMITS.maxBytes / 1e6} MB.`);
  let i = 0, nodes = 0;
  const n = text.length;
  const stack: SList[] = [];
  let root: SList | null = null;
  const push = (v: SNode, q: boolean) => {
    if (++nodes > LIMITS.maxNodes) throw new SexprError('Too many elements in this file.');
    const top = stack[stack.length - 1];
    if (!top) throw new SexprError(`Unexpected text at character ${i}.`);
    top.push(v); (top.quoted ??= [])[top.length - 1] = q;
  };
  while (i < n) {
    const c = text[i];
    if (c === '(') {
      if (stack.length >= LIMITS.maxDepth) throw new SexprError('Nested too deeply.');
      const l: SList = [];
      if (stack.length) push(l, false); else if (root) throw new SexprError('More than one top-level list.'); else { root = l; nodes++; }
      stack.push(l); i++;
    } else if (c === ')') {
      if (!stack.length) throw new SexprError(`Unbalanced ")" at character ${i}.`);
      stack.pop(); i++;
    } else if (c === '"') {
      let s = ''; i++;
      while (i < n && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < n) { const e = text[i + 1]; s += e === 'n' ? '\n' : e === 't' ? '\t' : e; i += 2; }
        else s += text[i++];
        if (s.length > LIMITS.maxAtom) throw new SexprError('A text value is too long.');
      }
      if (i >= n) throw new SexprError('Unterminated string.');
      i++; push(s, true);
    } else if (c === ' ' || c === '\n' || c === '\r' || c === '\t') i++;
    else {
      const st = i;
      while (i < n && !' \n\r\t()"'.includes(text[i])) i++;
      if (i - st > LIMITS.maxAtom) throw new SexprError('A value is too long.');
      push(text.slice(st, i), false);
    }
  }
  if (stack.length) throw new SexprError('The file ends before all lists are closed.');
  if (!root) throw new SexprError('No S-expression found.');
  return root;
}

// ---- reading helpers ---------------------------------------------------------------------------
export const head = (l: SNode): string | undefined => (Array.isArray(l) && typeof l[0] === 'string' ? l[0] : undefined);
export const kids = (l: SList, name?: string): SList[] => l.filter((x): x is SList => Array.isArray(x) && (name === undefined || x[0] === name));
export const kid = (l: SList, name: string): SList | undefined => kids(l, name)[0];
export const num = (v: SNode | undefined, d = NaN): number => (typeof v === 'string' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(v) ? Number(v) : d);
export const str = (v: SNode | undefined): string | undefined => (typeof v === 'string' ? v : undefined);
/** (at x y [rot]) → [x, y, rot] */
export const at = (l: SList | undefined): [number, number, number] => (l ? [num(l[1], 0), num(l[2], 0), num(l[3], 0)] : [0, 0, 0]);

// ---- writing -------------------------------------------------------------------------------------
/** A value written in quotes. */
export class Q { readonly s: string; constructor(s: string) { this.s = s; } }
export type WNode = string | number | Q | WNode[];
const fmtNum = (x: number) => { const r = Math.round(x * 1e6) / 1e6; return Object.is(r, -0) ? '0' : String(r); };
const quote = (s: string) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';

export function writeSexpr(n: WNode, indent = 0): string {
  if (typeof n === 'number') return fmtNum(n);
  if (typeof n === 'string') return n;
  if (n instanceof Q) return quote(n.s);
  const inner = n.map(x => writeSexpr(x, indent + 1));
  const flat = '(' + inner.join(' ') + ')';
  if (flat.length < 100 && !n.some(x => Array.isArray(x) && x.some(Array.isArray))) return flat;
  const pad = '  '.repeat(indent + 1);
  // keep leading atoms on the first line, put child lists on their own lines
  let first = 0;
  while (first < n.length && !Array.isArray(n[first])) first++;
  return '(' + inner.slice(0, first).join(' ') + inner.slice(first).map(s => '\n' + pad + s).join('') + '\n' + '  '.repeat(indent) + ')';
}
