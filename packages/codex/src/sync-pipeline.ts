/**
 * @codex
 * {
 *   "id": "pithy.codex.sync-pipeline",
 *   "title": "Sync Pipeline",
 *   "category": "feature"
 * }
 *
 * Unified sync pipeline that orchestrates extraction, README sync, and validation.
 * Used by the `codex sync` CLI command and CI integration.
 */

import { resolve, isAbsolute, relative, sep } from 'node:path';
import fs from 'node:fs/promises';
import { runExtractionPipeline } from './extraction/pipeline.js';
import { syncAllReadmes } from './extraction/readme-sync.js';
import type {
  ExtendedExtractionResult,
  ReadmeSyncResult,
  ReadmeSyncConfig,
  CodexLogger,
} from './extraction/types.js';

/**
 * Options for the unified sync pipeline
 */
export interface SyncPipelineOptions {
  /** Project root directory */
  root: string;
  /** Whether to perform a dry run (no file writes) */
  dryRun?: boolean;
  /** Whether to show verbose output */
  verbose?: boolean;
  /** Skip README sync step */
  skipReadmeSync?: boolean;
  /** Skip test analysis */
  skipTests?: boolean;
}

/**
 * Result of the unified sync pipeline
 */
export interface SyncPipelineResult {
  /** Extraction pipeline result */
  extraction: ExtendedExtractionResult;
  /** README sync results (empty if skipped) */
  readmeSync: ReadmeSyncResult[];
  /** Total time in milliseconds */
  totalTimeMs: number;
}

const silentLogger: CodexLogger = {
  log: () => {},
  warn: () => {},
  error: () => {},
};

/**
 * Validates and normalizes a path to prevent path traversal attacks
 * @param basePath - The base directory that paths must stay within
 * @param inputPath - The user-provided path to validate
 * @returns Normalized absolute path
 * @throws Error if path escapes the base directory
 * @codexApi {"parent":"pithy.codex.sync-pipeline","name":"validatePath","stability":"stable","signature":"(basePath: string, inputPath: string) => string"}
 */
export function validatePath(basePath: string, inputPath: string): string {
  const resolvedBase = resolve(basePath);
  const resolvedPath = isAbsolute(inputPath)
    ? resolve(inputPath)
    : resolve(basePath, inputPath);

  const relativePath = relative(resolvedBase, resolvedPath);

  if (
    relativePath === '..' ||
    relativePath.startsWith('..' + sep) ||
    isAbsolute(relativePath)
  ) {
    throw new Error(
      `Security error: Path "${inputPath}" escapes the project root directory`
    );
  }

  return resolvedPath;
}

/**
 * @codexApi {"parent":"pithy.codex.sync-pipeline","name":"runSyncPipeline","stability":"stable","signature":"(options: SyncPipelineOptions, logger?: CodexLogger) => Promise<SyncPipelineResult>"}
 *
 * Runs the unified sync pipeline: extraction → README sync.
 * This is the main entry point used by `pnpm codex sync` and CI.
 *
 * @param options - Pipeline configuration
 * @param logger - Optional logger for output (silent by default)
 * @returns Pipeline result with extraction data and sync results
 */
export async function runSyncPipeline(
  options: SyncPipelineOptions,
  logger: CodexLogger = silentLogger
): Promise<SyncPipelineResult> {
  const startTime = performance.now();

  const root = resolve(options.root);

  // Verify root directory exists
  const stat = await fs.stat(root).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new Error(
      `Root directory "${root}" does not exist or is not a directory`
    );
  }

  // Step 1: Extraction pipeline
  logger.log('📂 Running extraction pipeline...');

  const extraction = await runExtractionPipeline({
    root,
    analyzeTests: !options.skipTests,
    linkReadmes: true,
    extractRunnableExamples: true,
  });

  logger.log(
    `   Found ${extraction.stats.componentsFound} components with ${extraction.stats.apisExtracted} APIs`
  );

  // Step 2: README sync
  let readmeSync: ReadmeSyncResult[] = [];

  if (!options.skipReadmeSync) {
    logger.log('📝 Syncing README files...');

    const syncConfig: ReadmeSyncConfig = {
      root,
      dryRun: options.dryRun,
      verbose: options.verbose,
    };

    readmeSync = await syncAllReadmes(extraction, syncConfig);

    const changed = readmeSync.filter(r => r.changed);
    const totalMarkers = readmeSync.reduce(
      (sum, r) => sum + r.markersProcessed,
      0
    );
    const totalUpdated = readmeSync.reduce(
      (sum, r) => sum + r.markersUpdated,
      0
    );

    logger.log(`   Files scanned: ${readmeSync.length}`);
    logger.log(`   Files changed: ${changed.length}`);
    logger.log(`   Markers processed: ${totalMarkers}`);
    logger.log(`   Markers updated: ${totalUpdated}`);

    // Report warnings
    const allWarnings = readmeSync.flatMap(r => r.warnings);
    if (allWarnings.length > 0) {
      for (const w of allWarnings) {
        logger.warn(`   ⚠ ${w}`);
      }
    }
  } else {
    logger.log('⏭  Skipping README sync');
  }

  const totalTimeMs = performance.now() - startTime;

  logger.log(`\n✅ Sync complete in ${(totalTimeMs / 1000).toFixed(2)}s`);

  return {
    extraction,
    readmeSync,
    totalTimeMs,
  };
}
