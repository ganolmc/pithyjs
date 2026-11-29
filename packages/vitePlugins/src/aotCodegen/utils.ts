/** @codex
{
  "id": "pithy.aot.utils",
  "title": "AOT String Utilities",
  "category": "compiler",
  "description": "Utility functions for escaping and formatting strings in AOT-generated code.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "aotCodegen.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

/**
 * Escape a string for use inside a single-quoted JS string literal.
 *
 * Handles: null byte, backslash, single quote, newline, carriage return,
 * tab, and JS line separators (U+2028, U+2029).
 * Does NOT escape double quotes (unnecessary inside single-quoted strings).
 *
 * Used by both `serializeNode` and `serializeBindings` to produce
 * safe string literals in generated factory code.
 *
 * @param s - Raw string to escape
 * @returns Escaped string safe for embedding in `'...'` JS literals
 *
 * @example
 * ```typescript
 * escapeJS("it's a test")   // "it\\'s a test"
 * escapeJS("line1\nline2")  // "line1\\nline2"
 * escapeJS("back\\slash")   // "back\\\\slash"
 * ```
 */
/** @codexApi {"parent":"pithy.aot.utils","name":"escapeJS","stability":"stable","signature":"(s: string) => string"} */
export function escapeJS(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\0/g, '\\x00')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
