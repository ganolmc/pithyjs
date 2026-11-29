/** @codex
{
  "id": "pithy.compiler.parse",
  "title": "PithyJS File Parser",
  "category": "compiler"
}
*/

/**
 * Parses a .pithy file and extracts its <template>, <script>, and <style> blocks.
 * Used by the Vite plugin and CLI to transform into TS modules.
 */

import { collectExpressionIdentifiers } from '@pithyjs/template-parse';

export interface ParsedPithyFile {
  template?: string;
  script?: {
    content: string;
    lang?: string;
  };
  style?: {
    content: string;
    lang?: string;
    scoped?: boolean;
  };
  identifiers?: string[];
}

/** @codexApi {"parent":"pithy.compiler.parse","name":"parsePithyFile","stability":"stable","signature":"(code: string) => ParsedPithyFile"} */
export function parsePithyFile(code: string): ParsedPithyFile {
  const result: ParsedPithyFile = {};

  const tagRegex = /<(template|script|style)([^>]*)>([\s\S]*?)<\/\1>/gi;

  for (const match of code.matchAll(tagRegex)) {
    const [, tag, attrsRaw, contentRaw] = match;
    const content = contentRaw.trim();
    const attrs = parseAttributes(attrsRaw);

    switch (tag) {
      case 'template':
        result.template = content;
        result.identifiers = [...collectExpressionIdentifiers(content)];
        break;

      case 'script':
        result.script = {
          content,
          lang: typeof attrs.lang === 'string' ? attrs.lang : 'ts',
        };
        break;

      case 'style':
        result.style = {
          content,
          lang: typeof attrs.lang === 'string' ? attrs.lang : 'css',
          scoped: !('global' in attrs),
        };
        break;
    }
  }

  return result;
}

/**
 * Parses a tag attribute string into a key-value map.
 * E.g. lang="ts" global => { lang: "ts", global: true }
 */
function parseAttributes(raw: string): Record<string, string | true> {
  const attrs: Record<string, string | true> = {};

  raw
    .trim()
    .split(/\s+/)
    .forEach(part => {
      const [key, val] = part.split('=');
      if (!key) return;

      if (val) {
        attrs[key] = val.replace(/^['"]|['"]$/g, ''); // remove quotes
      } else {
        attrs[key] = true;
      }
    });

  return attrs;
}
