/** @codex { "id": "pithy.mcp.errors", "title": "MCP Error Catalog", "category": "feature", "risk": "medium" } */

import type { Citation, Knowledge } from '../knowledge.js';
import { search, type SearchHit } from '../search.js';

/** @codexApi {"parent":"pithy.mcp.errors","name":"CatalogEntry","stability":"experimental","signature":"interface CatalogEntry"} */
/** A framework message, where it is emitted, and what it means. */
export interface CatalogEntry {
  id: string;
  title: string;
  pattern: RegExp;
  /** A message as the framework prints it; tests match `pattern` against it. */
  sample: string;
  /** `text` appears verbatim in `file` and in `sample`. */
  source: { file: string; text: string };
  explanation: string;
  fix: string;
  facts?: Record<string, unknown>;
}

const ROUTER_FILE = 'packages/router/src/router/features/errors/error-codes.ts';

type Severity = 'critical' | 'error' | 'warning' | 'info';
type Recovery =
  | 'show-error-ui'
  | 'redirect-fallback'
  | 'silent-fail'
  | 'auto-retry'
  | 'bubble-up';

// [code, what the enum's doc comment says, severity, recovery, retryable, userMessage]
const ROUTER: Array<[string, string, Severity, Recovery, boolean, string]> = [
  [
    'LOADER_EXECUTION_ERROR',
    'Loader function threw an error',
    'error',
    'show-error-ui',
    true,
    'Failed to load data for this page',
  ],
  [
    'LOADER_TIMEOUT',
    'Loader timed out',
    'error',
    'show-error-ui',
    true,
    'Loading data took too long',
  ],
  [
    'LOADER_ABORTED',
    'Loader was aborted/cancelled',
    'info',
    'silent-fail',
    false,
    'Loading was cancelled',
  ],
  [
    'LOADER_FAILED_SENTINEL',
    'Loader returned LOADER_FAILED sentinel',
    'error',
    'show-error-ui',
    true,
    'Failed to load data',
  ],
  [
    'GUARD_EXECUTION_ERROR',
    'Guard function threw an error',
    'critical',
    'redirect-fallback',
    false,
    'Navigation check failed',
  ],
  [
    'GUARD_TIMEOUT',
    'Guard timed out',
    'error',
    'redirect-fallback',
    true,
    'Navigation check took too long',
  ],
  [
    'GUARD_ABORTED',
    'Guard was aborted/cancelled',
    'info',
    'silent-fail',
    false,
    'Navigation was cancelled',
  ],
  [
    'GUARD_DENIED',
    'Guard denied navigation (returned false)',
    'warning',
    'silent-fail',
    false,
    "You don't have permission to access this page",
  ],
  [
    'COMPONENT_FACTORY_ERROR',
    'Component factory function threw error',
    'error',
    'show-error-ui',
    true,
    'Failed to initialize page component',
  ],
  [
    'COMPONENT_RENDER_ERROR',
    'Component render threw error',
    'error',
    'show-error-ui',
    true,
    'Failed to render page',
  ],
  [
    'COMPONENT_LOAD_ERROR',
    'Component module failed to load',
    'error',
    'show-error-ui',
    true,
    'Failed to load page component',
  ],
  [
    'COMPONENT_LIFECYCLE_ERROR',
    'Component lifecycle hook threw error',
    'error',
    'show-error-ui',
    true,
    'Page component error',
  ],
  [
    'ROUTE_NOT_FOUND',
    'Route not found for path',
    'error',
    'redirect-fallback',
    false,
    'Page not found',
  ],
  [
    'NAVIGATION_ABORTED',
    'Navigation was aborted',
    'info',
    'silent-fail',
    false,
    'Navigation was cancelled',
  ],
  [
    'NAVIGATION_SUPERSEDED',
    'Navigation was superseded by another navigation',
    'info',
    'silent-fail',
    false,
    'Navigation was replaced by a newer navigation',
  ],
  [
    'CIRCULAR_REDIRECT',
    'Circular redirect detected',
    'critical',
    'show-error-ui',
    false,
    'Circular redirect detected',
  ],
  [
    'ERROR_BOUNDARY_LOAD_ERROR',
    'Error boundary component failed to load',
    'critical',
    'bubble-up',
    false,
    'Failed to load error page',
  ],
  [
    'ERROR_BOUNDARY_RENDER_ERROR',
    'Error boundary component threw error during render',
    'critical',
    'bubble-up',
    false,
    'Error page failed to render',
  ],
  [
    'UNKNOWN_ERROR',
    'Unknown error with no specific categorization',
    'error',
    'show-error-ui',
    true,
    'An unexpected error occurred',
  ],
];

const RECOVERY: Record<Recovery, string> = {
  'show-error-ui': 'showing error UI with a retry',
  'redirect-fallback': 'redirecting to a fallback route',
  'silent-fail': 'logging it and showing no UI',
  'auto-retry': 'retrying automatically',
  'bubble-up': 'passing it to the parent error boundary',
};

// The only recommendation the router acts on itself (outlet/errors.ts).
const ACTED_ON: Recovery = 'silent-fail';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A user message matches only as the whole message, and a message shared by
// two codes matches neither; otherwise the code name decides.
const shared = new Set(
  ROUTER.map(r => r[5]).filter((m, i, all) => all.indexOf(m) !== i)
);

const routerEntries: CatalogEntry[] = ROUTER.map(
  ([code, what, severity, recovery, retryable, userMessage]) => ({
    id: code,
    title: `Router error ${code}`,
    pattern: shared.has(userMessage)
      ? new RegExp(`\\b${code}\\b`)
      : new RegExp(`\\b${code}\\b|^\\s*${escape(userMessage)}\\s*$`),
    sample: `RouterError [${code}]: ${userMessage}`,
    source: { file: ROUTER_FILE, text: code },
    explanation: `${what}. The router's error taxonomy rates it ${severity} and recommends ${RECOVERY[recovery]} (\`getRecoveryStrategy()\`); it is ${retryable ? '' : 'not '}retryable. ${recovery === ACTED_ON ? 'The route outlet acts on this one and renders no error UI.' : 'The router does not perform this recovery itself; your error.ts or app code decides.'} Users see "${userMessage}".`,
    fix: "Read the error's cause (`RouterError.cause`) for the underlying failure.",
    facts: { severity, recommendedRecovery: recovery, retryable, userMessage },
  })
);

/** @codexApi {"parent":"pithy.mcp.errors","name":"ERROR_CATALOG","stability":"experimental","signature":"readonly CatalogEntry[]"} */
/** Framework messages `explain_error` knows, each citing the file that emits it. */
export const ERROR_CATALOG: readonly CatalogEntry[] = [
  {
    id: 'component-attribute-expression',
    title: 'Component attribute read as JavaScript',
    pattern: /a component attribute is a JavaScript expression/,
    sample:
      '[pithy] <Text as="strong">: a component attribute is a JavaScript expression, and this one reads `strong`, which has no entry in the html() context, so unless an SSR or parent component context supplies it, it throws or reads a browser global at runtime. To pass a string, quote it: as="\'strong\'".',
    source: {
      file: 'packages/template-transform/src/babelPlugin/babelPlugin.ts',
      text: 'a component attribute is a JavaScript expression',
    },
    explanation:
      'Every attribute on a component tag except data-* and class is parsed as a JavaScript expression. A bare word reads a variable of that name (a ReferenceError, or a browser global such as window.status); a value that does not parse, such as a multi-word aria-label, is dropped.',
    fix: 'Quote a string (as="\'strong\'"); leave numbers and booleans unquoted (level="3", disabled="true"). The message ends with the quoted fix when there is one.',
  },
  {
    id: 'heading-invalid-level',
    title: 'Heading level out of range',
    pattern: /\[<Heading>\] Invalid level:/,
    sample:
      '[<Heading>] Invalid level: "3". Expected an integer between 1 and 6. Falling back to 2.',
    source: {
      file: 'packages/ui-kit/src/atoms/content/heading/Heading.ts',
      text: 'Expected an integer between 1 and 6.',
    },
    explanation:
      '<Heading> got a level that is not an integer from 1 to 6. A non-number (often a quoted level="\'3\'", which is the string "3") falls back to 2; a number is rounded and clamped.',
    fix: 'Pass the level as an unquoted number: level="3".',
  },
  {
    id: 'render-children-outside-render',
    title: 'renderChildren outside a component render',
    pattern: /\[renderChildren\] Called outside component render context/,
    sample: '[renderChildren] Called outside component render context',
    source: {
      file: 'packages/core/src/compile/renderChildren.ts',
      text: '[renderChildren] Called outside component render context',
    },
    explanation:
      'renderChildren() was called when no component was rendering, so there is no projected content to render; it renders nothing. Development builds only.',
    fix: 'Call renderChildren() synchronously in the component function, while it renders, not in an effect, a timer or an event handler.',
  },
  ...routerEntries,
];

/** @codexApi {"parent":"pithy.mcp.errors","name":"ExplainResult","stability":"experimental","signature":"type ExplainResult"} */
/** A catalog explanation with its citation, or a plain "not known". */
export type ExplainResult =
  | {
      found: true;
      id: string;
      title: string;
      explanation: string;
      fix: string;
      facts?: Record<string, unknown>;
      citations: Citation[];
    }
  | { found: false; message: string; related: SearchHit[] };

/**
 * Explains a framework error or warning from the curated catalog. A message
 * the catalog does not hold gets no explanation, only related search hits.
 *
 * @param k - The knowledge to search for related entries.
 * @param message - The message as printed.
 * @returns The entry's explanation and source, or `found: false`.
 */
/** @codexApi {"parent":"pithy.mcp.errors","name":"explainError","stability":"experimental","signature":"(k: Knowledge, message: string) => ExplainResult"} */
export function explainError(k: Knowledge, message: string): ExplainResult {
  const e = ERROR_CATALOG.find(c => c.pattern.test(message));
  if (!e) {
    return {
      found: false,
      message:
        'No known explanation for this message in the @pithyjs/mcp catalog.',
      related: search(k, message, 5),
    };
  }
  return {
    found: true,
    id: e.id,
    title: e.title,
    explanation: e.explanation,
    fix: e.fix,
    ...(e.facts ? { facts: e.facts } : {}),
    citations: [{ file: e.source.file }],
  };
}
