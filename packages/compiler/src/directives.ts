/** @codex
{
  "id": "pithy.compiler.directives",
  "title": "Directive Attribute Mapping",
  "category": "compiler"
}
*/

import type { ParsedDirectives } from './parse/types';

/**
 * Iterate all directive properties and invoke `cb(attrName, value)` for each
 * data-* attribute that should be set on the DOM element.
 *
 * This is the **single source of truth** for the directive → data-attribute mapping.
 * Used by both the runtime (`pithyTreeToDom`) and the AOT codegen (`serializeNode`).
 *
 * Mapping summary:
 * - `events.click` → `data-on-click`
 * - `bound.disabled` → `data-bind-disabled`
 * - `classMap.active` → `data-class-toggle-active`
 * - `styleMap.color` → `data-style-color`
 * - `classes` → `data-classes`
 * - `ref` → `data-ref`
 * - `bind` → `data-bind`
 * - `error` → `data-error`
 * - `fallback` → `data-fallback`
 * - `routerOutlet` → `data-router-outlet`
 * - `routerLink` → `data-router-link`
 * - `defer/load/placeholder/when/deferPriority/deferTimeout` → `data-defer/...`
 *
 * @param d - Parsed directives from a PithyNode
 * @param cb - Called once per attribute: `(attributeName, attributeValue) => void`
 *
 * @example
 * ```typescript
 * import { forEachDirectiveAttr } from '@pithyjs/compiler';
 *
 * forEachDirectiveAttr(node.directives, (attr, value) => {
 *   el.setAttribute(attr, value);
 * });
 * // Sets: data-on-click="handler()", data-ref="myRef", etc.
 * ```
 */
/** @codexApi {"parent":"pithy.compiler.directives","name":"forEachDirectiveAttr","stability":"stable","signature":"(d: ParsedDirectives, cb: (attr: string, value: string) => void) => void"} */
export function forEachDirectiveAttr(
  d: ParsedDirectives,
  cb: (attr: string, value: string) => void
): void {
  // Event handlers: @click="expr" → data-on-click="expr"
  if (d.events) {
    for (const [event, expr] of Object.entries(d.events)) {
      cb(`data-on-${event}`, expr);
    }
  }

  // Bound attributes: [disabled]="expr" → data-bind-disabled="expr"
  if (d.bound) {
    for (const [attrName, expr] of Object.entries(d.bound)) {
      cb(`data-bind-${attrName}`, expr);
    }
  }

  // Class toggles: [class.active]="expr" → data-class-toggle-active="expr"
  if (d.classMap) {
    for (const [className, expr] of Object.entries(d.classMap)) {
      cb(`data-class-toggle-${className}`, expr);
    }
  }

  // Style bindings: [style.color]="expr" → data-style-color="expr"
  if (d.styleMap) {
    for (const [prop, expr] of Object.entries(d.styleMap)) {
      cb(`data-style-${prop}`, expr);
    }
  }

  // Dynamic classes: [classes]="expr" → data-classes="expr"
  if (d.classes) {
    cb('data-classes', d.classes);
  }

  // Ref: @ref="name" → data-ref="name"
  if (d.ref) {
    cb('data-ref', d.ref);
  }

  // Two-way bind: @bind="signal" → data-bind="signal"
  if (d.bind) {
    cb('data-bind', d.bind);
  }

  // Error boundary: @error="signal" → data-error="signal"
  if (d.error) {
    cb('data-error', d.error);
  }

  forEachDomDirectiveAttr(d, cb);

  // Lazy loading directives
  if (d.defer) {
    cb('data-defer', d.defer);
  }
  if (d.load) {
    cb('data-load', d.load);
  }
  if (d.placeholder) {
    cb('data-placeholder', d.placeholder);
  }
  if (d.when) {
    cb('data-when', d.when);
  }
  if (d.deferPriority) {
    cb('data-defer-priority', d.deferPriority);
  }
  if (d.deferTimeout !== undefined) {
    cb('data-defer-timeout', String(d.deferTimeout));
  }

  // Note: `slot` is intentionally omitted. Slot assignment is handled during
  // component projection (Phase 3), not via data-* attributes.
}

/**
 * The directives whose consumer reads the attribute back off the DOM.
 *
 * Every other directive here reaches its consumer as a binding descriptor, so
 * AOT is free not to emit its `data-*` attribute — that is what `serializeNode`
 * relies on when it drops every `@`-prefixed attribute. These three have no
 * descriptor and no other route: `Router.mount` queries `[data-router-outlet]`,
 * `bindRouterDirectives` queries `[data-router-link]`, and `bindErrorBoundary`
 * queries `[data-fallback]`, so an AOT build that does not set them yields an
 * app with no outlet and no fallback.
 *
 * This set is the contract between the two compilation paths — a separate export
 * that `serializeNode` and `forEachDirectiveAttr` both call, so neither can
 * drift. A new directive read off the DOM belongs here and nowhere else.
 */
/** @codexApi {"parent":"pithy.compiler.directives","name":"forEachDomDirectiveAttr","stability":"stable","signature":"(d: ParsedDirectives, cb: (attr: string, value: string) => void) => void"} */
export function forEachDomDirectiveAttr(
  d: ParsedDirectives,
  cb: (attr: string, value: string) => void
): void {
  // Error-boundary fallback: @fallback → data-fallback=""
  if (d.fallback !== undefined) {
    cb('data-fallback', '');
  }

  // Router outlet: @routerOutlet → data-router-outlet=""
  if (d.routerOutlet !== undefined) {
    cb('data-router-outlet', '');
  }

  // Router link: @routerLink → data-router-link="value"
  if (d.routerLink !== undefined) {
    cb(
      'data-router-link',
      typeof d.routerLink === 'string' ? d.routerLink : ''
    );
  }
}

/** @codexApi {"parent":"pithy.compiler.directives","name":"DIRECTIVE_ATTR_PREFIXES","stability":"stable","signature":"readonly string[]"} */
export const DIRECTIVE_ATTR_PREFIXES: readonly string[] = [
  'data-on-',
  'data-bind-',
  'data-class-toggle-',
  'data-style-',
];

/** @codexApi {"parent":"pithy.compiler.directives","name":"DIRECTIVE_ATTRS","stability":"stable","signature":"ReadonlySet<string>"} */
export const DIRECTIVE_ATTRS: ReadonlySet<string> = new Set([
  'data-bind',
  'data-classes',
  'data-defer',
  'data-defer-priority',
  'data-defer-timeout',
  'data-error',
  'data-fallback',
  'data-load',
  'data-placeholder',
  'data-ref',
  'data-router-link',
  'data-router-outlet',
  'data-when',
]);

/** @codexApi {"parent":"pithy.compiler.directives","name":"isDirectiveAttr","stability":"stable","signature":"(name: string) => boolean"} */
export function isDirectiveAttr(name: string): boolean {
  return (
    DIRECTIVE_ATTRS.has(name) ||
    DIRECTIVE_ATTR_PREFIXES.some(prefix => name.startsWith(prefix))
  );
}
