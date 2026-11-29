/** @codex
{
  "id": "pithy.compiler.html-parser",
  "title": "HTML Template Parser",
  "category": "compiler"
}
*/

import {
  parse5ToPithyTree,
  escapeComponentTags,
  extractOriginalTagNames,
  extractOriginalAttributeNames,
  type PithyNode,
} from '@pithyjs/compiler';
import { pithyTreeToDom } from './pithyTreeToDom';

// ─── Dynamic parse5 loading ──────────────────────────────────────────────────
// parse5 is no longer statically imported. It is loaded on demand via
// loadJITCompiler() and cached in this module-level variable.
// This ensures parse5 (45.6 KB gzip) is tree-shaken from production bundles
// when all templates are AOT-compiled.

/** Structural type matching parse5's parseFragment — avoids leaking parse5 into .d.ts */
type ParseFragmentFn = (
  html: string,
  options?: { sourceCodeLocationInfo?: boolean }
) => unknown;

let _parseFragment: ParseFragmentFn | null = null;
let _loadPromise: Promise<void> | null = null;

/**
 * Dynamically import parse5 and cache the parseFragment function.
 * Must be called before using html() for runtime template compilation.
 *
 * If all templates are AOT-compiled, this function never needs to be called
 * and parse5 will be completely absent from the production bundle.
 *
 * @returns Promise that resolves when parse5 is ready
 */
/** @codexApi {"parent":"pithy.compiler.html-parser","name":"loadJITCompiler","stability":"stable","signature":"() => Promise<void>"} */
export function loadJITCompiler(): Promise<void> {
  if (_parseFragment) return Promise.resolve(); // Already loaded
  if (_loadPromise) return _loadPromise; // Loading in progress — reuse same promise

  _loadPromise = import('parse5')
    .then(mod => {
      _parseFragment = mod.parseFragment;
      _loadPromise = null;
    })
    .catch(err => {
      // Reset so a retry can be attempted (e.g., after installing parse5)
      _loadPromise = null;
      // Manual `.cause` assignment instead of `new Error(msg, { cause })`
      // because the project targets ES2020 which doesn't support Error cause.
      const loadErr = new Error(
        'Failed to load parse5. Install it (`pnpm add parse5`) or enable AOT compilation to avoid the runtime compiler.'
      );
      (loadErr as Error & { cause?: unknown }).cause = err;
      throw loadErr;
    });

  return _loadPromise;
}

/**
 * Check if the JIT compiler (parse5) has been loaded.
 * Used internally by parseHtml to provide a clear error message.
 * @returns `true` if parse5 parseFragment is cached
 */
/** @codexApi {"parent":"pithy.compiler.html-parser","name":"isJITLoaded","stability":"internal","signature":"() => boolean"} */
export function isJITLoaded(): boolean {
  return _parseFragment !== null;
}

/**
 * Get the cached parseFragment function, throwing if not loaded.
 * @internal
 */
function getParseFragment(): ParseFragmentFn {
  if (!_parseFragment) {
    throw new Error(
      'Runtime template compiler not loaded. Enable AOT compilation (recommended) ' +
        'or call loadJITCompiler() at startup.'
    );
  }
  return _parseFragment;
}

/**
 * Reset JIT compiler state. For testing only.
 * @internal
 */
/** @codexApi {"parent":"pithy.compiler.html-parser","name":"resetJITState","stability":"internal","signature":"() => void"} */
export function resetJITState(): void {
  _parseFragment = null;
  _loadPromise = null;
}

/**
 * Pre-load parse5 synchronously for environments where it's already available
 * (e.g., Node.js test environments, SSR). This is a convenience for the
 * transition period — production code should use loadJITCompiler().
 * @internal
 */
/** @codexApi {"parent":"pithy.compiler.html-parser","name":"setParseFragment","stability":"internal","signature":"(fn: ParseFragmentFn) => void"} */
export function setParseFragment(fn: ParseFragmentFn): void {
  _parseFragment = fn;
}

/**
 * Return the cached parseFragment function (or null if not loaded).
 * Used by parseIdentifiersFromTemplate to reuse the same parse5 instance
 * loaded via loadJITCompiler(), avoiding a separate dynamic import.
 * @internal
 */
/** @codexApi {"parent":"pithy.compiler.html-parser","name":"getParseFragmentFn","stability":"internal","signature":"() => ParseFragmentFn | null"} */
export function getParseFragmentFn(): ParseFragmentFn | null {
  return _parseFragment;
}

// ─── Main API ────────────────────────────────────────────────────────────────

/**
 * Parse an HTML template string into a DOM fragment with PithyNode metadata.
 * Requires parse5 to be loaded first via `loadJITCompiler()` or `setParseFragment()`.
 * Throws if the runtime compiler has not been loaded.
 *
 * @param html - Raw HTML template string
 * @param scopeId - Unique scope identifier for style scoping
 * @param context - Reactive context for expression evaluation
 * @param importedIdentifiers - Set of imported component names for self-closing tag handling
 * @returns Object with `fragment` (live DOM) and `pithyNodes` (AST metadata)
 */
/** @codexApi {"parent":"pithy.compiler.html-parser","name":"parseHtml","stability":"stable","signature":"(html: string, scopeId: string, context: Record<string, unknown>, importedIdentifiers?: Set<string>) => { fragment: DocumentFragment; pithyNodes: PithyNode[] }"} */
export function parseHtml(
  html: string,
  scopeId: string,
  context: Record<string, unknown>,
  importedIdentifiers: Set<string> = new Set()
): {
  fragment: DocumentFragment;
  pithyNodes: PithyNode[];
} {
  const parseFragment = getParseFragment();

  // 1. Pre-process HTML to convert self-closing component tags to regular tags
  const processedHtml = preprocessSelfClosingComponents(
    html,
    importedIdentifiers
  );

  // 2. Escape PascalCase component tags so parse5 doesn't enter special
  //    insertion modes (e.g., "in select", "in table") that corrupt the tree.
  const escapedHtml = escapeComponentTags(processedHtml);

  // 3. Parse HTML into parse5 tree
  const parsed = parseFragment(escapedHtml, {
    sourceCodeLocationInfo: true,
  }) as {
    childNodes: unknown[];
  };

  // 4. Restore casing and tag type via your parser
  // IMPORTANT: Use escapedHtml (not raw html) because parse5 reports
  // sourceCodeLocation offsets based on escapedHtml. If we used raw html,
  // self-closing tag expansion (e.g. <Foo/> → <Foo></Foo>) and escape
  // prefixing would shift all subsequent offsets, causing casing map
  // lookups to miss for components that appear after other components.
  const tagNameCasingMap = extractOriginalTagNames(escapedHtml);
  const attributeNameCasingMap = extractOriginalAttributeNames(escapedHtml);

  const pithyNodes = parsed.childNodes
    .map((n: unknown) =>
      parse5ToPithyTree(
        n as Parameters<typeof parse5ToPithyTree>[0],
        importedIdentifiers,
        tagNameCasingMap,
        undefined,
        attributeNameCasingMap,
        undefined,
        escapedHtml
      )
    )
    .filter((n): n is PithyNode => n != null);

  // 3. Compile DOM tree from PithyNodes
  const fragment = pithyTreeToDom(pithyNodes, context);

  // 4. Add data-scope attribute to all elements
  addScope(fragment, scopeId);

  return {
    fragment,
    pithyNodes,
  };
}

/**
 * Pre-processes HTML to convert self-closing component tags to regular tags.
 * This works around parse5's limitation with self-closing custom elements.
 *
 * @param html - The HTML template string
 * @param importedIdentifiers - Set of imported component names
 * @returns Processed HTML with self-closing components converted to regular tags
 */
/** @codexApi {"parent":"pithy.compiler.html-parser","name":"preprocessSelfClosingComponents","stability":"stable","signature":"(html: string, importedIdentifiers: Set<string>) => string"} */
function preprocessSelfClosingComponents(
  html: string,
  importedIdentifiers: Set<string>
): string {
  let processedHtml = html;

  // Convert each imported component from self-closing to regular tag
  for (const componentName of importedIdentifiers) {
    // Create regex to match self-closing component tags
    // Matches: <ComponentName /> or <ComponentName/>
    // IMPORTANT: Use 'g' flag only (NOT 'gi') - case-sensitive matching is required
    // to avoid converting native elements like <input /> to <Input></Input>
    // Quoted values may hold `>` (an arrow-function prop), so skip them whole.
    const selfClosingRegex = new RegExp(
      `<${componentName}(\\s(?:[^>"']|"[^"]*"|'[^']*')*?)?\\s*\\/\\s*>`,
      'g'
    );

    // Replace with regular opening and closing tags
    processedHtml = processedHtml.replace(
      selfClosingRegex,
      (match, attributes) => {
        const attrs = attributes || '';
        return `<${componentName}${attrs}></${componentName}>`;
      }
    );
  }

  return processedHtml;
}

function addScope(root: ParentNode, scopeId: string): void {
  root.querySelectorAll?.('*').forEach(el => {
    el.setAttribute(`data-scope-${scopeId}`, '');
    if (el.localName === 'template' && 'content' in el)
      addScope((el as HTMLTemplateElement).content, scopeId);
  });
}
