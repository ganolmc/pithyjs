/** @codex
{
  "id": "pithy.aot.generate-bindings",
  "title": "AOT Binding Descriptor Generator",
  "category": "compiler",
  "description": "Generates binding descriptors from template nodes for AOT compilation of reactive bindings.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "aotCodegen.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { PithyNode } from '@pithyjs/compiler';
import { escapeJS } from './utils';
import { isStructuralNode } from './structuralCodegen';

// ─── Binding descriptor types ────────────────────────────────────────────────
// Compact format optimized for bundle size (single-letter keys).
// These match the format defined in the AOT implementation plan.
//
// NOTE: Individual descriptor types are exported for sibling module access
// (generateDomFactory.ts). The package-level public API is controlled by
// index.ts which only re-exports generateDomFactory + AotCodegenResult.
// Phase 5 (runtime binder / applyBindings) will need the BindingDescriptor
// union and possibly individual types — re-evaluate index.ts exports then.

export type EventDescriptor = {
  t: 'event';
  pid: string;
  event: string;
  expr: string;
  mods?: string[];
};

export type InterpolationDescriptor = {
  t: 'interp';
  pid: string;
  parts: ({ s: string } | { e: string })[];
};

export type ClassDescriptor = {
  t: 'class';
  pid: string;
  name: string;
  expr: string;
};

export type ClassesDescriptor = {
  t: 'classes';
  pid: string;
  expr: string;
};

export type BoundDescriptor = {
  t: 'bound';
  pid: string;
  attr: string;
  expr: string;
};

export type StyleDescriptor = {
  t: 'style';
  pid: string;
  prop: string;
  expr: string;
};

export type RefDescriptor = {
  t: 'ref';
  pid: string;
  name: string;
};

export type BindDescriptor = {
  t: 'bind';
  pid: string;
  expr: string;
};

// ─── Phase 3: Component, projection, defer, error boundary ──────────────────

export type ComponentDescriptor = {
  t: 'comp';
  pid: string;
  /** Original component tag name (for context lookup) */
  tag: string;
  /** Non-directive attributes as prop expressions */
  props: Record<string, string>;
  children?: string;
  /** Slot name → factory rendering that slot's content per mount. */
  slots?: Record<string, string>;
};

export type DeferDescriptor = {
  t: 'defer';
  pid: string;
  /** Trigger type: 'visible' or 'when' */
  trigger: string;
  /** LazyHandle expression */
  load: string;
  /** Placeholder component expression */
  placeholder?: string;
  /** Condition expression (for @defer="when") */
  when?: string;
  /** Loading priority ('high' | 'low') */
  priority?: string;
  /** Timeout in ms */
  timeout?: number;
};

export type ErrorBoundaryDescriptor = {
  t: 'error';
  pid: string;
  /** Error signal expression */
  expr: string;
};

export type ProjectionDescriptor = {
  t: 'proj';
  pid: string;
  /** Slot name (empty string for default slot) */
  name: string;
  /** Fallback content sub-factory function name */
  fallback?: string;
  /** A later slot of `name` in its factory: shows only its fallback, at `slot-dup:${pid}`. */
  dup?: true;
};

// ─── Phase 2: Structural directive descriptor types ─────────────────────────

export type IfBranch = {
  /** Condition expression (absent for @else) */
  expr?: string;
  /** Sub-factory function name */
  factory: string;
};

export type IfDescriptor = {
  t: 'if';
  pid: string;
  branches: IfBranch[];
};

export type ForDescriptor = {
  t: 'for';
  pid: string;
  /** Loop item variable name */
  item: string;
  /** Loop index variable name */
  index?: string;
  /** Collection expression */
  expr: string;
  /** TrackBy expression */
  trackBy?: string;
  /** The loop element's tag, for diagnostics */
  tag?: string;
  /** Body sub-factory function name */
  factory: string;
};

export type SwitchCase = {
  /** Case value expression (absent for @default) */
  val?: string;
  /** Case sub-factory function name */
  factory: string;
};

export type SwitchDescriptor = {
  t: 'switch';
  pid: string;
  /** Switch expression */
  expr: string;
  cases: SwitchCase[];
};

/** Union of all binding descriptor types (Phase 1 + Phase 2 + Phase 3). */
export type BindingDescriptor =
  | EventDescriptor
  | InterpolationDescriptor
  | ClassDescriptor
  | ClassesDescriptor
  | StyleDescriptor
  | BoundDescriptor
  | RefDescriptor
  | BindDescriptor
  | IfDescriptor
  | ForDescriptor
  | SwitchDescriptor
  | ComponentDescriptor
  | DeferDescriptor
  | ErrorBoundaryDescriptor
  | ProjectionDescriptor;

// ─── Codegen ─────────────────────────────────────────────────────────────────

/**
 * Walk a PithyNode tree and extract non-structural binding descriptors.
 *
 * Extracts:
 * - Event handlers (`@click="expr"`)
 * - Text interpolations (`{{ expr }}`)
 * - Class directives (`[class.active]="expr"`)
 * - Class groups (`[classes]="expr"`)
 * - Style bindings (`[style.color]="expr"`)
 * - Bound attributes (`[attr]="expr"`)
 * - Ref directives (`@ref="name"`)
 * - Two-way bind (`@bind="signal"`)
 *
 * Skips structural directive nodes (@if, @for, @switch, @case, @else, etc.)
 * — those are handled by sub-factories via `generateDomFactory`.
 * Also extracts Phase 3 descriptors: components, @defer, @error.
 *
 * @example
 * ```typescript
 * const descriptors = generateBindings(pithyNodes);
 * // Returns: [{ t: 'event', pid: 'r1', event: 'click', expr: 'increment()' }, ...]
 * ```
 */
/** @codexApi {"parent":"pithy.aot.generate-bindings","name":"generateBindings","stability":"experimental","signature":"(nodes: PithyNode[], childFactories?: ReadonlyMap<string, string>, slotFactories?: ReadonlyMap<string, Record<string, string>>) => BindingDescriptor[]"} */
export function generateBindings(
  nodes: PithyNode[],
  childFactories?: ReadonlyMap<string, string>,
  slotFactories?: ReadonlyMap<string, Record<string, string>>
): BindingDescriptor[] {
  const descriptors: BindingDescriptor[] = [];

  for (const node of nodes) {
    collectBindings(node, descriptors, childFactories, slotFactories);
  }

  return descriptors;
}

function collectBindings(
  node: PithyNode,
  out: BindingDescriptor[],
  childFactories?: ReadonlyMap<string, string>,
  slotFactories?: ReadonlyMap<string, Record<string, string>>
): void {
  if (node.type === 'text') {
    collectTextBindings(node, out);
    return;
  }

  if (node.type !== 'element') return;

  const d = node.directives;

  // Skip structural directive nodes — their bindings are handled by sub-factories.
  // Exception: @switch nodes stay in the DOM, so extract their non-structural bindings.
  // All @switch children are skipped (cases handled by sub-factories, others not in AOT DOM).
  if (isStructuralNode(node) && d?.switch === undefined) {
    return;
  }

  const pid = node.nodeId;

  // Extract directives only when this element has a pid.
  // Even if pid is absent (e.g. synthetic wrappers), we still recurse
  // into children below so descendant bindings are not silently dropped.
  if (pid) {
    // Event handlers
    if (d?.events) {
      for (const [eventWithMods, expr] of Object.entries(d.events)) {
        if (!expr.trim()) continue;
        const parts = eventWithMods.split('.');
        const event = parts[0];
        const mods = parts.slice(1);
        const desc: EventDescriptor = { t: 'event', pid, event, expr };
        if (mods.length > 0) desc.mods = mods;
        out.push(desc);
      }
    }

    // Class directives: [class.active]="expr"
    if (d?.classMap) {
      for (const [name, expr] of Object.entries(d.classMap)) {
        out.push({ t: 'class', pid, name, expr });
      }
    }

    if (d?.classes) {
      out.push({ t: 'classes', pid, expr: d.classes });
    }

    // Style bindings: [style.color]="expr"
    if (d?.styleMap) {
      for (const [prop, expr] of Object.entries(d.styleMap)) {
        out.push({ t: 'style', pid, prop, expr });
      }
    }

    // Bound attributes: [disabled]="expr"
    if (d?.bound) {
      for (const [attr, expr] of Object.entries(d.bound)) {
        out.push({ t: 'bound', pid, attr, expr });
      }
    }

    // Ref directive: @ref="name"
    if (d?.ref) {
      out.push({ t: 'ref', pid, name: d.ref });
    }

    // Two-way bind: @bind="signal"
    if (d?.bind) {
      out.push({ t: 'bind', pid, expr: d.bind });
    }

    // ─── Phase 3: Component, defer, error boundary ──────────────────────

    // Component descriptor: isComponent flag set by the parser
    if (node.isComponent) {
      const tag = node.originalTagName ?? node.tagName ?? '';
      // Collect non-directive, non-internal attributes as props.
      // Matches runtime bindComponentsTags.ts which skips data-*, class, style, directives.
      // Use originalAttrs for key casing (parse5 lowercases node.attrs keys).
      const props: Record<string, string> = {};
      for (const [name, value] of Object.entries(node.attrs ?? {})) {
        if (
          name.startsWith('@') ||
          name.startsWith('[') ||
          name === 'data-pid' ||
          name === 'slot'
        )
          continue;
        if (name === 'class' || name === 'style') continue;
        const originalName = node.originalAttrs?.[name] ?? name;
        if (originalName.startsWith('data-')) continue;
        props[originalName] = value;
      }
      const desc: ComponentDescriptor = { t: 'comp', pid, tag, props };
      const children = childFactories?.get(pid);
      if (children) desc.children = children;
      const slots = slotFactories?.get(pid);
      if (slots) desc.slots = slots;
      out.push(desc);
    }

    // Defer directive: @defer="visible|when"
    if (d?.defer && d?.load) {
      const desc: DeferDescriptor = {
        t: 'defer',
        pid,
        trigger: d.defer,
        load: d.load,
      };
      if (d.placeholder !== undefined) desc.placeholder = d.placeholder;
      if (d.when !== undefined) desc.when = d.when;
      if (d.deferPriority !== undefined) desc.priority = d.deferPriority;
      if (d.deferTimeout !== undefined) desc.timeout = d.deferTimeout;
      out.push(desc);
    }

    // Error boundary: @error="errorSignal"
    if (d?.error) {
      out.push({ t: 'error', pid, expr: d.error });
    }
  }

  // Recurse into children.
  // Skip ALL children of @switch nodes — @case/@default are handled by sub-factories,
  // and any other children are invalid template syntax that won't exist in the AOT DOM.
  if (
    node.children &&
    d?.switch === undefined &&
    !(pid && (childFactories?.has(pid) || slotFactories?.has(pid)))
  ) {
    for (const child of node.children) {
      collectBindings(child, out, childFactories, slotFactories);
    }
  }
}

/**
 * Extract interpolation descriptors from a text node.
 *
 * Text nodes with `{{ expr }}` interpolations get split into static parts
 * and expression parts. The parent element's pid is used since text nodes
 * don't have their own pid.
 *
 * We use the text node's parentId to reference the containing element.
 */
function collectTextBindings(node: PithyNode, out: BindingDescriptor[]): void {
  if (!node.interpolations || node.interpolations.length === 0) return;

  const pid = node.parentId ?? '';
  const text = node.textContent ?? '';

  // Build parts array: interleave static text with expressions
  const parts: ({ s: string } | { e: string })[] = [];
  let lastIndex = 0;

  // Known limitation: we use indexOf(interp.raw) to locate interpolations in the text.
  // This is fragile if whitespace differs between interp.raw and textContent. The parser's
  // InterpolationInfo has an optional `location` field with start/end offsets, but
  // extractInterpolationsFromText does not populate it. If location offsets become available,
  // prefer using them directly instead of indexOf.
  for (const interp of node.interpolations) {
    const interpIndex = text.indexOf(interp.raw, lastIndex);
    if (interpIndex === -1) {
      // Raw text not found (malformed input) — push expression, skip static extraction
      parts.push({ e: interp.expression });
      continue;
    }
    if (interpIndex > lastIndex) {
      const staticPart = text.substring(lastIndex, interpIndex);
      if (staticPart) parts.push({ s: staticPart });
    }
    parts.push({ e: interp.expression });
    lastIndex = interpIndex + interp.raw.length;
  }

  // Trailing static text after last interpolation
  if (lastIndex < text.length) {
    const trailing = text.substring(lastIndex);
    if (trailing) parts.push({ s: trailing });
  }

  if (parts.length > 0) {
    out.push({ t: 'interp', pid, parts });
  }
}

/**
 * Serialize a binding descriptor array to a JS code string.
 *
 * Produces a compact JSON-like representation with single-quoted strings
 * and single-letter keys, suitable for inlining in generated factory code.
 * Returns `'[]'` for empty arrays.
 *
 * @param descriptors - Array of binding descriptors from `generateBindings`
 * @returns JS code string (e.g. `[{t:'event',pid:'r1',event:'click',expr:'inc()'}]`)
 *
 * @example
 * ```typescript
 * const code = serializeBindings([
 *   { t: 'event', pid: 'r1', event: 'click', expr: 'inc()' },
 *   { t: 'ref', pid: 'r2', name: 'myRef' },
 * ]);
 * // code: "[{t:'event',pid:'r1',event:'click',expr:'inc()'},{t:'ref',pid:'r2',name:'myRef'}]"
 * ```
 */
/** @codexApi {"parent":"pithy.aot.generate-bindings","name":"serializeBindings","stability":"experimental","signature":"(descriptors: BindingDescriptor[]) => string"} */
export function serializeBindings(descriptors: BindingDescriptor[]): string {
  if (descriptors.length === 0) return '[]';

  const items = descriptors.map(serializeDescriptor);
  return `[${items.join(',')}]`;
}

function serializeDescriptor(d: BindingDescriptor): string {
  switch (d.t) {
    case 'event': {
      let s = `{t:'event',pid:'${escapeJS(d.pid)}',event:'${escapeJS(d.event)}',expr:'${escapeJS(d.expr)}'`;
      if (d.mods && d.mods.length > 0) {
        s += `,mods:[${d.mods.map(m => `'${escapeJS(m)}'`).join(',')}]`;
      }
      return s + '}';
    }
    case 'interp': {
      const parts = d.parts
        .map(p =>
          's' in p ? `{s:'${escapeJS(p.s)}'}` : `{e:'${escapeJS(p.e)}'}`
        )
        .join(',');
      return `{t:'interp',pid:'${escapeJS(d.pid)}',parts:[${parts}]}`;
    }
    case 'class':
      return `{t:'class',pid:'${escapeJS(d.pid)}',name:'${escapeJS(d.name)}',expr:'${escapeJS(d.expr)}'}`;
    case 'classes':
      return `{t:'classes',pid:'${escapeJS(d.pid)}',expr:'${escapeJS(d.expr)}'}`;
    case 'bound':
      return `{t:'bound',pid:'${escapeJS(d.pid)}',attr:'${escapeJS(d.attr)}',expr:'${escapeJS(d.expr)}'}`;
    case 'ref':
      return `{t:'ref',pid:'${escapeJS(d.pid)}',name:'${escapeJS(d.name)}'}`;
    case 'style':
      return `{t:'style',pid:'${escapeJS(d.pid)}',prop:'${escapeJS(d.prop)}',expr:'${escapeJS(d.expr)}'}`;
    case 'bind':
      return `{t:'bind',pid:'${escapeJS(d.pid)}',expr:'${escapeJS(d.expr)}'}`;

    // ─── Phase 2: Structural descriptor serialization ────────────────────
    // Factory references are emitted as bare identifiers (no quotes)
    // because they reference functions defined in the same scope.

    case 'if': {
      const branches = d.branches
        .map(b => {
          if (b.expr !== undefined) {
            return `{expr:'${escapeJS(b.expr)}',factory:${b.factory}}`;
          }
          return `{factory:${b.factory}}`; // @else has no expr
        })
        .join(',');
      return `{t:'if',pid:'${escapeJS(d.pid)}',branches:[${branches}]}`;
    }
    case 'for': {
      let s = `{t:'for',pid:'${escapeJS(d.pid)}',item:'${escapeJS(d.item)}',expr:'${escapeJS(d.expr)}',factory:${d.factory}`;
      if (d.index) s += `,index:'${escapeJS(d.index)}'`;
      if (d.trackBy) s += `,trackBy:'${escapeJS(d.trackBy)}'`;
      if (d.tag) s += `,tag:'${escapeJS(d.tag)}'`;
      return s + '}';
    }
    case 'switch': {
      const cases = d.cases
        .map(c => {
          if (c.val !== undefined) {
            return `{val:'${escapeJS(c.val)}',factory:${c.factory}}`;
          }
          return `{factory:${c.factory}}`; // @default has no val
        })
        .join(',');
      return `{t:'switch',pid:'${escapeJS(d.pid)}',expr:'${escapeJS(d.expr)}',cases:[${cases}]}`;
    }

    // ─── Phase 3: Component, projection, defer, error boundary ────────────

    case 'comp': {
      const props = Object.entries(d.props)
        .map(([k, v]) => `'${escapeJS(k)}':'${escapeJS(v)}'`)
        .join(',');
      let s = `{t:'comp',pid:'${escapeJS(d.pid)}',tag:'${escapeJS(d.tag)}',props:{${props}}`;
      if (d.children) s += `,children:${d.children}`;
      if (d.slots)
        s += `,slots:{${Object.entries(d.slots)
          // A bare `'__proto__':` key would set the prototype instead.
          .map(([name, f]) => `['${escapeJS(name)}']:${f}`)
          .join(',')}}`;
      return s + '}';
    }
    case 'defer': {
      let s = `{t:'defer',pid:'${escapeJS(d.pid)}',trigger:'${escapeJS(d.trigger)}',load:'${escapeJS(d.load)}'`;
      if (d.placeholder !== undefined)
        s += `,placeholder:'${escapeJS(d.placeholder)}'`;
      if (d.when !== undefined) s += `,when:'${escapeJS(d.when)}'`;
      if (d.priority !== undefined) s += `,priority:'${escapeJS(d.priority)}'`;
      if (d.timeout !== undefined) s += `,timeout:${d.timeout}`;
      return s + '}';
    }
    case 'error': {
      return `{t:'error',pid:'${escapeJS(d.pid)}',expr:'${escapeJS(d.expr)}'}`;
    }
    case 'proj': {
      let s = `{t:'proj',pid:'${escapeJS(d.pid)}',name:'${escapeJS(d.name)}'`;
      if (d.fallback) s += `,fallback:${d.fallback}`;
      if (d.dup) s += ',dup:__slotDup';
      return s + '}';
    }

    default: {
      const _exhaustive: never = d;
      throw new Error(
        `Unknown binding descriptor type: ${(_exhaustive as BindingDescriptor).t}`
      );
    }
  }
}
