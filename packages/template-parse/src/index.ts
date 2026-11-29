/** @codex { "id": "pithy.tooling.template-parse", "title": "Template Expression Parsing", "category": "plugin" } */

const JS_EXPRESSION_KEYWORDS = new Set([
  'true',
  'false',
  'null',
  'undefined',
  'this',
  'new',
  'typeof',
  'instanceof',
  'in',
  'of',
  'void',
  'delete',
  'await',
  'yield',
  'function',
  'class',
  'return',
  'if',
  'else',
  'switch',
  'case',
  'default',
  'for',
  'while',
  'do',
  'break',
  'continue',
  'const',
  'let',
  'var',
  'trackBy',
]);

const TEMPLATE_LOCALS = new Set(['$event', '$el']);

export const LITERAL_VALUE_DIRECTIVES = new Set([
  'defer',
  'routerLink',
  'defer-priority',
  'defer-timeout',
]);

export const LITERAL_COMPONENT_ATTRS = new Set([
  'class',
  'slot',
  'id',
  'style',
  'part',
]);

/** @codexApi {"parent":"pithy.tooling.template-parse","name":"KNOWN_DIRECTIVE_NAMES","stability":"stable","signature":"ReadonlySet<string>"} */
export const KNOWN_DIRECTIVE_NAMES: ReadonlySet<string> = new Set<string>([
  'if',
  'else',
  'else-if',
  'elseIf',
  'elseif',
  'switch',
  'case',
  'default',
  'for',
  'ref',
  'bind',
  'error',
  'fallback',
  'routerOutlet',
  'routeroutlet',
  'routerLink',
  'routerlink',
  'defer',
  'defer-priority',
  'defer-timeout',
  'load',
  'placeholder',
  'when',
  ...LITERAL_VALUE_DIRECTIVES,
]);

const VALID_IDENTIFIER_RE = /^[A-Za-z_$][\w$]*$/;

function isValidJsIdentifier(s: string): boolean {
  return VALID_IDENTIFIER_RE.test(s) && !JS_EXPRESSION_KEYWORDS.has(s);
}

/** @codexApi {"parent":"pithy.tooling.template-parse","name":"extractIdentifierLiteral","stability":"stable","signature":"(expr: string | undefined) => string | undefined"} */
export function extractIdentifierLiteral(
  expr: string | undefined
): string | undefined {
  if (!expr) return undefined;
  const trimmed = expr.trim();
  const m = trimmed.match(/^(['"])(.*?)\1$/);
  if (!m) return undefined;
  return isValidJsIdentifier(m[2]) ? m[2] : undefined;
}

const IDENTIFIER_RE = /[$A-Za-z_][$\w]*/g;
const ARROW_PARAMS_RE = /(?:\(([^)]*)\)|([\w$]+))\s*=>/g;
const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;

/**
 * Replace the contents of `<!-- ... -->` HTML comments with spaces
 * (preserving newlines and total length) so template scanners never treat
 * commented-out tags or interpolations as live, while keeping source offsets
 * aligned for rename/diagnostics.
 */
/** @codexApi {"parent":"pithy.tooling.template-parse","name":"maskHtmlComments","stability":"stable","signature":"(text: string) => string"} */
export function maskHtmlComments(text: string): string {
  return text.replace(HTML_COMMENT_RE, comment =>
    comment.replace(/[^\n]/g, ' ')
  );
}

/** @codexApi {"parent":"pithy.tooling.template-parse","name":"maskStrings","stability":"stable","signature":"(expr: string) => string"} */
export function maskStrings(expr: string): string {
  const chars = expr.split('');
  const n = expr.length;
  let i = 0;
  while (i < n) {
    const c = expr[i];
    if (c === '"' || c === "'") {
      const start = i;
      i = skipString(expr, i);
      for (let k = start; k < i && k < n; k++) {
        chars[k] = ' ';
      }
    } else if (c === '`') {
      const start = i;
      const end = templateLiteralEnd(expr, i + 1);
      const masked = maskTemplateLiteral(
        expr.slice(start, Math.min(end + 1, n))
      );
      for (let k = 0; k < masked.length; k++) {
        chars[start + k] = masked[k];
      }
      i = end + 1;
    } else {
      i++;
    }
  }
  return chars.join('');
}

function skipString(expr: string, from: number): number {
  const quote = expr[from];
  let i = from + 1;
  while (i < expr.length) {
    if (expr[i] === '\\') {
      i += 2;
      continue;
    }
    if (expr[i] === quote) {
      return i + 1;
    }
    i++;
  }
  return i;
}

function skipSubstitution(expr: string, from: number): number {
  let i = from;
  let depth = 1;
  while (i < expr.length && depth > 0) {
    const c = expr[i];
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '{') {
      depth++;
    } else if (c === '}') {
      depth--;
    } else if (c === '"' || c === "'") {
      i = skipString(expr, i);
      continue;
    } else if (c === '`') {
      // Nested template literal inside ${...}: skip it *including* its own
      // ${...} (which may hold backticks/braces) so it can't throw off the
      // substitution's brace depth. templateLiteralEnd handles ${...} recursively.
      i = templateLiteralEnd(expr, i + 1) + 1;
      continue;
    }
    i++;
  }
  return i;
}

function templateLiteralEnd(expr: string, from: number): number {
  let i = from;
  while (i < expr.length) {
    const c = expr[i];
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '`') {
      return i;
    }
    if (c === '$' && expr[i + 1] === '{') {
      i = skipSubstitution(expr, i + 2);
      continue;
    }
    i++;
  }
  return i;
}

function maskTemplateLiteral(lit: string): string {
  let out = '';
  let i = 0;
  while (i < lit.length) {
    if (lit[i] === '$' && lit[i + 1] === '{') {
      let depth = 1;
      let j = i + 2;
      while (j < lit.length && depth > 0) {
        const c = lit[j];
        if (c === '"' || c === "'") {
          j = skipString(lit, j);
          continue;
        } else if (c === '`') {
          // Nested template literal: skip it whole (incl. its own ${...}).
          j = templateLiteralEnd(lit, j + 1) + 1;
          continue;
        } else if (c === '{') {
          depth++;
        } else if (c === '}') {
          depth--;
          if (depth === 0) {
            break;
          }
        }
        j++;
      }
      out +=
        '  ' + maskStrings(lit.slice(i + 2, j)) + (j < lit.length ? ' ' : '');
      i = j + 1;
    } else {
      out += ' ';
      i++;
    }
  }
  return out;
}

/** @codexApi {"parent":"pithy.tooling.template-parse","name":"paramBindings","stability":"stable","signature":"(paramList: string) => string[]"} */
export function paramBindings(paramList: string): string[] {
  const names: string[] = [];
  const topLevel = paramList.replace(/\{[^}]*\}|\[[^\]]*\]/g, group => {
    const inner = group.replace(/=\s*[^,}\]]+/g, '').replace(/[\w$]+\s*:/g, '');
    for (const id of inner.match(/[\w$]+/g) ?? []) {
      names.push(id);
    }
    return ' ';
  });
  for (const part of topLevel.split(',')) {
    const name = part.replace(/[:=][\s\S]*$/, '').trim();
    if (/^[\w$]+$/.test(name)) {
      names.push(name);
    }
  }
  return names;
}

/** @codexApi {"parent":"pithy.tooling.template-parse","name":"arrowParamNames","stability":"stable","signature":"(stripped: string) => Set<string>"} */
export function arrowParamNames(stripped: string): Set<string> {
  const params = new Set<string>();
  ARROW_PARAMS_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ARROW_PARAMS_RE.exec(stripped)) !== null) {
    for (const id of paramBindings(match[1] ?? match[2])) {
      params.add(id);
    }
  }
  return params;
}

export interface ForBinding {
  name: string;
  /** Offset of the binding name within the raw `@for` attribute value. */
  index: number;
}

export interface ParsedForExpression {
  itemVar: ForBinding;
  indexVar?: ForBinding;
  /** Right-hand side of `of` (the collection expression), trimmed. */
  collectionExpr: string;
  /** Offset of `collectionExpr` within the raw `@for` attribute value. */
  collectionIndex: number;
}

function parseForBindings(left: string): ForBinding[] {
  const leadWs = left.length - left.trimStart().length;
  const trimmed = left.trim();
  const bindings: ForBinding[] = [];
  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    const inner = trimmed.slice(1, -1);
    let cursor = leadWs + 1;
    for (const part of inner.split(',')) {
      const name = part.trim();
      if (name) {
        bindings.push({ name, index: cursor + part.indexOf(name) });
      }
      cursor += part.length + 1;
    }
  } else if (trimmed) {
    bindings.push({ name: trimmed, index: leadWs });
  }
  return bindings;
}

/**
 * Parse a `@for` attribute value using the canonical PithyJS grammar
 * (`(item, index) of collection` or `item of collection`). Mirrors the
 * compiler's `extractForDirective` so editor tooling never drifts from the
 * real grammar, and additionally returns source offsets for each binding.
 */
/** @codexApi {"parent":"pithy.tooling.template-parse","name":"parseForExpression","stability":"stable","signature":"(value: string) => ParsedForExpression | null"} */
export function parseForExpression(value: string): ParsedForExpression | null {
  const ofIndex = value.indexOf(' of ');
  if (ofIndex === -1) {
    return null;
  }
  const afterOf = ofIndex + 4;
  const rightRaw = value.slice(afterOf);
  const collectionExpr = rightRaw.trim();
  if (!collectionExpr) {
    return null;
  }
  const collectionIndex =
    afterOf + (rightRaw.length - rightRaw.trimStart().length);

  const bindings = parseForBindings(value.slice(0, ofIndex));
  if (bindings.length === 0 || !/^[$\w]+$/.test(bindings[0].name)) {
    return null;
  }
  const indexVar =
    bindings[1] && /^[$\w]+$/.test(bindings[1].name) ? bindings[1] : undefined;
  return { itemVar: bindings[0], indexVar, collectionExpr, collectionIndex };
}

export interface InterpolationMatch {
  expr: string;
  index: number;
}

function createInterpolationRegex(): RegExp {
  return /\{\{([\s\S]*?)\}\}/g;
}

/** @codexApi {"parent":"pithy.tooling.template-parse","name":"matchInterpolations","stability":"stable","signature":"(text: string) => InterpolationMatch[]"} */
export function matchInterpolations(text: string): InterpolationMatch[] {
  const re = createInterpolationRegex();
  const out: InterpolationMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    out.push({ expr: match[1], index: match.index });
  }
  return out;
}

export type TemplateRegionKind = 'interpolation' | 'directive' | 'prop';

export interface TemplateExprRegion {
  kind: TemplateRegionKind;
  /** The raw expression source (attribute value or interpolation body). */
  expr: string;
  /** Offset of `expr` within the walked template text. */
  base: number;
}

export interface TemplateTagRef {
  /** PascalCase component tag name. */
  name: string;
  /** Offset of the tag name within the walked template text. */
  index: number;
}

export interface TemplateWalk {
  tags: TemplateTagRef[];
  regions: TemplateExprRegion[];
}

const TAG_RE = /<\/?([A-Z][A-Za-z0-9]*)/g;
const DIRECTIVE_ATTR_RE =
  /(?:@([a-zA-Z][\w-]*)(?:\.[a-z]+)*|\[[\w.$-]+\])\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const COMPONENT_OPEN_TAG_RE =
  /<[A-Z][A-Za-z0-9]*\s+((?:"[^"]*"|'[^']*'|[^>"'])*)/g;
const PLAIN_ATTR_RE = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const OPEN_TAG_RE = /<[a-zA-Z][\w-]*\s+((?:"[^"]*"|'[^']*'|[^>"'])*)/g;
const TRACK_ATTR_RE = /(?<![\w-])track\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function isLiteralComponentAttr(name: string): boolean {
  return (
    LITERAL_COMPONENT_ATTRS.has(name) ||
    name.startsWith('data-') ||
    name.startsWith('aria-')
  );
}

/**
 * Single offset-preserving walk over an `html` template's expression-bearing
 * regions: PascalCase tags, `{{ }}` interpolations, directive attribute values
 * (`@x=` / `[x]=`), and component prop values. This is the one structural
 * parser that identifier extraction, occurrence/rename, and the ESLint rule all
 * share, so their notions of "what is an expression" can never drift apart.
 */
/** @codexApi {"parent":"pithy.tooling.template-parse","name":"walkTemplateRegions","stability":"stable","signature":"(text: string) => TemplateWalk"} */
export function walkTemplateRegions(rawText: string): TemplateWalk {
  // Blank out `<!-- ... -->` comments (length-preserving) so commented-out
  // tags/interpolations aren't reported as used and offsets stay aligned.
  const text = maskHtmlComments(rawText);
  const tags: TemplateTagRef[] = [];
  const regions: TemplateExprRegion[] = [];
  let match: RegExpExecArray | null;

  TAG_RE.lastIndex = 0;
  while ((match = TAG_RE.exec(text)) !== null) {
    tags.push({
      name: match[1],
      index: match.index + match[0].length - match[1].length,
    });
  }

  for (const { expr, index } of matchInterpolations(text)) {
    regions.push({ kind: 'interpolation', expr, base: index + 2 });
  }

  DIRECTIVE_ATTR_RE.lastIndex = 0;
  while ((match = DIRECTIVE_ATTR_RE.exec(text)) !== null) {
    if (match[1] && LITERAL_VALUE_DIRECTIVES.has(match[1])) {
      continue;
    }
    const value = match[2] ?? match[3] ?? '';
    regions.push({
      kind: 'directive',
      expr: value,
      base: match.index + match[0].length - value.length - 1,
    });
  }

  COMPONENT_OPEN_TAG_RE.lastIndex = 0;
  while ((match = COMPONENT_OPEN_TAG_RE.exec(text)) !== null) {
    const attrChunk = match[1];
    const attrBase = match.index + match[0].length - attrChunk.length;
    let attr: RegExpExecArray | null;
    PLAIN_ATTR_RE.lastIndex = 0;
    while ((attr = PLAIN_ATTR_RE.exec(attrChunk)) !== null) {
      if (isLiteralComponentAttr(attr[1])) {
        continue;
      }
      const value = attr[2] ?? attr[3] ?? '';
      regions.push({
        kind: 'prop',
        expr: value,
        base: attrBase + attr.index + attr[0].length - value.length - 1,
      });
    }
  }

  OPEN_TAG_RE.lastIndex = 0;
  while ((match = OPEN_TAG_RE.exec(text)) !== null) {
    const attrChunk = match[1];
    if (!/@for\b/.test(attrChunk)) {
      continue;
    }
    const attrBase = match.index + match[0].length - attrChunk.length;
    let track: RegExpExecArray | null;
    TRACK_ATTR_RE.lastIndex = 0;
    while ((track = TRACK_ATTR_RE.exec(attrChunk)) !== null) {
      const value = track[1] ?? track[2] ?? '';
      regions.push({
        kind: 'directive',
        expr: value,
        base: attrBase + track.index + track[0].length - value.length - 1,
      });
    }
  }

  return { tags, regions };
}

/**
 * Collect the set of identifier names referenced anywhere in a template
 * (component tag names + every scanned expression identifier). Built on
 * {@link walkTemplateRegions} + {@link scanExpressionIdentifiers} so it can
 * never disagree with occurrence/rename scanning.
 */
/** @codexApi {"parent":"pithy.tooling.template-parse","name":"collectTemplateIdentifiers","stability":"stable","signature":"(template: string) => Set<string>"} */
export function collectTemplateIdentifiers(template: string): Set<string> {
  const { tags, regions } = walkTemplateRegions(template);
  const found = collectRegionIdentifiers(regions);
  for (const tag of tags) {
    found.add(tag.name);
  }
  return found;
}

/** @codexApi {"parent":"pithy.tooling.template-parse","name":"collectExpressionIdentifiers","stability":"stable","signature":"(template: string) => Set<string>"} */
export function collectExpressionIdentifiers(template: string): Set<string> {
  return collectRegionIdentifiers(walkTemplateRegions(template).regions);
}

function collectRegionIdentifiers(regions: TemplateExprRegion[]): Set<string> {
  const found = new Set<string>();
  for (const region of regions) {
    for (const { name } of scanExpressionIdentifiers(region.expr)) {
      found.add(name);
    }
  }
  return found;
}

export interface ScannedIdentifier {
  name: string;
  index: number;
}

/** @codexApi {"parent":"pithy.tooling.template-parse","name":"scanExpressionIdentifiers","stability":"stable","signature":"(expr: string) => ScannedIdentifier[]"} */
export function scanExpressionIdentifiers(expr: string): ScannedIdentifier[] {
  const stripped = maskStrings(expr);
  const params = arrowParamNames(stripped);
  const out: ScannedIdentifier[] = [];
  IDENTIFIER_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = IDENTIFIER_RE.exec(stripped)) !== null) {
    const name = match[0];
    if (
      JS_EXPRESSION_KEYWORDS.has(name) ||
      TEMPLATE_LOCALS.has(name) ||
      params.has(name)
    ) {
      continue;
    }
    if (match.index > 0 && /[.#]/.test(stripped[match.index - 1])) {
      continue;
    }
    if (/^\s*:/.test(stripped.slice(match.index + name.length))) {
      if (/[{,]\s*$/.test(stripped.slice(0, match.index))) {
        continue;
      }
    }
    out.push({ name, index: match.index });
  }
  return out;
}

export interface HtmlImportSpecifier {
  imported: string;
  local: string;
  source: string;
}

export interface HtmlTagNames {
  pithyLocal: string | null;
  foreign: Set<string>;
}

const PITHY_CORE_MODULE = '@pithyjs/core';

/** @codexApi {"parent":"pithy.tooling.template-parse","name":"resolveHtmlTagNames","stability":"stable","signature":"(imports: Iterable<HtmlImportSpecifier>) => HtmlTagNames"} */
export function resolveHtmlTagNames(
  imports: Iterable<HtmlImportSpecifier>
): HtmlTagNames {
  let pithyLocal: string | null = null;
  const foreign = new Set<string>();
  for (const { imported, local, source } of imports) {
    if (imported !== 'html') {
      continue;
    }
    if (source === PITHY_CORE_MODULE) {
      pithyLocal = local;
    } else {
      foreign.add(local);
    }
  }
  return { pithyLocal, foreign };
}

/** @codexApi {"parent":"pithy.tooling.template-parse","name":"isPithyHtmlTag","stability":"stable","signature":"(tagName: string, names: HtmlTagNames) => boolean"} */
export function isPithyHtmlTag(tagName: string, names: HtmlTagNames): boolean {
  if (names.foreign.has(tagName)) {
    return false;
  }
  return tagName === (names.pithyLocal ?? 'html');
}
