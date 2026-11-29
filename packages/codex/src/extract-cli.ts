#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.extraction.cli",
 *   "title": "Extraction CLI",
 *   "category": "plugin"
 * }
 *
 * CLI for running the multi-source extraction pipeline.
 *
 * Usage:
 *   pnpm codex:extract [options]
 *
 * Options:
 *   --root <path>       Project root directory (default: cwd)
 *   --output <path>     Output file for results (default: codex/extracted.json)
 *   --report            Generate human-readable report
 *   --no-tests          Skip test file analysis
 *   --no-readme         Skip README linking
 *   --verbose           Show detailed progress
 */

import { join, resolve, relative, isAbsolute } from 'node:path';
import fs from 'node:fs/promises';
import {
  runExtractionPipeline,
  generateExtractionReport,
  exportToCodexFormat,
} from './extraction/index.js';

/**
 * Validates and normalizes a path to prevent path traversal attacks
 * @param basePath - The base directory that paths must stay within
 * @param inputPath - The user-provided path to validate
 * @returns Normalized absolute path
 * @throws Error if path escapes the base directory
 */
function validatePath(basePath: string, inputPath: string): string {
  const resolvedBase = resolve(basePath);
  const resolvedPath = isAbsolute(inputPath)
    ? resolve(inputPath)
    : resolve(basePath, inputPath);

  // Ensure the resolved path is within the base directory
  const relativePath = relative(resolvedBase, resolvedPath);

  if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
    throw new Error(
      `Security error: Path "${inputPath}" escapes the project root directory`
    );
  }

  return resolvedPath;
}

interface CliOptions {
  root: string;
  output: string;
  report: boolean;
  analyzeTests: boolean;
  linkReadmes: boolean;
  verbose: boolean;
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    root: process.cwd(),
    output: 'codex/extracted.json',
    report: false,
    analyzeTests: true,
    linkReadmes: true,
    verbose: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    switch (arg) {
      case '--root':
        options.root = args[++i] || process.cwd();
        break;
      case '--output':
        options.output = args[++i] || options.output;
        break;
      case '--report':
        options.report = true;
        break;
      case '--no-tests':
        options.analyzeTests = false;
        break;
      case '--no-readme':
        options.linkReadmes = false;
        break;
      case '--verbose':
      case '-v':
        options.verbose = true;
        break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
    }
  }

  return options;
}

function printHelp(): void {
  console.log(`
Codex Extraction Pipeline

Usage:
  codex-extract [options]

Options:
  --root <path>       Project root directory (default: current directory)
  --output <path>     Output file for results (default: codex/extracted.json)
  --report            Generate human-readable report (stdout)
  --no-tests          Skip test file analysis
  --no-readme         Skip README linking
  --verbose, -v       Show detailed progress
  --help, -h          Show this help message

Examples:
  # Extract from current directory
  codex-extract

  # Extract with custom output
  codex-extract --output docs/api-data.json

  # Generate report only
  codex-extract --report

  # Extract without test analysis (faster)
  codex-extract --no-tests --no-readme
`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const options = parseArgs(args);

  // Validate and normalize the root path
  options.root = resolve(options.root);

  // Verify root directory exists
  try {
    const stat = await fs.stat(options.root);
    if (!stat.isDirectory()) {
      console.error(`❌ Error: "${options.root}" is not a directory`);
      process.exit(1);
    }
  } catch {
    console.error(`❌ Error: Root directory "${options.root}" does not exist`);
    process.exit(1);
  }

  if (options.verbose) {
    console.log('🔍 Codex Extraction Pipeline');
    console.log(`   Root: ${options.root}`);
    console.log(`   Output: ${options.output}`);
    console.log(`   Analyze tests: ${options.analyzeTests}`);
    console.log(`   Link READMEs: ${options.linkReadmes}`);
    console.log('');
  }

  const startTime = performance.now();

  try {
    if (options.verbose) {
      console.log('📂 Scanning source files...');
    }

    const result = await runExtractionPipeline({
      root: options.root,
      analyzeTests: options.analyzeTests,
      linkReadmes: options.linkReadmes,
      extractRunnableExamples: true,
    });

    const elapsed = ((performance.now() - startTime) / 1000).toFixed(2);

    if (options.verbose) {
      console.log(`\n✅ Extraction complete in ${elapsed}s`);
      console.log('');
      console.log('📊 Statistics:');
      console.log(`   Files scanned: ${result.stats.filesScanned}`);
      console.log(`   Components found: ${result.stats.componentsFound}`);
      console.log(`   APIs extracted: ${result.stats.apisExtracted}`);
      console.log(`   Examples extracted: ${result.stats.examplesExtracted}`);
      console.log(`   Tests analyzed: ${result.stats.testsAnalyzed}`);
      console.log(
        `   README sections linked: ${result.stats.readmeSectionsLinked}`
      );
      console.log('');
    }

    // Generate report if requested
    if (options.report) {
      const report = generateExtractionReport(result);
      console.log(report);
    }

    // Write output file (with path validation)
    const validatedRoot = resolve(options.root);
    const outputPath = validatePath(validatedRoot, options.output);
    const outputDir = join(outputPath, '..');

    await fs.mkdir(outputDir, { recursive: true });

    const exportData = exportToCodexFormat(result);
    await fs.writeFile(outputPath, JSON.stringify(exportData, null, 2));

    if (options.verbose || !options.report) {
      console.log(`📝 Wrote extraction data to: ${outputPath}`);
    }

    // Summary (always shown unless report mode)
    if (!options.report) {
      console.log('');
      console.log(
        `✨ Extracted ${result.stats.componentsFound} components with ${result.stats.apisExtracted} APIs`
      );
    }
  } catch (error) {
    console.error('❌ Extraction failed:', error);
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
