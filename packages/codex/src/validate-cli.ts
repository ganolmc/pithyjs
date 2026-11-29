#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.validate-cli",
 *   "title": "Validate CLI",
 *   "category": "plugin"
 * }
 *
 * CLI for validating extracted documentation examples.
 * Checks that TypeScript/JavaScript examples are syntactically valid.
 *
 * Usage:
 *   pnpm codex validate [options]
 *
 * Options:
 *   --root <path>       Project root directory (default: cwd)
 *   --verbose           Show detailed progress
 */

import { resolve } from 'node:path';
import fs from 'node:fs/promises';
import { runExtractionPipeline } from './extraction/pipeline.js';
import {
  validateExtractionResult,
  formatValidationReport,
} from './validate.js';

interface CliOptions {
  root: string;
  verbose: boolean;
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    root: process.cwd(),
    verbose: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg.startsWith('--root=')) {
      options.root = arg.slice('--root='.length);
      continue;
    }

    switch (arg) {
      case '--root': {
        const next = args[i + 1];
        if (!next || next.startsWith('-')) {
          console.error('Error: --root option requires a path argument.');
          process.exit(1);
        }
        options.root = next;
        i++;
        break;
      }
      case '--verbose':
      case '-v':
        options.verbose = true;
        break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
        break;
      default:
        if (arg.startsWith('-')) {
          console.warn(`Warning: unknown option "${arg}" (ignored)`);
        }
    }
  }

  return options;
}

function printHelp(): void {
  console.log(`
Codex Validate

Validates that extracted documentation examples are syntactically correct.
TypeScript and JavaScript examples are parsed for syntax errors.

Usage:
  pithy-codex-validate [options]
  pnpm --filter @pithyjs/codex validate [-- options]

Options:
  --root <path>       Project root directory (default: current directory)
  --verbose, -v       Show detailed progress
  --help, -h          Show this help message

Examples:
  # Validate examples in project
  pithy-codex-validate --root ../..

  # Validate with verbose output
  pithy-codex-validate --root ../.. --verbose

Exit Codes:
  0 - All examples are valid
  1 - One or more examples have syntax errors
`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const options = parseArgs(args);
  options.root = resolve(options.root);

  // Verify root exists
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
    console.log('🔍 Codex Validate');
    console.log(`   Root: ${options.root}`);
    console.log('');
  }

  try {
    // Run extraction first to get examples
    if (options.verbose) {
      console.log('📂 Running extraction pipeline...');
    }

    const extraction = await runExtractionPipeline({
      root: options.root,
      analyzeTests: true,
      linkReadmes: true,
      extractRunnableExamples: true,
    });

    if (options.verbose) {
      console.log(
        `   Found ${extraction.stats.componentsFound} components with ${extraction.stats.apisExtracted} APIs`
      );
      console.log('');
      console.log('📋 Validating examples...');
    }

    // Validate
    const result = validateExtractionResult(extraction);

    // Report
    console.log(formatValidationReport(result));

    if (result.invalidCount > 0) {
      process.exit(1);
    }
  } catch (error) {
    console.error(
      '❌ Validation failed:',
      error instanceof Error ? error.message : error
    );
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
