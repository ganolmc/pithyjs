/** @codex
{
  "id": "pithy.compiler.ast-transform",
  "title": "Parse5 to PithyNode AST Transformer",
  "category": "compiler"
}
*/

import { matchInterpolations } from '@pithyjs/template-parse';
import { extractDirectivesFromAttrs } from './extractDirectivesFromAttrs';
import { rewriteAttrInterpolations, warn } from './attrInterpolation';
import { stripEscapePrefix } from './escapeComponentTags';
import { SVG_NS, SVG_TAGS } from '../constants';
import {
  componentChildDirectives,
  findLoopConflicts,
} from '../structuralUtils';
import {
  InterpolationInfo,
  Parse5Element,
  Parse5Node,
  Parse5Template,
  Parse5TextNode,
  PithyNode,
  Span,
} from './types';

let nodeCounter = 0;

const BRANCH_ATTRS = new Set([
  '@else',
  '@else-if',
  '@elseif',
  '@case',
  '@default',
]);

const ASCII_WHITESPACE = /^[ \t\n\f\r]*$/;

function isDropped(node: Parse5Node): boolean {
  return (
    node.nodeName === '#comment' ||
    (node.nodeName === '#text' &&
      ASCII_WHITESPACE.test((node as Parse5TextNode).value))
  );
}

function isBlank(node: Parse5Node): boolean {
  return node.nodeName === '#text' && !(node as Parse5TextNode).value.trim();
}

function isBranch(node: Parse5Node): boolean {
  return 'attrs' in node && node.attrs.some(a => BRANCH_ATTRS.has(a.name));
}

const keptBlanks = new WeakMap<Parse5Node, Set<Parse5Node>>();

// `collectIfChain` and the `@switch` filters read a chain's branches as
// adjacent nodes, so no blank text may survive in front of a branch.
function blanksToKeep(siblings: Parse5Node[]): Set<Parse5Node> {
  const keep = new Set<Parse5Node>();
  const contentBefore: boolean[] = [];
  let seen = false;
  for (let i = 0; i < siblings.length; i++) {
    contentBefore[i] = seen;
    if (!isDropped(siblings[i])) seen = true;
  }
  let contentAfter = false;
  let branchNext = false;
  for (let i = siblings.length - 1; i >= 0; i--) {
    const node = siblings[i];
    if (node.nodeName === '#comment') continue;
    if (!isBlank(node)) {
      contentAfter = true;
      branchNext = isBranch(node);
      continue;
    }
    if (branchNext) continue;
    if (!ASCII_WHITESPACE.test((node as Parse5TextNode).value)) {
      keep.add(node);
      contentAfter = true;
    } else if (contentBefore[i] && contentAfter) keep.add(node);
  }
  return keep;
}

/** @codexApi {"parent":"pithy.compiler.ast-transform","name":"ParseScope","stability":"internal","signature":"{ svg?: boolean; inert?: boolean }"} */
export interface ParseScope {
  svg?: boolean;
  inert?: boolean;
}

const HTML_INTEGRATION_POINTS = new Set(['foreignobject', 'desc', 'title']);

const localName = (el: Parse5Element) =>
  stripEscapePrefix(el.tagName).toLowerCase();

const isTemplate = (el: Parse5Element) => localName(el) === 'template';

// parse5 knows the namespace only below an `<svg>`; a fragment rooted at
// `<g>` reaches it as HTML, so the tag table and the parent decide there.
// A `<template>` is always HTML: a DOM serializer reads `.content` on any element of that name.
function inSvg(el: Parse5Element, tag: string, inherited: boolean): boolean {
  if (isTemplate(el)) return false;
  return (
    el.namespaceURI === SVG_NS || inherited || SVG_TAGS.has(tag.toLowerCase())
  );
}

function childScope(
  el: Parse5Element,
  svg: boolean,
  scope: ParseScope,
  isComponent = false
): ParseScope {
  return {
    svg:
      svg &&
      el.namespaceURI !== SVG_NS &&
      !HTML_INTEGRATION_POINTS.has(localName(el)),
    inert: scope.inert || (!isComponent && isTemplate(el)),
  };
}

function childNodesOf(el: Parse5Element): Parse5Node[] {
  if (isTemplate(el) && 'content' in el)
    return (el as Parse5Template).content.childNodes;
  return el.childNodes ?? [];
}

function dropDirectiveAttrs(tag: string, attrs: Record<string, string>): void {
  const dropped = Object.keys(attrs).filter(
    name => name.startsWith('@') || name.startsWith('[')
  );
  for (const name of dropped) delete attrs[name];
  if (dropped.length)
    warn(
      `<${tag} ${dropped.join(' ')}> is inside a <template>, whose content is inert: these attributes are dropped.`
    );
}

function isKeptBlank(node: Parse5TextNode): boolean {
  const parent = node.parentNode;
  if (!parent) return !ASCII_WHITESPACE.test(node.value);
  let keep = keptBlanks.get(parent);
  if (!keep) {
    keep = blanksToKeep(parent.childNodes ?? []);
    keptBlanks.set(parent, keep);
  }
  return keep.has(node);
}

/** @codexApi {"parent":"pithy.compiler.ast-transform","name":"parse5ToPithyTree","stability":"stable","signature":"(node: Parse5Node, importedIdentifiers?: Set<string>, tagNameCasingMap: Map<number, string>, parentId?: string, attributeNameCasingMap?: Map<string, string>, source?: string, markup?: string, scope?: ParseScope) => PithyNode | null"} */
export function parse5ToPithyTree(
  node: Parse5Node,
  importedIdentifiers: Set<string> = new Set(),
  tagNameCasingMap: Map<number, string>,
  parentId?: string,
  attributeNameCasingMap?: Map<string, string>,
  source?: string,
  markup?: string,
  scope: ParseScope = {}
): PithyNode | null {
  const nodeId = `r${nodeCounter++}`;

  if (node.nodeName === '#text') {
    const value = (node as Parse5TextNode).value;
    if (!value.trim() && !isKeptBlank(node as Parse5TextNode)) return null;

    const textLoc = (node as Parse5TextNode).sourceCodeLocation;
    const textBase = textLoc?.startOffset ?? 0;
    const scanText =
      source && textLoc
        ? source.slice(textLoc.startOffset, textLoc.endOffset)
        : value;
    const interpolations = scope.inert
      ? []
      : extractInterpolationsFromText(scanText, textBase);

    const pithyTextNode: PithyNode = {
      type: 'text',
      textContent: value,
      interpolations,
      inert: scope.inert,
      parentId,
      nodeId,
      rawNode: node,
    };

    return pithyTextNode;
  }

  if ('tagName' in node) {
    const el = node as Parse5Element;
    if (el.sourceCodeLocation?.startTag?.startOffset === undefined) {
      const svg = inSvg(el, el.tagName, !!scope.svg);
      const passthroughChildren: PithyNode[] = [];
      for (const child of childNodesOf(el)) {
        const parsed = parse5ToPithyTree(
          child,
          importedIdentifiers,
          tagNameCasingMap,
          nodeId,
          attributeNameCasingMap,
          source,
          markup,
          childScope(el, svg, scope)
        );
        if (parsed) passthroughChildren.push(parsed);
      }
      return {
        type: 'element',
        tagName: stripEscapePrefix(el.tagName),
        svg,
        parentId,
        nodeId,
        rawNode: el,
        children: passthroughChildren,
      };
    }

    // Restore the original tag name for components (lowercased by parse5)
    // from the casing map, then strip the escape prefix added before parsing.
    const rawStart = el.sourceCodeLocation.startTag.startOffset + 1;
    const originalTagName = tagNameCasingMap.get(rawStart);

    const finalTagName = stripEscapePrefix(originalTagName ?? el.tagName);

    const isComponent =
      !scope.inert &&
      /^[A-Z]/.test(finalTagName) &&
      importedIdentifiers.has(finalTagName);
    const svg = !isComponent && inSvg(el, finalTagName, !!scope.svg);

    // Collect attributes
    const attrs: Record<string, string> = {};
    const originalAttrs: Record<string, string> = {};
    for (const { name, value } of el.attrs) {
      attrs[name] = value;
      // Preserve original attribute name casing - map lowercase to original case
      const originalName =
        name.startsWith('[style.') || name.startsWith('[class.')
          ? sourceAttrSpelling(el, name, markup)
          : attributeNameCasingMap?.get(name) || name;
      originalAttrs[name] = originalName; // Map lowercase name to original case
    }

    const location = {
      start: rawStart,
      end: rawStart + el.tagName.length,
    };
    const attrSpans = buildAttrSpans(el, source);

    if (scope.inert) dropDirectiveAttrs(finalTagName, attrs);
    else rewriteAttrInterpolations(finalTagName, isComponent, attrs);
    const directives = extractDirectivesFromAttrs(attrs, originalAttrs, svg);

    // Handle <slot> elements for content projection
    if (el.tagName === 'slot' && !scope.inert) {
      const slotName = attrs.name || ''; // default slot if no name

      // Parse children as fallback content
      const fallbackChildren: PithyNode[] = [];
      for (const child of el.childNodes ?? []) {
        const parsed = parse5ToPithyTree(
          child,
          importedIdentifiers,
          tagNameCasingMap,
          nodeId,
          attributeNameCasingMap,
          source,
          markup,
          scope
        );
        if (parsed) {
          fallbackChildren.push(parsed);
        }
      }

      const slotNode: PithyNode = {
        type: 'slot',
        tagName: 'slot',
        originalTagName: finalTagName,
        slotName,
        fallbackChildren,
        attrs,
        originalAttrs,
        location,
        attrSpans,
        directives,
        parentId,
        nodeId,
        rawNode: el,
      };

      return slotNode;
    }

    const pithyNode: PithyNode = {
      type: 'element',
      tagName: stripEscapePrefix(el.tagName), // lowercase, prefix stripped
      originalTagName: finalTagName, // preserved from tagNameCasingMap
      isComponent,
      svg,
      inert: scope.inert,
      location,
      attrSpans,
      attrs,
      originalAttrs,
      directives,
      parentId,
      nodeId,
      rawNode: el,
      children: [],
    };

    const children: PithyNode[] = [];
    // An HTML parser never makes a `<template>` below SVG a template, so
    // content kept here would run when the browser reads SSR output.
    const dropped =
      !isComponent &&
      isTemplate(el) &&
      (el.namespaceURI === SVG_NS || !!scope.svg);
    if (dropped && childNodesOf(el).some(child => !isDropped(child)))
      warn(
        `<${finalTagName}> inside SVG is not an HTML template, so its content is dropped.`
      );

    // Recursively parse the fragment and all children received from parse5
    for (const child of dropped ? [] : childNodesOf(el)) {
      const parsed = parse5ToPithyTree(
        child,
        importedIdentifiers,
        tagNameCasingMap,
        nodeId,
        attributeNameCasingMap,
        source,
        markup,
        childScope(el, svg, scope, isComponent)
      );
      if (parsed) {
        children.push(parsed);
      }
    }

    pithyNode.children = children;

    for (const name of componentChildDirectives(pithyNode))
      delete directives[name];

    const loopConflicts = findLoopConflicts(pithyNode);
    if (loopConflicts.length) {
      pithyNode.loopConflicts = loopConflicts;
      delete directives.if;
      delete directives.elseIf;
      delete directives.else;
      delete directives.switch;
      delete directives.case;
      delete attrs['@default'];
    }

    return pithyNode;
  }

  return null;
}

function extractInterpolationsFromText(
  text: string,
  baseOffset = 0
): InterpolationInfo[] {
  return matchInterpolations(text).map(({ expr, index }) => ({
    target: 'text',
    raw: `{{${expr}}}`,
    expression: expr.trim(),
    location: {
      start: baseOffset + index,
      end: baseOffset + index + expr.length + 4,
    },
  }));
}

// Read from this attribute's own position: one element's spelling must not
// decide another's, and `fontsize` vs `fontSize` is a different property.
function sourceAttrSpelling(
  el: Parse5Element,
  name: string,
  markup?: string
): string {
  const loc = el.sourceCodeLocation?.attrs?.[name];
  if (!markup || !loc) return name;
  const spelled = markup.slice(loc.startOffset, loc.startOffset + name.length);
  return spelled.replace(/[A-Z]/g, c => c.toLowerCase()) === name
    ? spelled
    : name;
}

function buildAttrSpans(
  el: Parse5Element,
  source?: string
): Record<string, { name: Span; value?: Span }> | undefined {
  const locs = el.sourceCodeLocation?.attrs;
  if (!locs) return undefined;

  const spans: Record<string, { name: Span; value?: Span }> = {};
  for (const { name } of el.attrs) {
    const loc = locs[name];
    if (!loc) continue;

    const nameSpan: Span = {
      start: loc.startOffset,
      end: loc.startOffset + name.length,
    };
    const entry: { name: Span; value?: Span } = { name: nameSpan };

    if (source && loc.endOffset - loc.startOffset > name.length) {
      const seg = source.slice(loc.startOffset, loc.endOffset);
      const last = seg[seg.length - 1];
      if (last === '"' || last === "'") {
        const open = seg.indexOf(last, name.length);
        entry.value = {
          start: loc.startOffset + open + 1,
          end: loc.endOffset - 1,
        };
      } else {
        const eq = seg.indexOf('=', name.length);
        if (eq !== -1) {
          let vs = eq + 1;
          while (vs < seg.length && /\s/.test(seg[vs])) vs++;
          entry.value = { start: loc.startOffset + vs, end: loc.endOffset };
        }
      }
    }

    spans[name] = entry;
  }
  return spans;
}
