/** @codex
{
  "id": "pithy.aot.structural-codegen",
  "title": "AOT Structural Directive Codegen",
  "category": "compiler",
  "description": "Generates code for structural directives (@if, @for, @switch) in AOT-compiled templates.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "aotCodegen.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { PithyNode, ParsedDirectives } from '@pithyjs/compiler';

// Re-export shared utilities from the compiler
// (single source of truth — also used by runtime bindConditionals/bindSwitchCases)
export {
  collectIfChain,
  isDefaultCase,
  isStructuralNode,
} from '@pithyjs/compiler';

/**
 * Create a shallow copy of a PithyNode with structural directive fields removed.
 * Preserves all other properties (tag, attrs, children, non-structural directives).
 *
 * Used to prepare nodes for sub-factory generation — the structural directive
 * itself is handled at the parent level, not inside the sub-factory.
 *
 * AOT-specific: the runtime doesn't need this because it processes directives
 * in-place rather than generating factories.
 *
 * @example
 * ```typescript
 * const node = { type: 'element', tagName: 'div',
 *   directives: { if: 'show()', events: { click: 'fn()' } } };
 * const stripped = stripStructuralDirective(node);
 * // stripped.directives → { events: { click: 'fn()' } }  (no @if)
 * ```
 */
/** @codexApi {"parent":"pithy.aot.structural-codegen","name":"stripStructuralDirective","stability":"experimental","signature":"(node: PithyNode) => PithyNode"} */
export function stripStructuralDirective(node: PithyNode): PithyNode {
  // Strip @default from attrs if present
  let attrs = node.attrs;
  if (attrs && '@default' in attrs) {
    const { '@default': _default, ...restAttrs } = attrs;
    attrs = Object.keys(restAttrs).length > 0 ? restAttrs : undefined;
  }

  if (!node.directives) {
    // No directives to strip, but @default may have been in attrs
    return attrs !== node.attrs ? { ...node, attrs } : node;
  }

  const {
    if: _if,
    else: _else,
    elseIf: _elseIf,
    for: _for,
    switch: _switch,
    case: _case,
    ...rest
  } = node.directives;

  return {
    ...node,
    attrs,
    directives:
      Object.keys(rest).length > 0 ? (rest as ParsedDirectives) : undefined,
  };
}
