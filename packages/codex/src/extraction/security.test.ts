/**
 * Security tests for the extraction pipeline
 *
 * These tests verify that the extraction utilities properly sanitize
 * user-controlled input to prevent code injection and regex attacks.
 */
import { describe, it, expect } from 'vitest';
import { wrapDoctestInHarness } from './example-extractor.js';
import { identifyCoveredApis } from './test-pattern-extractor.js';
import { extractAllDeclarations } from './source-linker.js';
import type { ExtractedExample, SourceLocation } from './types.js';

describe('Security: Code Injection Prevention', () => {
  describe('wrapDoctestInHarness', () => {
    const baseLocation: SourceLocation = { file: 'test.ts', line: 1 };

    const createExample = (
      code: string,
      description?: string
    ): ExtractedExample => ({
      code,
      language: 'typescript',
      description,
      runnable: true,
      isDoctest: true,
      location: baseLocation,
    });

    it('should safely handle backticks in entryId (single quotes prevent template injection)', () => {
      const example = createExample('console.log("test")');
      const entryId = 'malicious`${process.exit(1)}`id';

      const result = wrapDoctestInHarness(example, entryId);

      // Since we use single quotes in the generated code, backticks and ${} are
      // treated as literal characters, not template syntax. This is safe.
      // The key protection is that we use 'describe(...)' not `describe(...)`
      expect(result).toContain("describe('malicious`${process.exit(1)}`id'");
      // Verify we're using single quotes (which makes this safe)
      expect(result).toMatch(/describe\('/);
      expect(result).not.toMatch(/describe\(`/);
    });

    // @codex:example pithy.codex.extraction.example-extractor
    it('should escape single quotes in entryId', () => {
      const example = createExample('console.log("test")');
      const entryId = "test'injection";

      const result = wrapDoctestInHarness(example, entryId);

      // Should contain escaped single quote
      expect(result).toContain("test\\'injection");
    });

    it('should escape backslashes in entryId', () => {
      const example = createExample('console.log("test")');
      const entryId = 'test\\path\\name';

      const result = wrapDoctestInHarness(example, entryId);

      // Should contain escaped backslashes
      expect(result).toContain('test\\\\path\\\\name');
    });

    it('should escape newlines in test names', () => {
      const example = createExample('console.log("test")', 'line1\nline2');

      const result = wrapDoctestInHarness(example, 'safe-entry');

      // Should contain escaped newline
      expect(result).toContain('line1\\nline2');
    });

    it('should escape U+2028 and U+2029 line separators', () => {
      // U+2028 (Line Separator) and U+2029 (Paragraph Separator) are treated as
      // line terminators in JS string literals and can break generated code
      const example = createExample(
        'console.log("test")',
        'line1\u2028line2\u2029line3'
      );

      const result = wrapDoctestInHarness(example, 'safe-entry');

      // Should contain escaped unicode line separators
      expect(result).toContain('line1\\u2028line2\\u2029line3');
    });

    it('should handle complex injection attempts in description', () => {
      const example = createExample(
        'console.log("test")',
        "test'); process.exit(1); //"
      );

      const result = wrapDoctestInHarness(example, 'safe-entry');

      // Should escape the quote, making the injection harmless
      expect(result).toContain("test\\'); process.exit(1); //");
    });

    it('should produce valid JavaScript syntax', () => {
      const example = createExample('expect(1 + 1).toBe(2)');

      const result = wrapDoctestInHarness(example, 'valid.entry.id');

      // Should be parseable (basic check - no syntax errors in string structure)
      expect(result).toContain("describe('valid.entry.id'");
      expect(result).toContain("it('doctest from valid.entry.id'");
      expect(result).toContain('expect(1 + 1).toBe(2)');
    });
  });
});

describe('Security: Regex Injection Prevention', () => {
  describe('identifyCoveredApis', () => {
    // @codex:example pithy.codex.extraction.test-pattern-extractor
    it('should escape regex metacharacters in API names', () => {
      const content = 'import { set } from "./store"; set(value);';
      const apisWithMetachars = ['set(value)', 'get.*', 'test[0]', 'func$'];

      // Should not throw and should handle metacharacters safely
      expect(() =>
        identifyCoveredApis(content, apisWithMetachars)
      ).not.toThrow();
    });

    it('should not match when metacharacters are treated literally', () => {
      const content = 'import { getValue } from "./store";';
      const apisWithWildcard = ['get.*']; // Should NOT match "getValue"

      const result = identifyCoveredApis(content, apisWithWildcard);

      // The wildcard should be escaped, so "get.*" won't match "getValue"
      expect(result).not.toContain('get.*');
    });

    it('should correctly identify APIs with escaped special chars', () => {
      const content = 'import { setValue } from "./store"; setValue(x);';
      const normalApis = ['setValue'];

      const result = identifyCoveredApis(content, normalApis);

      expect(result).toContain('setValue');
    });

    it('should handle parentheses in API names safely', () => {
      // API name with parens that would break regex if not escaped
      const content = 'const x = myFunc();';
      const apisWithParens = ['myFunc()']; // Invalid as a function name, but should not crash

      expect(() => identifyCoveredApis(content, apisWithParens)).not.toThrow();
    });

    it('should handle brackets in API names safely', () => {
      const content = 'const x = array[0];';
      const apisWithBrackets = ['array[0]', 'test[a-z]'];

      expect(() =>
        identifyCoveredApis(content, apisWithBrackets)
      ).not.toThrow();
    });
  });
});

describe('Security: ReDoS Prevention', () => {
  // These tests verify that regexes complete without hanging.
  // Instead of flaky wall-clock assertions, we rely on Vitest's testTimeout (5s).
  // If a ReDoS vulnerability exists, it would cause exponential backtracking
  // and timeout, failing the test reliably.
  describe('extractAllDeclarations', () => {
    it('should handle long const declarations without hanging', () => {
      // This pattern would cause exponential backtracking with the old regex
      const longTypeAnnotation = `export const myFunc: SomeType<${Array(50).fill('A').join(', ')}> = () => {};`;

      const result = extractAllDeclarations(longTypeAnnotation, 'test.ts');
      expect(result).toBeDefined();
    });

    it('should handle complex type annotations', () => {
      const complexCode = `
        export const handler: (req: Request, res: Response) => Promise<void> = async (req, res) => {
          // handler code
        };
      `;

      const result = extractAllDeclarations(complexCode, 'test.ts');
      expect(result).toBeDefined();
    });

    it('should handle deeply nested generics', () => {
      const nestedGenerics = `
        export const config: Map<string, Record<string, Array<Promise<Result<Data, Error>>>>> = new Map();
      `;

      const result = extractAllDeclarations(nestedGenerics, 'test.ts');
      expect(result).toBeDefined();
    });

    it('should extract arrow functions with object type annotations', () => {
      const objectTypeCode = `export const foo: {a: string; b: number} = (x) => x;`;

      const result = extractAllDeclarations(objectTypeCode, 'test.ts');

      // Should find the declaration with name 'foo'
      const fooDecl = result.find(d => d.name === 'foo');
      expect(fooDecl).toBeDefined();
      expect(fooDecl?.type).toBe('const');
    });

    it('should extract arrow functions with arrow type annotations', () => {
      const arrowTypeCode = `export const handler: (req: Request, res: Response) => Promise<void> = async (req, res) => {};`;

      const result = extractAllDeclarations(arrowTypeCode, 'test.ts');

      // Should find the declaration with name 'handler'
      const handlerDecl = result.find(d => d.name === 'handler');
      expect(handlerDecl).toBeDefined();
      expect(handlerDecl?.type).toBe('const');
    });

    it('should extract arrow functions with complex nested types', () => {
      const complexTypeCode = `export const process: (data: {items: Array<{id: string}>}) => Promise<{result: boolean}> = async (data) => ({ result: true });`;

      const result = extractAllDeclarations(complexTypeCode, 'test.ts');

      const processDecl = result.find(d => d.name === 'process');
      expect(processDecl).toBeDefined();
      expect(processDecl?.type).toBe('const');
    });
  });
});
