#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.sync-cli",
 *   "title": "Sync CLI",
 *   "category": "plugin"
 * }
 *
 * Unified CLI for running the codex sync pipeline (extraction + README sync).
 *
 * Usage:
 *   pnpm codex sync [options]
 *
 * Options:
 *   --root <path>       Project root directory (default: cwd)
 *   --dry-run           Report changes without writing files
 *   --skip-readme       Skip README marker sync
 *   --skip-tests        Skip test file analysis
 *   --verbose           Show detailed progress
 */

import { resolve } from 'node:path';
import fs from 'node:fs/promises';
import { runSyncPipeline } from './sync-pipeline.js';
import type { CodexLogger } from './extraction/types.js';

interface CliOptions {
  root: string;
  dryRun: boolean;
  skipReadmeSync: boolean;
  skipTests: boolean;
  verbose: boolean;
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    root: process.cwd(),
    dryRun: false,
    skipReadmeSync: false,
    skipTests: false,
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
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--skip-readme':
        options.skipReadmeSync = true;
        break;
      case '--skip-tests':
        options.skipTests = true;
        break;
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
Codex Sync Pipeline

Runs the full codex sync: extraction pipeline → README marker sync.
Equivalent to running 'codex extract' followed by 'codex readme-sync'.

Usage:
  pithy-codex-sync [options]
  pnpm --filter @pithyjs/codex sync-pipeline [-- options]

Options:
  --root <path>       Project root directory (default: current directory)
  --dry-run           Report changes without writing files
  --skip-readme       Skip README marker sync step
  --skip-tests        Skip test file analysis (faster)
  --verbose, -v       Show detailed progress
  --help, -h          Show this help message

Examples:
  # Full sync from project root
  pithy-codex-sync --root ../..

  # Preview changes without writing
  pithy-codex-sync --root ../.. --dry-run --verbose

  # Extract only (no README sync)
  pithy-codex-sync --root ../.. --skip-readme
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

  const logger: CodexLogger = {
    log: msg => console.log(msg),
    warn: msg => console.warn(msg),
    error: msg => console.error(msg),
  };

  try {
    const result = await runSyncPipeline(
      {
        root: options.root,
        dryRun: options.dryRun,
        skipReadmeSync: options.skipReadmeSync,
        skipTests: options.skipTests,
        verbose: options.verbose,
      },
      logger
    );

    // Always show summary
    console.log('');
    console.log(
      `✨ Extracted ${result.extraction.stats.componentsFound} components with ${result.extraction.stats.apisExtracted} APIs`
    );

    if (!options.skipReadmeSync) {
      const changed = result.readmeSync.filter(r => r.changed);
      if (changed.length > 0 && options.dryRun) {
        console.log('');
        console.log('(dry-run mode — no files were written)');
      }
    }
  } catch (error) {
    console.error(
      '❌ Sync failed:',
      error instanceof Error ? error.message : error
    );
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
