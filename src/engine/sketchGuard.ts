// Defence-in-depth for learner sketches.
//
// Sketches are transpiled to JavaScript and run with `new Function` on the page. That page can also
// hold a signed-in session, so a pasted sketch must not be able to reach the browser: storage,
// network, the DOM or the Function constructor. This pass walks the transpiled program and
//   • rejects any free identifier that isn't a declared sketch name, a runtime API name or a small
//     set of harmless JavaScript built-ins (an allowlist, not a blocklist);
//   • rejects property names that lead to the Function constructor or prototype tampering
//     (`.constructor`, `.__proto__`, `.prototype`, …);
//   • wraps every computed key `a[k]` as `a[__k(k)]`, so `a['constr' + 'uctor']` is caught at run time;
//   • rejects dynamic `import()`, `with`, `new.target`/`import.meta`, getters/setters and classes.
//
// This is NOT a security sandbox: the plan is to move sketch execution into an isolated, sandboxed
// origin (Phase 2 in docs/BASELINE.md). Until then it closes the obvious escape routes.
import { parse } from 'acorn';

/** Built-ins a sketch may use (all side-effect free with respect to the page). */
const SAFE_GLOBALS = new Set([
  'Math', 'Number', 'String', 'Boolean', 'Array', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
  'Infinity', 'NaN', 'undefined', 'arguments',
]);
const BAD_PROPS = new Set([
  'constructor', '__proto__', 'prototype', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
  'caller', 'callee',
]);

export interface GuardResult { ok: boolean; js?: string; error?: string; line?: number }

type Node = { type: string; start: number; end: number; loc?: { start: { line: number } }; [k: string]: unknown };

/** Runtime half of the computed-key check (passed to the sketch as `__k`). */
export function safeKey(k: unknown): unknown {
  if (typeof k === 'number') return k;
  const s = String(k);
  if (BAD_PROPS.has(s)) throw new Error(`"${s}" is not available in the Arduino subset.`);
  return k;
}

export function guardSketch(js: string, apiNames: Iterable<string>): GuardResult {
  let ast: Node;
  try {
    ast = parse(js, { ecmaVersion: 2022, allowReturnOutsideFunction: true, sourceType: 'script', locations: true }) as unknown as Node;
  } catch (e) {
    const err = e as SyntaxError & { loc?: { line: number } };
    return { ok: false, error: err.message.replace(/\s*\(\d+:\d+\)$/, ''), line: err.loc?.line };
  }
  const api = new Set(apiNames);
  const declared = new Set<string>();
  const refs: { name: string; line?: number }[] = [];
  const keys: { start: number; end: number }[] = [];
  let fail: GuardResult | null = null;
  const reject = (n: Node, msg: string) => { if (!fail) fail = { ok: false, error: msg, line: n.loc?.start.line }; };

  const declarePattern = (p: Node | null | undefined) => {
    if (!p) return;
    if (p.type === 'Identifier') declared.add(p.name as string);
    else if (p.type === 'ArrayPattern') (p.elements as Node[]).forEach(declarePattern);
    else if (p.type === 'ObjectPattern') (p.properties as Node[]).forEach(q => declarePattern((q.value ?? q.argument) as Node));
    else if (p.type === 'AssignmentPattern') declarePattern(p.left as Node);
    else if (p.type === 'RestElement') declarePattern(p.argument as Node);
  };

  const visit = (n: unknown, parent?: Node, key?: string): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(c => visit(c, parent, key)); return; }
    const node = n as Node;
    if (typeof node.type !== 'string') return;
    switch (node.type) {
      case 'ImportExpression': case 'MetaProperty': case 'WithStatement': case 'ClassDeclaration': case 'ClassExpression':
        reject(node, 'That JavaScript feature is not part of the Arduino subset.'); return;
      case 'VariableDeclarator': declarePattern(node.id as Node); break;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression':
        if (node.id) declarePattern(node.id as Node);
        (node.params as Node[]).forEach(declarePattern);
        break;
      case 'CatchClause': declarePattern(node.param as Node); break;
      case 'Property':
        if (node.kind === 'get' || node.kind === 'set') reject(node, 'Getters and setters are not part of the Arduino subset.');
        if (!node.computed && (node.key as Node).type === 'Identifier' && BAD_PROPS.has((node.key as Node).name as string)) reject(node, `"${(node.key as Node).name}" is not available in the Arduino subset.`);
        if (node.computed) visit(node.key, node, 'key');
        visit(node.value, node, 'value');
        return;
      case 'MemberExpression': {
        const prop = node.property as Node;
        if (!node.computed) {
          const name = (prop.name ?? prop.value) as string;
          if (BAD_PROPS.has(name)) reject(prop, `"${name}" is not available in the Arduino subset.`);
          visit(node.object, node, 'object');
          return;
        }
        if (prop.type === 'Literal' && typeof prop.value === 'string' && BAD_PROPS.has(prop.value)) reject(prop, `"${prop.value}" is not available in the Arduino subset.`);
        if (!(prop.type === 'Literal' && typeof prop.value === 'number')) keys.push({ start: prop.start, end: prop.end });
        break;
      }
      case 'Identifier': {
        const isKey = parent && ((parent.type === 'Property' && key === 'key') || (parent.type === 'LabeledStatement') || (parent.type === 'BreakStatement') || (parent.type === 'ContinueStatement'));
        if (!isKey) refs.push({ name: node.name as string, line: node.loc?.start.line });
        return;
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'type' || k === 'start' || k === 'end' || k === 'loc') continue;
      visit(node[k], node, k);
    }
  };
  visit(ast);
  if (fail) return fail;
  for (const r of refs) {
    if (declared.has(r.name) || api.has(r.name) || SAFE_GLOBALS.has(r.name)) continue;
    return { ok: false, error: `"${r.name}" is not defined. Is it declared, or is it a library this simulator doesn't support?`, line: r.line };
  }
  // wrap computed keys: insert at points from the end backwards so nested keys keep valid offsets
  const ins = keys.flatMap(k => [{ at: k.start, s: '__k(' }, { at: k.end, s: ')' }]).sort((a, b) => b.at - a.at);
  let out = js;
  for (const i of ins) out = out.slice(0, i.at) + i.s + out.slice(i.at);
  return { ok: true, js: out };
}
