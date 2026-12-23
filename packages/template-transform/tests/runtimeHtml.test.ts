import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  runtimeHtmlUses,
  runtimeHtmlUsesIn,
} from '../scripts/runtime-html.mjs';

describe('runtimeHtmlUses', () => {
  it.each([
    ['a module with no core import', 'export const a = 1;\n'],
    [
      'a named import other than html',
      "import { onDestroy } from '@pithyjs/core';\nonDestroy(() => {});\n",
    ],
    [
      'the import compiled factories use',
      'import { __applyBindings } from "@pithyjs/core/runtime/applyBindings";\nexport const f = __applyBindings;\n',
    ],
    [
      'an html import with no reference',
      "import { html } from '@pithyjs/core';\nexport const a = 1;\n",
    ],
    [
      "the router's module loader",
      "export async function load(x) {\n  const core = await import('@pithyjs/core');\n  return core.loadModule(x);\n}\n",
    ],
    [
      'a method named require on an ordinary object',
      'const registry = { require(id) { return id.toUpperCase(); } };\nexport const lookup = id => registry.require(id);\n',
    ],
    [
      'a require destructured from a local object',
      'const registry = { require(id) { return id.toUpperCase(); } };\nconst { require } = registry;\nexport const lookup = id => require(id);\n',
    ],
    [
      'a require method on a local named module',
      "const module = { require: id => id };\nexport const v = () => module.require('@pithyjs/core');\n",
    ],
    [
      'an import() of another package',
      "export const load = () => import('shiki');\n",
    ],
    [
      'aliases that only name each other',
      "export function v() {\n  const a = b;\n  const b = a;\n  return [a('@pithyjs/core'), b.createRequire('x')('@pithyjs/core')];\n}\n",
    ],
    [
      'createRequire from an awaited import of another module',
      "export async function v() {\n  const { createRequire } = await import('./module.js');\n  return createRequire('x')('@pithyjs/core');\n}\n",
    ],
    [
      'a createRequire method of another object',
      "const m = require('./module');\nconst loader = { createRequire: () => s => s };\nexport const v = () => [m.createRequire(1)('@pithyjs/core'), loader.createRequire()('@pithyjs/core')];\n",
    ],
    [
      'reads of a loader that load nothing',
      "import { createRequire } from 'node:module';\nconst load = createRequire(import.meta.url);\nexport const v = () => [typeof require, require.resolve('x'), load.resolve('y'), createRequire(import.meta.url).cache];\n",
    ],
    [
      'a bound loader called for another package',
      "import { createRequire } from 'node:module';\nconst load = createRequire(import.meta.url).bind(null);\nexport const v = () => load('shiki');\n",
    ],
    [
      'an __importStar method of another object',
      "const helpers = require('./helpers');\nconst M = helpers.__importStar(require('node:module'));\nexports.v = () => M.createRequire(__filename)('@pithyjs/core');\n",
    ],
    [
      'a Module class of another module',
      "import { Module } from './module.js';\nclass Local { static createRequire() { return s => s; } }\nexport const v = () => [Module.createRequire(1)('@pithyjs/core'), Local.createRequire()('@pithyjs/core')];\n",
    ],
    [
      'a builtin other than module from getBuiltinModule',
      "export const v = () => process.getBuiltinModule('fs').createRequire(1)('@pithyjs/core');\n",
    ],
    [
      'a getBuiltinModule method of a local process',
      "const process = { getBuiltinModule: () => ({ createRequire: () => s => s }) };\nexport const v = () => process.getBuiltinModule('module').createRequire(1)('@pithyjs/core');\n",
    ],
    [
      'getBuiltinModule on a process of another module',
      "import process from './process.js';\nimport { getBuiltinModule } from './process.js';\nexport const v = () => [process.getBuiltinModule('module').createRequire(1)('@pithyjs/core'), getBuiltinModule('module').createRequire(1)('@pithyjs/core')];\n",
    ],
    [
      'getBuiltinModule on the process of a local globalThis or global',
      "export const v = (globalThis, global) => [globalThis.process.getBuiltinModule('module').createRequire(1)('@pithyjs/core'), global.process.getBuiltinModule('module').createRequire(1)('@pithyjs/core')];\n",
    ],
    [
      'getBuiltinModule on another property of globalThis',
      "export const v = () => globalThis.host.getBuiltinModule('module').createRequire(1)('@pithyjs/core');\n",
    ],
  ])('accepts %s', (_, code) => {
    expect(runtimeHtmlUses(code)).toEqual([]);
  });

  it.each([
    [
      'a tagged template',
      "import { html } from '@pithyjs/core';\nexport const v = () => html`<p></p>`;\n",
      "reference to core's html (imported as html)",
    ],
    [
      'an aliased import passed on',
      "import { html as render } from '@pithyjs/core';\nexport const v = () => [render];\n",
      "reference to core's html (imported as render)",
    ],
    [
      'an import under a string name',
      "import { 'html' as render } from '@pithyjs/core';\nexport const v = render;\n",
      "reference to core's html (imported as render)",
    ],
    [
      'a namespace import',
      "import * as core from '@pithyjs/core';\nconst { html: render } = core;\nexport const v = () => render`<p></p>`;\n",
      'namespace import of @pithyjs/core',
    ],
    [
      'a namespace import of a subpath',
      "import * as rt from '@pithyjs/core/runtime';\nexport const v = rt;\n",
      'namespace import of @pithyjs/core/runtime',
    ],
    [
      'a default import',
      "import core from '@pithyjs/core';\nexport const v = core;\n",
      'default import of @pithyjs/core',
    ],
    [
      'a default import under its named spelling',
      "import { default as core } from '@pithyjs/core';\nexport const fn = core.html;\n",
      'default import of @pithyjs/core',
    ],
    [
      'a default import under its quoted spelling',
      "import { 'default' as core } from '@pithyjs/core';\nexport const fn = core.html;\n",
      'default import of @pithyjs/core',
    ],
    [
      'a re-export',
      "export { html as render } from '@pithyjs/core';\n",
      're-export of html from @pithyjs/core',
    ],
    [
      'a namespace re-export',
      "export * as core from '@pithyjs/core';\n",
      're-export of the namespace from @pithyjs/core',
    ],
    [
      'export *',
      "export * from '@pithyjs/core';\n",
      'export * from @pithyjs/core',
    ],
    [
      'a call on an awaited import',
      "export const v = async () => (await import('@pithyjs/core')).html('<p></p>', {});\n",
      'import(@pithyjs/core) not bound to a const',
    ],
    [
      'an html read off a dynamic import',
      "export const v = async () => {\n  const core = await import('@pithyjs/core');\n  return core.html;\n};\n",
      'use of import(@pithyjs/core) other than a read of a non-html property',
    ],
    [
      'a computed read off a dynamic import',
      "export const v = async k => {\n  const core = await import('@pithyjs/core');\n  return core[k];\n};\n",
      'use of import(@pithyjs/core) other than a read of a non-html property',
    ],
    [
      'a dynamic import passed on',
      "export const v = async f => {\n  const core = await import('@pithyjs/core');\n  return f(core);\n};\n",
      'use of import(@pithyjs/core) other than a read of a non-html property',
    ],
    [
      'a write to a dynamic import',
      "export const v = async () => {\n  const core = await import('@pithyjs/core');\n  core.loadModule = null;\n};\n",
      'use of import(@pithyjs/core) other than a read of a non-html property',
    ],
    [
      'a destructuring write to a dynamic import',
      "export const v = async obj => {\n  const core = await import('@pithyjs/core');\n  ({ x: core.loadModule } = obj);\n};\n",
      'use of import(@pithyjs/core) other than a read of a non-html property',
    ],
    [
      'a nested destructuring write to a dynamic import',
      "export const v = async obj => {\n  const core = await import('@pithyjs/core');\n  [{ x: [core.loadModule = 1] }] = obj;\n};\n",
      'use of import(@pithyjs/core) other than a read of a non-html property',
    ],
    [
      'a for...of write to a dynamic import',
      "export const v = async values => {\n  const core = await import('@pithyjs/core');\n  for (core.loadModule of values) {}\n};\n",
      'use of import(@pithyjs/core) other than a read of a non-html property',
    ],
    [
      'a for...in write to a dynamic import',
      "export const v = async o => {\n  const core = await import('@pithyjs/core');\n  for (core.loadModule in o) {}\n};\n",
      'use of import(@pithyjs/core) other than a read of a non-html property',
    ],
    [
      'a destructured dynamic import',
      "export const v = async () => {\n  const { html } = await import('@pithyjs/core');\n  return html;\n};\n",
      'import(@pithyjs/core) not bound to a const',
    ],
    [
      'a dynamic import bound with let',
      "export const v = async () => {\n  let core = await import('@pithyjs/core');\n  return core.loadModule;\n};\n",
      'import(@pithyjs/core) not bound to a const',
    ],
    [
      'a dynamic import not awaited',
      "export const v = () => import('@pithyjs/core').then(m => m.html);\n",
      'import(@pithyjs/core) not bound to a const',
    ],
    [
      'a const holding the unawaited promise',
      "export const v = () => {\n  const core = import('@pithyjs/core');\n  return core.then;\n};\n",
      'import(@pithyjs/core) not awaited',
    ],
    [
      'an import() of a computed specifier',
      'export const v = name => import(name);\n',
      'import() of a computed specifier',
    ],
    [
      'a require of core',
      "export const v = () => require('@pithyjs/core').html;\n",
      'require of @pithyjs/core',
    ],
    [
      'a module.require of core',
      "export const v = () => module.require('@pithyjs/core').html('<b></b>', {});\n",
      'require of @pithyjs/core',
    ],
    [
      'a computed module.require of core',
      "export const v = () => module['require']('@pithyjs/core').html('<b></b>', {});\n",
      'require of @pithyjs/core',
    ],
    [
      'an optional module.require of core',
      "export const v = () => module?.require('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      'a loader createRequire returned',
      "import { createRequire } from 'node:module';\nconst load = createRequire(import.meta.url);\nexport const view = () => load('@pithyjs/core').html('<p></p>', {});\n",
      'require of @pithyjs/core',
    ],
    [
      'a direct call of what createRequire returned',
      "import { createRequire as cr } from 'module';\nexport const view = () => cr(import.meta.url)('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      'an optional require of core',
      "export const v = () => require?.('@pithyjs/core').html('<b></b>', {});\n",
      'require of @pithyjs/core',
    ],
    // As tsc emits `import { createRequire } from 'node:module'` in a .cts.
    [
      'a createRequire loader in tsc CommonJS output',
      'const node_module_1 = require("node:module");\nconst load = (0, node_module_1.createRequire)(__filename);\nexports.view = () => load("@pithyjs/core").html("<p></p>", {});\n',
      'require of @pithyjs/core',
    ],
    [
      'createRequire on an esModuleInterop namespace',
      'const Module = __importStar(require("node:module"));\nexports.v = () => Module.createRequire(__filename)("@pithyjs/core");\n',
      'require of @pithyjs/core',
    ],
    [
      'createRequire on a default import, as tsc emits it',
      'const node_module_1 = __importDefault(require("module"));\nexports.v = () => node_module_1.default.createRequire(__filename)("@pithyjs/core");\n',
      'require of @pithyjs/core',
    ],
    [
      'createRequire on a namespace import',
      "import * as Module from 'node:module';\nconst load = Module.createRequire(import.meta.url);\nexport const v = () => load('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      'createRequire on a default import',
      "import Module from 'module';\nexport const v = () => Module['createRequire'](import.meta.url)('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      'an alias of a createRequire loader',
      "import { createRequire } from 'node:module';\nconst local = createRequire(import.meta.url);\nconst load = local;\nexport const view = () => load('@pithyjs/core').html('<span/>');\n",
      'require of @pithyjs/core',
    ],
    [
      'createRequire destructured from an awaited import',
      "export async function view() {\n  const { createRequire } = await import('node:module');\n  const load = createRequire(import.meta.url);\n  return load('@pithyjs/core').html('<span/>');\n}\n",
      'require of @pithyjs/core',
    ],
    [
      'createRequire on an awaited import',
      "export async function view() {\n  const m = await import('module');\n  return m.default.createRequire(import.meta.url)('@pithyjs/core');\n}\n",
      'require of @pithyjs/core',
    ],
    [
      'a destructured createRequire',
      "const { createRequire: cr } = require('node:module');\nexports.v = () => cr(__filename)('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      'a bound module.require',
      "const load = module.require.bind(module);\nexports.view = () => load('@pithyjs/core').html('<span/>');\n",
      'require of @pithyjs/core',
    ],
    [
      'an exported createRequire loader',
      "import { createRequire } from 'node:module';\nexport const load = createRequire(import.meta.url);\n",
      'a module loader used other than by a call',
    ],
    [
      'a loader exported by name',
      "import { createRequire } from 'node:module';\nconst local = createRequire(import.meta.url);\nconst load = local.bind(null);\nexport { load };\n",
      'a module loader used other than by a call',
    ],
    [
      'a loader assigned to exports, as tsc emits it',
      'const node_module_1 = require("node:module");\nexports.load = (0, node_module_1.createRequire)(__filename);\n',
      'a module loader used other than by a call',
    ],
    [
      'a loader called through .call',
      "export const v = () => require.call(null, '@pithyjs/core');\n",
      'a module loader used other than by a call',
    ],
    [
      'a loader passed on',
      'export const v = use => use(module.require);\n',
      'a module loader used other than by a call',
    ],
    [
      'an optional bind of module.require',
      "const load = module.require?.bind(module);\nexports.view = () => load('@pithyjs/core').html('<span/>');\n",
      'require of @pithyjs/core',
    ],
    [
      'an optional createRequire call',
      "import { createRequire } from 'node:module';\nconst load = createRequire?.(import.meta.url);\nexport const v = () => load('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      "createRequire from tsc's CommonJS lowering of import()",
      "async function view() {\n  const { createRequire } = await Promise.resolve().then(() => __importStar(require('node:module')));\n  return createRequire(__filename)('@pithyjs/core');\n}\nexports.view = view;\n",
      'require of @pithyjs/core',
    ],
    [
      'createRequire from an older lowering of import()',
      "async function view() {\n  const m = await Promise.resolve().then(function () { return require('module'); });\n  return m.createRequire(__filename)('@pithyjs/core');\n}\nexports.view = view;\n",
      'require of @pithyjs/core',
    ],
    [
      "createRequire through tslib's __importStar, as importHelpers emits it",
      'const tslib_1 = require("tslib");\nconst Module = tslib_1.__importStar(require("node:module"));\nconst load = Module.createRequire(__filename);\nexports.view = () => load("@pithyjs/core").html("<span/>");\n',
      'require of @pithyjs/core',
    ],
    [
      "createRequire through tslib's __importDefault on a namespace import",
      "import * as tslib from 'tslib';\nimport m from 'node:module';\nconst M = tslib.__importDefault(m);\nexport const v = () => M.default.createRequire(import.meta.url)('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      "createRequire on the builtin's named Module export",
      "import { Module } from 'node:module';\nconst load = Module.createRequire(import.meta.url);\nexport const view = () => load('@pithyjs/core').html('<p/>', {});\n",
      'require of @pithyjs/core',
    ],
    [
      'createRequire on .Module, as tsc emits that import for CommonJS',
      'const node_module_1 = require("node:module");\nconst load = node_module_1.Module.createRequire(__filename);\nexports.view = () => load("@pithyjs/core").html("<p/>", {});\n',
      'require of @pithyjs/core',
    ],
    [
      'createRequire on Module destructured from require',
      "const { Module: M } = require('module');\nexports.view = () => M.createRequire(__filename)('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      "createRequire on process.getBuiltinModule('module')",
      "const load = process.getBuiltinModule('module').createRequire(import.meta.url);\nexport const view = () => load('@pithyjs/core').html('<p/>', {});\n",
      'require of @pithyjs/core',
    ],
    [
      "a loader from process.getBuiltinModule('node:module') exported",
      "const { createRequire } = process.getBuiltinModule('node:module');\nexport const load = createRequire(import.meta.url);\n",
      'a module loader used other than by a call',
    ],
    [
      "getBuiltinModule on process imported from 'node:process'",
      "import process from 'node:process';\nconst load = process.getBuiltinModule('module').createRequire(import.meta.url);\nexport const view = () => load('@pithyjs/core').html('<p/>', {});\n",
      'require of @pithyjs/core',
    ],
    [
      "getBuiltinModule on a namespace import of 'process'",
      "import * as p from 'process';\nexport const view = () => p.default.getBuiltinModule('node:module').createRequire(import.meta.url)('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      'a loader from getBuiltinModule imported by name, exported',
      "import { getBuiltinModule } from 'node:process';\nexport const load = getBuiltinModule('module').createRequire(import.meta.url);\n",
      'a module loader used other than by a call',
    ],
    [
      'getBuiltinModule on process, as tsc emits that import for CommonJS',
      'const node_process_1 = __importDefault(require("node:process"));\nconst load = node_process_1.default.getBuiltinModule("module").createRequire(__filename);\nexports.view = () => load("@pithyjs/core").html("<p/>", {});\n',
      'require of @pithyjs/core',
    ],
    [
      "getBuiltinModule destructured from require('process')",
      "const { getBuiltinModule: get } = require('process');\nexports.view = () => get('module').createRequire(__filename)('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      'optional getBuiltinModule on globalThis.process',
      "export function view() {\n  const mod = globalThis.process?.getBuiltinModule?.('module');\n  if (!mod) return null;\n  const load = mod.createRequire(import.meta.url);\n  return load('@pithyjs/core').html('<p/>', {});\n}\n",
      'require of @pithyjs/core',
    ],
    [
      'getBuiltinModule on global.process',
      "exports.view = () => global.process.getBuiltinModule('module').createRequire(__filename)('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
    [
      'getBuiltinModule on process destructured from globalThis',
      "const { process: p } = globalThis;\nexport const view = () => p.getBuiltinModule('module').createRequire(import.meta.url)('@pithyjs/core');\n",
      'require of @pithyjs/core',
    ],
  ])('reports %s', (_, code, message) => {
    expect(runtimeHtmlUses(code).join('\n')).toContain(message);
  });

  it('accepts a read used as a value inside a pattern default', () => {
    const code =
      "export const v = async obj => {\n  const core = await import('@pithyjs/core');\n  const { x = core.loadModule } = obj;\n  for (const y of core.list) {}\n  return x;\n};\n";
    expect(runtimeHtmlUses(code)).toEqual([]);
  });
});

describe('runtimeHtmlUsesIn', () => {
  it('scans .js, .mjs and .cjs, and nothing else', () => {
    const dir = mkdtempSync(join(tmpdir(), 'runtime-html-'));
    try {
      const use =
        "import { html } from '@pithyjs/core';\nexport const v = html;\n";
      mkdirSync(join(dir, 'sub'));
      writeFileSync(join(dir, 'a.js'), use);
      writeFileSync(join(dir, 'sub/b.mjs'), use);
      writeFileSync(
        join(dir, 'c.cjs'),
        "module.exports = require('@pithyjs/core').html;\n"
      );
      writeFileSync(
        join(dir, 'm.cjs'),
        "exports.v = () => module.require('@pithyjs/core').html('<b></b>', {});\n"
      );
      writeFileSync(
        join(dir, 'o.cjs'),
        "exports.v = () => require?.('@pithyjs/core').html('<b></b>', {});\n"
      );
      writeFileSync(
        join(dir, 'k.cjs'),
        "exports.v = () => module['require']('@pithyjs/core').html('<b></b>', {});\n"
      );
      writeFileSync(
        join(dir, 'l.mjs'),
        "import { createRequire } from 'node:module';\nconst load = createRequire(import.meta.url);\nexport const view = () => load('@pithyjs/core').html('<p></p>', {});\n"
      );
      writeFileSync(
        join(dir, 'r.js'),
        'const registry = { require: id => id };\nconst { require } = registry;\nexport const lookup = id => require(id);\n'
      );
      writeFileSync(join(dir, 'd.d.ts'), use);
      writeFileSync(join(dir, 'e.js.map'), '{}');
      expect(runtimeHtmlUsesIn(dir).sort()).toEqual([
        "a.js:2:18 reference to core's html (imported as html)",
        'c.cjs:1:18 require of @pithyjs/core',
        'k.cjs:1:19 require of @pithyjs/core',
        'l.mjs:3:27 require of @pithyjs/core',
        'm.cjs:1:19 require of @pithyjs/core',
        'o.cjs:1:19 require of @pithyjs/core',
        "sub/b.mjs:2:18 reference to core's html (imported as html)",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
