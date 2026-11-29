/** @codex
{
  "id": "pithy.runtime.styles",
  "title": "Style Directive Binding",
  "category": "runtime"
}
*/

import { isDeclaredDirective } from './declaredDirective';
import { applyStyle } from '../../runtime/bindings/applySimple';
import { nodeExpando } from '../nodeExpando';

const PREFIX = 'data-style-';

/** @codexApi {"parent":"pithy.runtime.styles","name":"bindStyleProperties","stability":"internal","signature":"(el: Element, ctx: Record<string, unknown>, disposers: (() => void)[]) => void"} */
/**
 * Binds `[style.prop]="expr"`, which the parser emits as `data-style-prop`,
 * through the same `applyStyle` a build uses. Only names the element declared
 * are bound; an author's own `data-style-*` attribute is left alone.
 */
export function bindStyleProperties(
  el: Element,
  ctx: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  let declared: string[] | undefined;
  for (const attr of Array.from(el.attributes)) {
    if (!attr.name.startsWith(PREFIX)) continue;
    const expando = nodeExpando(el);
    declared ??= [
      ...(expando.__styleProps ?? []),
      ...Object.keys(expando.__pithyNode?.directives?.styleMap ?? {}),
    ];
    const prop = declaredName(attr.name.slice(PREFIX.length), declared);
    if (!prop || !isDeclaredDirective(attr)) continue;
    el.removeAttribute(attr.name);
    applyStyle(
      {
        t: 'style',
        pid: '',
        prop,
        expr: attr.value,
      },
      el,
      ctx,
      disposers
    );
  }
}

const asciiLower = (s: string) => s.replace(/[A-Z]/g, c => c.toLowerCase());

// HTML lowercases an attribute name and SVG keeps it, both ASCII only, so
// match the same way: toLowerCase() would merge `Öl` and `öl`.
/** @codexApi {"parent":"pithy.runtime.styles","name":"declaredName","stability":"internal","signature":"(attrName: string, declared: string[]) => string | undefined"} */
export function declaredName(
  attrName: string,
  declared: string[]
): string | undefined {
  const lower = asciiLower(attrName);
  return declared.find(d => asciiLower(d) === lower);
}
