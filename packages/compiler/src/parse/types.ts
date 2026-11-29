/** @codex
{
  "id": "pithy.compiler.types",
  "title": "Compiler Type Definitions",
  "category": "compiler"
}
*/

import { DefaultTreeAdapterTypes } from 'parse5';

/** Loading priority for lazy-loaded components and deferred content. */
export type LoadingPriority = 'high' | 'low';

/** Defer trigger type for the `@defer` directive. */
export type DeferTrigger = 'visible' | 'when';

/** @codexApi {"parent":"pithy.compiler.types","name":"Span","stability":"experimental","signature":"{ start: number; end: number }"} */
export type Span = { start: number; end: number };

/**
 * Default timeout for lazy loading operations in milliseconds.
 * If a component doesn't load within this time, it's considered failed.
 * Used by `@defer` directive and `lazy()` function.
 */
/** @codexApi {"parent":"pithy.compiler.types","name":"DEFAULT_LAZY_TIMEOUT","stability":"stable","signature":"number"} */
export const DEFAULT_LAZY_TIMEOUT = 30000; // 30 seconds

/** Parse5 DOM node type alias. */
export type Parse5Node = DefaultTreeAdapterTypes.Node;
/** Parse5 element node type alias. */
export type Parse5Element = DefaultTreeAdapterTypes.Element;
/** Parse5 `<template>` element type alias. */
export type Parse5Template = DefaultTreeAdapterTypes.Template;
/** Parse5 text node type alias. */
export type Parse5TextNode = DefaultTreeAdapterTypes.TextNode;
/** Parse5 comment node type alias. */
export type Parse5CommentNode = DefaultTreeAdapterTypes.CommentNode;

/**
 * Type guard that checks whether a parse5 node is an element node.
 *
 * @param node - The parse5 node to check
 * @returns `true` if the node is an element with a `tagName`
 */
/** @codexApi {"parent":"pithy.compiler.types","name":"isElementNode","stability":"stable","signature":"(node: Parse5Node) => node is Parse5Element"} */
export function isElementNode(node: Parse5Node): node is Parse5Element {
  return node.nodeName !== '#text' && 'tagName' in node;
}

/**
 * Type guard that checks whether a parse5 node is a text node.
 *
 * @param node - The parse5 node to check
 * @returns `true` if the node is a `#text` node
 */
/** @codexApi {"parent":"pithy.compiler.types","name":"isTextNode","stability":"stable","signature":"(node: Parse5Node) => node is Parse5TextNode"} */
export function isTextNode(node: Parse5Node): node is Parse5TextNode {
  return node.nodeName === '#text';
}

/**
 * The core AST node type used throughout the PithyJS compiler and runtime.
 * Represents an element, text node, or slot in a compiled template.
 */
export type PithyNode = {
  /** Node kind: `"element"`, `"text"`, or `"slot"`. */
  type: 'element' | 'text' | 'slot';

  // Element-specific
  /** Lowercase tag name (e.g., `"button"`). */
  tagName?: string;
  /** Original tag name preserving casing (e.g., `"MyComponent"`). */
  originalTagName?: string;
  /** Raw HTML attributes as key-value pairs. */
  attrs?: Record<string, string>;
  /** Original casing of attribute names (maps lowercase → original). */
  originalAttrs?: Record<string, string>;
  /** Whether this node represents a custom component. */
  isComponent?: boolean;
  /** Whether the element belongs to the SVG namespace. */
  svg?: boolean;
  /** Whether the node sits in `<template>` content, which binds nothing. */
  inert?: boolean;
  location?: Span;
  attrSpans?: Record<string, { name: Span; value?: Span }>;
  /** Parsed template directives (`@if`, `@for`, `@click`, etc.). */
  directives?: ParsedDirectives;
  /** Child nodes. */
  children?: PithyNode[];
  /** Keyed reconciliation identifier. */
  key?: string;

  // Slot-specific
  /** Slot name for content projection; empty string for the default slot. */
  slotName?: string;
  /** Fallback children rendered when a slot receives no projected content. */
  fallbackChildren?: PithyNode[];

  // Text-specific
  /** Text content for text nodes. */
  textContent?: string;

  // Shared
  /** Mustache interpolations (`{{ expr }}`) found in this node. */
  interpolations?: InterpolationInfo[];

  // Optional dev/debug
  /** Reference to the original parse5 node (retained for debugging). */
  rawNode?: Parse5Node;
  /** ID of the parent node in the AST. */
  parentId?: string;
  /** Unique ID for this node within the AST. */
  nodeId?: string;
  /** Control flow the parser dropped from this `@for` element (BUG-070, BUG-095). */
  loopConflicts?: LoopConflict[];
};

/** A control-flow directive that cannot share an element with `@for`. */
export type LoopConflict =
  | 'if'
  | 'else-if'
  | 'else'
  | 'switch'
  | 'case'
  | 'default';

/**
 * All recognized template directives extracted from element attributes.
 * Populated by `extractDirectivesFromAttrs()`.
 */
export type ParsedDirectives = {
  /** `@if="condition"` — conditional rendering. */
  if?: string;
  /** `@else` — else branch of a conditional chain. */
  else?: boolean;
  /** `@else-if="condition"` — else-if branch (kebab-case in templates). */
  elseIf?: string;
  /** `@for="item of items()"` — loop directive with optional index and trackBy. */
  for?: {
    itemVar: string;
    indexVar?: string;
    collectionExpr: string;
    trackBy?: string;
  };
  /** `@switch="expr"` — switch directive. */
  switch?: string;
  /** `@case="'value'"` — case branch inside a switch block. */
  case?: string;
  /** `@ref="name"` — element reference binding. */
  ref?: string;
  /** `@bind="signal"` — two-way data binding. */
  bind?: string;
  /** `@error="errorSignal"` — error boundary directive. */
  error?: string;
  /** `@fallback` — marks fallback content for error boundaries. */
  fallback?: boolean;
  /** `slot="name"` — content projection slot assignment. */
  slot?: string;
  /** `@routerOutlet` — marks the element as a router outlet. */
  routerOutlet?: boolean;
  /** `@routerLink` or `@routerLink="options"` — router link directive. */
  routerLink?: string | boolean;

  // Lazy loading directives
  /** `@defer="visible"` or `@defer="when"` — lazy loading trigger. */
  defer?: DeferTrigger;
  /** `@load="LazyHandle"` — reference to a `LazyHandle` for deferred loading. */
  load?: string;
  /** `@placeholder="Component"` — placeholder content while loading. */
  placeholder?: string;
  /** `@when="condition()"` — boolean trigger for `@defer="when"`. */
  when?: string;
  /** `@defer-priority="high"` — loading priority hint. */
  deferPriority?: LoadingPriority;
  /** `@defer-timeout="10000"` — timeout in milliseconds for lazy loading. */
  deferTimeout?: number;

  /** Event handlers: `@click="handler()"` → `{ click: "handler()" }`. */
  events?: Record<string, string>;
  /** Class toggles: `[class.active]="expr"` → `{ active: "expr" }`. */
  classMap?: Record<string, string>;
  /** Dynamic classes: `[classes]="{ active: cond }"`, `"['a']"` or `"'a b'"`. */
  classes?: string;
  /** Style bindings: `[style.color]="expr"` → `{ color: "expr" }`. */
  styleMap?: Record<string, string>;
  /** Bound attributes: `[disabled]="expr"` → `{ disabled: "expr" }`. */
  bound?: Record<string, string>;
};

/**
 * Metadata about a `{{ expression }}` interpolation found in a template.
 */
export type InterpolationInfo = {
  /** Where the interpolation appears: text content, attribute, class, or style. */
  target: 'text' | 'attr' | 'class' | 'style';
  /** Attribute or directive name (e.g., `"title"`, `"class:active"`). */
  name?: string;
  /** Raw interpolation string including delimiters (e.g., `"{{ user.name }}"`). */
  raw: string;
  /** Cleaned expression without delimiters (e.g., `"user.name"`). */
  expression: string;
  /** Original position in the template string. */
  location?: {
    start: number;
    end: number;
  };
};
