/** @codex
{
  "id": "pithy.compiler.attr-interpolation",
  "title": "Attribute Interpolation Rewrite",
  "category": "compiler"
}
*/

import { matchInterpolations } from '@pithyjs/template-parse';
import { isDirectiveAttr } from '../directives';

const NEVER_REWRITTEN = new Set(['track', 'slot', 'data-slot', 'data-pid']);
const INTERPOLATION = /\{\{[\s\S]*?\}\}/g;

let inBuild = false;

// A production SSR server also parses in Node with no env, so only the build
// entry turns warnings on there. The DEV check lets a browser bundle drop them.
function warnings(): boolean {
  return (
    import.meta.env?.DEV !== false && (Boolean(import.meta.env?.DEV) || inBuild)
  );
}

/** @codexApi {"parent":"pithy.compiler.attr-interpolation","name":"warn","stability":"internal","signature":"(message: string) => void"} */
export function warn(message: string): void {
  if (warnings()) console.warn(`[pithy] ${message}`);
}

/** @codexApi {"parent":"pithy.compiler.attr-interpolation","name":"withBuildWarnings","stability":"internal","signature":"<T>(parse: () => T) => T"} */
export function withBuildWarnings<T>(parse: () => T): T {
  inBuild = true;
  try {
    return parse();
  } finally {
    inBuild = false;
  }
}

function warnBooleanAttr(name: string, value: string): void {
  if (
    warnings() &&
    /^(allowfullscreen|async|autofocus|autoplay|checked|controls|default|defer|disabled|formnovalidate|hidden|inert|ismap|loop|multiple|muted|nomodule|novalidate|open|playsinline|readonly|required|reversed|selected)$/i.test(
      name
    )
  ) {
    warn(
      `${name}="${value}" writes text, and any text turns ${name} on, even "false". Use [${name}].`
    );
  }
}

function endsEarly(value: string): boolean {
  if (!value.replace(INTERPOLATION, '').includes('}}')) return false;
  return matchInterpolations(value).some(({ expr }) => {
    const count = (re: RegExp) => expr.match(re)?.length ?? 0;
    return (
      count(/[({[]/g) > count(/[)}\]]/g) ||
      [/'/g, /"/g, /`/g, /\//g].some(q => count(q) % 2 === 1)
    );
  });
}

function hasInterpolation(value: string): boolean {
  return matchInterpolations(value).some(({ expr }) => expr.trim());
}

function skipsAttr(name: string, value: string): boolean {
  return (
    name.startsWith('@') ||
    name.startsWith('[') ||
    NEVER_REWRITTEN.has(name) ||
    isDirectiveAttr(name) ||
    !hasInterpolation(value)
  );
}

const isQuoted = (value: string) => /^\s*['"`]/.test(value);

/**
 * Whether the rewrite warns about this prop on a component tag, so the babel
 * plugin can stay silent for it. It must follow the branches below.
 */
/** @codexApi {"parent":"pithy.compiler.attr-interpolation","name":"warnsOnComponentProp","stability":"internal","signature":"(name: string, value: string) => boolean"} */
export function warnsOnComponentProp(name: string, value: string): boolean {
  const lower = name.toLowerCase();
  if (lower === 'slot') return hasInterpolation(value);
  return !skipsAttr(lower, value) && (/^on/.test(lower) || !isQuoted(value));
}

// A template literal turns a raw CR into LF, and an entity can decode to one.
function literalPart(text: string): string {
  return text.replace(/\\|`|\$\{|\r/g, m => (m === '\r' ? '\\r' : `\\${m}`));
}

// The newline lets an expression end in a `//` comment.
function guarded(expr: string): string {
  return `(()=>{try{return String((${expr}\n)??'')}catch{return ''}})()`;
}

function toTemplate(value: string): string {
  let out = '';
  let at = 0;
  for (const { expr, index } of matchInterpolations(value)) {
    out += literalPart(value.slice(at, index));
    if (expr.trim()) out += `\${${guarded(expr.trim())}}`;
    at = index + expr.length + 4;
  }
  return `\`${out}${literalPart(value.slice(at))}\``;
}

// The marker must not occur in the value, which is already entity-decoded.
function punchHoles(value: string): {
  text: string;
  hole: string;
  restore: (text: string) => string;
} {
  let code = 0xe000;
  while (value.includes(String.fromCharCode(code))) code++;
  const hole = String.fromCharCode(code);
  const holeRe = new RegExp(`${hole}(\\d+)${hole}`, 'g');
  const holes: string[] = [];
  return {
    text: value.replace(
      INTERPOLATION,
      m => `${hole}${holes.push(m) - 1}${hole}`
    ),
    hole,
    restore: text => text.replace(holeRe, (_, i) => holes[Number(i)]),
  };
}

function classToken(token: string): string {
  const found = matchInterpolations(token);
  const lone =
    found.length === 1 && token.length === found[0].expr.length + 4
      ? found[0].expr.trim()
      : '';
  return lone
    ? `(()=>{try{return String((${lone}\n)??'').replace(/^false$/,'')}catch{return ''}})()`
    : toTemplate(token);
}

// A `[class]` binding would overwrite classes other bindings add, so only the
// dynamic tokens leave the static attribute.
function rewriteClass(attrs: Record<string, string>): void {
  if ('[classes]' in attrs || '[class]' in attrs) {
    warn(
      `class="${attrs.class}" cannot interpolate beside [classes] or [class]; move the value into the binding.`
    );
    return;
  }
  const { text, hole, restore } = punchHoles(attrs.class);
  const tokens = text.split(/[\t\n\f\r ]+/).filter(Boolean);
  attrs.class = tokens.filter(t => !t.includes(hole)).join(' ');
  if (!attrs.class) delete attrs.class;
  const dynamic = tokens
    .filter(t => t.includes(hole))
    .map(t => classToken(restore(t)));
  attrs['[classes]'] = `[${dynamic.join(', ')}]`;
}

// The value stays one string so the browser applies CSS order, priority and
// fallbacks. Each write replaces the whole attribute, so it cannot share `style`
// with another owner.
function rewriteStyle(
  isComponent: boolean,
  attrs: Record<string, string>
): void {
  const value = attrs.style;
  if (isComponent) {
    warn(
      `style="${value}" is not interpolated on a component tag: it would replace the root's own styles. Use [style.prop].`
    );
  } else if (Object.keys(attrs).some(a => /^\[style[.\]]/.test(a))) {
    warn(
      `style="${value}" is not interpolated beside [style] or [style.prop]: it would replace them. Move the value into the binding.`
    );
  } else {
    delete attrs.style;
    attrs['[style]'] = toTemplate(value);
  }
}

/**
 * Turns `name="a {{ b() }}"` into the `[name]` binding it stands for, before
 * directive extraction, so dev and build receive the same attributes. The bound
 * value is always text. Other attributes on a component tag are props, where
 * `code="'{{ x }}'"` is a string.
 */
/** @codexApi {"parent":"pithy.compiler.attr-interpolation","name":"rewriteAttrInterpolations","stability":"internal","signature":"(tagName: string, isComponent: boolean, attrs: Record<string, string>) => void"} */
export function rewriteAttrInterpolations(
  tagName: string,
  isComponent: boolean,
  attrs: Record<string, string>
): void {
  if (tagName === 'slot') return;
  for (const name of Object.keys(attrs)) {
    const value = attrs[name];
    if (name === 'slot' && hasInterpolation(value)) {
      warn(
        `slot="${value}" is not interpolated: a slot takes a literal name, so this content matches no slot. Write the name, and choose between two elements with @if.`
      );
    }
    if (skipsAttr(name, value)) continue;
    if (warnings() && endsEarly(value)) {
      warn(
        `${name}="${value}": the first \`}}\` ends an interpolation, even inside a string or an object. Use [${name}] for this expression.`
      );
    }
    if (/^on/i.test(name)) {
      warn(
        `${name}="${value}" is not interpolated: a name starting with "on" can be an event handler. Use @event for a handler, or [${name}] for a plain attribute.`
      );
    } else if (name === 'class') {
      rewriteClass(attrs);
    } else if (name === 'style') {
      rewriteStyle(isComponent, attrs);
    } else if (`[${name.toLowerCase()}]` in attrs) {
      warn(`${name}="${value}" is ignored: [${name}] is also bound.`);
    } else if (!isComponent || name.startsWith('data-')) {
      if (!isComponent) warnBooleanAttr(name, value);
      delete attrs[name];
      attrs[`[${name}]`] = toTemplate(value);
    } else if (!isQuoted(value)) {
      warn(
        `<${tagName} ${name}="${value}">: \`{{ }}\` is not interpolated in a component prop, which is a JavaScript expression. Write ${name}="v()", or ${name}="'text ' + v()" for mixed text.`
      );
    }
  }
}
