/**
 * JS reserved words that match the identifier regex but cannot be used as
 * variable names (they cause SyntaxError inside `with(ctx){ return (keyword) }`).
 */
const JS_RESERVED = new Set([
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'export',
  'extends',
  'finally',
  'for',
  'function',
  'if',
  'import',
  'in',
  'instanceof',
  'let',
  'new',
  'return',
  'super',
  'switch',
  'this',
  'throw',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
  'async',
  'await',
  'enum',
  'implements',
  'interface',
  'package',
  'private',
  'protected',
  'public',
  'static',
]);

const ID_RE = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/;

/** Returns `true` when `s` is a valid, non-reserved JavaScript identifier. */
export function isValidJsIdentifier(s: string): boolean {
  return ID_RE.test(s) && !JS_RESERVED.has(s);
}
