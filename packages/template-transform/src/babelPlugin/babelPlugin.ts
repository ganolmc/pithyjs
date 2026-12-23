/** @codex
{
  "id": "pithy.babel.html-context-plugin",
  "title": "Babel HTML Context Injection Plugin",
  "category": "plugin",
  "description": "Babel plugin that injects compilation context into html`…` tagged template literals and AOT-compiles both the tagged form and literal html(template, context) calls, with scope ID generation.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "babelPluginAot.test.ts" },
    "integration": { "required": true, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import * as t from '@babel/types';
import {
  traverse,
  type NodePath,
  type PluginObj,
  type PluginPass,
} from '@babel/core';
import { parseFragment } from 'parse5';
import {
  extractUsedIdentifiers,
  type ComponentAttrReport,
  type ComponentScopesMap,
} from './extractUsedIdentifiers';
import {
  parseTemplate,
  warnOnLowercaseComponentTags,
  type PithyNode,
  warnsOnComponentProp,
} from '@pithyjs/compiler';
import { createHash } from 'crypto';
import { parse as babelParse } from '@babel/parser';
import { generateDomFactory } from '../aotCodegen';

type Binding = NonNullable<ReturnType<NodePath['scope']['getBinding']>>;
type Scope = NodePath['scope'];

const importsHtml = (
  spec: t.ImportDeclaration['specifiers'][number]
): spec is t.ImportSpecifier =>
  t.isImportSpecifier(spec) &&
  spec.importKind !== 'type' &&
  (t.isIdentifier(spec.imported, { name: 'html' }) ||
    t.isStringLiteral(spec.imported, { value: 'html' }));

const NAMESPACE_HTML =
  '`html` read off the core module cannot be compiled ahead of time — ' +
  "use `import { html } from '@pithyjs/core'`.";

function unwrapTs(node: t.Node | null | undefined): t.Node | null {
  let current = node ?? null;
  while (
    t.isTSAsExpression(current) ||
    t.isTSSatisfiesExpression(current) ||
    t.isTSTypeAssertion(current) ||
    t.isTSNonNullExpression(current) ||
    t.isParenthesizedExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

// Loads of core that can fail and recover, per program. Compiling a template
// bound through one would load core's runtime eagerly, so the plugin never
// compiles it, and reports it under AOT.
const guardedLoads = new WeakMap<t.Node, WeakSet<t.Node>>();

const isGuardedLoad = (path: NodePath, node: t.Node): boolean =>
  !!guardedLoads.get(path.scope.getProgramParent().block)?.has(node);

// How far the resolver sees: 0 plain core only; LOADED also guarded loads,
// which a template only reaches once core has loaded; MAYBE also values a
// recovery may have replaced with another renderer.
const LOADED = 1;
const MAYBE = 2;
let seeing = 0;

function seeingThrough<T>(level: number, run: () => T): T {
  const outer = seeing;
  seeing = level;
  try {
    return run();
  } finally {
    seeing = outer;
  }
}

// `'@pithyjs/core'` or `` `@pithyjs/core` ``.
function isCoreSpecifier(node: t.Node | null | undefined): boolean {
  return (
    t.isStringLiteral(node, { value: '@pithyjs/core' }) ||
    (t.isTemplateLiteral(node) &&
      node.expressions.length === 0 &&
      node.quasis[0].value.cooked === '@pithyjs/core')
  );
}

// `import()` (either AST shape) or an unshadowed `require()` of core.
function isCoreLoad(path: NodePath, node: t.Node): boolean {
  if (t.isImportExpression(node)) return isCoreSpecifier(node.source);
  return (
    t.isCallExpression(node) &&
    isCoreSpecifier(node.arguments[0]) &&
    (t.isImport(node.callee) ||
      (t.isIdentifier(node.callee, { name: 'require' }) &&
        !path.scope.getBinding('require')))
  );
}

// No rejection handler: `null`, `void x` or an unshadowed `undefined`.
function isNoHandler(arg: t.Node, scope: Scope): boolean {
  const node = unwrapTs(arg);
  return (
    t.isNullLiteral(node) ||
    t.isUnaryExpression(node, { operator: 'void' }) ||
    (t.isIdentifier(node, { name: 'undefined' }) &&
      !scope.getBinding('undefined'))
  );
}

const isCall = (
  node: t.Node | null | undefined
): node is t.CallExpression | t.OptionalCallExpression =>
  t.isCallExpression(node) || t.isOptionalCallExpression(node);

// `p.then`, `p?.then` or `p['then']`.
function methodName(callee: t.Node | null | undefined): string | null {
  const member = unwrapTs(callee);
  if (!t.isMemberExpression(member) && !t.isOptionalMemberExpression(member))
    return null;
  const { property, computed } = member;
  if (!computed) return t.isIdentifier(property) ? property.name : null;
  const name = literalKey(property);
  return typeof name === 'string' ? name : null;
}

// A key that can never equal a string name.
const SYMBOL = Symbol('symbol key');

// A literal key's name: a string, a number, or a plain template literal.
function literalKey(node: t.Node): string | null {
  if (t.isStringLiteral(node)) return node.value;
  if (t.isNumericLiteral(node)) return String(node.value);
  if (t.isTemplateLiteral(node) && node.expressions.length === 0)
    return node.quasis[0].value.cooked ?? null;
  return null;
}

const WELL_KNOWN_SYMBOLS = new Set([
  'asyncDispose',
  'asyncIterator',
  'dispose',
  'hasInstance',
  'isConcatSpreadable',
  'iterator',
  'match',
  'matchAll',
  'replace',
  'search',
  'species',
  'split',
  'toPrimitive',
  'toStringTag',
  'unscopables',
]);

// A key through const aliases of an identifier or member, with the scope
// it is read in.
function unalias(
  node: t.Node,
  scope: Scope
): { key: t.Node | null; scope: Scope } {
  let key = unwrapTs(node);
  for (let i = 0; t.isIdentifier(key) && i < 64; i++) {
    const decl = scope.getBinding(key.name);
    const path = decl?.constant ? decl.path : null;
    if (!path?.isVariableDeclarator() || !t.isIdentifier(path.node.id)) break;
    const init = unwrapTs(path.node.init);
    if (!t.isIdentifier(init) && !t.isMemberExpression(init)) break;
    key = init;
    scope = path.scope;
  }
  return { key, scope };
}

// A well-known `Symbol.x`, or a const holding `Symbol()` or `Symbol.for()`,
// through const aliases, with `Symbol` unshadowed.
function isSymbolKey(node: t.Node, at: Scope): boolean {
  const { key, scope } = unalias(node, at);
  const global = (n: t.Node) =>
    t.isIdentifier(n, { name: 'Symbol' }) && !scope.getBinding('Symbol');
  if (!key) return false;
  if (t.isMemberExpression(key) && !key.computed)
    return global(key.object) && WELL_KNOWN_SYMBOLS.has(methodName(key) ?? '');
  if (!t.isIdentifier(key)) return false;
  const binding = scope.getBinding(key.name);
  const decl = binding?.constant ? binding.path : null;
  if (!decl?.isVariableDeclarator() || !t.isIdentifier(decl.node.id))
    return false;
  const init = unwrapTs(decl.node.init);
  if (!t.isCallExpression(init)) return false;
  const callee = unwrapTs(init.callee) as t.Node;
  return (
    global(callee) ||
    (t.isMemberExpression(callee) &&
      methodName(callee) === 'for' &&
      global(callee.object))
  );
}

// A property's static key.
function memberKey(node: t.Node, scope: Scope): string | typeof SYMBOL | null {
  if (
    !t.isObjectMember(node) &&
    !t.isClassMethod(node) &&
    !t.isClassProperty(node) &&
    !t.isClassAccessorProperty(node)
  )
    return null;
  if (!node.computed && t.isIdentifier(node.key)) return node.key.name;
  const name = literalKey(node.key);
  if (name !== null) return name;
  return node.computed && isSymbolKey(node.key, scope) ? SYMBOL : null;
}

function promiseMethod(path: NodePath): string | null {
  return isCall(path.node) ? methodName(path.node.callee) : null;
}

// The promise a method is called on.
function receiver(call: NodePath): NodePath {
  let callee = call.get('callee') as NodePath;
  while (unwrapTs(callee.node) !== callee.node)
    callee = callee.get('expression') as NodePath;
  return callee.get('object') as NodePath;
}

// `m => m`.
function isIdentity(node: t.Node): boolean {
  const fn = unwrapTs(node);
  if (!t.isArrowFunctionExpression(fn) && !t.isFunctionExpression(fn))
    return false;
  const [param] = fn.params;
  if (fn.params.length !== 1 || !t.isIdentifier(param)) return false;
  const [only] = t.isBlockStatement(fn.body) ? fn.body.body : [];
  const value = t.isBlockStatement(fn.body)
    ? fn.body.body.length === 1 && t.isReturnStatement(only)
      ? only.argument
      : null
    : fn.body;
  return t.isIdentifier(unwrapTs(value), { name: param.name });
}

// A promise method call whose value the resolver reads as its receiver's:
// `.finally()`, or a `.catch()` or identity `.then()` with no rejection
// handler; at MAYBE a handler's value may replace it.
function passesValue(node: t.Node, scope: Scope): boolean {
  if (!isCall(node)) return false;
  const method = methodName(node.callee);
  if (method === 'finally') return true;
  const none = (arg?: t.Node) => !arg || isNoHandler(arg, scope);
  const [first, second] = node.arguments;
  let handler: t.Node | undefined;
  if (method === 'catch') handler = first;
  else if (method === 'then' && (none(first) || isIdentity(first)))
    handler = second;
  else return false;
  return seeing >= MAYBE || none(handler);
}

function inTryWithCatch(path: NodePath): boolean {
  const scope = path.findParent(
    q =>
      q.isFunction() ||
      (q.key === 'block' &&
        q.parentPath?.isTryStatement() === true &&
        !!q.parentPath.node.handler)
  );
  return !!scope && !scope.isFunction();
}

// A synchronous `require()` inside a `try`, or a promise whose rejection is
// handled.
function isRecoveredLoad(load: NodePath): boolean {
  return load.isCallExpression() && !t.isImport(load.node.callee)
    ? inTryWithCatch(load)
    : isRecoveredPromise(load, new Set());
}

// The method call `p` is the receiver of, wrappers aside.
function methodCallOn(p: NodePath): NodePath | null {
  const member = p.parentPath;
  if (
    p.key !== 'object' ||
    !(member?.isMemberExpression() || member?.isOptionalMemberExpression())
  )
    return null;
  let callee: NodePath = member;
  while (callee.parentPath && unwrapTs(callee.parentPath.node) === member.node)
    callee = callee.parentPath;
  const call = callee.parentPath;
  return call && callee.key === 'callee' && isCall(call.node) ? call : null;
}

// `Promise.all` and kin, with `Promise` unshadowed.
function aggregateName(call: NodePath): string | null {
  if (!isCall(call.node)) return null;
  const callee = unwrapTs(call.node.callee);
  const name = methodName(callee);
  return t.isMemberExpression(callee) &&
    t.isIdentifier(callee.object, { name: 'Promise' }) &&
    !call.scope.getBinding('Promise') &&
    ['all', 'race', 'any', 'allSettled'].includes(name ?? '')
    ? name
    : null;
}

// Climbs from `p` through TypeScript and parenthesized wrappers.
function outermost(p: NodePath): NodePath {
  while (p.parentPath && unwrapTs(p.parentPath.node) === unwrapTs(p.node))
    p = p.parentPath;
  return p;
}

const isPromiseMethod = (name: string | null) =>
  name === 'then' || name === 'catch' || name === 'finally';

// Steps a path down through TypeScript and parenthesized wrappers.
function innermost(p: NodePath): NodePath {
  while (unwrapTs(p.node) !== p.node) p = p.get('expression') as NodePath;
  return p;
}

// The object literal or class a holder binding holds, through consts and
// `Object.freeze()`, which returns its argument.
function holderDecl(
  binding: Binding,
  seen = new Set<Binding>()
): NodePath | null {
  if (seen.has(binding)) return null;
  seen.add(binding);
  const decl = binding.path;
  if (decl.isClass()) return decl;
  if (
    !decl.isVariableDeclarator() ||
    !decl.node.init ||
    !t.isIdentifier(decl.node.id)
  )
    return null;
  const init = unfreeze(innermost(decl.get('init') as NodePath));
  if (!init.isIdentifier()) return init;
  const next = init.scope.getBinding(init.node.name);
  return next?.constant ? holderDecl(next, seen) : null;
}

function unfreeze(p: NodePath): NodePath {
  while (p.isCallExpression() && p.node.arguments.length === 1) {
    const arg = innermost(p.get('arguments')[0] as NodePath);
    if (!isObjectStatic(outermost(arg), FREEZE)) break;
    p = arg;
  }
  return p;
}

// The function a local object or class method call runs, if its holder
// does not escape.
function localMethod(callee: NodePath): NodePath | null {
  if (!callee.isMemberExpression()) return null;
  const name = methodName(callee.node);
  let holder = innermost(callee.get('object'));
  let own = true;
  if (holder.isNewExpression()) {
    holder = innermost(holder.get('callee') as NodePath);
    own = false;
  }
  if (name === null || !holder.isIdentifier()) return null;
  const binding = holder.scope.getBinding(holder.node.name);
  if (!binding?.constant) return null;
  let decl = holderDecl(binding);
  if (own && decl?.isNewExpression()) {
    const cls = innermost(decl.get('callee') as NodePath);
    const clsBinding = cls.isIdentifier()
      ? cls.scope.getBinding(cls.node.name)
      : undefined;
    decl = clsBinding?.constant ? holderDecl(clsBinding) : null;
    own = false;
  }
  let found: NodePath | null = null;
  if (own && decl?.isObjectExpression()) {
    for (const prop of decl.get('properties')) {
      if (prop.isSpreadElement()) found = null;
      else if (memberKey(prop.node, prop.scope) === name)
        found = prop.isObjectProperty()
          ? innermost(prop.get('value') as NodePath)
          : prop;
    }
  } else if (decl?.isClass()) {
    // An instance field shadows a prototype method of the same name.
    let field = false;
    for (const member of decl.get('body').get('body')) {
      if (
        !member.isClassMethod() &&
        !member.isClassProperty() &&
        !member.isClassAccessorProperty()
      )
        continue;
      if (!!member.node.static !== own) continue;
      if (memberKey(member.node, member.scope) !== name) continue;
      if (member.isClassProperty()) {
        field = true;
        found = member.node.value
          ? innermost(member.get('value') as NodePath)
          : null;
      } else if (!field) found = member;
    }
    if (!found && !field) return inheritedMethod(decl, name, own);
  }
  return found?.isFunction() && Array.isArray(methodReads(found))
    ? found
    : null;
}

// A native promise: a load, `new Promise`, a `Promise` static, a promise
// method on one, a local async function or method's call, or a const
// holding one.
function isNativePromise(start: NodePath, seen: Set<object>): boolean {
  const path = innermost(start);
  const node = path.node;
  const global = (n: t.Node): boolean => {
    const ref = unwrapTs(n);
    return t.isMemberExpression(ref) && methodName(ref) === 'Promise'
      ? t.isIdentifier(ref.object, { name: 'globalThis' }) &&
          !path.scope.getBinding('globalThis')
      : t.isIdentifier(ref, { name: 'Promise' }) &&
          !path.scope.getBinding('Promise');
  };
  if (t.isNewExpression(node)) return global(node.callee);
  if (t.isImportExpression(node)) return true;
  if (isCall(node)) {
    const callee = unwrapTs(node.callee as t.Node);
    if (t.isImport(callee)) return true;
    if (t.isMemberExpression(callee) && global(callee.object)) return true;
    if (isPromiseMethod(methodName(callee)))
      return isNativePromise(receiver(path), seen);
    if (t.isFunction(callee)) return callee.async === true;
    const method = localMethod(innermost(path.get('callee') as NodePath));
    if (method) return (method.node as t.Function).async === true;
    if (!t.isIdentifier(callee)) return false;
    const binding = path.scope.getBinding(callee.name);
    if (!binding?.constant) return false;
    const decl = binding.path;
    const fn = decl.isVariableDeclarator()
      ? unwrapTs(decl.node.init)
      : decl.node;
    return t.isFunction(fn) && fn.async === true;
  }
  if (!t.isIdentifier(node)) return false;
  const binding = path.scope.getBinding(node.name);
  if (!binding?.constant || seen.has(binding)) return false;
  seen.add(binding);
  const decl = binding.path;
  return (
    decl.isVariableDeclarator() &&
    !!decl.node.init &&
    isNativePromise(decl.get('init') as NodePath, seen)
  );
}

const isExported = (p: NodePath) =>
  p.isExportNamedDeclaration() ||
  !!p.parentPath?.isExportSpecifier() ||
  !!p.parentPath?.isExportDefaultDeclaration();

// Where a function's promise goes when passed or called: a promise method's
// result, a call's result, or an unknown function that may handle it.
function isRecoveredUse(use: NodePath, seen: Set<object>): boolean {
  const p = outermost(use);
  const call = p.parentPath;
  // Stored on an object, it runs where that property is read.
  if (
    (call?.isObjectProperty() ||
      call?.isClassProperty() ||
      call?.isClassAccessorProperty()) &&
    p.key === 'value'
  ) {
    const reads = methodReads(p);
    if (!reads) return true;
    if (seen.has(call.node)) return false;
    seen.add(call.node);
    return reads.some(read => isRecoveredUse(read, seen));
  }
  // `f.call()` and `f.apply()` invoke it; other named reads are metadata.
  if (p.key === 'object' && call && t.isMemberExpression(call.node)) {
    const name = methodName(call.node);
    if (name === null || name === 'bind') return true;
    const invoke = methodCallOn(p);
    return (
      (name === 'call' || name === 'apply') &&
      !!invoke &&
      isRecoveredPromise(invoke, seen)
    );
  }
  if (call && isCall(call.node)) {
    if (p.key === 'callee') return isRecoveredPromise(call, seen);
    // Only a native promise passes a callback's rejection to its result.
    if (
      isPromiseMethod(promiseMethod(call)) &&
      isNativePromise(receiver(call), new Set())
    )
      return isRecoveredPromise(call, seen);
    if (p.listKey === 'arguments') return true;
  }
  return !isExported(p);
}

// `Object` statics that neither change a holder's members nor call them.
const SHAPE_READS = new Set([
  'getOwnPropertyNames',
  'getOwnPropertySymbols',
  'isExtensible',
  'isFrozen',
  'isSealed',
  'keys',
]);

// The holder as the only argument of an unshadowed `Object` static named in
// `names`.
function isObjectStatic(p: NodePath, names: Set<string>): boolean {
  const call = p.parentPath;
  if (!call?.isCallExpression() || p.listKey !== 'arguments') return false;
  if (call.node.arguments.length !== 1) return false;
  const callee = unwrapTs(call.node.callee);
  if (
    !t.isMemberExpression(callee) ||
    !t.isIdentifier(callee.object, { name: 'Object' }) ||
    call.scope.getBinding('Object')
  )
    return false;
  return names.has(methodName(callee) ?? '');
}

// Also safe on a holder whose members are all primitive data.
const ENUMERATIONS = new Set([...SHAPE_READS, 'entries', 'values']);

const isPrimitiveData = (m: NodePath): boolean => {
  if (!m.isObjectProperty()) return false;
  let v = unwrapTs(m.node.value);
  if (
    t.isUnaryExpression(v) &&
    (v.operator === '-' || v.operator === '+' || v.operator === 'void')
  )
    v = unwrapTs(v.argument);
  if (t.isIdentifier(v))
    return (
      ['undefined', 'NaN', 'Infinity'].includes(v.name) &&
      !m.scope.getBinding(v.name)
    );
  return (
    t.isStringLiteral(v) ||
    t.isNumericLiteral(v) ||
    t.isBooleanLiteral(v) ||
    t.isNullLiteral(v) ||
    t.isBigIntLiteral(v) ||
    (t.isTemplateLiteral(v) && v.expressions.length === 0)
  );
};

const FREEZE = new Set(['freeze']);

// Follows a holder to its named property accesses and pushes them onto
// `out`; false where the holder escapes or a property is named by a value.
// `own` is false for a class whose instances are the holder; `spreads`
// allows the holder to be spread into another object.
function holderAccesses(
  value: NodePath,
  own: boolean,
  out: NodePath[],
  seen: Set<Binding>,
  spreads = false,
  reads = SHAPE_READS
): boolean {
  let binding: Binding | undefined;
  if (value.isClassDeclaration()) {
    if (value.node.id)
      binding = value.parentPath?.scope.getBinding(value.node.id.name);
  } else {
    // A class expression's own name is a binding inside it.
    const inner =
      value.isClassExpression() && value.node.id
        ? value.scope.getOwnBinding(value.node.id.name)
        : undefined;
    if (inner && !seen.has(inner)) {
      seen.add(inner);
      const ok = inner.referencePaths.every(
        ref =>
          !!ref.findParent(q => q.isTSType()) ||
          holderAccesses(ref, own, out, seen, spreads, reads)
      );
      if (!ok) return false;
    }
    const p = outermost(value);
    const parent = p.parentPath;
    // Unknown callers, as for an exported function.
    if (isExported(p)) return true;
    if (
      isObjectStatic(p, reads) ||
      parent?.isExpressionStatement() ||
      (spreads && parent?.isSpreadElement())
    )
      return true;
    // `Object.freeze()` returns the holder itself.
    if (isObjectStatic(p, FREEZE))
      return holderAccesses(parent!, own, out, seen, spreads, reads);
    if (
      p.key === 'object' &&
      (parent?.isMemberExpression() || parent?.isOptionalMemberExpression())
    ) {
      const name = methodName(parent.node);
      if (name === null) return false;
      if (own) out.push(parent);
      return own || (name !== 'prototype' && name !== '__proto__');
    }
    if (!own && parent?.isNewExpression() && p.key === 'callee')
      return holderAccesses(parent, true, out, seen, spreads, reads);
    // `walkHolder` checks for a `Symbol.hasInstance`. Without `own`, the
    // class itself is on the right, so the operand marks it.
    if (
      p.key === 'right' &&
      parent?.isBinaryExpression({ operator: 'instanceof' })
    ) {
      out.push(own ? parent : p);
      return true;
    }
    if (
      parent?.isVariableDeclarator() &&
      p.key === 'init' &&
      t.isIdentifier(parent.node.id)
    )
      binding = parent.scope.getBinding(parent.node.id.name);
  }
  if (!binding?.constant) return false;
  if (seen.has(binding)) return true;
  seen.add(binding);
  return binding.referencePaths.every(
    ref =>
      !!ref.findParent(q => q.isTSType()) ||
      holderAccesses(ref, own, out, seen, spreads, reads)
  );
}

// The element or function whose `this` a `this` or `super` uses; a
// computed key or decorator runs in the scope around its element.
function thisScope(self: NodePath): NodePath | null {
  for (let child = self, q = self.parentPath; q; child = q, q = q.parentPath)
    if (
      ((q.isFunction() && !q.isArrowFunctionExpression()) ||
        q.isClassProperty() ||
        q.isClassPrivateProperty() ||
        q.isClassAccessorProperty() ||
        q.isStaticBlock()) &&
      child.key !== 'key' &&
      child.listKey !== 'decorators'
    )
      return q;
  return null;
}

// Pushes the named `this.x` accesses under `root` whose `this` is the
// holder (`owns` true) onto `out`; false where such a `this` is used any
// other way. `owns` returns undefined for a scope that is not the holder's.
// With `unresolvedSuper`, a `super.x` in the holder's own code runs code
// outside the walk on it, so it fails too.
function thisAccesses(
  root: NodePath,
  out: NodePath[],
  unresolvedSuper: boolean,
  owns: (scope: NodePath) => boolean | undefined,
  supers?: NodePath[]
): boolean {
  let ok = true;
  const ownerOf = (self: NodePath) => {
    const scope = thisScope(self);
    return scope ? owns(scope) : undefined;
  };
  root.traverse({
    Super(self) {
      if (self.parentPath.isCallExpression() || !ownerOf(self)) return;
      if (unresolvedSuper) {
        ok = false;
        self.stop();
      } else supers?.push(self.parentPath);
    },
    ThisExpression(self) {
      const match = ownerOf(self);
      if (match === undefined) return;
      const parent = self.parentPath;
      const named =
        self.key === 'object' &&
        (parent.isMemberExpression() || parent.isOptionalMemberExpression()) &&
        methodName(parent.node) !== null;
      // `this.prototype` in static code that runs reaches the instances.
      if (
        !named ||
        (!match &&
          PROTOTYPES.has(methodName(parent.node) ?? '') &&
          staticRuns(thisScope(self)))
      ) {
        ok = false;
        self.stop();
      } else if (match) out.push(parent);
    },
  });
  return ok;
}

// Static initialization, or a static method the module may call: its name
// or a computed name is read off a receiver that may be the class, or some
// receiver's `constructor` may be the class. Other routes to the class
// escape its holder walk.
function staticRuns(scope: NodePath | null): boolean {
  const member = scopeMember(scope);
  if (!scope || !member) return true;
  if (member.isStaticBlock()) return true;
  if (!(member.node as { static?: boolean }).static) return false;
  if (member === scope && !member.isMethod()) return true;
  const key = memberKey(member.node, member.scope);
  const cls = member.parentPath?.parentPath;
  if (typeof key !== 'string' || !cls?.isClass()) return true;
  let used = false;
  const found = (p: NodePath) => {
    used = true;
    p.stop();
  };
  member.scope.getProgramParent().path.traverse({
    // Its own body runs only once it is called.
    enter(p) {
      if (p.node === member.node) p.skip();
    },
    'MemberExpression|OptionalMemberExpression'(p) {
      const node = p.node as t.MemberExpression;
      if (t.isPrivateName(node.property)) return;
      const name = methodName(node);
      // An instance's `constructor` is its class.
      if (name === 'constructor') {
        if (!notInstance(p.get('object') as NodePath, cls)) found(p);
        return;
      }
      if (
        (name === null || name === key) &&
        !notClass(p.get('object') as NodePath, cls)
      )
        found(p);
    },
  });
  return used;
}

// A receiver that cannot be the class or a subclass of it: an instance's
// `this`, a const object literal or instance, or another class.
function notClass(object: NodePath, cls: NodePath<t.Class>): boolean {
  const o = innermost(object);
  if (o.isThisExpression() || o.isSuper()) {
    const member = scopeMember(thisScope(o));
    const owner = member?.parentPath?.parentPath;
    if (!member || !owner?.isClass()) return false;
    if (
      !member.isStaticBlock() &&
      !(member.node as { static?: boolean }).static
    )
      return o.isThisExpression();
    return !extendsClass(owner, cls);
  }
  const value = constValue(o);
  if (!value) return false;
  if (value.isObjectExpression()) return true;
  if (value.isNewExpression()) return true;
  return value.isClass() && !extendsClass(value, cls);
}

// A receiver whose `constructor` cannot be the class or a subclass of it:
// an object literal, a class, static `this`, or an instance of a class
// unrelated to it.
function notInstance(object: NodePath, cls: NodePath<t.Class>): boolean {
  const related = (c: NodePath<t.Class>) =>
    extendsClass(c, cls) || extendsClass(cls, c);
  const o = innermost(object);
  if (o.isThisExpression()) {
    const member = scopeMember(thisScope(o));
    const owner = member?.parentPath?.parentPath;
    if (!member || !owner?.isClass()) return false;
    if (member.isStaticBlock() || (member.node as { static?: boolean }).static)
      return true;
    return !related(owner);
  }
  const value = constValue(o);
  if (!value) return false;
  if (value.isObjectExpression() || value.isClass()) return true;
  const of = value.isNewExpression()
    ? constValue(innermost(value.get('callee') as NodePath))
    : null;
  return !!of?.isClass() && !extendsClass(of, cls);
}

// The class member a `this` scope belongs to: a field for its function.
function scopeMember(scope: NodePath | null): NodePath | null {
  return scope &&
    (scope.parentPath?.isClassProperty() ||
      scope.parentPath?.isClassAccessorProperty()) &&
    scope.key === 'value'
    ? scope.parentPath
    : scope;
}

// An expression, or what a const holding it was initialized with.
function constValue(o: NodePath): NodePath | null {
  if (!o.isIdentifier()) return o;
  const binding = o.scope.getBinding(o.node.name);
  const decl = binding?.constant ? holderDecl(binding) : null;
  return decl ? innermost(decl) : null;
}

// Whether `c` is `cls` or may extend it.
function extendsClass(c: NodePath<t.Class>, cls: NodePath<t.Class>): boolean {
  for (let k: NodePath<t.Class> | null = c, n = 0; k && n < 64; n++) {
    if (k.node === cls.node) return true;
    const sup = k.get('superClass') as NodePath;
    if (!sup.node) return false;
    const id = unfreeze(innermost(sup));
    if (id.isClass()) {
      k = id;
      continue;
    }
    const binding = id.isIdentifier()
      ? id.scope.getBinding(id.node.name)
      : undefined;
    const decl = binding?.constant ? holderDecl(binding) : null;
    if (!decl?.isClass()) return true;
    k = decl;
  }
  return true;
}

// Static code of a class that may run and use `this` other than to read a
// named member, `this.prototype` included, so it may reach the instances.
// Names through which static code reaches what instances inherit.
const PROTOTYPES = new Set(['prototype', '__proto__']);

function staticReachesPrototype(cls: NodePath<t.Class>): boolean {
  let found = false;
  cls.get('body').traverse({
    ThisExpression(self) {
      const parent = self.parentPath;
      const name =
        self.key === 'object' &&
        (parent.isMemberExpression() || parent.isOptionalMemberExpression())
          ? methodName(parent.node)
          : null;
      if (name !== null && !PROTOTYPES.has(name)) return;
      if (staticRuns(thisScope(self))) {
        found = true;
        self.stop();
      }
    },
  });
  return found;
}

function isWrite(member: NodePath): boolean {
  const p = outermost(member);
  const parent = p.parentPath;
  return (
    (parent?.isAssignmentExpression() && p.key === 'left') ||
    !!parent?.isUpdateExpression() ||
    !!parent?.isUnaryExpression({ operator: 'delete' }) ||
    !!parent?.isArrayPattern() ||
    !!parent?.isRestElement() ||
    (parent?.isAssignmentPattern() && p.key === 'left') ||
    (parent?.isObjectProperty() && !!parent.parentPath?.isObjectPattern()) ||
    (parent?.isForXStatement() && p.key === 'left') ||
    false
  );
}

// A call with the member as callee, which passes the holder as `this`.
function isInvoked(member: NodePath): boolean {
  const p = outermost(member);
  const parent = p.parentPath;
  return (
    (isCall(parent?.node) && p.key === 'callee') ||
    (!!parent?.isTaggedTemplateExpression() && p.key === 'tag')
  );
}

// The holder's members by name, last definition winning, through spreads of
// local object literals; null where a key or spread cannot be resolved.
function holderMembers(
  body: NodePath,
  isStatic: boolean,
  spreadPath: Set<Binding> = new Set(),
  cache: SpreadCache = new Map()
): { members: Map<string, NodePath>; inherits: boolean } | null {
  const members = new Map<string, NodePath>();
  let inherits = body.parentPath?.isClass()
    ? !!body.parentPath.node.superClass
    : false;
  const add = (list: NodePath[], path: Set<Binding>, top: boolean): boolean => {
    for (const m of list) {
      if (m.isSpreadElement()) {
        const source = spreadSource(m, path, cache);
        if (!source) return false;
        for (const [name, member] of source) members.set(name, member);
        continue;
      }
      if (
        !t.isObjectMember(m.node) &&
        !t.isClassMethod(m.node) &&
        !t.isClassProperty(m.node) &&
        !t.isClassAccessorProperty(m.node)
      )
        continue;
      if (
        'static' in m.node &&
        !!(m.node as { static?: boolean }).static !== isStatic
      )
        continue;
      // `declare` and abstract fields are erased.
      if (m.isClassProperty() && (m.node.declare || m.node.abstract)) continue;
      const name = memberKey(m.node, m.scope);
      if (name === null) return false;
      if (name === SYMBOL) continue;
      // `__proto__: x` in a literal sets its prototype.
      if (
        top &&
        name === '__proto__' &&
        m.isObjectProperty() &&
        !m.node.computed &&
        !m.node.shorthand
      ) {
        inherits ||= !t.isNullLiteral(unwrapTs(m.node.value));
        continue;
      }
      members.set(name, m);
    }
    return true;
  };
  if (
    !add(
      body.get(body.isClassBody() ? 'body' : 'properties') as NodePath[],
      spreadPath,
      true
    )
  )
    return null;
  // Constructor parameter properties hold whatever the caller passes.
  if (body.isClassBody() && !isStatic)
    for (const m of body.get('body'))
      if (m.isClassMethod({ kind: 'constructor' }))
        for (const param of m.get('params'))
          if (param.isTSParameterProperty()) {
            const p = param.node.parameter;
            const id = t.isAssignmentPattern(p) ? p.left : p;
            if (t.isIdentifier(id)) members.set(id.name, param);
          }
  return { members, inherits };
}

// Each spread source's resolved members, or null, per top-level walk.
type SpreadCache = Map<Binding, Map<string, NodePath> | null>;

// The members a spread copies: those of a local object literal, frozen or
// not, that nothing writes, through it, `this` or a method it invokes;
// null otherwise. `path` holds the spreads being expanded.
function spreadSource(
  spread: NodePath<t.SpreadElement>,
  path: Set<Binding>,
  cache: SpreadCache
): Map<string, NodePath> | null {
  const arg = innermost(spread.get('argument'));
  const binding = arg.isIdentifier()
    ? arg.scope.getBinding(arg.node.name)
    : undefined;
  if (!binding?.constant || path.has(binding)) return null;
  if (cache.has(binding)) return cache.get(binding)!;
  const init = holderDecl(binding);
  if (!init?.isObjectExpression()) return null;
  const walk = walkHolder(init, init, false, new Set(path).add(binding), cache);
  const members = walk && walk.written.size === 0 ? walk.members : null;
  cache.set(binding, members);
  return members;
}

// The function an invoked member runs and whose `this` is the holder:
// undefined for an arrow, plain data or no value, null if unresolved.
function invokedFunction(m: NodePath): NodePath | null | undefined {
  if (m.isObjectMethod() || m.isClassMethod())
    return m.node.kind === 'method' ? m : null;
  if (
    !m.isObjectProperty() &&
    !m.isClassProperty() &&
    !m.isClassAccessorProperty()
  )
    return null;
  if (!m.node.value) return undefined;
  const value = innermost(m.get('value') as NodePath);
  if (value.isArrowFunctionExpression()) return undefined;
  if (value.isFunction()) return value;
  return outOfLine(value.node, m.scope);
}

// The reads of a local object or class method, through its holder and
// `this`; null where either escapes, undefined if `fn` is not a method.
// A sibling the holder invokes is followed into its body, and one that is
// also written may run anything.
function methodReads(fn: NodePath): NodePath[] | null | undefined {
  const member =
    (fn.parentPath?.isObjectProperty() ||
      fn.parentPath?.isClassProperty() ||
      fn.parentPath?.isClassAccessorProperty()) &&
    fn.key === 'value'
      ? fn.parentPath
      : fn;
  const node = member.node;
  if (
    !t.isObjectMethod(node) &&
    !t.isObjectProperty(node) &&
    !t.isClassMethod(node) &&
    !t.isClassProperty(node) &&
    !t.isClassAccessorProperty(node)
  )
    return undefined;
  if (
    (t.isObjectMethod(node) || t.isClassMethod(node)) &&
    node.kind !== 'method'
  )
    return null;
  const key = memberKey(node, member.scope);
  if (typeof key !== 'string') return null;
  const isStatic =
    (t.isClassMethod(node) ||
      t.isClassProperty(node) ||
      t.isClassAccessorProperty(node)) &&
    !!node.static;
  const body = member.parentPath!;
  const owner = body.isClassBody() ? body.parentPath! : body;
  const walk = walkHolder(owner, body, isStatic);
  if (!walk || !keeps(walk, key)) return null;
  return walk.accesses.filter(a => methodName(a.node) === key);
}

// A method `cls` inherits from a local parent, unless a field may shadow it
// or the holder does not keep it.
function inheritedMethod(
  cls: NodePath<t.Class>,
  name: string,
  isStatic: boolean
): NodePath | null {
  const parents = parentChain(cls);
  let found: NodePath | null = null;
  for (const parent of parents ?? [])
    for (const m of parent.get('body').get('body')) {
      if (memberKey(m.node, m.scope) !== name) continue;
      if (!!(m.node as { static?: boolean }).static !== isStatic) continue;
      if (!m.isClassMethod({ kind: 'method' })) return null;
      found ??= m;
    }
  if (!found) return null;
  const walk = walkHolder(cls, cls.get('body'), isStatic);
  return walk && keeps(walk, name) ? found : null;
}

function keeps(
  walk: { written: Set<string>; invoked: Set<string> },
  key: string
): boolean {
  if (walk.written.has(key)) return false;
  for (const name of walk.invoked) if (walk.written.has(name)) return false;
  return true;
}

// Every named access on a holder, from outside and through `this`,
// following the siblings it invokes into their bodies; null where the
// holder escapes or an invoked sibling cannot be resolved.
function walkHolder(
  owner: NodePath,
  body: NodePath,
  isStatic: boolean,
  spreadPath?: Set<Binding>,
  cache?: SpreadCache
): {
  accesses: NodePath[];
  written: Set<string>;
  invoked: Set<string>;
  members: Map<string, NodePath>;
} | null {
  const isClass = body.isClassBody();
  // A decorator can replace any member of its class.
  if (isClass && hasUnprovenDecorators(owner)) return null;
  const table = holderMembers(body, isStatic, spreadPath, cache);
  if (!table) return null;
  const { inherits } = table;
  const parents = !inherits
    ? []
    : isClass
      ? parentChain(owner as NodePath<t.Class>)
      : null;
  // A parent constructor runs on the instance.
  if (
    isClass &&
    !isStatic &&
    (!parents || constructorReplaces(body as NodePath<t.ClassBody>))
  )
    return null;
  // Inherited members first, so the holder's own override them.
  const members = new Map<string, NodePath>();
  for (const parent of [...(parents ?? [])].reverse()) {
    const own = holderMembers(parent.get('body'), isStatic);
    if (!own) return null;
    for (const [name, m] of own.members) members.set(name, m);
  }
  for (const [name, m] of table.members) members.set(name, m);
  const primitive = [...members.values()].every(isPrimitiveData);
  const accesses: NodePath[] = [];
  if (
    !holderAccesses(
      owner,
      isStatic || !isClass,
      accesses,
      new Set(),
      !!spreadPath,
      primitive ? ENUMERATIONS : SHAPE_READS
    )
  )
    return null;
  const isStaticMember = (n: t.Node) =>
    t.isStaticBlock(n) || ('static' in n && n.static === true);
  const ownedBy = (b: t.Node) => (scope: NodePath) => {
    const holder =
      (scope.parentPath?.isObjectProperty() ||
        scope.parentPath?.isClassProperty() ||
        scope.parentPath?.isClassAccessorProperty()) &&
      scope.key === 'value'
        ? scope.parentPath
        : scope;
    return holder.parentPath?.node === b
      ? isStaticMember(holder.node) === isStatic
      : undefined;
  };
  const supers: NodePath[] = [];
  if (!thisAccesses(owner, accesses, !parents, ownedBy(body.node), supers))
    return null;
  // Parent code that runs on the holder: construction, and the members it
  // reaches by name or through `super`.
  const reached = new Set<string>();
  const reach = (test: (m: NodePath) => boolean): boolean => {
    for (const parent of parents ?? [])
      for (const m of parent.get('body').get('body'))
        if (
          test(m) &&
          !thisAccesses(m, accesses, false, ownedBy(parent.node.body), supers)
        )
          return false;
    return true;
  };
  const reachName = (name: string): boolean => {
    if (reached.has(name)) return true;
    reached.add(name);
    return reach(
      m =>
        memberKey(m.node, m.scope) === name &&
        isStaticMember(m.node) === isStatic
    );
  };
  if (
    isClass &&
    !isStatic &&
    !reach(
      m =>
        m.isClassMethod({ kind: 'constructor' }) ||
        ((m.isClassProperty() ||
          m.isClassPrivateProperty() ||
          m.isClassAccessorProperty()) &&
          !m.node.static)
    )
  )
    return null;
  if (isClass && !isStatic && parents?.some(staticReachesPrototype))
    return null;
  const written = new Set<string>();
  const invoked = new Set<string>();
  const scanned = new Set<t.Node>();
  for (let i = 0; i < accesses.length || supers.length; i++) {
    while (supers.length) {
      const name = methodName(supers.pop()!.node);
      if (name === null || !reachName(name)) return null;
    }
    if (i >= accesses.length) break;
    const access = accesses[i];
    // A `Symbol.hasInstance` may run code outside the walk: a static one
    // for the class on the right, an instance one for an instance.
    const onClass =
      access.key === 'right' &&
      !!access.parentPath?.isBinaryExpression({ operator: 'instanceof' }) &&
      methodName(access.node) === null;
    if (onClass || access.isBinaryExpression()) {
      const side = isStatic || onClass;
      if (
        !isClass ||
        !parents ||
        [owner, ...parents].some(c => hasInstanceKey(c, side))
      )
        return null;
      continue;
    }
    const name = methodName(access.node)!;
    // An unresolved parent may define it as an accessor.
    if (!parents && !members.has(name)) return null;
    if (!table.members.has(name) && !reachName(name)) return null;
    if (isWrite(access)) {
      written.add(name);
      continue;
    }
    if (!isInvoked(access)) continue;
    invoked.add(name);
    const sibling = members.get(name);
    if (!sibling) continue;
    const target = invokedFunction(sibling);
    if (target === null) return null;
    if (
      !target ||
      target.isDescendant(owner) ||
      parents?.some(p => target.isDescendant(p)) ||
      scanned.has(target.node)
    )
      continue;
    scanned.add(target.node);
    if (
      !thisAccesses(target, accesses, false, scope =>
        scope === target ? true : undefined
      )
    )
      return null;
  }
  // A prototype write can supply any member, `Symbol.hasInstance` included.
  // Only a literal's own `__proto__` data shadows the setter, until deleted;
  // a class field may be compiled to an assignment.
  const ownProto = !!members.get('__proto__')?.isObjectProperty();
  const proto = accesses.filter(a => methodName(a.node) === '__proto__');
  if (
    proto.length &&
    (!ownProto ||
      proto.some(
        a =>
          !!outermost(a).parentPath?.isUnaryExpression({ operator: 'delete' })
      ))
  )
    return null;
  return { accesses, written, invoked, members };
}

// A member on the given side whose key may be `Symbol.hasInstance`: any
// computed key but a literal, another well-known symbol or a new symbol.
function hasInstanceKey(cls: NodePath, isStatic: boolean): boolean {
  return (cls.get('body.body') as NodePath[]).some(m => {
    const node = m.node as {
      computed?: boolean;
      key?: t.Node;
      static?: boolean;
    };
    if (!!node.static !== isStatic) return false;
    if (!node.computed || !node.key || literalKey(node.key) !== null)
      return false;
    const { key, scope } = unalias(node.key, m.scope);
    if (!key || !isSymbolKey(key, scope)) return true;
    return t.isMemberExpression(key) && methodName(key) === 'hasInstance';
  });
}

// A constructor that can return another object in place of the instance.
function constructorReplaces(body: NodePath<t.ClassBody>): boolean {
  let found = false;
  for (const m of body.get('body')) {
    if (!m.isClassMethod({ kind: 'constructor' })) continue;
    m.traverse({
      ReturnStatement(r) {
        if (r.node.argument && r.getFunctionParent()?.node === m.node) {
          found = true;
          r.stop();
        }
      },
    });
  }
  return found;
}

// The local classes a class extends, nearest first; null where one is
// decorated, can replace its instance, or is referenced other than as a
// parent or a type, since that code could change its prototype.
function parentChain(cls: NodePath<t.Class>): NodePath<t.Class>[] | null {
  const chain: NodePath<t.Class>[] = [];
  for (let c = cls; ; ) {
    const sup = c.get('superClass') as NodePath;
    if (!sup.node) return chain;
    const id = unfreeze(innermost(sup));
    const binding = id.isIdentifier()
      ? id.scope.getBinding(id.node.name)
      : undefined;
    const aliases = binding?.constant ? classAliases(binding) : null;
    const parent = aliases ? holderDecl(binding!) : null;
    // A class expression's own name is a binding inside it.
    const inner =
      parent?.isClassExpression() && parent.node.id
        ? parent.scope.getOwnBinding(parent.node.id.name)
        : undefined;
    if (inner) aliases?.push(inner);
    if (
      !parent?.isClass() ||
      parent.node === cls.node ||
      chain.some(p => p.node === parent.node) ||
      hasUnprovenDecorators(parent) ||
      constructorReplaces(parent.get('body')) ||
      staticInitChanges(parent) ||
      !aliases!.every(b =>
        b.referencePaths.every(ref => isInertClassUse(ref, aliases!, parent))
      )
    )
      return null;
    chain.push(parent);
    c = parent;
  }
}

// Static initialization runs on the class itself, so it may change it
// unless it only reads its own static data, `name` or `length`.
function staticInitChanges(cls: NodePath<t.Class>): boolean {
  const members = cls.get('body').get('body');
  let found = false;
  for (const m of members) {
    if (
      !m.isStaticBlock() &&
      !(
        (m.isClassProperty() ||
          m.isClassPrivateProperty() ||
          m.isClassAccessorProperty()) &&
        m.node.static
      )
    )
      continue;
    m.traverse({
      'ThisExpression|Super'(self) {
        const parent = self.parentPath;
        if (!parent || thisScope(self)?.node !== m.node) return;
        const name =
          self.isThisExpression() &&
          self.key === 'object' &&
          (parent.isMemberExpression() ||
            parent.isOptionalMemberExpression()) &&
          !isWrite(parent) &&
          !isInvoked(parent)
            ? methodName(parent.node)
            : null;
        if (name === null) {
          found = true;
          return self.stop();
        }
        // Own static data defined before the read, else the class's own
        // `name` or `length`, set before any static initializer runs.
        const own = members.filter(
          o =>
            !!(o.node as { static?: boolean }).static &&
            memberKey(o.node, o.scope) === name
        );
        if (
          own.length
            ? own.every(o => o.isClassProperty()) &&
              members.indexOf(own[0]) < members.indexOf(m)
            : name === 'name' || name === 'length'
        )
          return;
        found = true;
        self.stop();
      },
    });
    if (found) return true;
  }
  return false;
}

// A binding and the const aliases it is copied from, ending at the class's
// own declaration; null for any other chain.
function classAliases(binding: Binding): Binding[] | null {
  const all = [binding];
  for (let b = binding; ; ) {
    if (b.path.isClass()) return all;
    if (!b.path.isVariableDeclarator() || !b.path.node.init) return null;
    const init = unfreeze(innermost(b.path.get('init') as NodePath));
    if (init.isClass()) return all;
    const next = init.isIdentifier()
      ? init.scope.getBinding(init.node.name)
      : undefined;
    if (!next?.constant || all.includes(next)) return null;
    all.push(next);
    b = next;
  }
}

// A use of a parent class that cannot change it: a type, an `extends`, a
// copy to one of its aliases, or a read of its own static data or call of
// its own static method that does not use `this`.
function isInertClassUse(
  ref: NodePath,
  aliases: Binding[],
  cls: NodePath<t.Class>
): boolean {
  if (ref.findParent(q => q.isTSType())) return true;
  const use = outermost(ref);
  let p = use;
  while (p.parentPath && isObjectStatic(p, FREEZE)) p = outermost(p.parentPath);
  const parent = p.parentPath;
  if (p.node !== use.node && parent?.isExpressionStatement()) return true;
  if (p.key === 'superClass' && parent?.isClass()) return true;
  if (
    p.key === 'init' &&
    parent?.isVariableDeclarator() &&
    t.isIdentifier(parent.node.id)
  )
    return aliases.includes(parent.scope.getBinding(parent.node.id.name)!);
  if (
    p.key !== 'object' ||
    !(parent?.isMemberExpression() || parent?.isOptionalMemberExpression())
  )
    return false;
  const name = methodName(parent.node);
  if (name === null || isWrite(parent)) return false;
  // The last definition wins.
  const member = cls
    .get('body')
    .get('body')
    .filter(
      m =>
        !!(m.node as { static?: boolean }).static &&
        memberKey(m.node, m.scope) === name
    )
    .pop();
  if (member?.isClassMethod({ kind: 'method' })) return !usesThis(member);
  return !!member?.isClassProperty() && !isInvoked(parent);
}

function usesThis(fn: NodePath): boolean {
  let found = false;
  fn.traverse({
    'ThisExpression|Super'(self) {
      if (thisScope(self)?.node === fn.node) {
        found = true;
        self.stop();
      }
    },
  });
  return found;
}

// A local function that does nothing leaves what it decorates in place, and
// so does one returning its first argument when it decorates the class: a
// legacy member decorator's result would replace the descriptor.
function isIdentityDecorator(d: NodePath<t.Decorator>): boolean {
  const expr = d.get('expression');
  if (!expr.isIdentifier()) return false;
  const binding = expr.scope.getBinding(expr.node.name);
  if (!binding?.constant) return false;
  let fn: NodePath = binding.path;
  if (fn.isVariableDeclarator() && fn.node.init)
    fn = innermost(fn.get('init') as NodePath);
  if (!fn.isFunction() || fn.node.async || fn.node.generator) return false;
  const params = fn.node.params;
  if (!params.every(p => t.isIdentifier(p) && p.name !== 'this')) return false;
  const body = fn.node.body;
  let returned: t.Node | null | undefined = body;
  if (t.isBlockStatement(body)) {
    if (body.body.length === 0) return true;
    const only = body.body[0];
    if (body.body.length > 1 || !t.isReturnStatement(only)) return false;
    returned = only.argument;
  }
  if (!returned) return true;
  const first = params[0] as t.Identifier | undefined;
  return (
    d.parentPath.isClass() &&
    !!first &&
    t.isIdentifier(unwrapTs(returned), { name: first.name })
  );
}

function hasUnprovenDecorators(cls: NodePath): boolean {
  let found = false;
  const check = (d: NodePath<t.Decorator>) => {
    if (isIdentityDecorator(d)) return;
    found = true;
    d.stop();
  };
  const own = cls.get('decorators');
  if (Array.isArray(own)) for (const d of own) check(d);
  cls.traverse({
    Decorator(d) {
      if (!found && d.findParent(q => q.isClass())?.node === cls.node) check(d);
    },
  });
  return found;
}

// A property value's function when it is defined elsewhere in the module
// and may use `this`: undefined for an inline function, an arrow or plain
// data, null for anything that cannot be resolved.
function outOfLine(
  value: t.Node | null,
  scope: Scope
): NodePath | null | undefined {
  if (
    !value ||
    t.isFunction(value) ||
    t.isLiteral(value) ||
    t.isObjectExpression(value) ||
    t.isArrayExpression(value)
  )
    return undefined;
  if (!t.isIdentifier(value)) return null;
  const binding = scope.getBinding(value.name);
  if (!binding?.constant) return null;
  let decl: NodePath = binding.path;
  if (decl.isVariableDeclarator()) {
    if (!decl.node.init) return null;
    decl = innermost(decl.get('init') as NodePath);
  }
  if (decl.isArrowFunctionExpression() || decl.isClass()) return undefined;
  if (decl.isFunction()) return decl;
  return decl.isLiteral() ||
    decl.isObjectExpression() ||
    decl.isArrayExpression()
    ? undefined
    : null;
}

// Whether a rejection of the promise a function returns can be recovered
// from. An exported function's callers are unknown, so it is not; a local
// method is followed through its reads.
function isRecoveredFunction(fn: NodePath | null, seen: Set<object>): boolean {
  if (!fn) return false;
  const p = outermost(fn);
  const parent = p.parentPath;
  if (
    (p.listKey === 'arguments' || p.key === 'callee') &&
    parent &&
    isCall(parent.node)
  )
    return isRecoveredUse(p, seen);
  const reads = methodReads(p);
  if (reads !== undefined) {
    if (!reads) return true;
    if (seen.has(fn.node)) return false;
    seen.add(fn.node);
    return reads.some(read => isRecoveredUse(read, seen));
  }
  let binding: Binding | undefined;
  if (fn.isFunctionDeclaration() && fn.node.id)
    binding = fn.parentPath?.scope.getBinding(fn.node.id.name);
  else if (
    parent?.isVariableDeclarator() &&
    p.key === 'init' &&
    t.isIdentifier(parent.node.id)
  )
    binding = parent.scope.getBinding(parent.node.id.name);
  if (!binding) return !parent?.isExportDefaultDeclaration();
  if (!binding.constant) return true;
  if (seen.has(binding)) return false;
  seen.add(binding);
  return binding.referencePaths.some(
    ref => !ref.findParent(q => q.isTSType()) && isRecoveredUse(ref, seen)
  );
}

// Whether a rejection of this promise can be recovered from. Where it goes
// is followed through promise methods, `Promise.all()`, functions' returns
// and awaits, and consts; a promise that escapes to an unknown place counts as recovered.
function isRecoveredPromise(start: NodePath, seen: Set<object>): boolean {
  let p = start;
  for (;;) {
    for (;;) {
      const parent = p.parentPath;
      if (!parent) break;
      if (
        unwrapTs(parent.node) === unwrapTs(p.node) ||
        (parent.isConditionalExpression() && p.key !== 'test') ||
        parent.isLogicalExpression() ||
        (parent.isSequenceExpression() &&
          p.key === parent.node.expressions.length - 1)
      )
        p = parent;
      else break;
    }
    const parent = p.parentPath;
    if (!parent) return false;
    const call = methodCallOn(p);
    if (call) {
      const method = promiseMethod(call);
      if (method !== 'then' && method !== 'catch' && method !== 'finally')
        return true;
      const handler = (call.get('arguments') as NodePath[])[
        method === 'then' ? 1 : 0
      ];
      if (
        method !== 'finally' &&
        handler &&
        !isNoHandler(handler.node, call.scope)
      )
        return true;
      p = call;
      continue;
    }
    if (parent.isAwaitExpression()) {
      // Outside a `try`, it rejects the async function's promise.
      return (
        inTryWithCatch(parent) ||
        isRecoveredFunction(parent.getFunctionParent(), seen)
      );
    }
    if (parent.isVariableDeclarator() && p.key === 'init') {
      if (!t.isIdentifier(parent.node.id)) return true;
      const binding = parent.scope.getBinding(parent.node.id.name);
      if (!binding?.constant) return true;
      if (seen.has(binding)) return false;
      seen.add(binding);
      return binding.referencePaths.some(ref => isRecoveredPromise(ref, seen));
    }
    if (
      p.isExportNamedDeclaration() ||
      parent.isExportSpecifier() ||
      parent.isExportDefaultDeclaration() ||
      parent.isExpressionStatement() ||
      parent.isUnaryExpression({ operator: 'void' })
    )
      return false;
    if (
      parent.isReturnStatement() ||
      (parent.isArrowFunctionExpression() && p.key === 'body')
    ) {
      return isRecoveredFunction(
        parent.isFunction() ? parent : parent.getFunctionParent(),
        seen
      );
    }
    if (p.listKey === 'elements' && parent.isArrayExpression()) {
      const agg = parent.parentPath;
      const name =
        agg && parent.listKey === 'arguments' && parent.key === 0
          ? aggregateName(agg)
          : null;
      // These reject whenever the load does.
      const [only, ...rest] = parent.node.elements;
      if (
        name === 'all' ||
        (name === 'race' && rest.length === 0 && !t.isSpreadElement(only))
      ) {
        p = agg!;
        continue;
      }
    }
    return true;
  }
}

// The core module: a namespace import of it, `import()` or an unshadowed
// `require()` of it, or a chain of consts ending at one of those.
function isCoreModule(
  path: NodePath,
  node: t.Node | null | undefined
): boolean {
  const seen = new Set<Binding>();
  for (;;) {
    let expr = unwrapTs(node);
    if (t.isAwaitExpression(expr)) expr = unwrapTs(expr.argument);
    if (t.isImportExpression(expr) || isCall(expr)) {
      if (isCall(expr) && passesValue(expr, path.scope)) {
        node = (unwrapTs(expr.callee as t.Node) as t.MemberExpression).object;
        continue;
      }
      return (
        isCoreLoad(path, expr) &&
        (seeing >= LOADED || !isGuardedLoad(path, expr))
      );
    }
    if (!t.isIdentifier(expr)) return false;
    const binding = path.scope.getBinding(expr.name);
    if (!binding?.constant || seen.has(binding)) return false;
    seen.add(binding);
    if (binding.kind === 'param') {
      const fn = binding.scope.path;
      return (
        fn.isFunction() &&
        fn.node.params[0] === binding.identifier &&
        isCoreThenCallback(fn)
      );
    }
    const decl = binding.path;
    if (decl.isImportNamespaceSpecifier()) {
      return (
        t.isImportDeclaration(decl.parent) &&
        decl.parent.source.value === '@pithyjs/core'
      );
    }
    if (!decl.isVariableDeclarator() || !t.isIdentifier(decl.node.id))
      return false;
    path = decl;
    node = decl.node.init;
  }
}

function isHtmlKey(key: t.Node, computed: boolean): boolean {
  return (
    t.isStringLiteral(key, { value: 'html' }) ||
    (!computed && t.isIdentifier(key, { name: 'html' }))
  );
}

// `core.html`, `core['html']` or `(await import('@pithyjs/core')).html`.
function isCoreHtmlMember(path: NodePath, node: t.Node | null): boolean {
  return (
    (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) &&
    isHtmlKey(node.property, node.computed) &&
    isCoreModule(path, node.object)
  );
}

// The first argument of `.then()` on the core module's promise.
function isCoreThenCallback(fn: NodePath): boolean {
  const call = fn.parentPath;
  if (fn.listKey !== 'arguments' || fn.key !== 0 || !call) return false;
  return (
    promiseMethod(call) === 'then' && isCoreModule(call, receiver(call).node)
  );
}

// What a `.then()` callback on the core module returns: an expression body,
// or a final `return` that no other `return` precedes. A rejection handler
// may return another renderer, so none may be passed.
function coreThenResult(path: NodePath): NodePath | null {
  if (promiseMethod(path) !== 'then') return null;
  const [fn, onRejected, ...rest] = path.get('arguments');
  if (rest.length > 0) return null;
  if (onRejected && !isNoHandler(onRejected.node, path.scope) && seeing < MAYBE)
    return null;
  if (!fn?.isArrowFunctionExpression() && !fn?.isFunctionExpression())
    return null;
  if (!isCoreThenCallback(fn)) return null;
  const body = fn.get('body') as NodePath;
  if (!body.isBlockStatement()) return body;
  const statements = body.get('body');
  const last = statements.at(-1);
  if (!last?.isReturnStatement() || !last.node.argument) return null;
  let early = false;
  for (const statement of statements.slice(0, -1)) {
    if (statement.isFunctionDeclaration()) continue;
    if (statement.isReturnStatement()) early = true;
    statement.traverse({
      Function: inner => inner.skip(),
      ReturnStatement: ret => {
        early = true;
        ret.stop();
      },
    });
  }
  return early ? null : (last.get('argument') as NodePath);
}

function destructuresHtml(pattern: t.ObjectPattern, name: string): boolean {
  return pattern.properties.some(
    p =>
      t.isObjectProperty(p) &&
      t.isIdentifier(t.isAssignmentPattern(p.value) ? p.value.left : p.value, {
        name,
      }) &&
      isHtmlKey(p.key, p.computed)
  );
}

// Core's `html`: read off the core module, or through a const or `.then()`.
function isCoreHtmlValue(path: NodePath, seen: Set<Binding>): boolean {
  let p = path;
  while (
    p.isTSAsExpression() ||
    p.isTSSatisfiesExpression() ||
    p.isTSTypeAssertion() ||
    p.isTSNonNullExpression() ||
    p.isParenthesizedExpression() ||
    p.isAwaitExpression()
  ) {
    p = p.get(p.isAwaitExpression() ? 'argument' : 'expression') as NodePath;
  }
  if (isCoreHtmlMember(p, p.node)) return true;
  if (p.isIdentifier()) {
    const binding = p.scope.getBinding(p.node.name);
    return !!binding && isCoreHtmlBinding(binding, seen);
  }
  if (passesValue(p.node, p.scope)) return isCoreHtmlValue(receiver(p), seen);
  const result = coreThenResult(p);
  return !!result && isCoreHtmlValue(result, seen);
}

// A const holding core's `html`, or a `.then()` callback's destructured
// parameter.
function isCoreHtmlBinding(
  binding: Binding,
  seen = new Set<Binding>()
): boolean {
  if (!binding.constant || seen.has(binding)) return false;
  seen.add(binding);
  const name = binding.identifier.name;
  if (binding.kind === 'param') {
    const fn = binding.scope.path;
    const [param] = fn.isFunction() ? fn.node.params : [];
    return (
      t.isObjectPattern(param) &&
      destructuresHtml(param, name) &&
      isCoreThenCallback(fn)
    );
  }
  const decl = binding.path;
  if (!decl.isVariableDeclarator()) return false;
  const { id, init } = decl.node;
  if (t.isIdentifier(id)) {
    const value = decl.get('init');
    return !!init && isCoreHtmlValue(value as NodePath, seen);
  }
  return (
    t.isObjectPattern(id) &&
    isCoreModule(decl, init) &&
    destructuresHtml(id, name)
  );
}

// TypeScript erases a `declare`d binding.
function isAmbient(binding: Binding): boolean {
  return !!binding.path.find(
    p =>
      p.isTSDeclareFunction() ||
      ((p.isVariableDeclaration() || p.isTSModuleDeclaration()) &&
        !!p.node.declare)
  );
}

/**
 * Whether a parsed module reads `html` off the core module at runtime.
 *
 * @param file - The parsed module.
 * @returns `true` when the plugin has a template call or a report to make.
 */
export function referencesCoreHtml(file: t.File): boolean {
  let found = false;
  // Also a tag a recovery may reach, which strict mode must report.
  seeingThrough(MAYBE, () =>
    traverse(file, {
      'MemberExpression|OptionalMemberExpression'(path) {
        if (!isCoreHtmlMember(path, path.node)) return;
        found = true;
        path.stop();
      },
      Identifier(path) {
        if (
          !path.isReferencedIdentifier() ||
          path.findParent(p => p.isTSType())
        )
          return;
        const binding = path.scope.getBinding(path.node.name);
        if (!binding || !isCoreHtmlBinding(binding)) return;
        found = true;
        path.stop();
      },
    })
  );
  return found;
}

const GUARDED_HTML =
  '`html` from an import of @pithyjs/core that can fail and recover cannot be ' +
  'compiled ahead of time without loading core eagerly — ' +
  "use `import { html } from '@pithyjs/core'`.";

interface PluginState extends PluginPass {
  importedIdentifiers: Set<string>;
}

function stringLikeNames(node: t.Expression): string[] | null {
  if (t.isIdentifier(node)) return [node.name];
  if (t.isNumericLiteral(node)) return [];
  if (
    t.isBinaryExpression(node) &&
    (node.operator === '-' || node.operator === '/')
  ) {
    const left = t.isExpression(node.left) ? stringLikeNames(node.left) : null;
    const right = stringLikeNames(node.right);
    return left && right ? [...left, ...right] : null;
  }
  if (
    t.isNewExpression(node) &&
    t.isIdentifier(node.callee) &&
    node.arguments.length === 0
  ) {
    return [node.callee.name];
  }
  if (
    t.isUnaryExpression(node) &&
    (node.operator === 'typeof' || node.operator === 'void')
  ) {
    return stringLikeNames(node.argument);
  }
  if (t.isSequenceExpression(node)) {
    const parts = node.expressions.map(stringLikeNames);
    return parts.every(p => p !== null) ? parts.flat() : null;
  }
  if (t.isMemberExpression(node)) {
    let root: t.Expression = node;
    while (
      t.isMemberExpression(root) &&
      !root.computed &&
      t.isIdentifier(root.property)
    ) {
      root = root.object;
    }
    if (!t.isIdentifier(root)) return null;
    return HOST_ROOTS.has(root.name) ? [] : [root.name];
  }
  return null;
}

const HOST_ROOTS = new Set([
  'window',
  'document',
  'location',
  'navigator',
  'history',
  'localStorage',
  'sessionStorage',
  'console',
  'performance',
  'crypto',
  'screen',
]);

const typeScopedNames = new WeakMap<t.Node, Set<string>>();

function scopeStatements(block: t.Node): t.Statement[] {
  if (
    t.isProgram(block) ||
    t.isBlockStatement(block) ||
    t.isStaticBlock(block) ||
    t.isTSModuleBlock(block)
  )
    return block.body;
  if (t.isFunction(block) && t.isBlockStatement(block.body))
    return block.body.body;
  if (t.isSwitchStatement(block)) return block.cases.flatMap(c => c.consequent);
  return [];
}

function afterLeadingImports(body: t.Statement[], from: number): number {
  let index = from;
  while (
    index < body.length &&
    (t.isImportDeclaration(body[index]) || isTypeOnlyStatement(body[index]))
  ) {
    index++;
  }
  return index;
}

function isTypeOnlyStatement(stmt: t.Statement): boolean {
  if (t.isExportNamedDeclaration(stmt)) {
    if (stmt.exportKind === 'type') return true;
    return stmt.declaration ? isTypeOnlyStatement(stmt.declaration) : false;
  }
  if (t.isExportDefaultDeclaration(stmt)) {
    return t.isTSInterfaceDeclaration(stmt.declaration);
  }
  return (
    t.isTSTypeAliasDeclaration(stmt) ||
    t.isTSInterfaceDeclaration(stmt) ||
    t.isTSDeclareFunction(stmt) ||
    ('declare' in stmt && !!stmt.declare) ||
    (t.isTSImportEqualsDeclaration(stmt) && stmt.importKind === 'type')
  );
}

function hasValueBinding(path: NodePath, name: string): boolean {
  if (!path.scope.hasBinding(name)) return false;
  const binding = path.scope.getBinding(name);
  if (!binding) return true;
  const { node, parent } = binding.path;
  return !(
    (t.isImportDeclaration(parent) && parent.importKind === 'type') ||
    (t.isImportSpecifier(node) && node.importKind === 'type') ||
    (t.isTSImportEqualsDeclaration(node) && node.importKind === 'type')
  );
}

function isInstantiated(decl: t.TSModuleDeclaration): boolean {
  if (!t.isTSModuleBlock(decl.body)) return true;
  return decl.body.body.some(stmt => {
    if (t.isExportNamedDeclaration(stmt)) {
      const inner = stmt.declaration;
      if (!inner) return true;
      if (
        t.isTSTypeAliasDeclaration(inner) ||
        t.isTSInterfaceDeclaration(inner)
      )
        return false;
      return t.isTSModuleDeclaration(inner)
        ? !inner.declare && isInstantiated(inner)
        : true;
    }
    if (t.isTSImportEqualsDeclaration(stmt)) return stmt.isExport;
    if (t.isTSModuleDeclaration(stmt))
      return !stmt.declare && isInstantiated(stmt);
    return !isTypeOnlyStatement(stmt);
  });
}

function declaredTsValueNames(path: NodePath): Set<string> {
  const names = new Set<string>();
  for (let scope = path.scope; scope; scope = scope.parent) {
    let declared = typeScopedNames.get(scope.block);
    if (!declared) {
      declared = new Set();
      for (const stmt of scopeStatements(scope.block)) {
        const decl =
          t.isExportNamedDeclaration(stmt) && stmt.declaration
            ? stmt.declaration
            : stmt;
        if (
          (t.isTSEnumDeclaration(decl) || t.isTSModuleDeclaration(decl)) &&
          t.isIdentifier(decl.id) &&
          !isTypeOnlyStatement(decl) &&
          !(t.isTSModuleDeclaration(decl) && !isInstantiated(decl))
        ) {
          declared.add(decl.id.name);
        }
      }
      typeScopedNames.set(scope.block, declared);
    }
    declared.forEach(name => names.add(name));
  }
  return names;
}

function quoteForHtmlSource(value: string): string {
  return `"'${value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')}'"`;
}

function quoteForDoubleQuotedSource(value: string): string {
  return quoteForHtmlSource(value).replace(/[\\"]/g, '\\$&');
}

function quoteForSingleQuotedSource(value: string): string {
  return quoteForHtmlSource(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function quoteForTemplateSource(value: string): string {
  return quoteForHtmlSource(value)
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${');
}

// A private-use character: not valid in an identifier, so it cannot be collected as a name.
const TEMPLATE_HOLE = '';

const SLOT_DUP_ERROR =
  '[pithy] This module was compiled for a newer @pithyjs/core: upgrade @pithyjs/core to match @pithyjs/vite-plugin.';

// A serialized `dup` descriptor. Template text cannot match: codegen escapes its quotes.
const DUP_SLOT_DESCRIPTOR =
  /\{t:'proj',pid:'[^'\\]*',name:'(?:[^'\\]|\\.)*'(?:,fallback:\w+)?,dup:__slotDup\}/;

function slotDupCheck(): t.Statement {
  return babelParse(
    `if (__slotDup !== true) throw new Error(${JSON.stringify(SLOT_DUP_ERROR)});`,
    { sourceType: 'module' }
  ).program.body[0];
}

type DeclaredName = (name: string) => boolean;

// Names that should never be hoisted into ctx even if seen in expressions
const RESERVED_LOCAL_EVENT_NAMES = new Set([
  '$event',
  'event',
  'ev',
  'e',
  'evt',
]);

/**
 * Configuration options for the Pithy Babel HTML context injection plugin.
 */
/** @codexApi {"parent":"pithy.babel.html-context-plugin","name":"PithyBabelPluginOptions","stability":"stable","signature":"interface PithyBabelPluginOptions"} */
export interface PithyBabelPluginOptions {
  componentScopes?: ComponentScopesMap;
  /** Enable AOT template compilation. Default: false. */
  aot?: boolean;
  /** Fail the build if any template falls back to JIT, i.e. any `[pithy:aot:jit-fallback]` report. Default: false. */
  strictAot?: boolean;
  /** File path for deterministic scope ID generation (typically the Vite module id). */
  filename?: string;
  /** Guard DEV-only factory code so native Node can run it (`import.meta.env?.DEV`). Default: false. */
  nodeSafeDevGuard?: boolean;
  /** Receives each template finding. Default: `console.warn` of its `message`. */
  onFinding?: (finding: TemplateFinding) => void;
}

/**
 * A component attribute that will not reach the component as the author meant:
 * its value does not parse (`unparsed`, the attribute is dropped), or it reads
 * names this module does not bind (`unbound`).
 */
/** @codexApi {"parent":"pithy.babel.html-context-plugin","name":"TemplateFinding","stability":"experimental","signature":"interface TemplateFinding"} */
export interface TemplateFinding {
  kind: 'unparsed' | 'unbound';
  tag: string;
  attr: string;
  value: string;
  /** The names read with no binding; empty for `unparsed`. */
  unbound: string[];
  /** The parser's error for `unparsed`; `null` otherwise. */
  error: string | null;
  /** The attribute quoted as a string literal, when that is the likely intent. */
  fix: string | null;
  file: string | null;
  /** 1-based, of the template expression in the module. */
  line: number | null;
  /** 1-based. */
  column: number | null;
  /** The text the plugin warns with. */
  message: string;
}

/**
 * Generate a deterministic scope ID from a file path.
 * Uses base64url-safe encoding (only [A-Za-z0-9_-]) since the ID is
 * interpolated into attribute names like data-scope-{id}.
 * Note: pithyPlugin uses raw base64 slicing — the two will diverge for
 * paths containing characters that produce +/= in base64.
 */
function generateScopeId(filepath: string): string {
  const base64 = Buffer.from(filepath).toString('base64');
  // Convert to base64url-safe variant: only [A-Za-z0-9_-] allowed
  // (scopeId is interpolated into attribute names like data-scope-{id})
  const safe = base64
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return 'pithy-' + safe.slice(0, 6);
}

/**
 * Babel plugin that transforms `html\`...\`` tagged template expressions.
 * In non-AOT mode, rewrites to `html(str, ctx)`. In AOT mode, pre-compiles
 * both the tagged form and `html(literal, context)` calls to a DOM factory
 * function eliminating runtime HTML parsing.
 * @param options - Plugin configuration (AOT mode, component scopes, filename)
 * @returns Babel plugin object
 */
/** @codexApi {"parent":"pithy.babel.html-context-plugin","name":"pithyBabelPlugin","stability":"stable","signature":"(options?: PithyBabelPluginOptions) => PluginObj<PluginState>"} */
export default function pithyBabelPlugin(
  options?: PithyBabelPluginOptions
): PluginObj<PluginState> {
  const componentScopes = options?.componentScopes;
  const enableAot = options?.aot ?? false;
  const templateComponents = new Set(Object.keys(componentScopes ?? {}));
  let importedIdentifiers: Set<string>;

  // AOT state — accumulated per file, injected in Program.exit
  let aotFactoryBlocks: { code: string; loc: t.SourceLocation | null }[];
  let aotNeedsApplyBindings: boolean;
  let aotNeedsSlotDup: boolean;
  let aotHashCounter: Map<string, number>;
  let aotDisabledByCollision: boolean;
  let collidingName = '';
  // Track html`` usage for dead import stripping
  let totalHtmlTagsFound: number;
  let totalHtmlTagsAotCompiled: number;
  // Local names of html imported from @pithyjs/core (handles aliased imports like `import { html as h }`)
  let pithyCoreHtmlLocalNames: Set<string>;
  // Set of local names of html imported from non-@pithyjs/core packages (e.g., lit)
  let foreignHtmlLocalNames: Set<string>;
  let rewrittenCalls: WeakSet<t.Node>;
  let contextsInHtmlCalls: WeakMap<object, boolean>;

  return {
    name: 'pithy:html-context-inject',

    pre() {
      importedIdentifiers = new Set<string>();
      aotFactoryBlocks = [];
      aotNeedsApplyBindings = false;
      aotNeedsSlotDup = false;
      aotHashCounter = new Map();
      aotDisabledByCollision = false;
      collidingName = '';
      totalHtmlTagsFound = 0;
      totalHtmlTagsAotCompiled = 0;
      pithyCoreHtmlLocalNames = new Set();
      foreignHtmlLocalNames = new Set();
      rewrittenCalls = new WeakSet();
      contextsInHtmlCalls = new WeakMap();
    },

    post(file) {
      (file.metadata as { pithyFactories?: number }).pithyFactories =
        aotFactoryBlocks.length;
    },

    visitor: {
      Program: {
        enter(path, _state) {
          const guarded = new WeakSet<t.Node>();
          guardedLoads.set(path.node, guarded);
          path.traverse({
            'CallExpression|ImportExpression'(load) {
              if (isCoreLoad(load, load.node) && isRecoveredLoad(load))
                guarded.add(load.node);
            },
          });
          for (const node of path.node.body) {
            if (t.isImportDeclaration(node) && node.importKind !== 'type') {
              for (const spec of node.specifiers) {
                // Skip type-only specifiers — they don't exist at runtime
                if (t.isImportSpecifier(spec) && spec.importKind === 'type')
                  continue;
                if (
                  t.isImportSpecifier(spec) ||
                  t.isImportDefaultSpecifier(spec) ||
                  t.isImportNamespaceSpecifier(spec)
                ) {
                  importedIdentifiers.add(spec.local.name);
                }
                // Detect html imports and track their source package
                if (importsHtml(spec)) {
                  if (node.source.value === '@pithyjs/core') {
                    pithyCoreHtmlLocalNames.add(spec.local.name);
                  } else {
                    foreignHtmlLocalNames.add(spec.local.name);
                  }
                }
              }
            }
          }

          // Check for __applyBindings binding collision early — if a user-defined
          // binding exists, AOT factories would reference the wrong symbol.
          for (const name of ['__applyBindings', '__slotDup']) {
            if (enableAot && path.scope.hasBinding(name)) {
              aotDisabledByCollision = true;
              collidingName = name;
              console.warn(
                `[pithy:aot] Disabling AOT — existing binding "${name}" ` +
                  `would shadow the runtime import.`
              );
              break;
            }
          }
        },

        exit(path) {
          if (enableAot && options?.strictAot) reportLeftoverHtml(path);
          if (aotFactoryBlocks.length === 0) return;

          // 1. Add __applyBindings import (only if needed)
          if (aotNeedsApplyBindings) {
            const imported = (name: string) =>
              path.node.body.some(
                stmt =>
                  t.isImportDeclaration(stmt) &&
                  stmt.importKind !== 'type' &&
                  stmt.source.value === '@pithyjs/core/runtime/applyBindings' &&
                  stmt.specifiers.some(
                    s =>
                      t.isImportSpecifier(s) &&
                      s.importKind !== 'type' &&
                      t.isIdentifier(s.local) &&
                      s.local.name === name
                  )
              );
            const missing = ['__applyBindings'];
            if (aotNeedsSlotDup) missing.push('__slotDup');
            const names = missing.filter(name => !imported(name));

            if (names.length) {
              const importDecl = t.importDeclaration(
                names.map(name =>
                  t.importSpecifier(t.identifier(name), t.identifier(name))
                ),
                t.stringLiteral('@pithyjs/core/runtime/applyBindings')
              );
              // Insert after directive prologues and existing imports.
              // Two-phase scan: first skip all consecutive directives, then all imports.
              let importInsertIndex = 0;
              const body = path.node.body;
              while (
                importInsertIndex < body.length &&
                t.isExpressionStatement(body[importInsertIndex]) &&
                t.isStringLiteral(
                  (body[importInsertIndex] as t.ExpressionStatement).expression
                )
              ) {
                importInsertIndex++;
              }
              importInsertIndex = afterLeadingImports(body, importInsertIndex);
              path.node.body.splice(importInsertIndex, 0, importDecl);
            }
          }

          // 2. Parse factory code blocks into AST and inject after last import
          const statementsToInject: t.Program['body'] = [];
          // Vite's SSR runner reads a missing export of an inlined module as undefined.
          if (aotNeedsSlotDup) statementsToInject.push(slotDupCheck());

          for (const block of aotFactoryBlocks) {
            const ast = babelParse(block.code, {
              sourceType: 'module',
              plugins: [],
            });
            // Positions parsed from the block alone point anywhere in the
            // module; map the whole factory to its template instead.
            t.traverseFast(ast.program, node => {
              node.loc = block.loc;
              for (const c of [
                ...(node.leadingComments ?? []),
                ...(node.innerComments ?? []),
                ...(node.trailingComments ?? []),
              ])
                c.loc = block.loc ?? undefined;
            });
            if (ast.program?.body) {
              statementsToInject.push(...ast.program.body);
            }
          }

          if (statementsToInject.length === 0) return;

          // Find insertion point: after directive prologues and import declarations.
          // Two-phase scan: first skip all consecutive directives, then all imports.
          let insertIndex = 0;
          const bodyForFactory = path.node.body;
          while (
            insertIndex < bodyForFactory.length &&
            t.isExpressionStatement(bodyForFactory[insertIndex]) &&
            t.isStringLiteral(
              (bodyForFactory[insertIndex] as t.ExpressionStatement).expression
            )
          ) {
            insertIndex++;
          }
          insertIndex = afterLeadingImports(bodyForFactory, insertIndex);

          path.node.body.splice(insertIndex, 0, ...statementsToInject);

          // 3. Strip unused `html` import when all html`` tags were AOT-compiled.
          //    This enables Rollup to tree-shake html() → parseHtml → parse5 entirely.
          //    Safety: use Babel binding analysis (scope.crawl + getBinding) to verify
          //    the html identifier has no remaining references after AOT transforms.
          //    This covers all non-tagged-template usages: html(), const t = html, etc.
          if (
            enableAot &&
            totalHtmlTagsFound > 0 &&
            totalHtmlTagsFound === totalHtmlTagsAotCompiled &&
            pithyCoreHtmlLocalNames.size > 0
          ) {
            // Re-crawl scope to get accurate reference counts after AOT transforms
            path.scope.crawl();
            const unreferenced = new Set(
              [...pithyCoreHtmlLocalNames].filter(
                name => !(path.scope.getBinding(name)?.references ?? 0)
              )
            );

            for (let i = path.node.body.length - 1; i >= 0; i--) {
              const stmt = path.node.body[i];
              if (!t.isImportDeclaration(stmt) || stmt.importKind === 'type')
                continue;

              // Only strip html from @pithyjs/core — never touch other packages (e.g., lit)
              if (stmt.source.value !== '@pithyjs/core') continue;

              const kept = stmt.specifiers.filter(
                s => !(importsHtml(s) && unreferenced.has(s.local.name))
              );
              if (kept.length === stmt.specifiers.length) continue;
              stmt.specifiers = kept;
              // If no specifiers remain, remove the entire import declaration
              if (kept.length === 0) {
                path.node.body.splice(i, 1);
              }
            }
          }
        },
      },

      TaggedTemplateExpression(path) {
        // Core's `html`: its import, a binding holding it, or a bare `html`.
        const tag = unwrapTs(path.node.tag);
        if (
          enableAot &&
          seeingThrough(MAYBE, () => isCoreHtmlMember(path, tag))
        ) {
          reportJitFallback(path, NAMESPACE_HTML);
          return;
        }
        const tagName = t.isIdentifier(tag) ? tag.name : null;
        if (!tagName) return;
        const binding = path.scope.getBinding(tagName);
        const origin = binding ? coreHtmlOrigin(binding) : null;
        // It may hold another renderer: keep the tag as written.
        if (origin === 'maybe') {
          if (enableAot) reportJitFallback(path, GUARDED_HTML);
          return;
        }
        if (
          origin === null &&
          (foreignHtmlLocalNames.has(tagName) ||
            (pithyCoreHtmlLocalNames.size > 0
              ? !pithyCoreHtmlLocalNames.has(tagName) ||
                binding?.kind !== 'module'
              : tagName !== 'html' || (binding && !isAmbient(binding))))
        )
          return;

        totalHtmlTagsFound++;

        const quasi = path.node.quasi;
        const templateStr = quasi.quasis
          .map(q => q.value.cooked ?? q.value.raw)
          .join('');

        // Warn about lowercase component tags used for imported components
        if (importedIdentifiers.size > 0) {
          warnOnLowercaseComponentTags(templateStr, importedIdentifiers);
        }

        const trees = parseComponentTemplate(templateStr, importedIdentifiers);
        // Under AOT an empty template compiles to an empty factory, as the
        // call form does, and `${expr}` alone reaches the fallback report.
        if (trees.length === 0 && !enableAot) return;

        const reportTrees =
          quasi.expressions.length === 0
            ? trees
            : parseComponentTemplate(
                quasi.quasis
                  .map(q => q.value.cooked ?? q.value.raw)
                  .join(TEMPLATE_HOLE),
                importedIdentifiers,
                true
              );
        const contextObject = buildContextObject(path, trees, reportTrees);

        // ── AOT codegen path ──────────────────────────────────────────────
        if (enableAot && origin === 'loaded') {
          reportJitFallback(path, GUARDED_HTML);
        } else if (enableAot && !aotDisabledByCollision) {
          // Templates with ${expr} expressions can't be AOT-compiled safely.
          // PithyJS uses {{ expr }} syntax, not ${}, so this is an edge case guard.
          if (quasi.expressions.length > 0) {
            // Fall through to non-AOT path below
            reportJitFallback(
              path,
              `Template contains \${expr} expressions — skipping AOT. ` +
                `Refactor to {{ expr }} syntax for AOT compilation.`
            );
          } else if (emitFactory(path, trees, templateStr, contextObject)) {
            return;
          }
        } else if (enableAot) {
          reportCollision(path);
        }

        // ── Non-AOT path (original behavior) ─────────────────────────────
        const runtimeCall = t.callExpression(path.node.tag, [
          quasi,
          contextObject,
        ]);
        rewrittenCalls.add(runtimeCall);
        path.replaceWith(runtimeCall);
      },

      OptionalCallExpression(path) {
        if (!enableAot) return;
        const callee = unwrapTs(path.node.callee);
        const binding = t.isIdentifier(callee)
          ? path.scope.getBinding(callee.name)
          : undefined;
        if (
          seeingThrough(
            MAYBE,
            () =>
              isCoreHtmlMember(path, callee) ||
              (!!binding && isCoreHtmlCallee(binding))
          )
        ) {
          reportJitFallback(
            path,
            '`html?.()` cannot be compiled ahead of time — call `html()`.'
          );
        }
      },

      CallExpression(path) {
        if (rewrittenCalls.has(path.node)) return;
        const callee = unwrapTs(path.node.callee);
        if (
          enableAot &&
          seeingThrough(MAYBE, () => isCoreHtmlMember(path, callee))
        ) {
          reportJitFallback(path, NAMESPACE_HTML);
          return;
        }
        if (!t.isIdentifier(callee)) return;
        const binding = path.scope.getBinding(callee.name);
        const origin = binding ? coreHtmlOrigin(binding) : null;
        if (origin === 'maybe') {
          if (enableAot) reportJitFallback(path, GUARDED_HTML);
          return;
        }
        if (origin !== 'core' && origin !== 'loaded') return;

        const [rawTemplateArg, contextArg, cssArg] = path.node.arguments;
        const templateArg = unwrapTs(rawTemplateArg);
        const templateStr = t.isStringLiteral(templateArg)
          ? templateArg.value
          : t.isTemplateLiteral(templateArg) &&
              templateArg.expressions.length === 0
            ? templateArg.quasis
                .map(q => q.value.cooked ?? q.value.raw)
                .join('')
            : null;
        const context = contextLiteral(path, contextArg);
        const componentNames = declaredComponents(context);

        if (templateStr !== null) {
          reportCallFormAttrs(
            path,
            templateStr,
            componentNames,
            contextStaysInHtmlCalls(path, contextArg) ? context : null,
            quoteForCallForm(path, templateArg)
          );
        }

        if (!enableAot) return;
        if (origin === 'loaded') {
          reportJitFallback(path, GUARDED_HTML);
          return;
        }
        if (aotDisabledByCollision) {
          reportCollision(path);
          return;
        }

        totalHtmlTagsFound++;

        if (templateStr === null) {
          reportJitFallback(
            path,
            `html() is called with a template that is not a string literal — skipping AOT. ` +
              `Pass the template as a literal.`
          );
          return;
        }

        if (cssArg !== undefined && !isAbsentCss(cssArg)) {
          reportJitFallback(
            path,
            `html() is called with a css argument — skipping AOT.`
          );
          return;
        }

        if (contextArg && !context) {
          reportJitFallback(
            path,
            `html() is called with a second argument that is not an object literal, so it may be a css string or a context the build cannot read — skipping AOT. ` +
              `Pass the context as an object literal, inline or bound by const.`
          );
          return;
        }

        try {
          warnOnLowercaseComponentTags(templateStr, componentNames);
        } catch (err) {
          reportJitFallback(
            path,
            `html() template has a tag that cannot be resolved to a component at build time — skipping AOT. ` +
              `Name the component in a literal \`__importedIdentifiers: new Set([...])\` in the context. ` +
              (err instanceof Error ? err.message : String(err))
          );
          return;
        }

        emitFactory(
          path,
          parseComponentTemplate(templateStr, componentNames),
          templateStr,
          t.isExpression(contextArg) ? contextArg : t.objectExpression([])
        );
      },
    },
  };

  function isAbsentCss(cssArg: t.Node): boolean {
    const css = unwrapTs(cssArg);
    return (
      t.isIdentifier(css, { name: 'undefined' }) ||
      t.isNullLiteral(css) ||
      t.isStringLiteral(css, { value: '' }) ||
      t.isUnaryExpression(css, { operator: 'void' })
    );
  }

  function contextLiteral(
    path: NodePath,
    contextArg: t.Node | undefined
  ): t.ObjectExpression | null {
    const arg = unwrapTs(contextArg);
    if (t.isObjectExpression(arg)) return arg;
    if (!t.isIdentifier(arg)) return null;
    const binding = path.scope.getBinding(arg.name);
    if (binding?.kind !== 'const' || !binding.path.isVariableDeclarator())
      return null;
    if (!t.isIdentifier(binding.path.node.id)) return null;
    const init = unwrapTs(binding.path.node.init);
    return t.isObjectExpression(init) ? init : null;
  }

  function declaredComponents(literal: t.ObjectExpression | null): Set<string> {
    const names = new Set<string>();
    if (!literal) return names;
    for (const prop of literal.properties) {
      if (t.isSpreadElement(prop)) {
        names.clear();
        continue;
      }
      if (prop.computed) continue;
      const key = t.isIdentifier(prop.key)
        ? prop.key.name
        : t.isStringLiteral(prop.key)
          ? prop.key.value
          : null;
      if (key !== '__importedIdentifiers') continue;
      names.clear();
      if (!t.isObjectProperty(prop)) continue;
      const value = unwrapTs(prop.value);
      if (
        !t.isNewExpression(value) ||
        !t.isIdentifier(unwrapTs(value.callee), { name: 'Set' })
      )
        continue;
      const list = unwrapTs(value.arguments[0]);
      if (!t.isArrayExpression(list)) continue;
      for (const element of list.elements) {
        const entry = unwrapTs(element);
        if (t.isStringLiteral(entry)) names.add(entry.value);
      }
    }
    return names;
  }

  function sourceFile(path: NodePath): string | undefined {
    return (
      options?.filename ??
      (path.hub as { file?: { opts?: { filename?: string } } })?.file?.opts
        ?.filename
    );
  }

  function contextStaysInHtmlCalls(
    path: NodePath,
    contextArg: t.Node | undefined
  ): boolean {
    const arg = unwrapTs(contextArg);
    if (!t.isIdentifier(arg)) return true;
    const binding = path.scope.getBinding(arg.name);
    if (!binding) return true;
    // AOT rewrites earlier html() calls into factory calls that receive the
    // same context, so classify the references once, before any rewrite.
    let stays = contextsInHtmlCalls.get(binding);
    if (stays === undefined) {
      stays = binding.referencePaths.every(reference => {
        if (reference.findParent(p => p.isTSTypeQuery())) return true;
        const call = reference.findParent(
          p => unwrapTs(p.node) !== reference.node
        )?.node;
        if (!t.isCallExpression(call)) return false;
        const callee = unwrapTs(call.callee);
        return (
          t.isIdentifier(callee) &&
          pithyCoreHtmlLocalNames.has(callee.name) &&
          reference.scope.getBinding(callee.name)?.kind === 'module' &&
          unwrapTs(call.arguments[1]) === reference.node
        );
      });
      contextsInHtmlCalls.set(binding, stays);
    }
    return stays;
  }

  function contextKeys(literal: t.ObjectExpression | null): Set<string> | null {
    if (!literal) return null;
    const keys = new Set<string>();
    for (const prop of literal.properties) {
      if (t.isSpreadElement(prop) || prop.computed) return null;
      if (t.isIdentifier(prop.key)) keys.add(prop.key.name);
      else if (t.isStringLiteral(prop.key)) keys.add(prop.key.value);
    }
    return keys;
  }

  function parseComponentTemplate(
    templateStr: string,
    componentNames: Set<string>,
    quiet = false
  ): PithyNode[] {
    // `importedIdentifiers` is what makes component tags components at all;
    // `withSource: false` keeps interpolation scanning on parse5's decoded
    // text, because codegen locates interpolations with indexOf(interp.raw)
    // against decoded textContent and a raw source slice would carry entities.
    return parseTemplate(templateStr, parseFragment, {
      importedIdentifiers: componentNames,
      withSource: false,
      quiet,
    }).nodes;
  }

  function buildContextObject(
    path: NodePath,
    trees: PithyNode[],
    reportTrees: PithyNode[]
  ): t.ObjectExpression {
    // Collect identifiers referenced by expressions in the template
    const { usedIdentifiers, attrReports } = collectIdentifiers(trees);

    const tsNames = declaredTsValueNames(path);
    const reports =
      reportTrees === trees
        ? attrReports
        : collectIdentifiers(reportTrees, true).attrReports.filter(
            ({ attr, value }) =>
              !attr.includes(TEMPLATE_HOLE) && !value.includes(TEMPLATE_HOLE)
          );
    for (const report of reports) {
      warnOnStringLikeComponentAttr(
        path,
        report,
        name => hasValueBinding(path, name) || tsNames.has(name),
        quoteForTemplateSource,
        'no binding in this module'
      );
    }

    // Compute which imported identifiers are actually used as components
    const usedComponents = new Set<string>();
    const collectComponents = (node: PithyNode) => {
      if (node.type === 'element' && node.isComponent && node.originalTagName) {
        usedComponents.add(node.originalTagName);
      }
      for (const child of node.children ?? []) collectComponents(child);
    };
    for (const tree of trees) collectComponents(tree);

    const filteredUsed = [...usedIdentifiers].filter(
      id => !RESERVED_LOCAL_EVENT_NAMES.has(id)
    );

    return t.objectExpression([
      // Only hoist filtered used identifiers
      ...filteredUsed.map(id =>
        t.objectProperty(t.identifier(id), t.identifier(id), false, true)
      ),
      // Add only the components that are actually used in the template
      ...[...usedComponents].map(id =>
        t.objectProperty(t.identifier(id), t.identifier(id), false, true)
      ),
      // Add imported identifiers as a special property for downstream checks
      t.objectProperty(
        t.identifier('__importedIdentifiers'),
        t.newExpression(t.identifier('Set'), [
          t.arrayExpression(
            [...importedIdentifiers].map(id => t.stringLiteral(id))
          ),
        ])
      ),
    ]);
  }

  function collectIdentifiers(
    trees: PithyNode[],
    quiet = false
  ): {
    usedIdentifiers: Set<string>;
    attrReports: ComponentAttrReport[];
  } {
    const usedIdentifiers = new Set<string>();
    const attrReports: ComponentAttrReport[] = [];
    for (const tree of trees) {
      const ids = extractUsedIdentifiers(
        tree,
        componentScopes,
        report => attrReports.push(report),
        quiet
      );
      ids.forEach(id => usedIdentifiers.add(id));
    }
    return { usedIdentifiers, attrReports };
  }

  function quoteForCallForm(
    path: NodePath,
    templateArg: t.Node | null
  ): (value: string) => string {
    if (sourceFile(path)?.endsWith('.pithy')) return quoteForHtmlSource;
    const raw = templateArg?.extra?.raw;
    if (typeof raw !== 'string') return quoteForTemplateSource;
    return raw.startsWith("'")
      ? quoteForSingleQuotedSource
      : quoteForDoubleQuotedSource;
  }

  function reportCallFormAttrs(
    path: NodePath,
    templateStr: string,
    componentNames: Set<string>,
    context: t.ObjectExpression | null,
    quote: (value: string) => string
  ): void {
    if (componentNames.size === 0) return;
    const keys = contextKeys(context);
    const isDeclared: DeclaredName = name =>
      keys === null ||
      keys.has(name) ||
      (path.scope.hasBinding(name) && !path.scope.getBinding(name));
    const trees = parseComponentTemplate(templateStr, componentNames, true);
    for (const report of collectIdentifiers(trees, true).attrReports) {
      warnOnStringLikeComponentAttr(
        path,
        report,
        isDeclared,
        quote,
        'no entry in the html() context'
      );
    }
  }

  function warnOnStringLikeComponentAttr(
    path: NodePath,
    { tag, attr, value, names, parsed, expression, error }: ComponentAttrReport,
    isDeclared: DeclaredName,
    quote: (value: string) => string,
    missing: string
  ): void {
    if (warnsOnComponentProp(attr, value)) return;
    let outcome = `does not parse (Failed to parse expression: ${error}), so the attribute is dropped`;
    let unbound: string[] = [];
    if (parsed) {
      const collected = new Set(names);
      const candidates = expression ? stringLikeNames(expression) : null;
      unbound = [...new Set(candidates ?? [])].filter(
        name => collected.has(name) && !isDeclared(name)
      );
      if (unbound.length === 0) return;
      outcome = `reads ${unbound.map(n => `\`${n}\``).join(', ')}, which ${unbound.length === 1 ? 'has' : 'have'} ${missing}, so unless an SSR or parent component context supplies it, it throws or reads a browser global at runtime`;
    }

    const fix =
      parsed || !/[()[\]{};=]/.test(value) ? `${attr}=${quote(value)}` : null;
    const advice = fix ? ` To pass a string, quote it: ${fix}.` : '';

    const file = sourceFile(path) ?? null;
    const loc = path.node.loc?.start;
    const where = file
      ? ` (${file}${loc ? `:${loc.line}:${loc.column + 1}` : ''})`
      : '';
    const finding: TemplateFinding = {
      kind: parsed ? 'unbound' : 'unparsed',
      tag,
      attr,
      value,
      unbound,
      error: parsed ? null : (error ?? null),
      fix,
      file,
      line: loc?.line ?? null,
      column: loc ? loc.column + 1 : null,
      message: `[pithy] <${tag} ${attr}="${value}">: a component attribute is a JavaScript expression, and this one ${outcome}.${advice}${where}`,
    };
    if (options?.onFinding) options.onFinding(finding);
    else console.warn(finding.message);
  }

  // Strict: a reference to core's `html` that no template consumed, such as
  // `const h = html`, would still need the runtime compiler. The generated
  // `.pithy` context is exempt: it lists every script binding.
  function reportLeftoverHtml(program: NodePath<t.Program>): void {
    if (pithyCoreHtmlLocalNames.size === 0) return;
    program.scope.crawl();
    for (const name of pithyCoreHtmlLocalNames) {
      const ref = program.scope
        .getBinding(name)
        ?.referencePaths.find(
          r => !r.findParent(p => p.isTSType()) && !isPithyContextEntry(r)
        );
      if (ref) {
        reportJitFallback(
          ref,
          `\`${name}\` from @pithyjs/core is used other than as a template tag ` +
            `or a literal call, so it cannot be compiled ahead of time.`
        );
      }
    }
  }

  // Only a module compiled from a `.pithy` file has a generated context.
  function isPithyContextEntry(ref: NodePath): boolean {
    const decl = ref.parentPath?.parentPath?.parentPath;
    return (
      /\.pithy(?:$|\?)/.test(options?.filename ?? '') &&
      ref.key === 'value' &&
      !!ref.parentPath?.isObjectProperty() &&
      !!decl?.isVariableDeclarator() &&
      t.isIdentifier(decl.node.id, { name: '__pithy_ctx' })
    );
  }

  // 'core': compile it. 'loaded': core's `html` once a recoverable load
  // succeeded. 'maybe': a recovery may have put another renderer there.
  function coreHtmlOrigin(
    binding: Binding
  ): 'core' | 'loaded' | 'maybe' | null {
    if (isCoreHtmlCallee(binding)) return 'core';
    if (seeingThrough(LOADED, () => isCoreHtmlCallee(binding))) return 'loaded';
    if (seeingThrough(MAYBE, () => isCoreHtmlCallee(binding))) return 'maybe';
    return null;
  }

  // The core `html` import, or a binding holding core's `html`.
  function isCoreHtmlCallee(binding: Binding): boolean {
    return binding.kind === 'module'
      ? pithyCoreHtmlLocalNames.has(binding.identifier.name)
      : isCoreHtmlBinding(binding);
  }

  // The program already warned once; strict mode fails on each template.
  function reportCollision(path: NodePath): void {
    if (!options?.strictAot) return;
    reportJitFallback(
      path,
      `A module binding named "${collidingName}" disables AOT for this file — ` +
        `rename it.`
    );
  }

  function reportJitFallback(path: NodePath, reason: string): void {
    const where = options?.filename ? ` (${options.filename})` : '';
    if (options?.strictAot) {
      throw path.buildCodeFrameError(
        `[pithy:aot:jit-fallback] ${reason}${where}`
      );
    }
    console.warn(
      `[pithy:aot:jit-fallback] ${reason} ` +
        `The template will throw at runtime unless the app calls loadJITCompiler() at startup.${where}`
    );
  }

  function emitFactory(
    path: NodePath,
    trees: PithyNode[],
    templateStr: string,
    context: t.Expression
  ): boolean {
    try {
      // Generate deterministic hash from template content
      const rawHash = createHash('sha256')
        .update(templateStr)
        .digest('hex')
        .slice(0, 8);
      const count = aotHashCounter.get(rawHash) ?? 0;
      const hash = count > 0 ? `${rawHash}_${count}` : rawHash;

      // Generate scope ID from filename (or fall back to hash)
      const filename =
        options?.filename ??
        (path.hub as { file?: { opts?: { filename?: string } } })?.file?.opts
          ?.filename ??
        '';
      const scopeId = filename
        ? generateScopeId(filename)
        : `pithy-${rawHash.slice(0, 6)}`;

      // Call AOT codegen
      const aotResult = generateDomFactory(trees, hash, scopeId, {
        templateComponents,
        declareSlots: true,
        nodeSafeDevGuard: options?.nodeSafeDevGuard,
      });

      // Only increment counter after successful codegen — if codegen
      // throws, the hash slot stays available for the next attempt.
      aotHashCounter.set(rawHash, count + 1);

      // Accumulate factory code for Program.exit injection
      aotFactoryBlocks.push({
        code: aotResult.code,
        loc: path.node.loc ?? null,
      });
      // Detect actual applyBindings call sites rather than any occurrence of the
      // identifier name. This avoids false positives from template text that may
      // contain the string "__applyBindings" inside HTML or attribute values.
      if (aotResult.code.includes('return __applyBindings(')) {
        aotNeedsApplyBindings = true;
      }
      if (DUP_SLOT_DESCRIPTOR.test(aotResult.code)) aotNeedsSlotDup = true;

      totalHtmlTagsAotCompiled++;

      path.replaceWith(
        t.callExpression(t.identifier(aotResult.factoryName), [context])
      );
      return true;
    } catch (err) {
      reportJitFallback(
        path,
        `Codegen failed — skipping AOT. ` +
          (err instanceof Error ? err.message : String(err))
      );
      return false;
    }
  }
}
