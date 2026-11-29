/** @codex { "id": "pithy.mcp.tokens", "title": "MCP Design Token Tools", "category": "feature", "risk": "medium" } */

import type { Citation, Knowledge } from './knowledge.js';

// Ported from stylelint-plugin-pithy's token-exists rule, which exports none of it.
const FAMILIES = new Set([
  'color',
  'font',
  'radius',
  'space',
  'spacing',
  'shadow',
  'motion',
  'border',
  'ring',
  'control',
  'icon',
  'focus',
  'line',
  'blur',
  'z',
]);

const KNOWN_MISTAKES: Record<string, string> = {
  '--font-weight-regular': '--font-weight-normal',
  '--font-size-md': '--font-size-body',
  '--font-size-base': '--font-size-body',
  '--font-family-sans': '--font-family-body',
  '--color-border-subtle': '--color-border',
  '--color-border-hover': '--color-border',
  '--color-success-text': '--color-success',
  '--color-surface-container': '--color-surface-variant',
  '--color-surface-raised': '--color-surface-variant',
  '--color-primary-dark': '--color-primary-hover',
  '--color-primary-muted': '--color-primary-disabled',
  '--ring-offset-default': '--ring-offset',
  '--radius-full': '--radius-pill',
};

// Bare-number channel internals; never a useful suggestion for a value slot.
const CHANNEL_TOKEN = /-(?:l|c|h|rgb)$/;

const PHYSICAL: Record<string, string> = {
  'margin-left': 'margin-inline-start',
  'margin-right': 'margin-inline-end',
  'margin-top': 'margin-block-start',
  'margin-bottom': 'margin-block-end',
  'padding-left': 'padding-inline-start',
  'padding-right': 'padding-inline-end',
  'padding-top': 'padding-block-start',
  'padding-bottom': 'padding-block-end',
  'border-left': 'border-inline-start',
  'border-right': 'border-inline-end',
  'border-top': 'border-block-start',
  'border-bottom': 'border-block-end',
  left: 'inset-inline-start',
  right: 'inset-inline-end',
  top: 'inset-block-start',
  bottom: 'inset-block-end',
  width: 'inline-size',
  height: 'block-size',
  'min-width': 'min-inline-size',
  'max-width': 'max-inline-size',
  'min-height': 'min-block-size',
  'max-height': 'max-block-size',
  'border-top-left-radius': 'border-start-start-radius',
  'border-top-right-radius': 'border-start-end-radius',
  'border-bottom-left-radius': 'border-end-start-radius',
  'border-bottom-right-radius': 'border-end-end-radius',
};

const family = (token: string) => token.slice(2).split('-')[0];

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = row;
  }
  return prev[b.length];
}

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/**
 * The closest known token in the same family: an attested rename first, else
 * the longest shared prefix, then the smallest edit distance, then the shorter.
 *
 * @param token - An unknown `--name`.
 * @param known - Every token the design system emits.
 * @returns A suggestion, or `null` when none is close enough.
 */
/** @codexApi {"parent":"pithy.mcp.tokens","name":"suggestToken","stability":"experimental","signature":"(token: string, known: ReadonlySet<string>) => string | null"} */
export function suggestToken(
  token: string,
  known: ReadonlySet<string>
): string | null {
  const attested = KNOWN_MISTAKES[token];
  if (attested && known.has(attested)) return attested;
  let bestPrefix = -1;
  let tied: string[] = [];
  for (const candidate of known) {
    if (family(candidate) !== family(token) || CHANNEL_TOKEN.test(candidate))
      continue;
    const prefix = commonPrefix(token, candidate);
    if (prefix > bestPrefix) {
      bestPrefix = prefix;
      tied = [candidate];
    } else if (prefix === bestPrefix) tied.push(candidate);
  }
  let best: string | null = null;
  let bestScore = Infinity;
  for (const candidate of tied) {
    const score = editDistance(token, candidate);
    if (
      score < bestScore ||
      (score === bestScore && best !== null && candidate.length < best.length)
    ) {
      bestScore = score;
      best = candidate;
    }
  }
  return bestScore <= Math.max(3, Math.round(token.length * 0.5)) ? best : null;
}

/** @codexApi {"parent":"pithy.mcp.tokens","name":"TokenIssue","stability":"experimental","signature":"interface TokenIssue"} */
/** One problem `check_tokens` found. */
export interface TokenIssue {
  kind: 'unknown-token' | 'raw-color' | 'physical-property';
  line: number;
  message: string;
  /** The custom property, for `unknown-token`. */
  token?: string;
  /** The declaration's property, for `physical-property`. */
  property?: string;
  /** The raw color, for `raw-color`. */
  value?: string;
  /** The replacement, when there is one. */
  suggestion?: string | null;
}

/** @codexApi {"parent":"pithy.mcp.tokens","name":"TokenCheck","stability":"experimental","signature":"interface TokenCheck { ok: boolean; issues: TokenIssue[]; total: number; truncated: boolean }"} */
/** `ok` when there are no issues; `issues` lists the first 200 of `total`. */
export interface TokenCheck {
  ok: boolean;
  issues: TokenIssue[];
  total: number;
  truncated: boolean;
}

const MAX_ISSUES = 200;

// Past this a name is not a typo of a token, and edit distance gets costly.
const MAX_SUGGEST_LENGTH = 64;

const own = (map: Record<string, string>, key: string) =>
  Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;

// Properties whose `left`/`right` value has a logical keyword: prefix + start|end.
const PHYSICAL_VALUE: Record<string, string> = {
  'text-align': '',
  float: 'inline-',
  clear: 'inline-',
};

/**
 * `text` has comments blanked; `masked` also blanks url() and string contents
 * and Sass `#{…}` interpolation, so none of them is read as CSS. Offsets and
 * lines are kept.
 */
function mask(css: string): { text: string; masked: string } {
  const text = css.split('');
  const masked = css.split('');
  const blank = (from: number, to: number, both: boolean) => {
    for (let j = from; j < to; j++) {
      if (css[j] === '\n') continue;
      masked[j] = ' ';
      if (both) text[j] = ' ';
    }
  };
  let i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      const stop = end < 0 ? css.length : end + 2;
      blank(i, stop, true);
      i = stop;
    } else if (c === '/' && css[i + 1] === '/') {
      const end = css.indexOf('\n', i);
      const stop = end < 0 ? css.length : end;
      blank(i, stop, true);
      i = stop;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c && css[j] !== '\n')
        j += css[j] === '\\' ? 2 : 1;
      blank(i + 1, j, false);
      i = j + 1;
    } else if (c === '#' && css[i + 1] === '{') {
      let depth = 0;
      let j = i + 1;
      for (; j < css.length; j++) {
        if (css[j] === '{') depth++;
        else if (css[j] === '}' && --depth === 0) break;
      }
      const stop = Math.min(j + 1, css.length);
      blank(i, stop, false);
      i = stop;
    } else if (/url\($/i.test(css.slice(Math.max(0, i - 3), i + 1))) {
      let j = i + 1;
      while (/\s/.test(css[j] ?? '')) j++;
      // A quoted url() is a string; the string branch masks it next.
      if (css[j] === '"' || css[j] === "'") {
        i = j;
        continue;
      }
      const end = css.indexOf(')', i);
      const stop = end < 0 ? css.length : end;
      blank(i + 1, stop, false);
      i = stop;
    } else i++;
  }
  return { text: text.join(''), masked: masked.join('') };
}

const RAW_COLOR =
  /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|hwb|lab|lch)\(\s*[-+]?[\d.]/gi;

interface Declaration {
  /** Text before the first top-level `:`, trimmed; `null` for an at-rule. */
  prop: string | null;
  propAt: number;
  /** What is scanned for raw colors: the value, or an at-rule's whole text. */
  value: string;
  valueAt: number;
}

/**
 * Blanks each `selector(…)` argument of an `@supports` prelude, in one forward
 * pass; lengths are kept. `color-selector(` is a Sass name, not the function.
 */
function blankSelectors(text: string): string {
  const out = text.split('');
  const fn = /(?<![-\w$])selector\(/gi;
  for (let m = fn.exec(text); m; m = fn.exec(text)) {
    let depth = 1;
    let j = m.index + m[0].length;
    for (; j < text.length && depth > 0; j++) {
      if (text[j] === '(') depth++;
      else if (text[j] === ')') depth--;
      if (depth > 0) out[j] = ' ';
    }
    // A nested selector( lies in what was just blanked; resume after it.
    fn.lastIndex = j;
  }
  return out.join('');
}

/**
 * Splits masked text, in one pass, at top-level `{`, `}`, `;` and the end of
 * input. A piece ending in `{` is a selector and is skipped, unless it is an
 * at-rule other than `@extend`/`@at-root`/`@scope`, whose arguments can hold
 * colors; `@supports` has its `selector(…)` arguments blanked first.
 */
function declarations(masked: string): Declaration[] {
  const out: Declaration[] = [];
  let from = 0;
  let depth = 0;
  let colon = -1;
  for (let i = 0; i <= masked.length; i++) {
    const c = masked[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ':' && depth === 0 && colon < 0) colon = i;
    if (
      i < masked.length &&
      (depth > 0 || (c !== '{' && c !== '}' && c !== ';'))
    )
      continue;
    const lead = masked.slice(from, i).search(/\S/);
    if (lead >= 0) {
      const at = from + lead;
      if (masked[at] === '@') {
        if (!/^@(extend|at-root|scope)\b/i.test(masked.slice(at, at + 9)))
          out.push({
            prop: null,
            propAt: at,
            value: /^@supports\b/i.test(masked.slice(at, at + 10))
              ? blankSelectors(masked.slice(at, i))
              : masked.slice(at, i),
            valueAt: at,
          });
      } else if (c !== '{' && colon >= 0) {
        out.push({
          prop: masked.slice(at, colon).trim(),
          propAt: at,
          value: masked.slice(colon + 1, i),
          valueAt: colon + 1,
        });
      }
    }
    from = i + 1;
    depth = 0;
    colon = -1;
  }
  return out;
}

/**
 * Checks CSS or SCSS against the design-system rules: every `var(--name)` in a
 * token family must exist (with a did-you-mean), no value, custom prop, Sass
 * variable or at-rule argument holds a raw color, and properties are logical.
 * The token check skips `--_` private props, props the sheet defines itself,
 * Sass interpolation and families outside the design system.
 *
 * @param css - The stylesheet.
 * @param names - Every token the design system emits.
 * @returns The issues, in source order.
 */
/** @codexApi {"parent":"pithy.mcp.tokens","name":"checkTokens","stability":"experimental","signature":"(css: string, names: readonly string[]) => TokenCheck"} */
export function checkTokens(css: string, names: readonly string[]): TokenCheck {
  const known = new Set(names);
  const { masked } = mask(css);
  const starts = [0];
  for (let i = css.indexOf('\n'); i >= 0; i = css.indexOf('\n', i + 1))
    starts.push(i + 1);
  const lineAt = (at: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const issues: Array<TokenIssue & { at: number }> = [];
  const segments = declarations(masked);

  const selfDefined = new Set<string>();
  for (const d of segments)
    if (d.prop?.startsWith('--')) selfDefined.add(d.prop);

  for (const m of masked.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/gi)) {
    const name = m[1];
    const end = (m.index ?? 0) + m[0].length;
    if (css.startsWith('#{', end)) continue;
    if (name.startsWith('--_') || known.has(name) || selfDefined.has(name))
      continue;
    if (!FAMILIES.has(family(name))) continue;
    issues.push({
      at: m.index ?? 0,
      kind: 'unknown-token',
      token: name,
      line: lineAt(m.index ?? 0),
      message: '',
    });
  }

  for (const { prop, propAt, value, valueAt } of segments) {
    if (prop && /^-?[a-zA-Z][-a-zA-Z]*$/.test(prop)) {
      const p = prop.toLowerCase();
      const base = p.replace(/-(width|style|color)$/, '');
      const logical = own(PHYSICAL, p) ?? own(PHYSICAL, base);
      if (logical) {
        const suffix = own(PHYSICAL, p) ? '' : p.slice(p.lastIndexOf('-'));
        issues.push({
          at: propAt,
          kind: 'physical-property',
          property: p,
          suggestion: logical + suffix,
          line: lineAt(propAt),
          message: `"${p}" is physical; use "${logical + suffix}".`,
        });
      } else if (
        own(PHYSICAL_VALUE, p) !== undefined &&
        /^\s*(left|right)\s*(!important\s*)?$/i.test(value)
      ) {
        const side = /left/i.test(value) ? 'start' : 'end';
        const to = `${p}: ${PHYSICAL_VALUE[p]}${side}`;
        issues.push({
          at: propAt,
          kind: 'physical-property',
          property: p,
          suggestion: to,
          line: lineAt(propAt),
          message: `"${p}: ${value.trim()}" is physical; use "${to}".`,
        });
      }
    }
    for (const c of value.matchAll(RAW_COLOR)) {
      const at = valueAt + (c.index ?? 0);
      // A bounded look for `)`: an unclosed function must not scan the rest.
      const head = value.slice(c.index ?? 0, (c.index ?? 0) + 64);
      const close = head.indexOf(')');
      const raw =
        c[0].startsWith('#') || close < 0 ? c[0] : head.slice(0, close + 1);
      issues.push({
        at,
        kind: 'raw-color',
        value: raw,
        line: lineAt(at),
        message: `Raw color "${raw}"; use a --color-* token.`,
      });
    }
  }

  issues.sort((a, b) => a.at - b.at);
  const kept = issues.slice(0, MAX_ISSUES).map(({ at: _at, ...i }) => i);
  const suggestions = new Map<string, string | null>();
  for (const i of kept) {
    if (i.kind !== 'unknown-token' || !i.token) continue;
    const name = i.token;
    let s = suggestions.get(name);
    if (s === undefined) {
      s = name.length > MAX_SUGGEST_LENGTH ? null : suggestToken(name, known);
      suggestions.set(name, s);
    }
    i.suggestion = s;
    i.message = `Unknown design-system token "${name}"${s ? `; did you mean "${s}"?` : '.'}`;
  }
  return {
    ok: issues.length === 0,
    issues: kept,
    total: issues.length,
    truncated: issues.length > MAX_ISSUES,
  };
}

/** @codexApi {"parent":"pithy.mcp.tokens","name":"TokensResult","stability":"experimental","signature":"type TokensResult"} */
/** Token names with their citation, or the families when `category` is unknown. */
export type TokensResult =
  | {
      found: true;
      category: string | null;
      tokens: string[];
      citations: Citation[];
    }
  | { found: false; category: string; message: string; categories: string[] };

/**
 * Lists design-system token names, all of them or one family (`color`,
 * `space`, `radius`…), as the generated manifest lists them.
 *
 * @param k - The knowledge to read.
 * @param category - A family: the first word after `--`.
 * @returns The names and the manifest citation, or the known families.
 */
/** @codexApi {"parent":"pithy.mcp.tokens","name":"getTokens","stability":"experimental","signature":"(k: Knowledge, category?: string) => TokensResult"} */
export function getTokens(k: Knowledge, category?: string): TokensResult {
  const citations = [{ file: k.tokens.file }];
  if (!category)
    return { found: true, category: null, tokens: k.tokens.names, citations };
  const c = category.trim().replace(/^--/, '').toLowerCase();
  const tokens = k.tokens.names.filter(t => family(t) === c);
  if (tokens.length > 0) return { found: true, category: c, tokens, citations };
  return {
    found: false,
    category: c,
    message: `No token family "${c}".`,
    categories: [...new Set(k.tokens.names.map(family))].sort(),
  };
}
