/**
 * @codex
 * {
 *   "id": "pithy.codex.extraction.test-pattern-extractor",
 *   "title": "Test Pattern Extractor",
 *   "category": "compiler"
 * }
 */

import { basename } from 'node:path';
import type {
  ExtractedTestCase,
  TestFileAnalysis,
  TestReference,
} from './types.js';

/**
 * Escapes special regex metacharacters in a string.
 * This prevents regex injection when user-provided strings are used in RegExp.
 */
function escapeRegexMetachars(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Patterns for test framework detection
 */
const DESCRIBE_PATTERN =
  /(?:describe|suite)\s*\(\s*(['"`])([^'"`]+)\1\s*,\s*(?:async\s*)?\(\s*\)\s*=>\s*\{/g;
const IT_PATTERN =
  /(?:it|test)\s*\(\s*(['"`])([^'"`]+)\1\s*,\s*(?:async\s*)?\(\s*\)\s*=>\s*\{/g;
const IMPORT_PATTERN =
  /import\s+(?:\{[^}]+\}|\*\s+as\s+\w+|\w+)\s+from\s+(['"`])([^'"`]+)\1/g;
const ASSERTION_PATTERN =
  /expect\([^)]+\)\.(?:toBe|toEqual|toMatch|toThrow|toHaveBeenCalled|toContain|toBeTruthy|toBeFalsy|toBeNull|toBeUndefined|toBeDefined|toBeGreaterThan|toBeLessThan|toHaveLength|toHaveProperty|toMatchObject|toMatchSnapshot|toMatchInlineSnapshot)\(/g;

/**
 * Determines the test type based on file path and patterns
 */
function determineTestType(filePath: string): 'unit' | 'integration' | 'e2e' {
  const lowerPath = filePath.toLowerCase();

  if (lowerPath.includes('e2e') || lowerPath.includes('end-to-end')) {
    return 'e2e';
  }

  if (
    lowerPath.includes('integration') ||
    lowerPath.includes('integ') ||
    lowerPath.includes('.integration.')
  ) {
    return 'integration';
  }

  return 'unit';
}

/**
 * Extracts test cases from a single test file
 * @param content - Test file content
 * @param filePath - Path to the test file
 * @returns Array of extracted test cases
 * @codexApi {"parent":"pithy.codex.extraction.test-pattern-extractor","name":"extractTestCases","stability":"stable","signature":"(content: string, filePath: string) => ExtractedTestCase[]"}
 */
export function extractTestCases(
  content: string,
  filePath: string
): ExtractedTestCase[] {
  const testCases: ExtractedTestCase[] = [];

  // Find all describe blocks for hierarchy tracking
  const describes: { name: string; startIndex: number; line: number }[] = [];
  let match;

  // Reset regex state
  DESCRIBE_PATTERN.lastIndex = 0;
  while ((match = DESCRIBE_PATTERN.exec(content)) !== null) {
    const textBefore = content.slice(0, match.index);
    const lineNumber = textBefore.split('\n').length;
    describes.push({
      name: match[2],
      startIndex: match.index,
      line: lineNumber,
    });
  }

  // Find all test cases
  IT_PATTERN.lastIndex = 0;
  while ((match = IT_PATTERN.exec(content)) !== null) {
    const testName = match[2];
    const startIndex = match.index;
    const textBefore = content.slice(0, startIndex);
    const lineNumber = textBefore.split('\n').length;

    // Find the parent describe block
    let parentDescribe: string | undefined;
    for (const desc of describes) {
      if (desc.startIndex < startIndex) {
        parentDescribe = desc.name;
      } else {
        break;
      }
    }

    // Extract the test body (simplified - just gets the next few lines)
    const testBodyStart = content.indexOf('{', startIndex);
    let braceCount = 1;
    let testBodyEnd = testBodyStart + 1;

    while (braceCount > 0 && testBodyEnd < content.length) {
      const char = content[testBodyEnd];
      if (char === '{') braceCount++;
      if (char === '}') braceCount--;
      testBodyEnd++;
    }

    const testCode = content.slice(testBodyStart, testBodyEnd);

    // Find assertions in the test
    const assertions: string[] = [];
    ASSERTION_PATTERN.lastIndex = 0;
    let assertMatch;
    while ((assertMatch = ASSERTION_PATTERN.exec(testCode)) !== null) {
      assertions.push(assertMatch[0]);
    }

    testCases.push({
      name: testName,
      type: match[0].startsWith('it') ? 'it' : 'test',
      location: {
        file: filePath,
        line: lineNumber,
      },
      parentDescribe,
      code: testCode,
      assertions,
    });
  }

  return testCases;
}

/**
 * Extracts imports from a test file to identify tested modules
 * @param content - Test file content
 * @returns Array of import paths
 * @codexApi {"parent":"pithy.codex.extraction.test-pattern-extractor","name":"extractTestImports","stability":"stable","signature":"(content: string) => string[]"}
 */
export function extractTestImports(content: string): string[] {
  const imports: string[] = [];

  IMPORT_PATTERN.lastIndex = 0;
  let match;
  while ((match = IMPORT_PATTERN.exec(content)) !== null) {
    const importPath = match[2];
    // Filter out test utilities and external packages
    if (
      !importPath.startsWith('vitest') &&
      !importPath.startsWith('@testing') &&
      !importPath.startsWith('jest')
    ) {
      imports.push(importPath);
    }
  }

  return imports;
}

/**
 * Identifies which APIs are likely covered by a test file
 * @param content - Test file content
 * @param knownApis - List of known API names to look for
 * @returns Array of covered API identifiers
 * @codexApi {"parent":"pithy.codex.extraction.test-pattern-extractor","name":"identifyCoveredApis","stability":"stable","signature":"(content: string, knownApis: string[]) => string[]"}
 */
export function identifyCoveredApis(
  content: string,
  knownApis: string[]
): string[] {
  const covered: string[] = [];

  for (const api of knownApis) {
    // Escape regex metacharacters to prevent regex injection
    const escapedApi = escapeRegexMetachars(api);

    // Check if the API name appears in the test file
    // Look for function calls, method calls, or imports
    const patterns = [
      new RegExp(`\\b${escapedApi}\\s*\\(`, 'g'), // Function call: api()
      new RegExp(`\\.${escapedApi}\\s*\\(`, 'g'), // Method call: .api()
      new RegExp(`import[^;]*\\b${escapedApi}\\b`, 'g'), // Import (limited scope)
      new RegExp(`from\\s*['"][^'"]*${escapedApi}`, 'gi'), // From path containing api
    ];

    for (const pattern of patterns) {
      if (pattern.test(content)) {
        covered.push(api);
        break;
      }
    }
  }

  return [...new Set(covered)];
}

/**
 * Analyzes a test file and returns structured analysis
 * @param content - Test file content
 * @param filePath - Path to the test file
 * @param knownApis - Optional list of known API names
 * @returns Test file analysis
 * @codexApi {"parent":"pithy.codex.extraction.test-pattern-extractor","name":"analyzeTestFile","stability":"stable","signature":"(content: string, filePath: string, knownApis?: string[]) => TestFileAnalysis"}
 */
export function analyzeTestFile(
  content: string,
  filePath: string,
  knownApis: string[] = []
): TestFileAnalysis {
  const testCases = extractTestCases(content, filePath);
  const imports = extractTestImports(content);
  const coveredApis = identifyCoveredApis(content, knownApis);

  return {
    file: filePath,
    testCases,
    imports,
    coveredApis,
  };
}

/**
 * Converts test cases to test references for linking to codex entries
 * @param testCases - Extracted test cases
 * @param filePath - Path to the test file
 * @returns Array of test references
 * @codexApi {"parent":"pithy.codex.extraction.test-pattern-extractor","name":"testCasesToReferences","stability":"stable","signature":"(testCases: ExtractedTestCase[], filePath: string) => TestReference[]"}
 */
export function testCasesToReferences(
  testCases: ExtractedTestCase[],
  filePath: string
): TestReference[] {
  const testType = determineTestType(filePath);

  return testCases.map(tc => ({
    file: filePath,
    line: tc.location.line,
    name: tc.parentDescribe ? `${tc.parentDescribe} > ${tc.name}` : tc.name,
    type: testType,
  }));
}

/**
 * Matches test files to codex entry IDs based on naming conventions
 * @param testFilePath - Path to the test file
 * @param entryIds - List of codex entry IDs
 * @returns Matched entry ID or undefined
 * @codexApi {"parent":"pithy.codex.extraction.test-pattern-extractor","name":"matchTestToEntry","stability":"stable","signature":"(testFilePath: string, entryIds: string[]) => string | undefined"}
 */
export function matchTestToEntry(
  testFilePath: string,
  entryIds: string[]
): string | undefined {
  // Extract the base name from the test file (cross-platform)
  const fileName = basename(testFilePath);
  const baseName = fileName
    .replace(/\.test\.ts$/, '')
    .replace(/\.spec\.ts$/, '')
    .replace(/\.test\.js$/, '')
    .replace(/\.spec\.js$/, '')
    .toLowerCase();

  // Try to find a matching entry ID
  for (const entryId of entryIds) {
    const entryParts = entryId.toLowerCase().split('.');
    const lastPart = entryParts[entryParts.length - 1];

    if (lastPart === baseName || entryId.toLowerCase().includes(baseName)) {
      return entryId;
    }
  }

  // Try matching by path segments (cross-platform: handle both / and \)
  const normalizedPath = testFilePath.toLowerCase().replace(/\\/g, '/');
  const pathSegments = normalizedPath.split('/');
  for (const entryId of entryIds) {
    const entryParts = entryId.toLowerCase().split('.');
    // Check if any entry part matches a path segment
    if (entryParts.some(part => pathSegments.includes(part))) {
      return entryId;
    }
  }

  return undefined;
}

/**
 * Generates a test coverage summary for display
 * @param analyses - Array of test file analyses
 * @returns Formatted coverage summary
 * @codexApi {"parent":"pithy.codex.extraction.test-pattern-extractor","name":"generateCoverageSummary","stability":"stable","signature":"(analyses: TestFileAnalysis[]) => { totalTests: number; byType: Record<string, number>; coveredApis: string[] }"}
 */
export function generateCoverageSummary(analyses: TestFileAnalysis[]): {
  totalTests: number;
  byType: Record<string, number>;
  coveredApis: string[];
} {
  const byType: Record<string, number> = {
    unit: 0,
    integration: 0,
    e2e: 0,
  };

  const allCoveredApis = new Set<string>();
  let totalTests = 0;

  for (const analysis of analyses) {
    const testType = determineTestType(analysis.file);
    byType[testType] += analysis.testCases.length;
    totalTests += analysis.testCases.length;

    for (const api of analysis.coveredApis) {
      allCoveredApis.add(api);
    }
  }

  return {
    totalTests,
    byType,
    coveredApis: Array.from(allCoveredApis),
  };
}
