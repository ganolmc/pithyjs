/** @codex
{
  "id": "pithy.compiler.escape-component-tags",
  "title": "Component Tag Escaper for parse5",
  "category": "compiler"
}
*/

/**
 * Prefix added to PascalCase component tags before parse5 parsing.
 * Makes them look like custom elements so parse5 doesn't enter
 * special insertion modes (e.g., "in select", "in table").
 */
export const ESCAPE_PREFIX = 'pithy-';

/**
 * Escape PascalCase component tags by prefixing them so parse5 treats them
 * as generic custom elements instead of triggering special HTML insertion modes.
 *
 * Example: `<Select>` → `<pithy-Select>`, `</Select>` → `</pithy-Select>`
 *
 * This prevents parse5 from entering modes like "in select" or "in table"
 * that corrupt the parse tree by dropping non-conforming children.
 *
 * Only PascalCase tags (starting with uppercase) are escaped — native
 * lowercase HTML tags are never touched. The escape is idempotent: prefixed
 * tags start with lowercase `pithy-`, so the regex won't match them again.
 *
 * **Note:** Primarily used by the compiler pipeline internally.
 * Exported for advanced use cases (e.g., custom compile tooling).
 *
 * @param html - HTML template string (after self-closing expansion if applicable)
 * @returns Escaped HTML with PascalCase tags prefixed
 */
/** @codexApi {"parent":"pithy.compiler.escape-component-tags","name":"escapeComponentTags","stability":"experimental","signature":"(html: string) => string"} */
export function escapeComponentTags(html: string): string {
  return escapeComponentTagsWithMap(html).result;
}

/** @codexApi {"parent":"pithy.compiler.escape-component-tags","name":"escapeComponentTagsWithMap","stability":"experimental","signature":"(html: string) => { result: string; insertions: Array<{ at: number; len: number }> }"} */
export function escapeComponentTagsWithMap(html: string): {
  result: string;
  insertions: Array<{ at: number; len: number }>;
} {
  const insertions: Array<{ at: number; len: number }> = [];
  const re = /<(\/?)[A-Z][a-zA-Z0-9]*/g;
  let result = '';
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = re.exec(html)) !== null) {
    const insPos = match.index + 1 + match[1].length;
    result += html.slice(last, insPos);
    insertions.push({ at: result.length, len: ESCAPE_PREFIX.length });
    result += ESCAPE_PREFIX;
    last = insPos;
  }
  result += html.slice(last);

  return { result, insertions };
}

/**
 * Strip the escape prefix from a tag name.
 * Used by parse5ToPithyTree to restore original component tag names
 * after parse5 parsing.
 *
 * **Note:** Primarily used by the compiler pipeline internally.
 * Exported for advanced use cases (e.g., custom compile tooling).
 *
 * @param tagName - Potentially prefixed tag name (e.g., "pithy-Select" or "pithy-select")
 * @returns Original tag name with prefix removed, or unchanged if no prefix
 */
/** @codexApi {"parent":"pithy.compiler.escape-component-tags","name":"stripEscapePrefix","stability":"experimental","signature":"(tagName: string) => string"} */
export function stripEscapePrefix(tagName: string): string {
  return tagName.startsWith(ESCAPE_PREFIX)
    ? tagName.slice(ESCAPE_PREFIX.length)
    : tagName;
}
