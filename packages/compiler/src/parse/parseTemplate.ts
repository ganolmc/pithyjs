/** @codex
{
  "id": "pithy.compiler.parse-template",
  "title": "Template Parser (offset-preserving)",
  "category": "compiler"
}
*/

import { withBuildWarnings } from './attrInterpolation';
import { escapeComponentTagsWithMap } from './escapeComponentTags';
import {
  extractOriginalTagNames,
  extractOriginalAttributeNames,
} from './extractOriginalTagNames';
import { parse5ToPithyTree } from './parse5ToPithyTree';
import { InterpolationInfo, PithyNode, Span } from './types';

/** @codexApi {"parent":"pithy.compiler.parse-template","name":"ParseFragmentFn","stability":"experimental","signature":"(html: string, options?: { sourceCodeLocationInfo?: boolean }) => { childNodes: unknown[] }"} */
export type ParseFragmentFn = (
  html: string,
  options?: { sourceCodeLocationInfo?: boolean }
) => { childNodes: unknown[] };

type Insertion = { at: number; len: number };

/**
 * The two consumers of this pipeline differ in exactly two ways, both named
 * here as options so the difference is a reviewable parameter rather than a
 * second copy of the whole function.
 */
export interface ParseTemplateOptions {
  /**
   * Names in scope as components. `isComponent` is
   * `/^[A-Z]/.test(tag) && importedIdentifiers.has(tag)`, so an empty set —
   * the editor-tooling default — yields a tree with no component nodes at all.
   */
  importedIdentifiers?: Set<string>;
  /**
   * Hand the parsed source to `parse5ToPithyTree`, which enables `attrSpans`
   * and makes interpolations scan the raw source slice rather than parse5's
   * decoded text.
   *
   * Editor tooling needs it: its offsets must point back at real source. AOT
   * must not have it — it locates interpolations with `indexOf(interp.raw)`
   * against decoded `textContent`, and a raw slice still carrying `&gt;` would
   * never be found there.
   */
  withSource?: boolean;
  /** An editor parses on every keystroke, where a console warning helps nobody. */
  quiet?: boolean;
}

/** @codexApi {"parent":"pithy.compiler.parse-template","name":"parseTemplate","stability":"experimental","signature":"(src: string, parseFragment: ParseFragmentFn, options?: ParseTemplateOptions) => { nodes: PithyNode[] }"} */
export function parseTemplate(
  src: string,
  parseFragment: ParseFragmentFn,
  options: ParseTemplateOptions = {}
): { nodes: PithyNode[] } {
  const {
    importedIdentifiers = new Set<string>(),
    withSource = true,
    quiet = false,
  } = options;

  const { result: s1, insertions: selfCloseIns } =
    expandSelfClosingComponents(src);
  const { result: s2, insertions: escapeIns } = escapeComponentTagsWithMap(s1);

  const parsed = parseFragment(s2, { sourceCodeLocationInfo: true });
  const tagNameCasingMap = extractOriginalTagNames(s2);
  const attributeNameCasingMap = extractOriginalAttributeNames(s2);

  const parseNodes = () =>
    parsed.childNodes
      .map(n =>
        parse5ToPithyTree(
          n as Parameters<typeof parse5ToPithyTree>[0],
          importedIdentifiers,
          tagNameCasingMap,
          undefined,
          attributeNameCasingMap,
          withSource ? s2 : undefined,
          s2
        )
      )
      .filter((n): n is PithyNode => n != null);
  const nodes = quiet ? parseNodes() : withBuildWarnings(parseNodes);

  const toOriginal = makeRemapper(escapeIns, selfCloseIns);
  for (const node of nodes) remapNode(node, toOriginal);

  return { nodes };
}

/** @codexApi {"parent":"pithy.compiler.parse-template","name":"expandSelfClosingComponents","stability":"experimental","signature":"(src: string) => { result: string; insertions: Array<{ at: number; len: number }> }"} */
export function expandSelfClosingComponents(src: string): {
  result: string;
  insertions: Insertion[];
} {
  const insertions: Insertion[] = [];
  const open = /<([A-Z][A-Za-z0-9]*)/g;
  let result = '';
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = open.exec(src)) !== null) {
    const tagEnd = findTagEnd(src, match.index + match[0].length);
    if (tagEnd === -1) break;

    let k = tagEnd - 1;
    while (k > match.index && /\s/.test(src[k])) k--;
    if (src[k] !== '/') {
      open.lastIndex = tagEnd + 1;
      continue;
    }

    const afterGt = tagEnd + 1;
    result += src.slice(last, afterGt);
    const close = `</${match[1]}>`;
    insertions.push({ at: result.length, len: close.length });
    result += close;
    last = afterGt;
    open.lastIndex = afterGt;
  }
  result += src.slice(last);

  return { result, insertions };
}

function findTagEnd(src: string, from: number): number {
  let quote = '';
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '>') {
      return i;
    }
  }
  return -1;
}

type Cumulative = { at: number; sum: number }[];

function cumulative(insertions: Insertion[]): Cumulative {
  const out: Cumulative = [];
  let sum = 0;
  for (const { at, len } of insertions) {
    sum += len;
    out.push({ at, sum });
  }
  return out;
}

function shiftBefore(cum: Cumulative, offset: number): number {
  let lo = 0;
  let hi = cum.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid].at < offset) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 ? cum[lo - 1].sum : 0;
}

function makeRemapper(
  escapeIns: Insertion[],
  selfCloseIns: Insertion[]
): (offset: number) => number {
  const escape = cumulative(escapeIns);
  const selfClose = cumulative(selfCloseIns);
  return (o2: number): number => {
    const o1 = o2 - shiftBefore(escape, o2);
    return o1 - shiftBefore(selfClose, o1);
  };
}

function remapSpan(span: Span, toOriginal: (o: number) => number): Span {
  return { start: toOriginal(span.start), end: toOriginal(span.end) };
}

function remapNode(node: PithyNode, toOriginal: (o: number) => number): void {
  if (node.location) node.location = remapSpan(node.location, toOriginal);

  if (node.attrSpans) {
    const remapped: Record<string, { name: Span; value?: Span }> = {};
    for (const [key, entry] of Object.entries(node.attrSpans)) {
      remapped[key] = {
        name: remapSpan(entry.name, toOriginal),
        ...(entry.value ? { value: remapSpan(entry.value, toOriginal) } : {}),
      };
    }
    node.attrSpans = remapped;
  }

  if (node.interpolations) {
    node.interpolations = node.interpolations.map(
      (interp: InterpolationInfo) =>
        interp.location
          ? { ...interp, location: remapSpan(interp.location, toOriginal) }
          : interp
    );
  }

  for (const child of node.children ?? []) remapNode(child, toOriginal);
  for (const child of node.fallbackChildren ?? []) remapNode(child, toOriginal);
}
