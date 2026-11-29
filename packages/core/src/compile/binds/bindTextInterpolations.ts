/** @codex
{
  "id": "pithy.runtime.interpolations",
  "title": "Text Interpolation Binding System",
  "category": "runtime"
}
*/

import { defaultConfig } from '../../config';
import { effect, isSignal } from '@pithyjs/signals';
import { toTextValue } from '../textValue';
import { compileExpression } from '../compileExpression';
import { isSSRMode } from '../ssrMode';
import { textEvalMessage } from '../evalDiagnostics';
import { nodeExpando } from '../nodeExpando';

const INTERPOLATION_RE = /{{\s*([\s\S]*?)\s*}}/g;

/**
 * Bind all text interpolations (e.g. "Hello {{name()}}") under `root`.
 * - Binds only text still as the template parser created it.
 * - Skips nested-loop subtrees (tagged with __pithySkipText) and real @for/data-for hosts.
 * - Skips DOM a component rendered (__pithyComponentDom); the component bound it itself.
 * - Binds per-text-node updates with fine-grained effects.
 */
/** @codexApi {"parent":"pithy.runtime.interpolations","name":"bindTextInterpolations","stability":"stable","signature":"(root: Element | DocumentFragment, ctx: Record<string, unknown>, disposers: (() => void)[]) => void"} */
export function bindTextInterpolations(
  root: Element | DocumentFragment,
  _ctx: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  processChildNodes(root, disposers);
  bindRemainingTextInterpolations(root, disposers);
}

/* -----------------------------------------------------------------------------
 * Internal: robust child iteration (Element | DocumentFragment)
 * ---------------------------------------------------------------------------*/
function childElementsOf(root: Element | DocumentFragment): Element[] {
  if (root instanceof Element) return Array.from(root.children);
  // DocumentFragment doesn't have .children; filter childNodes to elements
  const out: Element[] = [];
  root.childNodes.forEach(n => {
    if (n.nodeType === Node.ELEMENT_NODE) out.push(n as Element);
  });
  return out;
}

/**
 * Walk immediate children and process text nodes inside them.
 * We purposely avoid stepping into nested-loop subtrees to prevent compiling
 * expressions like {{ item() }} against the parent context.
 */
function processChildNodes(
  root: Element | DocumentFragment,
  disposers: (() => void)[]
): void {
  for (const child of childElementsOf(root)) {
    // Fast-path: if the child itself is a loop host, we skip it entirely.
    if (
      child.hasAttribute?.('@for') ||
      nodeExpando(child).__pithySkipText ||
      nodeExpando(child).__pithyComponentDom
    )
      continue;

    const walker = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
    const targets: Text[] = [];
    let textNode: Text | null;

    while ((textNode = walker.nextNode() as Text | null)) {
      if (!isTemplateText(textNode)) continue;

      // Skip anything inside a nested loop host or explicit @for/data-for
      if (isInsideSkippedZone(textNode, root)) continue;

      targets.push(textNode);
    }

    // Mutate after collecting to avoid invalidating the walker during traversal.
    for (const node of targets) {
      // An earlier interpolation in this loop can write into a queued node.
      if (!isTemplateText(node)) continue;
      const rawText = node.nodeValue || '';
      const parts = parseTextIntoParts(rawText);
      const parent = node.parentElement;
      const nextSibling = node.nextSibling;
      if (!parent) continue;

      // Use the node's own __pithyCtx (set by pithyTreeToDom).
      // Projected slot content carries the *parent* component's context this way,
      // not the context of the component whose template holds the slot.
      // This mirrors the nearestCtx pattern used by bindEventHandlers.
      const nodeCtx = nodeExpando(node).__pithyCtx!;

      parent.removeChild(node);

      for (const part of parts) {
        if (part.type === 'static') {
          insertStaticTextNode(parent, nextSibling, part.value);
        } else {
          // Determine interpolation mode based on config
          const mode = defaultConfig.textInterpolationMode || 'text-node';
          const isSignal = isSignalExpression(part.value, nodeCtx);

          // Choose insertion strategy
          if (mode === 'span') {
            // Always use span wrappers
            insertDynamicSpan(
              parent,
              nextSibling,
              part.value,
              nodeCtx,
              disposers
            );
          } else if (mode === 'text-node') {
            // Always use text nodes with comment anchors
            insertDynamicTextNode(
              parent,
              nextSibling,
              part.value,
              nodeCtx,
              disposers
            );
          } else {
            // 'auto' mode: span for signals if autoWrapSignals is true, text node otherwise
            if (isSignal && defaultConfig.autoWrapSignals) {
              insertDynamicSpan(
                parent,
                nextSibling,
                part.value,
                nodeCtx,
                disposers
              );
            } else {
              insertDynamicTextNode(
                parent,
                nextSibling,
                part.value,
                nodeCtx,
                disposers
              );
            }
          }
        }
      }
    }
  }
}

/**
 * Second pass: text nodes directly under `root` (e.g., loose text, or nodes
 * not caught by processChildNodes). Also respects skip zones.
 */
function bindRemainingTextInterpolations(
  root: Element | DocumentFragment,
  disposers: (() => void)[]
): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    if (!isTemplateText(node)) continue;
    const rawText = node.nodeValue!;

    // Robust skip: private flag, @for, or data-for anywhere up the chain.
    if (isInsideSkippedZone(node, root)) continue;

    INTERPOLATION_RE.lastIndex = 0;
    const matches = [...rawText.matchAll(INTERPOLATION_RE)];
    if (matches.length === 0) continue;

    // Use the node's own __pithyCtx (projected slot content
    // carries the parent component's context via this property).
    const nodeCtx = nodeExpando(node).__pithyCtx!;
    // The node keeps its identity and now holds a value: an outer pass must not read it.
    nodeExpando(node).__pithyCtx = undefined;

    const renderFns: (() => unknown)[] = [];
    const matchStrings: string[] = [];
    const expressions: string[] = [];

    for (const match of matches) {
      const expr = match[1].trim();
      matchStrings.push(match[0]);
      expressions.push(expr);
      renderFns.push(compileExpression(expr, nodeCtx));
    }

    bindTextNodeUpdates(
      node,
      rawText,
      expressions,
      matchStrings,
      renderFns,
      disposers
    );
  }
}

/* -----------------------------------------------------------------------------
 * Node insertion helpers
 * ---------------------------------------------------------------------------*/
function insertStaticTextNode(
  parent: Element,
  nextSibling: ChildNode | null,
  text: string
): void {
  const staticNode = document.createTextNode(text);
  parent.insertBefore(staticNode, nextSibling);
}

function insertDynamicSpan(
  parent: Element,
  nextSibling: ChildNode | null,
  expression: string,
  ctx: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  const span = document.createElement('span');
  span.className = 'r-pithy';
  span.style.display = 'inline';

  const textNode = document.createTextNode('');
  span.appendChild(textNode);
  parent.insertBefore(span, nextSibling);

  bindDynamicTextNode(textNode, expression, ctx, disposers, span);
}

function insertDynamicTextNode(
  parent: Element,
  nextSibling: ChildNode | null,
  expression: string,
  ctx: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  // Create comment anchors for structural markers (Solid.js approach)
  // This provides better debugging and potential future optimizations
  const startComment = document.createComment('t');
  const textNode = document.createTextNode('');
  const endComment = document.createComment('/t');

  // Insert in order: start comment, text node, end comment
  parent.insertBefore(startComment, nextSibling);
  parent.insertBefore(textNode, nextSibling);
  parent.insertBefore(endComment, nextSibling);

  bindDynamicTextNode(textNode, expression, ctx, disposers);
}

/* -----------------------------------------------------------------------------
 * Binding helpers
 * ---------------------------------------------------------------------------*/
function bindTextNodeUpdates(
  node: Text,
  rawText: string,
  expressions: string[],
  matchStrings: string[],
  renderFns: (() => unknown)[],
  disposers: (() => void)[]
): void {
  function evaluate() {
    let output = rawText;

    // Evaluate each {{ expr }} and replace into the original text
    expressions.forEach((_, i) => {
      try {
        const result = renderFns[i](); // compileExpression already closes over ctx
        // Function replacer: never let `$&`, `$$`, `$\``, `$'`, `$n` in the
        // value be interpreted as String.replace special patterns — the value
        // must be inserted verbatim (e.g. literal code like `str.replace(/a/, '$&')`).
        output = output.replace(matchStrings[i], () => toTextValue(result));
      } catch (err) {
        console.error(textEvalMessage(expressions[i]), err);
        output = output.replace(matchStrings[i], '');
      }
    });

    return output;
  }

  if (isSSRMode()) {
    // SSR mode: evaluate once synchronously, no reactive effects
    node.nodeValue = evaluate();
  } else {
    let lastInterpolatedText: string | undefined;

    const stop = effect(() => {
      const output = evaluate();

      if (output !== lastInterpolatedText) {
        node.nodeValue = output;
        flashUpdate(node);
        lastInterpolatedText = output;
      }
    });

    disposers.push(stop);
  }
}

/**
 * Bind a single dynamic expression into a text node, with optional highlight target (e.g., wrapper span).
 */
function bindDynamicTextNode(
  textNode: Text,
  expression: string,
  ctx: Record<string, unknown>,
  disposers: (() => void)[],
  highlightTarget?: HTMLElement
): void {
  try {
    const compiledFn = compileExpression(expression, ctx);

    if (isSSRMode()) {
      // SSR mode: evaluate once synchronously, no reactive effects
      try {
        textNode.nodeValue = toTextValue(compiledFn());
      } catch (err) {
        console.error(textEvalMessage(expression), err);
        textNode.nodeValue = '';
      }
    } else {
      let lastValue: string | undefined;

      const stop = effect(() => {
        try {
          const result = compiledFn(); // re-evaluates reactively
          const next = toTextValue(result); // ensure string

          if (next !== lastValue) {
            // only mutate/flash on change
            textNode.nodeValue = next;

            if (highlightTarget) {
              flashUpdate(highlightTarget);
            } else {
              flashUpdate(textNode);
            }

            lastValue = next;
          }
        } catch (err) {
          console.error(textEvalMessage(expression), err);
          textNode.nodeValue = '';
          lastValue = '';
        }
      });

      disposers.push(stop);
    }
  } catch (err) {
    console.error(`[PithyJS] ❌ Failed to compile: ${expression}`, err);
  }
}

/* -----------------------------------------------------------------------------
 * Batched flashing (dev only). Reduces style/layout churn vs per-node inline updates.
 *
 * For text nodes, we create temporary positioned overlays at the exact text location
 * to provide visual feedback without adding permanent DOM nodes or flashing parent elements.
 * ---------------------------------------------------------------------------*/
export function flashUpdate(node: Text | Element): void {
  const { highlightColor, highlightDuration, devHighlightDomUpdates } =
    defaultConfig;
  if (!import.meta.env?.DEV || !devHighlightDomUpdates) return;

  // A debug aid: a failure here must not reach the binding that called it.
  try {
    if (node.nodeType === Node.TEXT_NODE) {
      flashTextNode(
        node as Text,
        highlightColor || '',
        highlightDuration || 0.2
      );
    } else {
      enqueueFlash(
        node as HTMLElement,
        highlightColor || '',
        highlightDuration || 0.2
      );
    }
  } catch {
    /* ignore */
  }
}

const flashQueue = new Set<HTMLElement>();
let flashScheduled = false;
// Pending cleanup timers per element — cancelled on re-flash so a previous
// flash's timers can't clear the background/transition mid-fade of a newer
// one (rapidly-updating bindings flash the same element in overlapping
// windows).
const flashTimers = new WeakMap<
  HTMLElement,
  { fade: ReturnType<typeof setTimeout>; clear?: ReturnType<typeof setTimeout> }
>();
const flashOriginals = new WeakMap<
  HTMLElement,
  {
    transition: string;
    backgroundColor: string;
    flashTransition: string;
    flashBackground: string;
  }
>();

function enqueueFlash(el: HTMLElement, color: string, duration: number) {
  flashQueue.add(el);
  if (flashScheduled) return;
  flashScheduled = true;

  requestAnimationFrame(() => {
    // Apply highlight to all queued nodes at once
    flashQueue.forEach(t => {
      const pending = flashTimers.get(t);
      if (pending) {
        clearTimeout(pending.fade);
        if (pending.clear !== undefined) clearTimeout(pending.clear);
      }
      const { style } = t;
      let original = flashOriginals.get(t);
      if (!original) {
        original = {
          transition: style.transition,
          backgroundColor: style.backgroundColor,
          flashTransition: '',
          flashBackground: '',
        };
        flashOriginals.set(t, original);
      } else {
        if (style.transition !== original.flashTransition) {
          original.transition = style.transition;
        }
        if (style.backgroundColor !== original.flashBackground) {
          original.backgroundColor = style.backgroundColor;
        }
      }
      const saved = original;

      style.transition = `background-color ${duration}s ease-out`;
      style.backgroundColor = color;
      saved.flashTransition = style.transition;
      saved.flashBackground = style.backgroundColor;

      const fade = setTimeout(() => {
        // Restore, don't set "transparent" — an explicit inline value would
        // permanently override the element's stylesheet background. Runs
        // even for disconnected nodes so a reattached element doesn't keep
        // stale inline highlight styles.
        if (style.backgroundColor === saved.flashBackground) {
          style.backgroundColor = saved.backgroundColor;
        }
        const clear = setTimeout(() => {
          if (style.transition === saved.flashTransition) {
            style.transition = saved.transition;
          }
          flashTimers.delete(t);
          flashOriginals.delete(t);
        }, duration * 1000);
        flashTimers.set(t, { fade, clear });
      }, 80);
      flashTimers.set(t, { fade });
    });

    flashQueue.clear();
    flashScheduled = false;
  });
}

/**
 * Flash a text node update by creating a temporary positioned overlay.
 * This provides visual feedback for text-node mode without permanent DOM nodes.
 */
function flashTextNode(textNode: Text, color: string, duration: number) {
  if (!textNode.parentElement) return;

  // Get the exact bounding rect of the text node
  const range = document.createRange();
  // jsdom's Range has no geometry
  if (typeof range.getBoundingClientRect !== 'function') return;
  range.selectNodeContents(textNode);
  const rect = range.getBoundingClientRect();
  range.detach();

  // Skip if text has no dimensions (empty or not rendered)
  if (rect.width === 0 || rect.height === 0) return;

  // Create temporary overlay positioned exactly over the text
  const overlay = document.createElement('div');
  overlay.style.cssText = `
    position: fixed;
    left: ${rect.left}px;
    top: ${rect.top}px;
    width: ${rect.width}px;
    height: ${rect.height}px;
    background-color: ${color};
    pointer-events: none;
    z-index: 999999;
    transition: opacity ${duration}s ease-out;
    opacity: 0.6;
    border-radius: 2px;
  `;

  document.body.appendChild(overlay);

  // Fade out and remove
  requestAnimationFrame(() => {
    overlay.style.opacity = '0';

    setTimeout(() => {
      overlay.remove();
    }, duration * 1000);
  });
}

/* -----------------------------------------------------------------------------
 * Text parsing & expression helpers
 * ---------------------------------------------------------------------------*/
function parseTextIntoParts(
  rawText: string
): { type: 'static' | 'dynamic'; value: string }[] {
  const parts: { type: 'static' | 'dynamic'; value: string }[] = [];

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  INTERPOLATION_RE.lastIndex = 0;
  while ((match = INTERPOLATION_RE.exec(rawText)) !== null) {
    if (match.index > lastIndex) {
      parts.push({
        type: 'static',
        value: rawText.slice(lastIndex, match.index),
      });
    }
    parts.push({ type: 'dynamic', value: match[1].trim() });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < rawText.length) {
    parts.push({ type: 'static', value: rawText.slice(lastIndex) });
  }

  return parts;
}

function isTemplateText(node: Text): boolean {
  const { __pithyCtx, __pithyNode } = nodeExpando(node);
  return (
    __pithyCtx !== undefined &&
    !__pithyNode?.inert &&
    __pithyNode?.textContent === node.nodeValue &&
    !!node.nodeValue?.includes('{{')
  );
}

/**
 * Is the expression a signal call? (e.g., count(), user.tags())
 * We compile the callee (without "()") and ask isSignal() on the result.
 */
function isSignalExpression(
  expr: string,
  ctx: Record<string, unknown>
): boolean {
  // Quick test: must end with "()"
  if (!/\(\)$/.test(expr)) return false;

  try {
    const functionExpr = expr.replace(/\(\)$/, '');
    const compiledFn = compileExpression(functionExpr, ctx);
    const signalFunction = compiledFn();
    return isSignal(signalFunction);
  } catch {
    return false;
  }
}

/**
 * Returns true if `node` is inside any subtree we must not text-bind now:
 * - A nested-loop host we tagged earlier: __pithySkipText
 * - A node a component rendered, or one inside it: __pithyComponentDom
 * - An element that still carries @for or data-for (depending on compiler phase)
 */
function isInsideSkippedZone(
  node: Node,
  root: Element | DocumentFragment
): boolean {
  if (nodeExpando(node).__pithyComponentDom) return true;
  let insideRoot = true;
  let p: Element | null = node instanceof Element ? node : node.parentElement;
  while (p) {
    if (p === root) insideRoot = false;
    if (
      nodeExpando(p).__pithySkipText ||
      (insideRoot && nodeExpando(p).__pithyComponentDom)
    )
      return true;
    if (
      p.hasAttribute &&
      (p.hasAttribute('@for') || p.hasAttribute('data-for'))
    ) {
      return true;
    }
    p = p.parentElement;
  }
  return false;
}
