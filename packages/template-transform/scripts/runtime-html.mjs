// Finds what in an emitted ES module can still reach core's runtime `html`,
// by binding rather than by spelling. Fails closed: anything it cannot prove
// safe is reported.
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const traverse = _traverse.default ?? _traverse;
const isCore = spec =>
  spec === '@pithyjs/core' || spec.startsWith('@pithyjs/core/');
const keyName = node =>
  node.type === 'Identifier'
    ? node.name
    : node.type === 'StringLiteral'
      ? node.value
      : null;

// A property's statically known name.
const propName = node =>
  !node.computed
    ? node.property.name
    : node.property.type === 'StringLiteral'
      ? node.property.value
      : node.property.type === 'TemplateLiteral' &&
          node.property.expressions.length === 0
        ? node.property.quasis[0].value.cooked
        : null;

// Node builtins: their ids, the exports that are the builtin itself, and
// the global that is.
const builtins = {
  module: { id: /^(node:)?module$/, self: /^(default|Module)$/ },
  process: { id: /^(node:)?process$/, self: /^default$/, global: 'process' },
};
// A variable's declarator, once per walk: `seen` stops a cycle of aliases.
function declarator(path, seen) {
  const b = path.scope.getBinding(path.node.name)?.path;
  if (!b?.isVariableDeclarator() || seen.has(b.node)) return null;
  seen.add(b.node);
  return b;
}
const unwrap = path =>
  path?.isSequenceExpression() ? unwrap(path.get('expressions').at(-1)) : path;
const isCall = path =>
  !!path?.isCallExpression() || !!path?.isOptionalCallExpression();
const isMember = path =>
  !!path?.isMemberExpression() || !!path?.isOptionalMemberExpression();
// What a callback returns: an arrow's expression body or a lone `return`.
function returned(fn) {
  if (!fn?.isFunction()) return null;
  const body = fn.get('body');
  if (!body.isBlockStatement()) return body;
  const [only] = body.get('body');
  return body.node.body.length === 1 && only.isReturnStatement()
    ? only.get('argument')
    : null;
}

// tslib, imported whole or required.
function isTslib(path, seen) {
  path = unwrap(path);
  if (!path?.isIdentifier()) return false;
  const b = path.scope.getBinding(path.node.name)?.path;
  if (b?.isImportNamespaceSpecifier() || b?.isImportDefaultSpecifier())
    return b.parent.source.value === 'tslib';
  const d = declarator(path, seen);
  const init = d?.node.id.type === 'Identifier' && unwrap(d.get('init'));
  return (
    !!init &&
    isCall(init) &&
    !!init.get('arguments')[0]?.isStringLiteral({ value: 'tslib' }) &&
    isRequire(init.get('callee'), seen)
  );
}

// The global object, not a local of the same name.
const isGlobalObject = path =>
  !!path?.isIdentifier() &&
  /^global(This)?$/.test(path.node.name) &&
  !path.scope.hasBinding(path.node.name, true);

// A Node builtin: imported whole, required, the global, got from
// `process.getBuiltinModule`, wrapped by tsc's `__importStar`/
// `__importDefault`, or read as one of its `self` exports.
function isBuiltin(kind, path, seen = new Set()) {
  const { id, self, global } = builtins[kind];
  // Whether `key` read off `object` is the builtin: `module.Module`,
  // `globalThis.process`.
  const isOwn = (key, object) =>
    !!key &&
    ((key === global && isGlobalObject(unwrap(object))) ||
      (self.test(key) && isBuiltin(kind, object, seen)));
  path = unwrap(path);
  if (!path?.node) return false;
  if (path.isIdentifier()) {
    const b = path.scope.getBinding(path.node.name)?.path;
    if (!b) return path.node.name === global;
    if (
      b.isImportNamespaceSpecifier() ||
      b.isImportDefaultSpecifier() ||
      (b.isImportSpecifier() && self.test(keyName(b.node.imported) ?? ''))
    )
      return id.test(b.parent.source.value);
    const d = declarator(path, seen);
    if (!d) return false;
    const { id: target } = d.node;
    const init = d.get('init');
    if (target.type === 'Identifier') return isBuiltin(kind, init, seen);
    if (target.type !== 'ObjectPattern') return false;
    const key = target.properties
      .filter(
        p =>
          p.type === 'ObjectProperty' &&
          p.value.type === 'Identifier' &&
          p.value.name === path.node.name
      )
      .map(p => keyName(p.key))[0];
    return isOwn(key, init);
  }
  if (isMember(path)) return isOwn(propName(path.node), path.get('object'));
  // await import('node:module'), or tsc's CommonJS lowering of it,
  // `await Promise.resolve().then(() => __importStar(require('node:module')))`.
  if (path.isAwaitExpression()) {
    const arg = path.get('argument');
    if (
      isCall(arg) &&
      isMember(arg.get('callee')) &&
      propName(arg.node.callee) === 'then'
    )
      return isBuiltin(kind, returned(arg.get('arguments')[0]), seen);
    const source = arg.isImportExpression()
      ? arg.node.source
      : arg.isCallExpression() && arg.node.callee.type === 'Import'
        ? arg.node.arguments[0]
        : null;
    return source?.type === 'StringLiteral' && id.test(source.value);
  }
  if (!isCall(path)) return false;
  const [arg] = path.get('arguments');
  const callee = path.get('callee');
  const named = !!arg?.isStringLiteral() && id.test(arg.node.value);
  if (isExport('getBuiltinModule', 'process', callee, seen)) return named;
  const helper = /^__import(Star|Default)$/;
  // Inline helpers, or tslib's with `importHelpers`.
  if (
    (callee.isIdentifier() && helper.test(callee.node.name)) ||
    (isMember(callee) &&
      helper.test(propName(callee.node) ?? '') &&
      isTslib(callee.get('object'), seen))
  )
    return isBuiltin(kind, arg, seen);
  return named && isRequire(callee);
}

// The builtin's export `name`, by any of the shapes ESM and tsc's CommonJS
// output give it.
function isExport(name, kind, path, seen = new Set()) {
  path = unwrap(path);
  if (!path?.node) return false;
  if (isMember(path))
    return (
      propName(path.node) === name && isBuiltin(kind, path.get('object'), seen)
    );
  if (!path.isIdentifier()) return false;
  const imported = path.scope.getBinding(path.node.name)?.path;
  if (imported?.isImportSpecifier())
    return (
      keyName(imported.node.imported) === name &&
      builtins[kind].id.test(imported.parent.source.value)
    );
  const b = declarator(path, seen);
  if (!b) return false;
  if (b.node.id.type === 'Identifier')
    return isExport(name, kind, b.get('init'), seen);
  // const { createRequire } = require('node:module')
  return (
    b.node.id.type === 'ObjectPattern' &&
    b.node.id.properties.some(
      p =>
        p.type === 'ObjectProperty' &&
        p.value.type === 'Identifier' &&
        p.value.name === path.node.name &&
        keyName(p.key) === name
    ) &&
    isBuiltin(kind, b.get('init'), seen)
  );
}

const isCreateRequireCall = (path, seen) =>
  isCall(path) && isExport('createRequire', 'module', path.get('callee'), seen);

// `require` read off CommonJS's own `module`, one with no binding in the
// file, by any static spelling.
const isModuleRequire = path =>
  isMember(path) &&
  propName(path.node) === 'require' &&
  path.get('object').isIdentifier({ name: 'module' }) &&
  !path.scope.hasBinding('module');

// A CommonJS loader: the global `require`, `module.require`, one
// `createRequire` returned, a bound copy of one, or an alias of any. A local
// function or method named `require` is not one.
function isRequire(path, seen = new Set()) {
  path = unwrap(path);
  if (!path?.node) return false;
  if (isCreateRequireCall(path, seen) || isModuleRequire(path)) return true;
  if (isCall(path)) {
    const callee = path.get('callee');
    return (
      isMember(callee) &&
      propName(callee.node) === 'bind' &&
      isRequire(callee.get('object'), seen)
    );
  }
  if (!path.isIdentifier()) return false;
  if (!path.scope.getBinding(path.node.name))
    return path.node.name === 'require';
  const d = declarator(path, seen);
  return (
    !!d && d.node.id.type === 'Identifier' && isRequire(d.get('init'), seen)
  );
}

// Whether `path` is written: an assignment or loop target, directly or
// inside a destructuring pattern, an update or a delete.
function isWritten(path) {
  let p = path;
  for (;;) {
    const q = p.parentPath;
    if (
      q.isObjectProperty() &&
      p.key === 'value' &&
      q.parentPath.isObjectPattern()
    )
      p = q.parentPath;
    else if (
      q.isArrayPattern() ||
      q.isRestElement() ||
      (q.isAssignmentPattern() && p.key === 'left')
    )
      p = q;
    else break;
  }
  const parent = p.parentPath;
  return (
    ((parent.isAssignmentExpression() ||
      parent.isForOfStatement() ||
      parent.isForInStatement()) &&
      p.key === 'left') ||
    parent.isUpdateExpression() ||
    parent.isUnaryExpression({ operator: 'delete' })
  );
}

// A reference to a dynamic import's binding is safe only as a non-computed
// read of a property other than `html`.
function safeNamespaceRead(ref) {
  const parent = ref.parentPath;
  return (
    parent.isMemberExpression({ object: ref.node, computed: false }) &&
    parent.node.property.name !== 'html' &&
    !isWritten(parent)
  );
}

/**
 * @param {string} code - An emitted module.
 * @param {{ script?: boolean }} [options] - `script` allows CommonJS.
 * @returns {string[]} One message per use that may reach core's `html`.
 */
export function runtimeHtmlUses(code, { script = false } = {}) {
  const ast = parse(code, { sourceType: script ? 'unambiguous' : 'module' });
  const found = [];
  const at = (node, what) =>
    found.push(`${node.loc.start.line}:${node.loc.start.column + 1} ${what}`);
  traverse(ast, {
    ImportDeclaration(path) {
      if (!isCore(path.node.source.value)) return;
      for (const spec of path.get('specifiers')) {
        const local = spec.node.local.name;
        if (spec.isImportNamespaceSpecifier())
          at(spec.node, `namespace import of ${path.node.source.value}`);
        else if (
          spec.isImportDefaultSpecifier() ||
          keyName(spec.node.imported) === 'default'
        )
          at(spec.node, `default import of ${path.node.source.value}`);
        else if (keyName(spec.node.imported) === 'html') {
          const refs = path.scope.getBinding(local)?.referencePaths ?? [];
          for (const ref of refs)
            at(ref.node, `reference to core's html (imported as ${local})`);
        }
      }
    },
    ExportAllDeclaration(path) {
      if (isCore(path.node.source.value))
        at(path.node, `export * from ${path.node.source.value}`);
    },
    ExportNamedDeclaration(path) {
      if (!path.node.source || !isCore(path.node.source.value)) return;
      for (const spec of path.node.specifiers) {
        const name =
          spec.type === 'ExportNamespaceSpecifier' ? '*' : keyName(spec.local);
        if (name === 'html' || name === '*' || name === 'default')
          at(
            spec,
            `re-export of ${name === '*' ? 'the namespace' : name} from ${path.node.source.value}`
          );
      }
    },
    'CallExpression|OptionalCallExpression'(path) {
      const { callee, arguments: args } = path.node;
      const spec = args[0]?.type === 'StringLiteral' ? args[0].value : null;
      if (callee.type === 'Import') checkDynamic(path, args[0]);
      else if (isRequire(path.get('callee')) && (spec === null || isCore(spec)))
        at(path.node, `require of ${spec ?? 'a computed specifier'}`);
      if (isCreateRequireCall(path)) checkLoader(path);
    },
    Identifier(path) {
      if (
        path.node.name === 'require' &&
        path.isReferencedIdentifier() &&
        !path.scope.getBinding('require')
      )
        checkLoader(path);
    },
    'MemberExpression|OptionalMemberExpression'(path) {
      if (isModuleRequire(path)) checkLoader(path);
    },
    ImportExpression(path) {
      checkDynamic(path, path.node.source);
    },
  });

  // Calls of a loader are checked where they are; any other use passes it
  // where they cannot be.
  function checkLoader(path, seen = new Set()) {
    let p = path;
    while (
      p.parentPath.isSequenceExpression() &&
      p.parentPath.node.expressions.at(-1) === p.node
    )
      p = p.parentPath;
    const parent = p.parentPath;
    if (isCall(parent) && parent.node.callee === p.node) return;
    if (parent.isUnaryExpression({ operator: 'typeof' })) return;
    if (isMember(parent) && parent.node.object === p.node) {
      const name = propName(parent.node);
      const call = parent.parentPath;
      if (name === 'bind' && isCall(call) && call.node.callee === parent.node)
        return checkLoader(call, seen);
      // `require.resolve`, `require.cache`: reads that load nothing.
      if (
        name &&
        !['call', 'apply', 'bind'].includes(name) &&
        !isWritten(parent)
      )
        return;
    }
    if (
      parent.isVariableDeclarator({ init: p.node }) &&
      parent.node.id.type === 'Identifier'
    ) {
      if (seen.has(parent.node)) return;
      seen.add(parent.node);
      const binding = parent.scope.getBinding(parent.node.id.name);
      for (const ref of binding?.referencePaths ?? []) checkLoader(ref, seen);
      return;
    }
    at(
      p.node,
      'a module loader used other than by a call, where its calls cannot be checked'
    );
  }

  function checkDynamic(path, source) {
    if (source?.type !== 'StringLiteral')
      return at(path.node, 'import() of a computed specifier');
    if (!isCore(source.value)) return;
    let p = path;
    if (p.parentPath.isAwaitExpression()) p = p.parentPath;
    const decl = p.parentPath;
    if (
      !decl.isVariableDeclarator({ init: p.node }) ||
      decl.node.id.type !== 'Identifier' ||
      decl.parent.kind !== 'const'
    )
      return at(path.node, `import(${source.value}) not bound to a const`);
    const binding = decl.scope.getBinding(decl.node.id.name);
    if (!binding)
      return at(path.node, `import(${source.value}) with no binding`);
    const unsafe = binding.referencePaths.filter(
      ref => !safeNamespaceRead(ref)
    );
    for (const ref of unsafe)
      at(
        ref.node,
        `use of import(${source.value}) other than a read of a non-html property`
      );
    if (p === path) at(path.node, `import(${source.value}) not awaited`);
  }

  return found;
}

const walk = dir =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]
  );

/**
 * Runs {@link runtimeHtmlUses} over every `.js`, `.mjs` and `.cjs` file under
 * `dir`.
 * @param {string} dir
 * @param {string} [base] - What reported paths are relative to.
 * @returns {string[]} `<path>:<line>:<column> <message>` per use.
 */
export function runtimeHtmlUsesIn(dir, base = dir) {
  return walk(dir)
    .filter(f => /\.[cm]?js$/.test(f))
    .flatMap(f =>
      runtimeHtmlUses(readFileSync(f, 'utf8'), {
        script: f.endsWith('.cjs'),
      }).map(u => `${relative(base, f)}:${u}`)
    );
}
