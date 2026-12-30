/** @codex
{
  "id": "pithy.runtime.attributes",
  "title": "Bound Attribute Binding System",
  "category": "runtime"
}
*/

import { isDeclaredDirective } from './declaredDirective';
import { effect } from '@pithyjs/signals';
import { nodeExpando, type StyleOwners } from '../nodeExpando';

/**
 * Binds [attr]="expression" bindings like [class]="dynamicClass"
 * using reactive effect evaluation.
 */
/** @codexApi {"parent":"pithy.runtime.attributes","name":"bindBoundAttributes","stability":"stable","signature":"(root: Element | DocumentFragment, context: Record<string, unknown>, disposers: (() => void)[]) => void"} */
export function bindBoundAttributes(
  root: Element | DocumentFragment,
  context: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  root.querySelectorAll('*').forEach(el => {
    // Use element's own __pithyCtx when available (projected slot content
    // carries the parent component's context via this property).
    const elCtx =
      nodeExpando(el).__pithyForwardCtx ??
      nodeExpando(el).__pithyCtx ??
      context;

    for (const attr of Array.from(el.attributes)) {
      if (!attr.name.startsWith('data-bind-') || !isDeclaredDirective(attr))
        continue;

      const attrName = attr.name.slice('data-bind-'.length);
      const expr = attr.value;

      // Remove data-bind-* attribute after capturing expression to prevent
      // double-processing when component subtrees are inserted into outer DOM
      el.removeAttribute(attr.name);

      const writeStyle = attrName === 'style' ? styleWriter(el) : null;
      const stop = effect(() => {
        writeBound(el, attrName, expr, writeStyle, () =>
          evaluateExpression(expr, elCtx)
        );
      });

      disposers.push(stop);
    }
  });
}

/**
 * Every binding on one element's `style`. Strings compose in bind order, then
 * each `[style.x]` applies on top, so nothing depends on reading the CSSOM back:
 * a value there cannot show which binding wrote it.
 */
function styleOwners(el: Element): StyleOwners {
  const node = nodeExpando(el);
  return (node.__styleOwners ??= { strings: [], props: new Map() });
}

function renderStyle(el: Element, owners: StyleOwners): void {
  const text = owners.strings.filter(Boolean).join('; ');
  if (text) el.setAttribute('style', text);
  else el.removeAttribute('style');
  const style = (el as Partial<ElementCSSInlineStyle>).style;
  for (const [prop, [value, priority]] of owners.props) {
    style?.setProperty(prop, value, priority);
  }
  if (owners.hidden) style?.setProperty('display', 'none');
}

/**
 * Hides `el` on top of its own style and every `[style]` binding: an update
 * while it is hidden shows once every `by` has released it.
 */
/** @codexApi {"parent":"pithy.runtime.attributes","name":"setHidden","stability":"internal","signature":"(el: Element, hidden: boolean, by?: 'boundary' | 'defer') => void"} */
export function setHidden(
  el: Element,
  hidden: boolean,
  by: 'boundary' | 'defer' = 'defer'
): void {
  const owners = styleOwners(el);
  const hiders = (owners.hiders ??= new Set());
  if (hidden) hiders.add(by);
  else hiders.delete(by);
  const base = owners.hidden;
  if (!!hiders.size === !!base) return;
  owners.hidden = hiders.size ? baseStyleProp(el, 'display') : undefined;
  const style = (el as Partial<ElementCSSInlineStyle>).style;
  if (!base) style?.setProperty('display', 'none');
  else if (owners.strings.length) renderStyle(el, owners);
  else {
    style?.removeProperty('display');
    style?.setProperty('display', ...(owners.props.get('display') ?? base));
  }
}

/** @codexApi {"parent":"pithy.runtime.attributes","name":"styleWriter","stability":"internal","signature":"(el: Element) => (text: string) => void"} */
export function styleWriter(el: Element): (text: string) => void {
  const owners = styleOwners(el);
  if (!owners.strings.length) {
    const style = (el as Partial<ElementCSSInlineStyle>).style;
    if (owners.hidden) style?.setProperty('display', ...owners.hidden);
    for (const prop of owners.props.keys()) style?.removeProperty(prop);
    owners.strings.push(el.getAttribute('style') ?? '');
  }
  const slot = owners.strings.push('') - 1;
  return text => {
    owners.strings[slot] = text;
    renderStyle(el, owners);
  };
}

/**
 * One property of the element's own style, beneath every binding: the authored
 * `style`, which a whole-style binding composes on top of.
 */
/** @codexApi {"parent":"pithy.runtime.attributes","name":"baseStyleProp","stability":"internal","signature":"(el: Element, prop: string) => readonly [string, string]"} */
export function baseStyleProp(
  el: Element,
  prop: string
): readonly [string, string] {
  const owners = nodeExpando(el).__styleOwners;
  if (prop === 'display' && owners?.hidden && !owners.strings.length)
    return owners.hidden;
  const style = owners?.strings.length
    ? declarations(owners.strings[0])
    : (el as Partial<ElementCSSInlineStyle>).style;
  return [
    style?.getPropertyValue(prop) ?? '',
    style?.getPropertyPriority(prop) ?? '',
  ];
}

/** @codexApi {"parent":"pithy.runtime.attributes","name":"setBaseStyleProp","stability":"internal","signature":"(el: Element, prop: string, value: string | null, priority?: string) => void"} */
export function setBaseStyleProp(
  el: Element,
  prop: string,
  value: string | null,
  priority = ''
): void {
  const owners = nodeExpando(el).__styleOwners;
  if (owners?.strings.length) {
    const base = declarations(owners.strings[0]);
    if (value === null) base.removeProperty(prop);
    else base.setProperty(prop, value, priority);
    owners.strings[0] = base.cssText;
    renderStyle(el, owners);
    return;
  }
  if (prop === 'display' && owners?.hidden) {
    owners.hidden = [value ?? '', priority];
    return;
  }
  const style = (el as Partial<ElementCSSInlineStyle>).style;
  if (value === null) style?.removeProperty(prop);
  else style?.setProperty(prop, value, priority);
}

function declarations(text: string): CSSStyleDeclaration {
  const scratch = document.createElement('div');
  scratch.setAttribute('style', text);
  return scratch.style;
}

/** @codexApi {"parent":"pithy.runtime.attributes","name":"setStyleProp","stability":"internal","signature":"(el: Element, prop: string, value: string | null, priority?: string) => void"} */
export function setStyleProp(
  el: Element,
  prop: string,
  value: string | null,
  priority = ''
): void {
  const owners = styleOwners(el);
  const style = (el as Partial<ElementCSSInlineStyle>).style;
  owners.props.delete(prop);
  if (value !== null) owners.props.set(prop, [value, priority]);
  if (owners.strings.length) {
    renderStyle(el, owners);
  } else if (value === null) {
    style?.removeProperty(prop);
  } else {
    style?.setProperty(prop, value, priority);
  }
  if (owners.hidden) {
    if (prop === 'display') owners.hidden = ['', ''];
    style?.setProperty('display', 'none');
  }
}

const LINK_SCHEME_RE = /^(?:javascript|vbscript|data):/i;
// A data: frame, form target or animated href loads in an opaque origin, so only a link refuses data:.
const SCRIPT_SCHEME_RE = /^(?:javascript|vbscript):/i;
const LINK_ATTRS = ['href', 'xlink:href'];
const LINK_SINK = { attrs: LINK_ATTRS, scheme: LINK_SCHEME_RE };
const FORM_ACTION_SINK = { attrs: ['formaction'], scheme: SCRIPT_SCHEME_RE };
const URL_SINKS = new Map<string, { attrs: readonly string[]; scheme: RegExp }>(
  [
    ['a', LINK_SINK],
    ['area', LINK_SINK],
    ['set', { attrs: ['to'], scheme: SCRIPT_SCHEME_RE }],
    ['animate', { attrs: ['to', 'from', 'values'], scheme: SCRIPT_SCHEME_RE }],
    ['iframe', { attrs: ['src'], scheme: SCRIPT_SCHEME_RE }],
    ['frame', { attrs: ['src'], scheme: SCRIPT_SCHEME_RE }],
    ['form', { attrs: ['action'], scheme: SCRIPT_SCHEME_RE }],
    ['button', FORM_ACTION_SINK],
    ['input', FORM_ACTION_SINK],
  ]
);

function hasScheme(url: string, scheme: RegExp): boolean {
  const compact = [...url].filter(c => c > ' ' && c !== '\x7f').join('');
  return scheme.test(compact);
}

function rejectsScriptSink(el: Element, name: string, text: string): boolean {
  // An SVG name keeps its case, and the HTML parser lowercases it again when it reads SSR output.
  const tag = el.localName.toLowerCase();
  const attr = name.toLowerCase();
  if (tag === 'iframe' && attr === 'srcdoc') {
    if (import.meta.env?.DEV && text !== '') {
      console.warn(
        '[PithyJS] A bound [srcdoc] is rejected: its HTML runs with the page origin. Bind [src] to a data:text/html URL, which loads in an opaque origin.'
      );
    }
    return true;
  }
  const sink = URL_SINKS.get(tag);
  if (!sink?.attrs.includes(attr)) return false;
  const urls = attr === 'values' ? text.split(';') : [text];
  if (!urls.some(url => hasScheme(url, sink.scheme))) return false;
  if (import.meta.env?.DEV) {
    console.warn(`[PithyJS] Unsafe [${attr}] rejected: "${text}".`);
  }
  return true;
}

const TEXT_BOOLEAN_ATTR = /^(?:aria-.+|contenteditable|draggable|spellcheck)$/i;
const FORM_CONTROLS = new Set(['input', 'select', 'textarea']);

function syncSelect(select: HTMLSelectElement): void {
  const bound = nodeExpando(select).__selectValue;
  if (!bound) return;
  const picks = select.multiple ? bound.picks : null;
  let found = false;
  for (const option of select.querySelectorAll('option')) {
    const match: boolean = picks
      ? picks.has(option.value)
      : !found && option.value === bound.text;
    option.toggleAttribute('selected', match);
    if (select.multiple) option.selected = match;
    found ||= match;
  }
  if (!select.multiple) select.value = bound.text;
}

function syncOption(option: HTMLOptionElement): void {
  const select = option.closest('select');
  const bound = select && nodeExpando(select).__selectValue;
  if (!select || !bound) return;
  if (select.multiple && bound.picks) {
    const match = bound.picks.has(option.value);
    option.toggleAttribute('selected', match);
    option.selected = match;
  } else if (option.selected || option.value === bound.text) {
    syncSelect(select);
  }
}

function setControlValue(el: Element, text: string, value?: unknown): void {
  if (el.localName === 'option') {
    syncOption(el as HTMLOptionElement);
    return;
  }
  if (!FORM_CONTROLS.has(el.localName)) return;
  const control = el as HTMLInputElement;
  if (control.type === 'file') return;
  if (el.localName === 'select') {
    const picks = Array.isArray(value) ? new Set(value.map(String)) : null;
    nodeExpando(el).__selectValue = { text, picks };
    syncSelect(el as HTMLSelectElement);
    return;
  }
  if (el.localName === 'textarea' && el.textContent !== text) {
    el.textContent = text;
  }
  if (control.value !== text) control.value = text;
}

function writeValue(
  el: Element,
  attr: string,
  value: unknown,
  writeStyle: ((text: string) => void) | null
): void {
  if (value == null) {
    if (writeStyle) writeStyle('');
    else el.removeAttribute(attr);
    if (attr === 'value') setControlValue(el, '');
    return;
  }
  if (typeof value === 'boolean' && !TEXT_BOOLEAN_ATTR.test(attr)) {
    if (writeStyle) writeStyle('');
    else if (value) el.setAttribute(attr, '');
    else el.removeAttribute(attr);
    return;
  }
  const text = String(value);
  if (writeStyle) {
    writeStyle(text);
  } else if (rejectsScriptSink(el, attr, text)) {
    el.removeAttribute(attr);
  } else {
    el.setAttribute(attr, text);
    if (attr === 'value') setControlValue(el, text, value);
  }
}

/** @codexApi {"parent":"pithy.runtime.attributes","name":"UNCOMPILED","stability":"internal","signature":"Error"} */
export const UNCOMPILED = new Error('The expression does not compile');

/** @codexApi {"parent":"pithy.runtime.attributes","name":"writeBound","stability":"internal","signature":"(el: Element, attr: string, expr: string, writeStyle: ((text: string) => void) | null, read: () => unknown) => void"} */
export function writeBound(
  el: Element,
  attr: string,
  expr: string,
  writeStyle: ((text: string) => void) | null,
  read: () => unknown
): void {
  try {
    writeValue(el, attr, read(), writeStyle);
  } catch (err) {
    if (import.meta.env?.DEV && err !== UNCOMPILED) {
      console.warn(`[pithy] Failed to evaluate: ${expr}`, err);
    }
    removeBound(el, attr, writeStyle);
  }
  if (attr === 'multiple' && el.localName === 'select') {
    syncSelect(el as HTMLSelectElement);
  }
}

function removeBound(
  el: Element,
  attr: string,
  writeStyle: ((text: string) => void) | null
): void {
  try {
    if (writeStyle) {
      writeStyle('');
    } else {
      const control = el as HTMLInputElement;
      const kept = control.value;
      el.removeAttribute(attr);
      if (
        attr === 'value' &&
        FORM_CONTROLS.has(el.localName) &&
        control.value !== kept
      ) {
        control.value = kept;
      }
    }
  } catch {
    /* ignore */
  }
}

function evaluateExpression(
  expr: string,
  context: Record<string, unknown>
): unknown {
  // eslint-disable-next-line no-new-func -- args-style template expression evaluation is a core framework feature
  const compiled = new Function(
    ...Object.keys(context),
    `return (${expr})`
  ) as (...args: unknown[]) => unknown;
  return compiled(...Object.values(context));
}
