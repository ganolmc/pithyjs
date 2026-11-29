/**
 * @codex
 * {
 *   "id": "pithy.codex.validate",
 *   "title": "Documentation Validator",
 *   "category": "feature"
 * }
 *
 * Validates extracted documentation examples by checking they are
 * syntactically valid TypeScript. Used by `pnpm codex validate` and CI drift checks.
 */

import ts from 'typescript';
import type { ExtendedExtractionResult } from './extraction/types.js';

/**
 * Result of validating a single example
 */
export interface ExampleValidationResult {
  /** The example code that was validated */
  code: string;
  /** Component the example belongs to */
  componentId: string;
  /** API name (if applicable) */
  apiName?: string;
  /** Whether the example is syntactically valid */
  valid: boolean;
  /** Diagnostic messages if invalid */
  diagnostics: string[];
}

/**
 * Aggregate result of validating all examples
 */
export interface ValidationResult {
  /** Total examples checked */
  totalExamples: number;
  /** Number of valid examples */
  validCount: number;
  /** Number of invalid examples */
  invalidCount: number;
  /** Number of examples skipped (non-TypeScript/JavaScript) */
  skippedCount: number;
  /** Individual results for invalid examples only */
  invalidExamples: ExampleValidationResult[];
  /** Total validation time in ms */
  totalTimeMs: number;
}

/**
 * Languages we can validate syntactically
 */
const VALIDATABLE_LANGUAGES = new Set(['typescript', 'ts', 'javascript', 'js']);

/**
 * @codexApi {"parent":"pithy.codex.validate","name":"validateExampleSyntax","stability":"stable","signature":"(code: string, componentId?: string, apiName?: string, language?: string) => ExampleValidationResult"}
 *
 * Validates a single code example for syntactic correctness using TypeScript compiler.
 * Does NOT type-check — only parses for syntax errors.
 *
 * @param code - The example code to validate
 * @param componentId - The ID of the component the example belongs to (default: "")
 * @param apiName - The name of the API the example belongs to
 * @param language - The language of the example (default: "typescript")
 * @returns Validation result with diagnostics if invalid
 */
export function validateExampleSyntax(
  code: string,
  componentId: string = '',
  apiName?: string,
  language: string = 'typescript'
): ExampleValidationResult {
  const lang = language.toLowerCase();

  if (!VALIDATABLE_LANGUAGES.has(lang)) {
    return {
      code,
      componentId,
      apiName,
      valid: true,
      diagnostics: [],
    };
  }

  const isJs = lang === 'javascript' || lang === 'js';
  const fileName = isJs ? 'example.js' : 'example.ts';
  const scriptKind = isJs ? ts.ScriptKind.JS : ts.ScriptKind.TS;

  const sourceFile = ts.createSourceFile(
    fileName,
    code,
    ts.ScriptTarget.Latest,
    true,
    scriptKind
  );

  // Collect parse diagnostics (syntax errors only)
  const diagnostics: string[] = [];

  // TypeScript's createSourceFile doesn't expose parseDiagnostics directly,
  // so we use a minimal compiler host for syntax-only check
  const compilerOptions: ts.CompilerOptions = {
    noEmit: true,
    allowJs: true,
    target: ts.ScriptTarget.Latest,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    // Loose settings — we only care about syntax, not type errors
    strict: false,
    noImplicitAny: false,
    skipLibCheck: true,
  };

  const host = ts.createCompilerHost(compilerOptions);
  const originalGetSourceFile = host.getSourceFile;
  host.getSourceFile = (fileName, languageVersion) => {
    if (fileName === sourceFile.fileName) {
      return sourceFile;
    }
    return originalGetSourceFile.call(host, fileName, languageVersion);
  };
  host.fileExists = fileName =>
    fileName === sourceFile.fileName || ts.sys.fileExists(fileName);
  host.readFile = fileName =>
    fileName === sourceFile.fileName ? code : ts.sys.readFile(fileName);

  const program = ts.createProgram(
    [sourceFile.fileName],
    compilerOptions,
    host
  );

  // Only get syntactic diagnostics (parse errors), not semantic
  const syntacticDiags = program.getSyntacticDiagnostics(sourceFile);

  for (const diag of syntacticDiags) {
    const message = ts.flattenDiagnosticMessageText(diag.messageText, '\n');
    const line =
      diag.file && diag.start !== undefined
        ? diag.file.getLineAndCharacterOfPosition(diag.start).line + 1
        : 0;
    diagnostics.push(`Line ${line}: ${message}`);
  }

  return {
    code,
    componentId,
    apiName,
    valid: diagnostics.length === 0,
    diagnostics,
  };
}

/**
 * @codexApi {"parent":"pithy.codex.validate","name":"validateExtractionResult","stability":"stable","signature":"(result: ExtendedExtractionResult) => ValidationResult"}
 *
 * Validates all extracted examples from an extraction pipeline result.
 * Checks that TypeScript/JavaScript examples are syntactically valid.
 *
 * @param result - The extraction result to validate
 * @returns Aggregate validation result
 */
export function validateExtractionResult(
  result: ExtendedExtractionResult
): ValidationResult {
  const startTime = performance.now();
  const invalidExamples: ExampleValidationResult[] = [];
  let totalExamples = 0;
  let validCount = 0;
  let invalidCount = 0;
  let skippedCount = 0;

  for (const component of result.components) {
    // Validate component-level examples
    for (const example of component.examples) {
      totalExamples++;
      if (!VALIDATABLE_LANGUAGES.has(example.language.toLowerCase())) {
        skippedCount++;
        continue;
      }
      const validation = validateExampleSyntax(
        example.code,
        component.id,
        undefined,
        example.language
      );
      if (validation.valid) {
        validCount++;
      } else {
        invalidCount++;
        invalidExamples.push(validation);
      }
    }

    // Validate API-level examples
    for (const api of component.apis) {
      for (const example of api.examples) {
        totalExamples++;
        if (!VALIDATABLE_LANGUAGES.has(example.language.toLowerCase())) {
          skippedCount++;
          continue;
        }
        const validation = validateExampleSyntax(
          example.code,
          component.id,
          api.name,
          example.language
        );
        if (validation.valid) {
          validCount++;
        } else {
          invalidCount++;
          invalidExamples.push(validation);
        }
      }
    }
  }

  return {
    totalExamples,
    validCount,
    invalidCount,
    skippedCount,
    invalidExamples,
    totalTimeMs: performance.now() - startTime,
  };
}

/**
 * @codexApi {"parent":"pithy.codex.validate","name":"formatValidationReport","stability":"stable","signature":"(result: ValidationResult) => string"}
 *
 * Formats a human-readable validation report.
 *
 * @param result - Validation result to format
 * @returns Formatted report string
 */
export function formatValidationReport(result: ValidationResult): string {
  const lines: string[] = [
    '📋 Example Validation Report',
    '',
    `Total examples: ${result.totalExamples}`,
    `  ✅ Valid: ${result.validCount}`,
    `  ❌ Invalid: ${result.invalidCount}`,
    `  ⏭  Skipped: ${result.skippedCount}`,
    `  ⏱  Time: ${result.totalTimeMs.toFixed(0)}ms`,
  ];

  if (result.invalidExamples.length > 0) {
    lines.push('');
    lines.push('Invalid Examples:');
    for (const ex of result.invalidExamples) {
      const location = ex.apiName
        ? `${ex.componentId}.${ex.apiName}`
        : ex.componentId;
      lines.push(`\n  ── ${location} ──`);
      const firstLine = ex.code.split('\n')[0] || '';
      const preview =
        firstLine.length > 80 ? firstLine.slice(0, 77) + '...' : firstLine;
      lines.push(`  Code: ${preview}`);
      for (const diag of ex.diagnostics) {
        lines.push(`  ${diag}`);
      }
    }
  }

  return lines.join('\n');
}
