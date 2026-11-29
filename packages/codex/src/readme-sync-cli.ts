#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.extraction.readme-sync-cli",
 *   "title": "README Sync CLI",
 *   "category": "plugin"
 * }
 *
 * CLI for syncing README files with codex extraction data.
 *
 * Usage:
 *   pnpm --filter @pithyjs/codex readme-sync [-- options]
 *
 * Options:
 *   --root <path>       Project root directory (default: cwd)
 *   --dry-run           Report changes without writing files
 *   --verbose           Show detailed progress
 */

import { resolve } from 'node:path';
import fs from 'node:fs/promises';
import { syncAllReadmes } from './extraction/readme-sync.js';
import { runExtractionPipeline } from './extraction/pipeline.js';

interface CliOptions {
  root: string;
  dryRun: boolean;
  verbose: boolean;
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    root: process.cwd(),
    dryRun: false,
    verbose: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    // Handle --root=value syntax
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
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--verbose':
      case '-v':
        options.verbose = true;
        break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
        break; // safety: unreachable but prevents fallthrough if exit is refactored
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
Codex README Sync

Syncs README files by replacing <!-- @codex:auto --> markers with
generated content from the extraction pipeline.

Usage:
  pithy-codex-readme-sync [options]
  pnpm --filter @pithyjs/codex readme-sync [-- options]

Options:
  --root <path>       Project root directory (default: current directory)
  --dry-run           Report changes without writing files
  --verbose, -v       Show detailed progress
  --help, -h          Show this help message

Marker Syntax:
  <!-- @codex:auto install="@pithyjs/pkg" -->...<!-- @codex:end -->
  <!-- @codex:auto api="pithy.pkg.*" format="table" -->...<!-- @codex:end -->
  <!-- @codex:auto examples="pithy.pkg.*" limit="3" -->...<!-- @codex:end -->
  <!-- @codex:auto testing="pithy.pkg.*" -->...<!-- @codex:end -->

Examples:
  # Sync READMEs from project root
  pithy-codex-readme-sync --root ../..

  # Preview changes without writing
  pithy-codex-readme-sync --root ../.. --dry-run --verbose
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
      console.error(`Error: "${options.root}" is not a directory`);
      process.exit(1);
    }
  } catch {
    console.error(`Error: Root directory "${options.root}" does not exist`);
    process.exit(1);
  }

  if (options.verbose) {
    console.log('README Sync');
    console.log(`  Root: ${options.root}`);
    console.log(`  Mode: ${options.dryRun ? 'dry-run' : 'write'}`);
    console.log('');
  }

  // Always run extraction pipeline — it's the only reliable source of EnrichedComponent data
  if (options.verbose) console.log('Running extraction pipeline...');

  const extractionResult = await runExtractionPipeline({
    root: options.root,
    analyzeTests: true,
    linkReadmes: true,
    extractRunnableExamples: true,
  });

  if (options.verbose) {
    console.log(`  Found ${extractionResult.components.length} components`);
    console.log('');
  }

  // Sync READMEs
  if (options.verbose) console.log('Syncing README files...');

  const results = await syncAllReadmes(extractionResult, {
    root: options.root,
    dryRun: options.dryRun,
    verbose: options.verbose,
  });

  // Summary
  const changed = results.filter(r => r.changed);
  const totalMarkers = results.reduce((sum, r) => sum + r.markersProcessed, 0);
  const totalUpdated = results.reduce((sum, r) => sum + r.markersUpdated, 0);
  const allWarnings = results.flatMap(r => r.warnings);

  console.log('');
  console.log(`README Sync complete:`);
  console.log(`  Files scanned: ${results.length}`);
  console.log(`  Files changed: ${changed.length}`);
  console.log(`  Markers processed: ${totalMarkers}`);
  console.log(`  Markers updated: ${totalUpdated}`);

  if (allWarnings.length > 0) {
    console.log(`  Warnings: ${allWarnings.length}`);
    for (const w of allWarnings) {
      console.log(`    - ${w}`);
    }
  }

  if (options.dryRun && changed.length > 0) {
    console.log('');
    console.log('(dry-run mode — no files were written)');
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
