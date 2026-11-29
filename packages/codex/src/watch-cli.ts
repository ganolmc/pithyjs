#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.watch-cli",
 *   "title": "Watch CLI",
 *   "category": "plugin"
 * }
 *
 * Watch mode for codex sync. Monitors source files for changes and
 * re-runs the sync pipeline automatically.
 *
 * Usage:
 *   pnpm codex watch [options]
 *
 * Options:
 *   --root <path>       Project root directory (default: cwd)
 *   --debounce <ms>     Debounce interval in milliseconds (default: 300)
 *   --verbose           Show detailed progress
 */

import { resolve, relative } from 'node:path';
import fs from 'node:fs/promises';
import { watch } from 'node:fs';
import { runSyncPipeline } from './sync-pipeline.js';
import type { CodexLogger } from './extraction/types.js';

interface CliOptions {
  root: string;
  debounceMs: number;
  verbose: boolean;
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    root: process.cwd(),
    debounceMs: 300,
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
      case '--debounce': {
        const next = args[i + 1];
        if (!next || isNaN(Number(next))) {
          console.error(
            'Error: --debounce option requires a number in milliseconds.'
          );
          process.exit(1);
        }
        options.debounceMs = Number(next);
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
Codex Watch

Watches for source file changes and re-runs the sync pipeline automatically.
Monitors TypeScript (.ts), JavaScript (.js), and README files in the packages/ directory.

Usage:
  pithy-codex-watch [options]
  pnpm --filter @pithyjs/codex watch [-- options]

Options:
  --root <path>       Project root directory (default: current directory)
  --debounce <ms>     Debounce interval in milliseconds (default: 300)
  --verbose, -v       Show detailed progress
  --help, -h          Show this help message

Examples:
  # Watch from project root
  pithy-codex-watch --root ../..

  # Watch with longer debounce
  pithy-codex-watch --root ../.. --debounce 1000 --verbose
`);
}

/** Directories to watch within the root */
const WATCH_DIRS = ['packages'];

/** File patterns to trigger re-sync */
function shouldTriggerSync(filename: string): boolean {
  if (!filename) return false;
  return (
    filename.endsWith('.ts') ||
    filename.endsWith('.js') ||
    /README(?:\.md)?$/i.test(filename)
  );
}

/**
 * Creates a debounced function that delays invoking func until after
 * wait milliseconds have elapsed since the last time it was invoked.
 */
function debounce<T extends (...args: unknown[]) => unknown>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  return (...args: Parameters<T>) => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    timeoutId = setTimeout(() => {
      timeoutId = null;
      func(...args);
    }, wait);
  };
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

  let running = false;

  const runSync = async () => {
    if (running) return;
    running = true;

    console.log('\n🔄 Change detected — re-syncing...\n');
    try {
      await runSyncPipeline(
        {
          root: options.root,
          verbose: options.verbose,
        },
        logger
      );
    } catch (error) {
      console.error(
        '❌ Sync failed:',
        error instanceof Error ? error.message : error
      );
    }
    running = false;
  };

  const debouncedSync = debounce(runSync, options.debounceMs);

  // Initial sync
  console.log('👁  Codex Watch Mode');
  console.log(`   Root: ${options.root}`);
  console.log(`   Debounce: ${options.debounceMs}ms`);
  console.log('');
  console.log('Running initial sync...');

  await runSync();

  // Set up file watchers
  const activeWatchers: ReturnType<typeof watch>[] = [];
  const watchDirs: string[] = [];

  for (const dir of WATCH_DIRS) {
    const fullDir = resolve(options.root, dir);
    try {
      await fs.stat(fullDir);
      watchDirs.push(fullDir);
    } catch {
      // Directory doesn't exist, skip
    }
  }

  if (watchDirs.length === 0) {
    console.error('❌ No watch directories found');
    process.exit(1);
  }

  for (const dir of watchDirs) {
    // Note: { recursive: true } is supported on Windows and macOS.
    // On Linux, consider using chokidar for recursive watching.
    const watcher = watch(dir, { recursive: true }, (_event, filename) => {
      if (filename && shouldTriggerSync(filename)) {
        if (options.verbose) {
          console.log(
            `   📄 ${relative(options.root, resolve(dir, filename))}`
          );
        }
        debouncedSync();
      }
    });

    watcher.on('error', err => {
      console.error(`Watch error on ${dir}:`, err.message);
    });

    activeWatchers.push(watcher);
    console.log(`   Watching: ${relative(options.root, dir)}/`);
  }

  // Cleanup on exit
  process.on('SIGINT', () => {
    for (const w of activeWatchers) {
      w.close();
    }
    console.log('\n👋 Watch stopped');
    process.exit(0);
  });

  console.log('');
  console.log('Waiting for changes... (Ctrl+C to stop)');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
