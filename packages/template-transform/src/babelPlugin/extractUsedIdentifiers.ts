/** @codex
{
  "id": "pithy.babel.identifier-extractor",
  "title": "Babel Identifier Extractor",
  "category": "plugin",
  "description": "Extracts used identifiers from parsed template ASTs for tree-shaking and scope analysis.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "extractUsedIdentifiers.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import { parse } from '@babel/parser';
import * as t from '@babel/types';
import * as traverse from '@babel/traverse';
import { PithyNode } from '@pithyjs/compiler';
import { NodePath } from '@babel/traverse';
import { isValidJsIdentifier } from '@pithyjs/shared';

/** Richer config: default scope vars + optional attribute-based aliases */
export type ComponentScopeConfig = {
  vars: string[];
  aliases?: Record<string, string>; // attribute name → default var name it replaces
};

/** Map of component names to the variables they inject into children's scope */
export type ComponentScopesMap = Record<string, ComponentScopeConfig>;

export type ComponentAttrReport = {
  tag: string;
  attr: string;
  value: string;
  names: string[];
  parsed: boolean;
  expression: t.Expression | null;
  error?: string;
};

/** @codexApi {"parent":"pithy.babel.identifier-extractor","name":"extractUsedIdentifiers","stability":"stable","signature":"(root: PithyNode, componentScopes?: ComponentScopesMap, onComponentAttr?: (report: ComponentAttrReport) => void, quietAll?: boolean) => Set<string>"} */
export function extractUsedIdentifiers(
  root: PithyNode,
  componentScopes?: ComponentScopesMap,
  onComponentAttr?: (report: ComponentAttrReport) => void,
  quietAll = false
): Set<string> {
  const vars = new Set<string>();

  // Track loop-local variables so we can exclude them
  const scopedLoopVars = new Set<string>();

  const extractFromExpr = (
    expr: string,
    quiet = quietAll
  ): {
    names: string[];
    parsed: boolean;
    expression: t.Expression | null;
    error?: string;
  } => {
    const names: string[] = [];
    if (!expr || expr.trim() === '')
      return { names, parsed: true, expression: null };
    let expression: t.Expression | null = null;
    let jsError: unknown;
    const parseError = (err: unknown) =>
      (err instanceof Error ? err.message : String(err)).replace(
        / \(\d+:\d+\)$/,
        ''
      );

    try {
      // Parse with the grammar that will actually RUN this string.
      // `compileExpression()` hands the expression to `new Function`, which uses
      // plain JavaScript — and the two grammars disagree about real code:
      // `foo<Bar>(x)` is a call with type arguments to TypeScript, but to
      // JavaScript it is `foo < Bar > (x)`, three comparisons in which `Bar` is
      // a genuine value dependency. Parsing TS-first classified `Bar` as a type
      // and dropped it from the context, so a valid template resolved an
      // unrelated global or threw.
      //
      // TypeScript is the fallback, not the default. It is only reached for
      // expressions JavaScript cannot parse at all — `x as Foo`,
      // `a satisfies Baz` — which therefore can never execute either, so the
      // type-position guard below only ever fires on syntax that was already
      // doomed. There it still matters: see the guard's own comment.
      let ast;
      try {
        ast = parse(`(${expr})`, { sourceType: 'module' });
      } catch (err) {
        jsError = err;
        ast = parse(`(${expr})`, {
          sourceType: 'module',
          plugins: ['typescript'],
        });
      }

      type TraverseFn = typeof traverse.default;
      const interop = (traverse as { default: unknown }).default as
        | TraverseFn
        | { default: TraverseFn };
      const realTraverse =
        typeof interop === 'function' ? interop : interop.default;

      const [statement] = ast.program.body;
      if (t.isExpressionStatement(statement)) expression = statement.expression;

      realTraverse(ast, {
        Identifier(path: NodePath<t.Identifier>) {
          // Cast to t.Node to avoid version mismatch between @babel/types
          // and @types/babel__traverse bundled type copies.
          const parent = path.parent as t.Node;

          // `a?.b` parses as an OptionalMemberExpression, a distinct node type
          // from MemberExpression. Checking only the latter let every optional
          // access leak its property name as a free identifier: `a?.b?.c`
          // collected `a`, `b` and `c`. The generated scope then referenced a
          // bare `b`, which a browser silently resolves against `window` — so
          // `actions?.length` read `window.length`, i.e. 0 — while a server DOM
          // throws `ReferenceError` and the component's subtree is dropped.
          const isProp =
            (t.isMemberExpression(parent) ||
              t.isOptionalMemberExpression(parent)) &&
            parent.property === path.node &&
            !parent.computed;

          const isObjectKey =
            (t.isObjectProperty(parent) || t.isObjectMethod(parent)) &&
            parent.key === path.node &&
            !parent.computed;

          // TypeScript syntax in a template expression is NOT supported — the
          // expression string is handed to `new Function` verbatim, so
          // `(value as Item).done` is a SyntaxError there and falls back
          // whatever this does. The guard is about the blast radius, not about
          // making it work.
          //
          // A collected name becomes a shorthand property in the emitted
          // context object (`babelPlugin.ts`, `{ Item }`). A type is erased at
          // emit, so that reference has no binding and the **whole module**
          // fails to load with `ReferenceError: Item is not defined` — every
          // component in it gone, not just the one bad expression. Worse when
          // the name collides with a global: `{ Event }` loads silently and
          // binds the DOM constructor.
          //
          // So this downgrades "module dies" to "one expression falls back".
          //
          // Only reachable through the TypeScript fallback above, which is why
          // `foo<Bar>(x)` is NOT affected: JavaScript parses it, so it never
          // reaches that fallback and `Bar` is collected as the value it is.
          //
          // Supporting TS in templates would mean transpiling before emitting
          // descriptors. That is a feature, and deliberately not attempted here.
          const isTypePosition =
            path.findParent(
              (p: NodePath) =>
                t.isTSType(p.node) ||
                t.isTSTypeAnnotation(p.node) ||
                t.isTSTypeParameterInstantiation(p.node)
            ) !== null;

          const name = path.node.name;

          // Exclude loop-scoped vars
          if (
            !isProp &&
            !isObjectKey &&
            !isTypePosition &&
            !scopedLoopVars.has(name) &&
            !path.scope.getBinding(name)
          ) {
            vars.add(name);
            names.push(name);
          }
        },
      });
    } catch (err) {
      if (!quiet) {
        console.warn('[pithy] Failed to parse expression:', expr, err);
      }
      return { names, parsed: false, expression: null, error: parseError(err) };
    }
    if (jsError !== undefined)
      return {
        names,
        parsed: false,
        expression: null,
        error: parseError(jsError),
      };
    return { names, parsed: true, expression };
  };

  /**
   * Push names into scopedLoopVars, returning only the ones that were
   * genuinely new (so the caller can pop exactly those later).
   */
  const pushScoped = (names: string[]): string[] => {
    const added: string[] = [];
    for (const name of names) {
      if (!scopedLoopVars.has(name)) {
        added.push(name);
      }
      scopedLoopVars.add(name);
    }
    return added;
  };

  const popScoped = (added: string[]) => {
    for (const name of added) {
      scopedLoopVars.delete(name);
    }
  };

  const walk = (node: PithyNode) => {
    // ── 1. Extract the expressions that run in the *parent's* scope ──

    if (node.type === 'text') {
      for (const i of node.interpolations ?? []) {
        extractFromExpr(i.expression);
      }
    }

    const d = node.directives;

    if (d) {
      if (d.if) extractFromExpr(d.if);
      if (d.elseIf) extractFromExpr(d.elseIf);
      if (d.switch) extractFromExpr(d.switch);
      if (d.case) extractFromExpr(d.case);
      if (d.for) extractFromExpr(d.for.collectionExpr);
    }

    const loopNames: string[] = [];
    if (d?.for) {
      const { itemVar, indexVar } = d.for;
      if (itemVar) loopNames.push(itemVar);
      if (indexVar) loopNames.push(indexVar);
      loopNames.push('count', 'first', 'last', 'even', 'odd');
    }
    const addedLoop = pushScoped(loopNames);

    if (node.type === 'element' && node.isComponent && node.attrs) {
      for (const [attrName, attrValue] of Object.entries(node.attrs)) {
        if (
          attrName.startsWith('data-') ||
          attrName.startsWith('class') ||
          attrName.startsWith('@') ||
          attrName.startsWith('[') ||
          attrName === 'slot'
        )
          continue;
        const { names, parsed, expression, error } = extractFromExpr(
          attrValue,
          onComponentAttr !== undefined
        );
        if (attrName === 'style') continue;
        onComponentAttr?.({
          tag: node.originalTagName ?? node.tagName ?? '',
          attr: node.originalAttrs?.[attrName] ?? attrName,
          value: attrValue,
          names,
          parsed,
          expression,
          error,
        });
      }
    }

    if (d) {
      if (d.bound) Object.values(d.bound).forEach(v => extractFromExpr(v));
      if (d.classMap)
        Object.values(d.classMap).forEach(v => extractFromExpr(v));
      if (d.styleMap)
        Object.values(d.styleMap).forEach(v => extractFromExpr(v));
      if (d.classes) extractFromExpr(d.classes);
      if (d.ref) extractFromExpr(d.ref);
      if (d.bind) extractFromExpr(d.bind);
      if (d.error) extractFromExpr(d.error);
      if (d.events) Object.values(d.events).forEach(v => extractFromExpr(v));

      // @defer directive related expressions
      if (d.load) extractFromExpr(d.load);
      if (d.when) extractFromExpr(d.when);
      if (d.placeholder) extractFromExpr(d.placeholder);

      // trackBy uses the loop variable (e.g. item.id) so it runs in child scope
      if (d.for?.trackBy) extractFromExpr(d.for.trackBy);
    }

    // ── 2. Collect child-scope variables ──
    //    These are injected *into children* by this node. They must not
    //    affect the node's own expressions (handled above) and must be
    //    popped when leaving the subtree.

    const childScopeNames: string[] = [];

    // componentScopes config (e.g. ui-kit <For>, <Show>, etc.)
    if (
      componentScopes &&
      node.type === 'element' &&
      node.isComponent &&
      node.originalTagName
    ) {
      const config = componentScopes[node.originalTagName];
      if (config) {
        const resolved = [...config.vars];

        if (config.aliases && node.attrs) {
          // Build a reverse map: originalName → lowercaseName
          // node.attrs keys are lowercased by parse5; originalAttrs maps low → original
          const originalToLower = new Map<string, string>();
          if (node.originalAttrs) {
            for (const [lower, original] of Object.entries(
              node.originalAttrs
            )) {
              originalToLower.set(original, lower);
            }
          }
          // Also map identity for already-lowercase alias names
          for (const key of Object.keys(node.attrs)) {
            if (!originalToLower.has(key)) originalToLower.set(key, key);
          }

          for (const [attr, defaultVar] of Object.entries(config.aliases)) {
            const lowerKey = originalToLower.get(attr) ?? attr.toLowerCase();
            const attrVal = node.attrs[lowerKey];
            const aliasName = extractIdentifierLiteral(attrVal);
            if (aliasName) {
              const idx = resolved.indexOf(defaultVar);
              if (idx !== -1) resolved[idx] = aliasName;
            }
          }
        }

        for (const v of resolved) {
          childScopeNames.push(v);
        }
      }
    }

    // ── 3. Push child scope, walk children, pop ──

    const added = pushScoped(childScopeNames);

    if (node.children) node.children.forEach(walk);
    if (node.fallbackChildren) node.fallbackChildren.forEach(walk);

    popScoped(added);
    popScoped(addedLoop);
  };

  walk(root);
  return vars;
}

/** Extract a valid JS identifier from a quoted string literal (e.g. `'fruit'` → `fruit`).
 *  Returns undefined for empty strings, non-identifiers (e.g. `'123'`), reserved words,
 *  or non-literal expressions. */
function extractIdentifierLiteral(
  expr: string | undefined
): string | undefined {
  if (!expr) return undefined;
  const trimmed = expr.trim();
  const m = trimmed.match(/^(['"])(.*?)\1$/);
  if (!m) return undefined;
  return isValidJsIdentifier(m[2]) ? m[2] : undefined;
}
