/**
 * @codex
 * {
 *   "id": "pithy.codex.extraction.example-extractor",
 *   "title": "Example Extractor",
 *   "category": "compiler"
 * }
 */

import type { ExtractedExample, SourceLocation } from './types.js';

/**
 * Regex patterns for code block extraction
 */
const CODE_BLOCK_REGEX = /```(\w*(?:\s+doctest)?)\s*\n([\s\S]*?)\n\s*```/g;

/**
 * Escapes a string for use in a JavaScript single-quoted string.
 * Prevents code injection by escaping backslashes, quotes, and newlines.
 */
function escapeForSingleQuotedString(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Languages that are considered runnable
 */
const RUNNABLE_LANGUAGES = new Set([
  'typescript',
  'ts',
  'javascript',
  'js',
  'tsx',
  'jsx',
]);

/**
 * Extracts all code examples from a markdown/documentation string
 * @param content - Content to extract examples from
 * @param baseLocation - Base source location for the content
 * @returns Array of extracted examples
 * @codexApi {"parent":"pithy.codex.extraction.example-extractor","name":"extractExamples","stability":"stable","signature":"(content: string, baseLocation: SourceLocation) => ExtractedExample[]"}
 */
export function extractExamples(
  content: string,
  baseLocation: SourceLocation
): ExtractedExample[] {
  const examples: ExtractedExample[] = [];

  // Reset regex state
  CODE_BLOCK_REGEX.lastIndex = 0;

  let match;
  while ((match = CODE_BLOCK_REGEX.exec(content)) !== null) {
    const [, languageSpec, code] = match;
    const startIndex = match.index;

    // Calculate relative line number
    const textBefore = content.slice(0, startIndex);
    const relativeLine = textBefore.split('\n').length;

    // Parse language and doctest flag
    const isDoctest = languageSpec.includes('doctest');
    const language =
      languageSpec.replace(/\s*doctest\s*/, '').trim() || 'typescript';

    // Determine if runnable
    const isRunnable =
      isDoctest || RUNNABLE_LANGUAGES.has(language.toLowerCase());

    // Extract description from preceding text
    const precedingLines = textBefore.split('\n').slice(-3);
    const description = extractExampleDescription(precedingLines);

    examples.push({
      code: code.trim(),
      language,
      description,
      runnable: isRunnable,
      isDoctest,
      location: {
        ...baseLocation,
        line: baseLocation.line + relativeLine - 1,
      },
    });
  }

  return examples;
}

/**
 * Extracts description from lines preceding a code block
 */
function extractExampleDescription(
  precedingLines: string[]
): string | undefined {
  // Look for a description in the last non-empty line before the code block
  for (let i = precedingLines.length - 1; i >= 0; i--) {
    const line = precedingLines[i].trim();
    // Skip empty lines and headers
    if (!line || line.startsWith('#') || line.startsWith('```')) {
      continue;
    }
    // Return the description if it's meaningful
    if (line.length > 5 && !line.startsWith('@')) {
      return line;
    }
  }
  return undefined;
}

/**
 * Validates that a code example is syntactically valid
 * @param code - Code to validate
 * @param language - Language of the code
 * @returns Validation result with any errors
 * @codexApi {"parent":"pithy.codex.extraction.example-extractor","name":"validateExample","stability":"stable","signature":"(code: string, language: string) => { valid: boolean; errors: string[] }"}
 */
export function validateExample(
  code: string,
  _language: string
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Basic syntax checks
  if (!code.trim()) {
    errors.push('Empty code block');
    return { valid: false, errors };
  }

  // Check for balanced brackets
  const brackets: Record<string, string> = {
    '(': ')',
    '[': ']',
    '{': '}',
  };
  const stack: string[] = [];
  let inString = false;
  let stringChar = '';

  for (let i = 0; i < code.length; i++) {
    const char = code[i];
    const prevChar = i > 0 ? code[i - 1] : '';

    // Handle strings
    if ((char === '"' || char === "'" || char === '`') && prevChar !== '\\') {
      if (!inString) {
        inString = true;
        stringChar = char;
      } else if (char === stringChar) {
        inString = false;
        stringChar = '';
      }
      continue;
    }

    if (inString) continue;

    // Handle brackets
    if (brackets[char]) {
      stack.push(brackets[char]);
    } else if (Object.values(brackets).includes(char)) {
      if (stack.length === 0 || stack.pop() !== char) {
        errors.push(`Unbalanced brackets: unexpected '${char}'`);
      }
    }
  }

  if (stack.length > 0) {
    errors.push(`Unbalanced brackets: missing ${stack.join(', ')}`);
  }

  if (inString) {
    errors.push(`Unterminated string starting with ${stringChar}`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Wraps a doctest example in a test harness
 * @param example - The extracted example
 * @param entryId - ID of the codex entry this example belongs to
 * @returns Test code ready to run with vitest
 * @codexApi {"parent":"pithy.codex.extraction.example-extractor","name":"wrapDoctestInHarness","stability":"stable","signature":"(example: ExtractedExample, entryId: string) => string"}
 */
export function wrapDoctestInHarness(
  example: ExtractedExample,
  entryId: string
): string {
  const testName = example.description || `doctest from ${entryId}`;
  // Properly escape for single-quoted strings in generated code
  const safeEntryId = escapeForSingleQuotedString(entryId);
  const safeTestName = escapeForSingleQuotedString(testName);

  // Indent the example code
  const indentedCode = example.code
    .split('\n')
    .map(line => `    ${line}`)
    .join('\n');

  return `import { describe, it, expect } from 'vitest';

describe('${safeEntryId}', () => {
  it('${safeTestName}', async () => {
${indentedCode}
  });
});`;
}

/**
 * Extracts examples from JSDoc @example tags in source code
 * @param content - Source file content
 * @param filePath - Path to the source file
 * @returns Array of extracted examples with their context
 * @codexApi {"parent":"pithy.codex.extraction.example-extractor","name":"extractExamplesFromSource","stability":"stable","signature":"(content: string, filePath: string) => { functionName: string; examples: ExtractedExample[] }[]"}
 */
export function extractExamplesFromSource(
  content: string,
  filePath: string
): { functionName: string; examples: ExtractedExample[] }[] {
  const results: { functionName: string; examples: ExtractedExample[] }[] = [];

  // Match a single JSDoc block followed by a function declaration.
  // Uses ((?:[^*]|\*(?!\/))*) instead of ([\s\S]*?) to prevent the regex
  // from backtracking across two adjacent /** */ blocks (e.g., a JSDoc
  // comment immediately followed by a @codexApi comment).
  const jsdocFunctionPattern =
    /\/\*\*((?:[^*]|\*(?!\/))*)\*\/\s*(?:\/\*\*(?:[^*]|\*(?!\/))*\*\/\s*)*(?:export\s+)?(?:async\s+)?(?:function|const|let|var)\s+(\w+)/g;

  let match;
  while ((match = jsdocFunctionPattern.exec(content)) !== null) {
    const [, jsdocContent, functionName] = match;
    const startIndex = match.index;

    // Calculate line number
    const textBefore = content.slice(0, startIndex);
    const lineNumber = textBefore.split('\n').length;

    // Clean JSDoc asterisk prefixes from the captured content so that:
    // 1. Code block regexes (``` ... ```) can match correctly
    // 2. @example end-detection doesn't false-positive on @word inside code
    //    (e.g., '@pithyjs/shared' in an import statement)
    const cleanedJsdoc = jsdocContent
      .split('\n')
      .map(l => l.replace(/^\s*\*\s?/, ''))
      .join('\n');

    // Match @example at the start of a line only — not mid-sentence
    // mentions like "from JSDoc @example tags". Terminates at the next
    // @tag at the start of a line, or end of string.
    const examplePattern = /(?:^|\n)@example[ \t]*\n?([\s\S]*?)(?=\n@\w+|$)/g;
    const examples: ExtractedExample[] = [];

    let exampleMatch;
    while ((exampleMatch = examplePattern.exec(cleanedJsdoc)) !== null) {
      const exampleContent = exampleMatch[1].trim();
      const baseLocation: SourceLocation = {
        file: filePath,
        line: lineNumber,
      };

      // Extract code blocks from the example content
      const extractedExamples = extractExamples(exampleContent, baseLocation);

      // If no code blocks found, treat the content as inline code
      if (extractedExamples.length === 0 && exampleContent) {
        // Strip JSDoc comment delimiter artifacts that leak in when
        // two adjacent /** */ blocks are captured as one
        const cleanedCode = exampleContent
          .split('\n')
          .filter(l => !/^\s*\*?\/?$/.test(l) && !/^\s*\/\*\*?\s*$/.test(l))
          .join('\n')
          .trim();
        if (cleanedCode) {
          examples.push({
            code: cleanedCode,
            language: 'typescript',
            runnable: true,
            isDoctest: false,
            location: baseLocation,
          });
        }
      } else {
        examples.push(...extractedExamples);
      }
    }

    if (examples.length > 0) {
      results.push({ functionName, examples });
    }
  }

  return results;
}

/**
 * Generates a runnable example file from extracted examples
 * @param examples - Examples to include
 * @param imports - Required imports
 * @returns Complete TypeScript file content
 * @codexApi {"parent":"pithy.codex.extraction.example-extractor","name":"generateRunnableExampleFile","stability":"stable","signature":"(examples: ExtractedExample[], imports: string[]) => string"}
 */
export function generateRunnableExampleFile(
  examples: ExtractedExample[],
  imports: string[]
): string {
  const importStatements = imports.map(imp => `import ${imp};`).join('\n');

  const exampleBlocks = examples
    .filter(ex => ex.runnable)
    .map(
      (ex, i) => `
// Example ${i + 1}
// From: ${ex.location.file}:${ex.location.line}
${ex.description ? `// ${ex.description}` : ''}
${ex.code}
`
    )
    .join('\n');

  return `${importStatements}

${exampleBlocks}
`.trim();
}
