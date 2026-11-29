/** @codex
{
  "id": "pithy.runtime.renderer",
  "title": "Template Compiler & Renderer",
  "category": "runtime"
}
*/

import { parseHtml } from './parseHtml';
import { withinRender } from './ssrCrashes';
import { injectScopedStyle } from './injectScopedStyle';
import { bindConditionals } from './binds/bindConditionals';
import { bindRefDirectives } from './binds/bindRefDirectives';
import { bindErrorBoundary } from './binds/bindErrorBoundary';
import { bindForLoops } from './forLoops/bindForLoops';
import { bindSwitchCases } from './bindSwitchCases';
import { collectSlotNames } from '@pithyjs/compiler';
import {
  declareSlotNames,
  extractSlotDefs,
  mountProjection,
  slotMapOf,
  type SlotMap,
} from './contentProjection';
import { bindAfterProjection } from './binds/bindAfterProjection';
import { orderByDocument } from './disposeOrder';

/**
 * Runs all structural directive bindings on a fragment.
 *
 * Ordering:
 *  1) Switch cases first — they claim their case subtrees before conditionals walk the DOM
 *  2) Conditionals (@if/@else) — each branch binds its own nested switches
 *  3) For loops — skips nodes already processed by switches and conditionals
 */
export function bindStructuralDirectives(
  nodes: import('@pithyjs/compiler').PithyNode[],
  fragment: DocumentFragment,
  context: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  const processed = bindSwitchCases(
    nodes,
    fragment,
    context,
    new Set(),
    disposers
  );
  bindConditionals(nodes, fragment, context, processed, disposers);
  bindForLoops(nodes, fragment, context, disposers, processed);
}

/**
 * Compiles a raw HTML template into live DOM nodes with signal bindings,
 * event handlers, and optional styles.
 *
 * Pipeline overview:
 *  1) parseHtml → returns a DocumentFragment + AST nodes (pithyNodes)
 *  2) structural directives first: @if/@else, @switch, @for (they shape the DOM)
 *  3) inject CSS (scoped)
 *  4) run remaining binders in an order that avoids double-binding and cross-contamination:
 *      - refs    (so later passes can access refs if needed)
 *      - components (instantiate/replace custom tags BEFORE binding into their subtree)
 *      - two-way (default model bindings for inputs)
 *      - text interpolations
 *      - events
 *      - classes
 *      - bound attributes
 *
 * @param html - Raw HTML template string
 * @param context - Reactive context object (signals, methods, components)
 * @param css - Optional CSS string to scope and inject
 * @param scopeId - Optional scope id for CSS scoping
 * @param importedIdentifiers - Optional set of ids exposed to expressions
 */
/** @codexApi {"parent":"pithy.runtime.renderer","name":"compileTemplate","stability":"stable","signature":"(html: string, context: Record<string, any>, css?: string, scopeId?: string, importedIdentifiers?: Set<string>) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function compileTemplate(
  html: string,
  context: Record<string, unknown>,
  css?: string,
  scopeId?: string,
  importedIdentifiers?: Set<string>
): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  const id = scopeId ?? `pithy-${Math.random().toString(36).slice(2, 8)}`;
  const disposers: (() => void)[] = [];

  let fragment: DocumentFragment;
  try {
    // Parse into fragment + AST
    const parsed = parseHtml(html, id, context, importedIdentifiers);
    fragment = parsed.fragment;
    const slotMap = import.meta.env?.DEV ? slotMapOf(context) : undefined;
    if (slotMap) declareSlotNames(slotMap, collectSlotNames(parsed.pithyNodes));

    const built = fragment;
    withinRender(() => {
      // Structural transforms first (they change the DOM shape and add anchors)
      bindStructuralDirectives(parsed.pithyNodes, built, context, disposers);

      // Scoped CSS after structure is stable
      if (css) {
        injectScopedStyle(css, id);
      }

      // Remaining directives/bindings in carefully chosen order
      bindTemplateDirectives(built, context, disposers);
    });
    orderByDocument(disposers);
  } catch (err) {
    // Clean up any disposers registered during partial compilation
    for (let i = disposers.length - 1; i >= 0; i--) {
      try {
        disposers[i]();
      } catch {
        /* ignore */
      }
    }
    throw err;
  }

  return {
    el: fragment,
    destroy() {
      for (let i = disposers.length - 1; i >= 0; i--) {
        try {
          disposers[i]();
        } catch {
          /* ignore */
        }
      }
      disposers.length = 0;
    },
  };
}

/**
 * Applies all non-structural bindings to the compiled fragment.
 *
 * Ordering rationale:
 *  - refs:        collected early, sometimes needed by subsequent binders
 *  - error boundaries: register boundaries before components render (enables error capture)
 *  - projection:  mount projected content into slot anchors BEFORE component binding,
 *                 so nested component tags in projected content get processed
 *  - components:  instantiate/replace custom tags (including those in projected content);
 *                 prevents parent binders from walking into raw component tags
 *  - two-way:     attach default v-model-ish behavior on real inputs (not inside components)
 *  - text:        {{ ... }} bindings (skips nested loops / component subtrees via flags)
 *  - events:      add listeners (idempotent; supports modifiers; nearest ctx; $event/$el)
 *  - classes:     dynamic class toggles
 *  - attributes:  remaining [attr]="..." bindings
 */
/** @codexApi {"parent":"pithy.runtime.renderer","name":"bindTemplateDirectives","stability":"stable","signature":"(fragment: DocumentFragment, context: Record<string, any>, disposers: (() => void)[]) => void"} */
export function bindTemplateDirectives(
  fragment: DocumentFragment,
  context: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  // 1) refs first — enables grabbing component roots/elements if needed
  bindRefDirectives(fragment, context, disposers);

  // 2) error boundaries — register before components so they can catch component errors
  bindErrorBoundary(fragment, context, disposers);

  // 3) content projection — mount projected content into slot anchors BEFORE components.
  // Projected content may contain component tags (e.g., nested <Show> inside <Show>).
  // If components ran first, those nested component tags would never be processed.
  // Without a SlotMap (a component called directly) slots still get their fallback.
  // Use 'in' operator to check via Proxy's has() trap without triggering the get() warning
  const slotMap = ('__slotMap' in context ? context.__slotMap : undefined) as
    | SlotMap
    | undefined;
  const slotDefs = extractSlotDefs(fragment);
  if (slotDefs.length > 0) {
    mountProjection(slotDefs, slotMap ?? new Map(), disposers);
  }

  // 4-11) components, two-way, text, events, classes, attributes, custom, defer
  bindAfterProjection(fragment, context, disposers);
}
