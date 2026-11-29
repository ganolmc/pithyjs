/** @codex
{
  "id": "pithy.compiler.identifier-parser",
  "title": "Template Identifier Parser",
  "category": "compiler"
}
*/

import { isJITLoaded, getParseFragmentFn } from '../compile/parseHtml';
import { escapeComponentTags } from '@pithyjs/compiler';

/**
 * Extract variable identifiers from an HTML template string.
 * DEV-only helper used by `html()` fallback when the Babel plugin hasn't
 * injected identifiers. Returns an empty set if parse5 is not loaded
 * (intentional — throwing would crash AOT apps in dev mode).
 * @internal
 */
/** @codexApi {"parent":"pithy.compiler.identifier-parser","name":"parseIdentifiersFromTemplate","stability":"internal","signature":"(template: string) => Set<string>"} */
export function parseIdentifiersFromTemplate(template: string): Set<string> {
  const identifiers = new Set<string>();

  // DEV-only fallback: if parse5 isn't loaded (AOT mode), return empty set
  // gracefully. The Babel plugin handles identifier extraction at build time.
  // Throwing here would crash AOT apps running in dev mode.
  const parseFn = isJITLoaded() ? getParseFragmentFn() : null;
  if (!parseFn) {
    return identifiers;
  }

  // Escape PascalCase component tags so parse5 doesn't enter special
  // insertion modes (e.g., "in select") that drop children from the tree.
  const escaped = escapeComponentTags(template);

  const fragment = parseFn(escaped, {
    sourceCodeLocationInfo: false,
  });

  interface ParsedNode {
    nodeName?: string;
    value?: string;
    attrs?: { value: string }[];
    childNodes?: ParsedNode[];
  }

  const walk = (node: ParsedNode) => {
    if (node.nodeName === '#text' && node.value) {
      const text = node.value;
      const matches = text.match(/{{\s*(.*?)\s*}}/g);
      if (matches) {
        matches.forEach((m: string) => {
          const inner = m.replace(/{{|}}/g, '').trim();
          const vars = inner.match(/\b[a-zA-Z_][a-zA-Z0-9_]*\b/g);
          if (vars) vars.forEach((v: string) => identifiers.add(v));
        });
      }
    }

    if (node.attrs) {
      for (const attr of node.attrs) {
        const expr = attr.value;

        // Skip literal strings like 'Hello world'
        if (!/^['"].*['"]$/.test(expr)) {
          const vars = expr.match(/\b[a-zA-Z_][a-zA-Z0-9_]*\b/g);
          if (vars) vars.forEach((v: string) => identifiers.add(v));
        }
      }
    }

    if (node.childNodes) {
      for (const child of node.childNodes) {
        walk(child);
      }
    }
  };

  for (const child of (fragment as ParsedNode).childNodes ?? []) {
    walk(child);
  }

  return identifiers;
}
