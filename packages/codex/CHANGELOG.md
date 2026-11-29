# @pithyjs/codex

## 0.1.0-beta.4

### Patch Changes

- 34a116c: `readCodex` reads only the published packages when no `scope` is given, and throws on any scope other than `'public'` or `'all'`. Before, `'private'`, a typo or a missing scope read every package, private ones included.

## 0.1.0-beta.3

### Minor Changes

- 4de0995: Add `@pithyjs/codex/reader`: `readCodex({ root, scope })` reads the Codex index with each entry's place in source, its APIs' doc comments and its example tests, cut to the published packages (`scope: 'public'`) or every package (`'all'`). `scopeCodex`, `readCodexSources`, `readCodexExamples` and `publishedPackageDirs` are the parts it is built from. The playground's `/api` page now reads through it.

## 0.1.0-beta.2

### Patch Changes

- 0e398ed: `parseJSDocComment` keeps the whole text of `@returns`, `@throws`, `@see`, `@since` and `@deprecated`; it took their first word as a parameter name and dropped it (`HTML-safe string` became `safe string`). `stripTestBoilerplate` keeps negated, `resolves` and `rejects` assertions as written instead of turning `.not.toBe('idle')` into `// → 'idle'`, and writes `contains`, `matches` and `has length` for those matchers rather than `→`.
