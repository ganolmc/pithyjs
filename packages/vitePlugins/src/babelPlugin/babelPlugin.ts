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
import type { NodePath, PluginObj, PluginPass } from '@babel/core';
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
  let aotFactoryBlocks: string[];
  let aotNeedsApplyBindings: boolean;
  let aotNeedsSlotDup: boolean;
  let aotHashCounter: Map<string, number>;
  let aotDisabledByCollision: boolean;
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
      totalHtmlTagsFound = 0;
      totalHtmlTagsAotCompiled = 0;
      pithyCoreHtmlLocalNames = new Set();
      foreignHtmlLocalNames = new Set();
      rewrittenCalls = new WeakSet();
      contextsInHtmlCalls = new WeakMap();
    },

    visitor: {
      Program: {
        enter(path, _state) {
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
                if (
                  t.isImportSpecifier(spec) &&
                  spec.importKind !== 'type' &&
                  t.isIdentifier(spec.imported) &&
                  spec.imported.name === 'html'
                ) {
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
              console.warn(
                `[pithy:aot] Disabling AOT — existing binding "${name}" ` +
                  `would shadow the runtime import.`
              );
              break;
            }
          }
        },

        exit(path) {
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
            const ast = babelParse(block, {
              sourceType: 'module',
              plugins: [],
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
                s =>
                  !(
                    t.isImportSpecifier(s) &&
                    s.importKind !== 'type' &&
                    t.isIdentifier(s.imported) &&
                    s.imported.name === 'html' &&
                    unreferenced.has(s.local.name)
                  )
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
        // Only transform html`` from @pithyjs/core — leave other packages' html (e.g., lit) untouched.
        // When we detected a @pithyjs/core html import, match its local name (handles aliases).
        // When no @pithyjs/core import was found, fall back to matching literal "html" (bare usage),
        // but skip if "html" is known to come from a foreign package.
        const tag = unwrapTs(path.node.tag);
        const tagName = t.isIdentifier(tag) ? tag.name : null;
        if (!tagName) return;
        if (foreignHtmlLocalNames.has(tagName)) return;
        if (
          pithyCoreHtmlLocalNames.size > 0
            ? !pithyCoreHtmlLocalNames.has(tagName)
            : tagName !== 'html'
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
        if (trees.length === 0) return;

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
        if (enableAot && !aotDisabledByCollision) {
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
        }

        // ── Non-AOT path (original behavior) ─────────────────────────────
        const runtimeCall = t.callExpression(path.node.tag, [
          quasi,
          contextObject,
        ]);
        rewrittenCalls.add(runtimeCall);
        path.replaceWith(runtimeCall);
      },

      CallExpression(path) {
        if (rewrittenCalls.has(path.node)) return;
        const callee = unwrapTs(path.node.callee);
        if (
          !t.isIdentifier(callee) ||
          !pithyCoreHtmlLocalNames.has(callee.name)
        )
          return;
        if (path.scope.getBinding(callee.name)?.kind !== 'module') return;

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

        if (!enableAot || aotDisabledByCollision) return;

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
      });

      // Only increment counter after successful codegen — if codegen
      // throws, the hash slot stays available for the next attempt.
      aotHashCounter.set(rawHash, count + 1);

      // Accumulate factory code for Program.exit injection
      aotFactoryBlocks.push(aotResult.code);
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
