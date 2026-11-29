/** @codex
{
  "id": "pithy.compiler.structural-utils",
  "title": "Structural Directive Utilities",
  "category": "compiler"
}
*/

import type { LoopConflict, PithyNode } from './parse/types';

/**
 * Collect consecutive @if/@else-if/@else sibling nodes starting at the given index.
 * The first node must have `@if`. Subsequent @else-if/@else nodes are consumed
 * until a non-conditional node (or end of array) is reached.
 *
 * Used by both the runtime (`bindConditionals`) and AOT codegen (`generateDomFactory`).
 *
 * @returns Array of nodes in the conditional chain. Length >= 1 when starting on @if, 0 otherwise.
 *
 * @example
 * ```typescript
 * // Given: [div@if, span@else-if, p@else, footer]
 * collectIfChain(nodes, 0) // → [div@if, span@else-if, p@else]
 * ```
 */
/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"collectIfChain","stability":"stable","signature":"(nodes: PithyNode[], startIndex: number) => PithyNode[]"} */
export function collectIfChain(
  nodes: PithyNode[],
  startIndex: number
): PithyNode[] {
  const chain: PithyNode[] = [];

  const first = nodes[startIndex];
  if (first.directives?.if === undefined) return chain;
  chain.push(first);

  for (let i = startIndex + 1; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.type !== 'element') break;

    if (node.directives?.elseIf !== undefined) {
      chain.push(node);
    } else if (node.directives?.else !== undefined) {
      chain.push(node);
      break; // @else is always the last branch
    } else {
      break; // Non-conditional sibling ends the chain
    }
  }

  return chain;
}

/**
 * Check whether a node is an @default case (for @switch blocks).
 * `@default` is stored in `node.attrs['@default']`, not in ParsedDirectives.
 *
 * Used by both the runtime (`bindSwitchCases`) and AOT codegen.
 *
 * @example
 * ```typescript
 * isDefaultCase({ type: 'element', attrs: { '@default': '' } }) // → true
 * isDefaultCase({ type: 'element', attrs: { class: 'box' } })   // → false
 * ```
 */
/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"isDefaultCase","stability":"stable","signature":"(node: PithyNode) => boolean"} */
export function isDefaultCase(node: PithyNode): boolean {
  return node.attrs != null && '@default' in node.attrs;
}

/**
 * Check whether a node has any structural directive (@if, @else-if, @else,
 * @for, @switch, @case, or @default).
 *
 * Used by AOT codegen to skip structural nodes during binding extraction,
 * and available for runtime use.
 *
 * @example
 * ```typescript
 * isStructuralNode({ type: 'element', directives: { if: 'show()' } })  // → true
 * isStructuralNode({ type: 'element', attrs: { '@default': '' } })     // → true
 * isStructuralNode({ type: 'element', directives: { ref: 'myRef' } })  // → false
 * isStructuralNode({ type: 'text', textContent: 'hello' })             // → false
 * ```
 */
/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"isStructuralNode","stability":"stable","signature":"(node: PithyNode) => boolean"} */
export function isStructuralNode(node: PithyNode): boolean {
  if (node.type !== 'element') return false;
  const d = node.directives;
  if (d) {
    if (d.if !== undefined) return true;
    if (d.elseIf !== undefined) return true;
    if (d.else !== undefined) return true;
    if (d.for !== undefined) return true;
    if (d.switch !== undefined) return true;
    if (d.case !== undefined) return true;
  }
  return isDefaultCase(node);
}

const COMPONENT_CHILD_DIRECTIVES = ['switch', 'error'] as const;

/**
 * Names the directives a component tag cannot take: `@switch` and `@error`
 * act on the element's children, and a component's children are slot content.
 * Reads `attrs`, so it still answers after the parser has dropped them.
 */
/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"componentChildDirectives","stability":"experimental","signature":"(node: PithyNode) => Array<'switch' | 'error'>"} */
export function componentChildDirectives(
  node: PithyNode
): Array<'switch' | 'error'> {
  if (!node.isComponent || !node.attrs) return [];
  return COMPONENT_CHILD_DIRECTIVES.filter(
    name => node.attrs![`@${name}`] !== undefined
  );
}

/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"componentChildDirectiveMessage","stability":"experimental","signature":"(tag: string, name: 'switch' | 'error') => string"} */
export function componentChildDirectiveMessage(
  tag: string,
  name: 'switch' | 'error'
): string {
  return `<${tag}> ignores @${name}: a component's children are its slot content. Put @${name} on an element inside it: <${tag}><div @${name}="…">…</div></${tag}>`;
}

/**
 * Names the control-flow directives that share an element with `@for`. The
 * parser drops them, so `@for` alone shapes the element on every path, and
 * records them in `node.loopConflicts` for the warning.
 */
/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"findLoopConflicts","stability":"experimental","signature":"(node: PithyNode) => LoopConflict[]"} */
export function findLoopConflicts(node: PithyNode): LoopConflict[] {
  const d = node.directives;
  if (node.type !== 'element' || !d?.for) return [];
  const found: LoopConflict[] = [];
  if (d.if !== undefined) found.push('if');
  if (d.elseIf !== undefined) found.push('else-if');
  if (d.else !== undefined) found.push('else');
  if (d.switch !== undefined) found.push('switch');
  if (d.case !== undefined) found.push('case');
  if (isDefaultCase(node)) found.push('default');
  return found;
}

/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"loopConflictMessage","stability":"experimental","signature":"(tag: string, name: LoopConflict) => string"} */
export function loopConflictMessage(tag: string, name: LoopConflict): string {
  return `<${tag}> ignores @${name}: it cannot share an element with @for. Put @${name} on an element that wraps the loop, or on one inside it`;
}

/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"boundSlotMessage","stability":"experimental","signature":"(tag: string) => string"} */
export function boundSlotMessage(tag: string): string {
  return `<${tag}> [slot] cannot choose a slot: the key is read as a literal, so this lands in the default slot. Write slot="name".`;
}

/** Named slots that several of a component's children fill; an `@if` chain counts once. */
/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"sharedSlots","stability":"experimental","signature":"(children: PithyNode[]) => string[]"} */
export function sharedSlots(children: PithyNode[]): string[] {
  const counts = new Map<string, number>();
  for (const child of children) {
    const slot = child.directives?.slot;
    if (
      !slot ||
      child.directives?.elseIf !== undefined ||
      child.directives?.else
    )
      continue;
    counts.set(slot, (counts.get(slot) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n > 1).map(([slot]) => slot);
}

/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"sharedSlotMessage","stability":"experimental","signature":"(tag: string, slot: string) => string"} */
export function sharedSlotMessage(tag: string, slot: string): string {
  return `<${tag}> has several nodes for slot "${slot}"; all of them render there. This is allowed but may be a mistake.`;
}

/** For a template with two `<slot>`s of one name; `slot` is `''` for the default slot. */
/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"duplicateSlotMessage","stability":"experimental","signature":"(tag: string, slot: string) => string"} */
export function duplicateSlotMessage(tag: string, slot: string): string {
  const which = slot ? `<slot name="${slot}">` : 'default <slot>';
  return `<${tag}> has more than one ${which}; only the first receives content, as in the HTML spec. The others show their fallback.`;
}

/** For content addressed to `slot="name"` in a component whose template has no such `<slot>`. */
/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"undeclaredSlotMessage","stability":"experimental","signature":"(tag: string, slot: string) => string"} */
export function undeclaredSlotMessage(tag: string, slot: string): string {
  return `<${tag}> has no <slot name="${slot}">, so content with slot="${slot}" has nowhere to go. AOT drops it, and JIT, which static export still uses, may show it (BUG-130).`;
}

/**
 * Every `<slot>` name in a template, `''` for the default slot: in every
 * structural branch, `@for` body, slot fallback and component tag's children.
 */
/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"collectSlotNames","stability":"experimental","signature":"(nodes: PithyNode[]) => string[]"} */
export function collectSlotNames(nodes: PithyNode[]): string[] {
  const names = new Set<string>();
  const visit = (list: PithyNode[] | undefined): void => {
    for (const node of list ?? []) {
      if (node.type === 'slot') names.add(node.slotName ?? '');
      visit(node.children);
      visit(node.fallbackChildren);
    }
  };
  visit(nodes);
  return [...names];
}

/** @codexApi {"parent":"pithy.compiler.structural-utils","name":"svgBindMessage","stability":"experimental","signature":"(tag: string) => string"} */
export function svgBindMessage(tag: string): string {
  return `<${tag}> ignores @bind: it is not an HTML element, so it has no value to bind.`;
}
