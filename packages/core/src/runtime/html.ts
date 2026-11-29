/** @codex
{
  "id": "pithy.runtime.html",
  "title": "HTML Template Helper",
  "category": "runtime"
}
*/

import { compileTemplate } from '../compile/compileTemplate';
import { createContextProxy } from './createContextProxy';
import { parseIdentifiersFromTemplate } from './parseIdentifiersFromTemplate';
import { mergeContexts, spreadLive } from './bindings/helpers';
import { drainDestroyCallbacks } from './onDestroy';

/**
 * Tagged template function for creating reactive DOM from HTML strings.
 * Parses the template, binds reactive directives, and returns a live DOM fragment.
 * Requires `loadJITCompiler()` to be called first (to load parse5 dynamically).
 *
 * @param template - Template literal or raw HTML string
 * @param contextOrCss - Reactive context object or CSS string
 * @param cssIfContextPassed - CSS string when context is the second argument
 * @returns Object with `el` (live DOM) and `destroy` (cleanup function)
 */
/** @codexApi {"parent":"pithy.runtime.html","name":"html","stability":"stable","signature":"(template: TemplateStringsArray | string, contextOrCss?: Record<string, unknown> | string, cssIfContextPassed?: string) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function html(
  template: TemplateStringsArray | string,
  contextOrCss?: Record<string, unknown> | string,
  cssIfContextPassed?: string
): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  // Drain onDestroy() callbacks BEFORE compileTemplate — child components
  // instantiated during compilation will drain their own callbacks independently.
  const destroyCallbacks = drainDestroyCallbacks();

  const rawHtml =
    typeof template === 'string' ? template : String.raw(template);

  let context: Record<string, unknown> = {};
  let css: string | undefined;

  if (typeof contextOrCss === 'object') {
    context = contextOrCss;
    css = cssIfContextPassed;
  } else if (typeof contextOrCss === 'string') {
    css = contextOrCss;
  }

  // Merge with component context if available (for content projection and
  // nested component resolution). Uses the shared mergeContexts helper
  // (single source of truth with applyBindings.ts).
  context = mergeContexts(context);

  // Dev fallback
  if (import.meta.env?.DEV && Object.keys(context).length === 0) {
    const identifiers = parseIdentifiersFromTemplate(rawHtml);
    identifiers.forEach(name => {
      context[name] = undefined;
      console.warn(
        `[PithyJS html()] Dev fallback: '${name}' will be undefined unless injected by plugin.`
      );
    });
  }

  // Extract imported identifiers from context if provided by Babel plugin
  const importedIdentifiers = context.__importedIdentifiers as
    | Set<string>
    | undefined;

  const cleanContext = spreadLive(context);
  delete cleanContext.__importedIdentifiers;

  const proxiedContext = createContextProxy([cleanContext]);

  let result: { el: HTMLElement | DocumentFragment; destroy: () => void };
  try {
    result = compileTemplate(
      rawHtml,
      proxiedContext,
      css,
      undefined,
      importedIdentifiers
    );
  } catch (err) {
    // Run drained callbacks LIFO before rethrowing so partially-initialized
    // resources (effects, event listeners) are still cleaned up.
    for (let i = destroyCallbacks.length - 1; i >= 0; i--) {
      try {
        destroyCallbacks[i]();
      } catch {
        /* ignore */
      }
    }
    throw err;
  }

  // Zero-overhead fast path when no onDestroy was called
  if (destroyCallbacks.length === 0) return result;

  return {
    el: result.el,
    destroy() {
      try {
        result.destroy();
      } catch {
        /* ignore disposal errors */
      }
      // LIFO order — last-registered runs first
      for (let i = destroyCallbacks.length - 1; i >= 0; i--) {
        try {
          destroyCallbacks[i]();
        } catch {
          /* ignore disposal errors */
        }
      }
      destroyCallbacks.length = 0;
    },
  };
}
