/** @codex
{
  "id": "pithy.compiler.directive-extractor",
  "title": "Directive Attribute Extractor",
  "category": "compiler"
}
*/

import { KNOWN_DIRECTIVE_NAMES } from '@pithyjs/template-parse';
import { extractForDirective } from './extractForDirective';
import { DEFAULT_LAZY_TIMEOUT, ParsedDirectives } from './types';
import { svgAttrName } from '../constants';

/** @codexApi {"parent":"pithy.compiler.directive-extractor","name":"extractDirectivesFromAttrs","stability":"stable","signature":"(attrs: Record<string, string>, originalNames?: Record<string, string>, svg?: boolean) => ParsedDirectives"} */
export function extractDirectivesFromAttrs(
  attrs: Record<string, string>,
  originalNames: Record<string, string> = {},
  svg = false
): ParsedDirectives {
  const directives: ParsedDirectives = {};
  const events: Record<string, string> = {};

  for (const [name, value] of Object.entries(attrs)) {
    if (processClassDirectives(name, value, directives, originalNames[name]))
      continue;
    if (processStyleDirectives(originalNames[name] ?? name, value, directives))
      continue;
    if (processBoundDirectives(name, value, directives, svg)) continue;
    if (!name.startsWith('@')) continue;

    processAtDirectives(name, value, directives, events, attrs);
  }

  if (Object.keys(events).length) {
    directives.events = events;
  }

  return directives;
}

function processClassDirectives(
  name: string,
  value: string,
  directives: ParsedDirectives,
  originalName = name
): boolean {
  // 🔁 [class.className] → toggle single class
  if (name.startsWith('[class.') && name.endsWith(']')) {
    const className = originalName.slice(7, -1).trim(); // [class.active] → active
    directives.classMap ??= {};
    directives.classMap[className] = value;
    return true;
  }

  // ✅ Strict match: [classes] (case-sensitive)
  if (name === '[classes]') {
    directives.classes = value;
    return true;
  }

  return false;
}

const STYLE_PROP_RE = /^(--[\p{L}\p{N}_-]+|-?[a-zA-Z][a-zA-Z0-9-]*)$/u;

// Keyed in kebab-case: the HTML parser lowercases attribute names, so only
// the original spelling knows `fontSize`, and `data-style-font-size` is the
// form that survives the DOM in dev. Custom properties are case-sensitive and
// keep their spelling.
function processStyleDirectives(
  name: string,
  value: string,
  directives: ParsedDirectives
): boolean {
  if (!name.startsWith('[style.') || !name.endsWith(']')) return false;
  const raw = name.slice('[style.'.length, -1).trim();
  if (!STYLE_PROP_RE.test(raw)) {
    if (import.meta.env?.DEV) {
      console.warn(
        `[PithyJS] ⚠️ Ignoring [style.${raw}]: not a CSS property name`
      );
    }
    return true;
  }
  const prop = raw.startsWith('--')
    ? raw
    : raw.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`);
  directives.styleMap ??= {};
  directives.styleMap[prop] = value;
  return true;
}

function processBoundDirectives(
  name: string,
  value: string,
  directives: ParsedDirectives,
  svg: boolean
): boolean {
  const isBracketed = name.startsWith('[') && name.endsWith(']');
  const attrName = isBracketed ? name.slice(1, -1).trim() : '';

  // Handle slot attribute for content projection
  if (name === 'slot') {
    directives.slot = value;
    return true;
  }

  // 🔁 [attr]="expression" — EXCLUDE known class directives
  if (isBracketed && attrName !== 'classes' && !attrName.startsWith('class.')) {
    directives.bound ??= {};
    directives.bound[svg ? svgAttrName(attrName) : attrName] = value;
    return true;
  }

  return false;
}

function processAtDirectives(
  name: string,
  value: string,
  directives: ParsedDirectives,
  events: Record<string, string>,
  attrs: Record<string, string>
): void {
  const directive = name.slice(1);

  if (!KNOWN_DIRECTIVE_NAMES.has(directive)) {
    events[directive] = value;
    return;
  }

  // ✅ Basic @if / @else / @switch etc
  if (simpleDirectiveHandlers[directive]) {
    const key = keyMap[directive] ?? directive;
    (directives as Record<string, string | number | boolean>)[key] =
      simpleDirectiveHandlers[directive](value);
    return;
  }

  //  @for loop
  if (directive === 'for') {
    const parsed = extractForDirective(value);
    if (parsed) {
      parsed.trackBy = attrs['track'];
      directives.for = parsed;
    } else {
      if (import.meta.env?.DEV) {
        console.warn('[pithy] invalid @for directive:', value);
      }
    }
    return;
  }

  // 🔗 @ref directive - bind element reference
  if (directive === 'ref') {
    directives[directive] = value;
  }

  // 🔄 @bind directive - two-way data binding for form elements
  if (directive === 'bind') {
    directives[directive] = value;
  }
}

const simpleDirectiveHandlers: Record<
  string,
  (value: string) => string | number | boolean
> = {
  if: value => value,
  else: () => true,
  'else-if': value => value,
  elseIf: value => value, // Add support for @elseIf (with capital I)
  elseif: value => value, // lowercase - parse5 lowercases attrs
  switch: value => value,
  case: value => value,
  error: value => value, // @error="errorSignal"
  fallback: () => true, // @fallback (no value needed)
  routerOutlet: () => true, // @routerOutlet (no value needed)
  routeroutlet: () => true, // lowercase - parse5 lowercases attrs
  routerLink: value => value || true, // @routerLink or @routerLink="options"
  routerlink: value => value || true, // lowercase - parse5 lowercases attrs

  // Lazy loading directives
  defer: value => {
    // Validate trigger type
    if (value !== 'visible' && value !== 'when') {
      if (import.meta.env?.DEV) {
        console.warn(
          `[pithy] @defer must be "visible" or "when", got: "${value}"`
        );
      }
      return 'visible'; // Default to visible
    }
    return value;
  },
  load: value => value, // @load="LazyComponentHandle"
  placeholder: value => value, // @placeholder="Component" or @placeholder="'text'"
  when: value => value, // @when="condition()" - trigger condition
  'defer-priority': value => {
    if (value !== 'high' && value !== 'low') {
      if (import.meta.env?.DEV) {
        console.warn(
          `[pithy] @defer-priority must be "high" or "low", got: "${value}"`
        );
      }
      return 'low';
    }
    return value;
  },
  'defer-timeout': value => {
    const num = parseInt(value, 10);
    if (isNaN(num) || num <= 0) {
      if (import.meta.env?.DEV) {
        console.warn(
          `[pithy] @defer-timeout must be a positive number, got: "${value}"`
        );
      }
      return DEFAULT_LAZY_TIMEOUT;
    }
    return num;
  },
};

if (import.meta.env?.DEV) {
  for (const name of Object.keys(simpleDirectiveHandlers)) {
    if (!KNOWN_DIRECTIVE_NAMES.has(name)) {
      console.warn(
        `[pithy] directive handler "${name}" is missing from KNOWN_DIRECTIVE_NAMES`
      );
    }
  }
}

const keyMap: Record<string, keyof ParsedDirectives> = {
  'else-if': 'elseIf',
  elseIf: 'elseIf', // Add mapping for @elseIf (with capital I)
  elseif: 'elseIf', // lowercase - parse5 lowercases attrs
  'defer-priority': 'deferPriority',
  'defer-timeout': 'deferTimeout',
  routeroutlet: 'routerOutlet', // lowercase -> camelCase (parse5 lowercases attrs)
  routerlink: 'routerLink', // lowercase -> camelCase (parse5 lowercases attrs)
};
