/** @codex
{
  "id": "pithy.aot.serialize-node",
  "title": "AOT Node Serializer",
  "category": "compiler",
  "description": "Serializes parsed template nodes into static HTML strings with marker comments for dynamic binding points.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "aotCodegen.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import {
  elementTagName,
  isSvgNode,
  SVG_NS,
  forEachDomDirectiveAttr,
  type PithyNode,
} from '@pithyjs/compiler';
import { escapeJS } from './utils';

/** Tracks variable counters during a single factory generation pass. */
export interface SerializeContext {
  /** Next element variable index (e0, e1, ...) */
  elementCount: number;
  /** Next text node variable index (t0, t1, ...) */
  textCount: number;
  /** Next comment variable index (c0, c1, ...) */
  commentCount: number;
  /** Scope ID for data-scope-{id} attributes (e.g. "pithy-abc123") */
  scopeId?: string;
  /** The expression new nodes are created from; a `<template>`'s descendants use its inert owner document. */
  doc?: string;
  /** Accumulated lines of JS code */
  lines: string[];
}

/** Result of serializing a single node. */
export interface SerializedNode {
  /** Variable name assigned to this DOM node (e.g. "e0", "t3") */
  varName: string;
  /** Variable names of direct children (for parent.append(...children)) */
  childVarNames: string[];
}

/**
 * Create a fresh serialize context for a single factory generation pass.
 *
 * The context accumulates JS code lines and tracks variable counters
 * across recursive `serializeNode` calls. Each factory should use
 * its own context.
 *
 * @param scopeId - Optional CSS scope ID (e.g. "pithy-abc123").
 *   When provided, every element gets a `data-scope-{scopeId}` attribute.
 *
 * @example
 * ```typescript
 * const ctx = createSerializeContext('pithy-abc123');
 * serializeNode(rootNode, ctx);
 * console.log(ctx.lines); // ["const e0=document.createElement('div');", ...]
 * ```
 */
/** @codexApi {"parent":"pithy.aot.serialize-node","name":"createSerializeContext","stability":"experimental","signature":"(scopeId?: string) => SerializeContext"} */
export function createSerializeContext(scopeId?: string): SerializeContext {
  return {
    elementCount: 0,
    textCount: 0,
    commentCount: 0,
    scopeId,
    lines: [],
  };
}

/**
 * Serialize a single PithyNode into JS code that creates the corresponding
 * DOM node. Appends code lines to `ctx.lines` and returns the variable name.
 *
 * Phase 1 scope: elements, text nodes.
 * Skips directive attributes (@, []) — those become binding descriptors.
 * Throws on structural directives (@for, @if, @switch) — those are Phase 2.
 *
 * @example
 * ```typescript
 * const ctx = createSerializeContext('pithy-abc123');
 * const result = serializeNode(node, ctx);
 * // ctx.lines now contains JS code lines
 * // result.varName is e.g. "e0"
 * ```
 */
/** @codexApi {"parent":"pithy.aot.serialize-node","name":"serializeNode","stability":"experimental","signature":"(node: PithyNode, ctx: SerializeContext) => SerializedNode | null"} */
export function serializeNode(
  node: PithyNode,
  ctx: SerializeContext
): SerializedNode | null {
  if (node.type === 'text') {
    return serializeTextNode(node, ctx);
  }

  if (node.type === 'element') {
    return serializeElementNode(node, ctx);
  }

  // Slot nodes are handled by processNodes in generateDomFactory.ts — they should not reach here.
  return null;
}

function serializeTextNode(
  node: PithyNode,
  ctx: SerializeContext
): SerializedNode {
  const varName = `t${ctx.textCount++}`;
  const content = node.textContent ?? '';
  ctx.lines.push(
    `const ${varName}=${ctx.doc ?? 'document'}.createTextNode('${escapeJS(content)}');`
  );
  return { varName, childVarNames: [] };
}

function serializeElementNode(
  node: PithyNode,
  ctx: SerializeContext
): SerializedNode {
  // Guard: structural directives are not supported in Phase 1
  assertNoStructuralDirectives(node);

  const varName = `e${ctx.elementCount++}`;
  const tag = elementTagName(node);
  const doc = ctx.doc ?? 'document';

  if (isSvgNode(node)) {
    ctx.lines.push(
      `const ${varName}=${doc}.createElementNS('${SVG_NS}','${escapeJS(tag)}');`
    );
  } else {
    ctx.lines.push(
      `const ${varName}=${doc}.createElement('${escapeJS(tag)}');`
    );
  }

  // Set static attributes (skip directive attrs, data-pid, and slot which are set separately)
  for (const [name, value] of Object.entries(node.attrs ?? {})) {
    if (
      name.startsWith('@') ||
      name.startsWith('[') ||
      name === 'data-pid' ||
      name === 'slot'
    )
      continue;

    // Use original casing (important for SVG attrs like viewBox)
    const originalName = node.originalAttrs?.[name] || name;
    ctx.lines.push(
      `${varName}.setAttribute('${escapeJS(originalName)}','${escapeJS(value)}');`
    );
  }

  // Phase 5's applyBindings() reads from descriptors only — directive data-*
  // attributes (data-on-click, data-bind-*, data-class-toggle-*, etc.) are NOT
  // emitted in AOT output. They were transitional scaffolding removed in Phase 6.
  //
  // That holds for every directive that HAS a descriptor. The router pair does
  // not: their consumers query the DOM for the attribute, so dropping them with
  // the rest of the `@` attributes above left every built app without an outlet.
  // Emitted through the compiler's own mapping rather than re-spelled here, so
  // the two compilation paths cannot disagree about it again.
  if (node.directives) {
    forEachDomDirectiveAttr(node.directives, (attr, value) => {
      ctx.lines.push(
        `${varName}.setAttribute('${escapeJS(attr)}','${escapeJS(value)}');`
      );
    });
  }

  // Slot assignment is still needed as a regular HTML attribute so the runtime
  // binder can collect slot content from DOM children.
  if (node.directives?.slot !== undefined) {
    ctx.lines.push(
      `${varName}.setAttribute('slot','${escapeJS(node.directives.slot)}');`
    );
  }

  // Set scope ID attribute
  if (ctx.scopeId) {
    ctx.lines.push(
      `${varName}.setAttribute('data-scope-${escapeJS(ctx.scopeId)}','');`
    );
  }

  // Set data-pid for binding resolution (after directives, matching runtime order)
  if (node.nodeId) {
    ctx.lines.push(
      `${varName}.setAttribute('data-pid','${escapeJS(node.nodeId)}');`
    );
  } else if (node.attrs?.['data-pid']) {
    ctx.lines.push(
      `${varName}.setAttribute('data-pid','${escapeJS(node.attrs['data-pid'])}');`
    );
  }

  // Recursively serialize children
  const childVarNames: string[] = [];
  const leave = enterTemplate(node, varName, ctx);
  for (const child of node.children ?? []) {
    const childResult = serializeNode(child, ctx);
    if (childResult) {
      childVarNames.push(childResult.varName);
    }
  }

  leave();
  appendChildren(node, varName, childVarNames, ctx);

  return { varName, childVarNames };
}

/**
 * Defense-in-depth guard: structural directives should be handled by `processNodes`
 * in `generateDomFactory.ts` and never reach `serializeNode`. If one does, it means
 * a bug in the structural codegen pipeline.
 */
function assertNoStructuralDirectives(node: PithyNode): void {
  const d = node.directives;
  if (!d) return;

  if (d.for) {
    throw new Error(
      `AOT: @for directive reached serializeNode (node ${node.nodeId}). This is a bug — structural directives must be handled by processNodes.`
    );
  }
  if (d.if !== undefined) {
    throw new Error(
      `AOT: @if directive reached serializeNode (node ${node.nodeId}). This is a bug — structural directives must be handled by processNodes.`
    );
  }
  if (d.elseIf !== undefined) {
    throw new Error(
      `AOT: @else-if directive reached serializeNode (node ${node.nodeId}). This is a bug — structural directives must be handled by processNodes.`
    );
  }
  if (d.else !== undefined) {
    throw new Error(
      `AOT: @else directive reached serializeNode (node ${node.nodeId}). This is a bug — structural directives must be handled by processNodes.`
    );
  }
  if (d.switch !== undefined) {
    throw new Error(
      `AOT: @switch directive reached serializeNode (node ${node.nodeId}). This is a bug — structural directives must be handled by processNodes.`
    );
  }
  if (d.case !== undefined) {
    throw new Error(
      `AOT: @case directive reached serializeNode (node ${node.nodeId}). This is a bug — structural directives must be handled by processNodes.`
    );
  }
  // Note: @default is stored in node.attrs['@default'], not in ParsedDirectives,
  // so it cannot be caught here. It is handled by processNodes via isDefaultCase().
}

const isHtmlTemplate = (node: PithyNode) =>
  node.tagName === 'template' && !isSvgNode(node);

/** @codexApi {"parent":"pithy.aot.serialize-node","name":"enterTemplate","stability":"internal","signature":"(node: PithyNode, varName: string, ctx: SerializeContext) => () => void"} */
export function enterTemplate(
  node: PithyNode,
  varName: string,
  ctx: SerializeContext
): () => void {
  if (!isHtmlTemplate(node) || !node.children?.length) return () => {};
  const outer = ctx.doc;
  ctx.doc = `${varName}d`;
  ctx.lines.push(`const ${ctx.doc}=${varName}.content.ownerDocument;`);
  return () => {
    ctx.doc = outer;
  };
}

/** @codexApi {"parent":"pithy.aot.serialize-node","name":"appendChildren","stability":"internal","signature":"(node: PithyNode, varName: string, childVarNames: string[], ctx: SerializeContext) => void"} */
export function appendChildren(
  node: PithyNode,
  varName: string,
  childVarNames: string[],
  ctx: SerializeContext
): void {
  const parent = isHtmlTemplate(node) ? `${varName}.content` : varName;
  if (childVarNames.length === 1) {
    ctx.lines.push(`${parent}.appendChild(${childVarNames[0]});`);
  } else if (childVarNames.length > 1) {
    ctx.lines.push(`${parent}.append(${childVarNames.join(',')});`);
  }
}
