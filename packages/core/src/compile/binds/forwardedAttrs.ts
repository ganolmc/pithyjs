/** @codex
{
  "id": "pithy.runtime.components",
  "title": "Component Tag Binding System",
  "category": "runtime"
}
*/

import { DIRECTIVE_ATTR_PREFIXES, isDirectiveAttr } from '@pithyjs/compiler';
import { nodeExpando } from '../nodeExpando';
import { isDeclaredDirective } from './declaredDirective';

const FORWARDED_DIRECTIVE_ATTRS = new Set(['data-classes']);

// Runtime-owned attributes: forwarding them would give the rendered root the
// component tag's node identity, its parent's style scope, or its loop/defer state.
const RUNTIME_ATTRS = new Set(['data-pid', 'data-for']);
const RUNTIME_ATTR_PREFIXES = ['data-scope-', 'data-defer-', 'data-loop-'];

/**
 * Whether a `data-*` attribute on a component tag belongs on the rendered root.
 *
 * Shared by both compilation paths — the JIT binder (`bindComponentTags`) and
 * the AOT binder (`applyComponent`) — so a plain `data-testid` cannot survive
 * `pnpm dev` and vanish in a production build.
 */
function isForwardableAttr(name: string): boolean {
  if (!name.startsWith('data-') || name.length === 'data-'.length) return false;
  if (DIRECTIVE_ATTR_PREFIXES.some(prefix => name.startsWith(prefix))) {
    return true;
  }
  if (FORWARDED_DIRECTIVE_ATTRS.has(name)) return true;
  if (isDirectiveAttr(name)) return false;
  if (RUNTIME_ATTRS.has(name)) return false;
  return !RUNTIME_ATTR_PREFIXES.some(prefix => name.startsWith(prefix));
}

/** Collect the `data-*` attributes to carry from a component tag to its rendered root. */
export function collectForwardedAttrs(el: Element): ForwardedAttr[] {
  const forwarded: ForwardedAttr[] = [];
  for (const attr of Array.from(el.attributes)) {
    if (isForwardableAttr(attr.name)) {
      forwarded.push([attr.name, attr.value, isDeclaredDirective(attr)]);
    }
  }
  return forwarded;
}

/** Name, value, and whether the tag's template wrote that value. */
export type ForwardedAttr = [name: string, value: string, declared: boolean];

/**
 * Write collected attributes onto the rendered root.
 *
 * A forwarded `data-*` REPLACES the component's own value, where a forwarded
 * `class` merges into it — the asymmetry is invisible at the call site, and
 * ui-kit drives styling from `data-variant`/`data-color`/`data-size`, so an
 * author who copies one out of devtools silently overrides the prop that set
 * it. The DEV warning surfaces that collision without picking a winner.
 *
 * Shared by both binders so the two paths cannot drift.
 */
export function applyForwardedAttrs(
  target: Element,
  forwarded: ForwardedAttr[],
  tag: string
): void {
  for (const [name, value, declared] of forwarded) {
    if (
      import.meta.env?.DEV &&
      target.hasAttribute(name) &&
      target.getAttribute(name) !== value
    ) {
      console.warn(
        `[PithyJS] <${tag}> forwarded ${name}="${value}" over the component's own "${target.getAttribute(name)}".`
      );
    }
    target.setAttribute(name, value);
    const records = (nodeExpando(target).__forwardedDirectives ??= new Map());
    if (declared) records.set(name, value);
    else records.delete(name);
  }
}
