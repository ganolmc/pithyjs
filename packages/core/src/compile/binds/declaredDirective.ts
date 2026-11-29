import { forEachDirectiveAttr } from '@pithyjs/compiler';
import { nodeExpando } from '../nodeExpando';

const asciiLower = (s: string) => s.replace(/[A-Z]/g, c => c.toLowerCase());

/**
 * Whether a directive attribute holds what a template wrote. A binder may
 * compile the value only then: `[data-on-click]` or a component can put data
 * into the same attribute, and a nested pass sees it. The value is compared
 * as well as the name, since such a write can replace a declared directive.
 */
export function isDeclaredDirective(attr: Attr): boolean {
  const { name, value, ownerElement: el } = attr;
  if (!el) return false;
  const expando = nodeExpando(el);
  if (expando.__forwardedDirectives?.get(name) === value) return true;
  const node = expando.__pithyNode;
  if (!node || node.inert) return false;
  if (isTemplateAttr(attr)) return true;
  let declared = false;
  if (node.directives) {
    const lower = asciiLower(name);
    forEachDirectiveAttr(node.directives, (attrName, expr) => {
      if (expr === value && asciiLower(attrName) === lower) declared = true;
    });
  }
  return declared;
}

/** Whether a template wrote this attribute as a plain, unbound attribute. */
export function isTemplateAttr({ name, value, ownerElement }: Attr): boolean {
  const attrs = ownerElement && nodeExpando(ownerElement).__pithyNode?.attrs;
  return attrs?.[name] === value || attrs?.[asciiLower(name)] === value;
}

/** The value of `name` on `el`, if a template wrote it. */
export function declaredValue(el: Element, name: string): string | undefined {
  const attr = el.getAttributeNode(name);
  return attr && isDeclaredDirective(attr) ? attr.value : undefined;
}
