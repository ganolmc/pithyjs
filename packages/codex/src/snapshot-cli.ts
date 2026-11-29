#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.snapshot-cli",
 *   "title": "Snapshot CLI",
 *   "category": "plugin"
 * }
 *
 * CLI for managing API version snapshots.
 *
 * Usage:
 *   pithy-codex-snapshot <command> [options]
 *
 * Commands:
 *   save   Create and save a snapshot for the current version
 *   list   List all stored snapshot versions
 *   diff   Diff two snapshot versions
 */

import { resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runExtractionPipeline,
  createApiSnapshot,
  diffSnapshots,
  detectBreakingChanges,
  generateChangelog,
  generateMigrationGuide,
} from './extraction/index.js';
import {
  saveSnapshot,
  loadSnapshot,
  listSnapshots,
} from './extraction/snapshot-store.js';

const DEFAULT_VERSIONS_DIR = 'codex.versions';

export interface CliOptions {
  command: 'save' | 'list' | 'diff' | 'help';
  root: string;
  versionsDir: string;
  version?: string;
  fromVersion?: string;
  toVersion?: string;
  verbose: boolean;
}

/**
 * Consume the next argument as a value for an option flag.
 * Throws if the value is missing or looks like another flag.
 *
 * @codexApi {"parent":"pithy.codex.snapshot-cli","name":"consumeValue","stability":"stable","signature":"(args: string[], index: number, flag: string) => string"}
 */
export function consumeValue(
  args: string[],
  index: number,
  flag: string
): string {
  const value = args[index];
  if (value === undefined || value.startsWith('-')) {
    throw new Error(`Missing value for ${flag}`);
  }
  return value;
}

/**
 * @codexApi {"parent":"pithy.codex.snapshot-cli","name":"parseArgs","stability":"stable","signature":"(args: string[]) => CliOptions"}
 */
export function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    command: 'help',
    root: process.cwd(),
    versionsDir: DEFAULT_VERSIONS_DIR,
    verbose: false,
  };

  const VALID_COMMANDS = new Set(['save', 'list', 'diff', 'help']);
  if (args.length > 0 && !args[0].startsWith('-')) {
    if (VALID_COMMANDS.has(args[0])) {
      options.command = args[0] as CliOptions['command'];
    }
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    switch (arg) {
      case '--root':
        options.root = consumeValue(args, ++i, '--root');
        break;
      case '--dir':
        options.versionsDir = consumeValue(args, ++i, '--dir');
        break;
      case '--version':
        options.version = consumeValue(args, ++i, '--version');
        break;
      case '--from':
        options.fromVersion = consumeValue(args, ++i, '--from');
        break;
      case '--to':
        options.toVersion = consumeValue(args, ++i, '--to');
        break;
      case '--verbose':
      case '-v':
        options.verbose = true;
        break;
      case '--help':
      case '-h':
        options.command = 'help';
        break;
    }
  }

  return options;
}

function printHelp(): void {
  console.log(`
Codex API Snapshot Manager

Usage:
  pithy-codex-snapshot <command> [options]

Commands:
  save    Save a snapshot for the current version
  list    List all stored snapshots
  diff    Compare two snapshot versions

Options:
  --root <path>       Project root directory (default: current working directory)
  --dir <path>        Versions directory (default: codex.versions)
  --version <ver>     Version to save (required for 'save')
  --from <ver>        From version for diff
  --to <ver>          To version for diff
  --verbose, -v       Show detailed progress
  --help, -h          Show this help message

Examples:
  # Save a snapshot
  pithy-codex-snapshot save --version 1.0.0

  # List all snapshots
  pithy-codex-snapshot list

  # Diff two versions
  pithy-codex-snapshot diff --from 1.0.0 --to 2.0.0
`);
}

/**
 * Validates and normalizes a path to prevent path traversal attacks
 *
 * @codexApi {"parent":"pithy.codex.snapshot-cli","name":"validatePath","stability":"stable","signature":"(basePath: string, inputPath: string) => string"}
 */
export function validatePath(basePath: string, inputPath: string): string {
  const resolvedBase = resolve(basePath);
  const resolvedPath = isAbsolute(inputPath)
    ? resolve(inputPath)
    : resolve(basePath, inputPath);

  const relativePath = relative(resolvedBase, resolvedPath);

  if (
    relativePath.startsWith('..' + sep) ||
    relativePath === '..' ||
    isAbsolute(relativePath)
  ) {
    throw new Error(
      `Security error: Path "${inputPath}" escapes the project root directory`
    );
  }

  return resolvedPath;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const options = parseArgs(args);

  if (options.command === 'help') {
    printHelp();
    return;
  }

  options.root = resolve(options.root);
  const versionsDir = validatePath(options.root, options.versionsDir);

  switch (options.command) {
    case 'save': {
      if (!options.version) {
        console.error("❌ Error: --version is required for 'save' command");
        process.exit(1);
      }

      if (options.verbose) {
        console.log(
          `📸 Creating API snapshot for version ${options.version}...`
        );
      }

      const result = await runExtractionPipeline({ root: options.root });
      const snapshot = createApiSnapshot(result, options.version);
      await saveSnapshot(snapshot, versionsDir);

      console.log(
        `✅ Snapshot saved: ${versionsDir}/${options.version}.json (${snapshot.entries.length} entries)`
      );
      break;
    }

    case 'list': {
      const versions = await listSnapshots(versionsDir);

      if (versions.length === 0) {
        console.log('No snapshots found.');
      } else {
        console.log(`📦 ${versions.length} snapshot(s):`);
        for (const v of versions) {
          const snap = await loadSnapshot(v, versionsDir);
          const entryCount = snap?.entries.length ?? '?';
          console.log(`  - ${v} (${entryCount} entries)`);
        }
      }
      break;
    }

    case 'diff': {
      if (!options.fromVersion || !options.toVersion) {
        console.error(
          "❌ Error: --from and --to are required for 'diff' command"
        );
        process.exit(1);
      }

      const fromSnap = await loadSnapshot(options.fromVersion, versionsDir);
      const toSnap = await loadSnapshot(options.toVersion, versionsDir);

      if (!fromSnap) {
        console.error(`❌ Snapshot not found: ${options.fromVersion}`);
        process.exit(1);
      }
      if (!toSnap) {
        console.error(`❌ Snapshot not found: ${options.toVersion}`);
        process.exit(1);
      }

      const diff = diffSnapshots(fromSnap, toSnap);
      const breaking = detectBreakingChanges(diff);

      if (
        diff.added.length === 0 &&
        diff.removed.length === 0 &&
        diff.changed.length === 0
      ) {
        console.log('No API changes detected.');
        return;
      }

      const changelog = generateChangelog(diff);
      console.log(changelog);

      if (breaking.length > 0) {
        console.log('');
        const guide = generateMigrationGuide(breaking);
        console.log(guide);
      }
      break;
    }

    default:
      console.error(`❌ Unknown command: ${options.command}`);
      printHelp();
      process.exit(1);
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
) {
  main().catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
}
