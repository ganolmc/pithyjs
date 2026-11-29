/** @codex
{
  "id": "pithy.vite-plugin-design-system.collector",
  "title": "Utility Collector",
  "category": "plugin",
  "description": "Tracks utility class usage across source files and manages safelist expansion and cache invalidation.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "collector.test.ts" },
    "integration": { "required": true, "covered": true, "file": "integration.test.ts" },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { CollectorState, UtilityDiff } from './types';
import { extractUtilities, getAllUniqueUtilities } from './extractor';

/**
 * Create a hash from a set of utilities for cache invalidation
 */
function createHash(utilities: Set<string>): string {
  const sorted = [...utilities].sort();
  // Simple hash - in production could use crypto
  let hash = 0;
  const str = sorted.join(',');
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return hash.toString(16);
}

/**
 * Expand safelist patterns to match utilities
 */
function expandSafelist(
  safelist: Array<string | RegExp>,
  allPossibleUtilities?: Set<string>
): Set<string> {
  const result = new Set<string>();

  for (const item of safelist) {
    if (typeof item === 'string') {
      // Direct string - add as-is
      result.add(item);
    } else if (item instanceof RegExp && allPossibleUtilities) {
      // RegExp - match against known utilities
      for (const utility of allPossibleUtilities) {
        if (item.test(utility)) {
          result.add(utility);
        }
      }
    }
  }

  return result;
}

/**
 * Compute the difference between two sets of utilities
 */
function computeDiff(
  oldUtilities: Set<string>,
  newUtilities: Set<string>
): UtilityDiff {
  const added = new Set<string>();
  const removed = new Set<string>();

  // Find added utilities
  for (const utility of newUtilities) {
    if (!oldUtilities.has(utility)) {
      added.add(utility);
    }
  }

  // Find removed utilities
  for (const utility of oldUtilities) {
    if (!newUtilities.has(utility)) {
      removed.add(utility);
    }
  }

  return {
    added,
    removed,
    hasChanges: added.size > 0 || removed.size > 0,
  };
}

/**
 * Options for creating a collector
 */
export interface CollectorOptions {
  /** Classes to always include */
  safelist?: Array<string | RegExp>;
  /** All possible utilities for RegExp matching in safelist */
  allPossibleUtilities?: Set<string>;
}

/**
 * Collector interface for managing utility classes across files
 */
export interface Collector {
  /** Update utilities for a specific file */
  updateFile(filePath: string, content: string): UtilityDiff;
  /** Remove a file from tracking */
  removeFile(filePath: string): UtilityDiff;
  /** Get all collected utilities (including safelist) */
  getAllUtilities(): Set<string>;
  /** Get utilities for a specific file */
  getFileUtilities(filePath: string): Set<string> | undefined;
  /** Get current state */
  getState(): CollectorState;
  /** Get current hash for cache invalidation */
  getHash(): string;
  /** Check if utilities have changed since last hash */
  hasChanged(previousHash: string): boolean;
  /** Clear all collected utilities */
  clear(): void;
}

/**
 * Create a utility collector for tracking utility classes across files
 *
 * @param options - Collector options
 * @returns Collector instance
 *
 * @example
 * const collector = createCollector({
 *   safelist: ['u-bg-success', /^u-text-(primary|secondary)$/]
 * });
 *
 * collector.updateFile('src/App.ts', fileContent);
 * const allUtilities = collector.getAllUtilities();
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.collector","name":"createCollector","stability":"stable","signature":"(options?: CollectorOptions) => Collector"} */
export function createCollector(options: CollectorOptions = {}): Collector {
  const { safelist = [], allPossibleUtilities } = options;

  // State
  const fileUtilities = new Map<string, Set<string>>();
  let cachedAllUtilities: Set<string> | null = null;
  let cachedHash: string | null = null;

  // Expand safelist once
  const safelistedUtilities = expandSafelist(safelist, allPossibleUtilities);

  /**
   * Invalidate caches when utilities change
   */
  function invalidateCache(): void {
    cachedAllUtilities = null;
    cachedHash = null;
  }

  /**
   * Recompute all utilities from file map + safelist
   */
  function recomputeAllUtilities(): Set<string> {
    const all = getAllUniqueUtilities(fileUtilities);

    // Add safelisted utilities
    for (const utility of safelistedUtilities) {
      all.add(utility);
    }

    return all;
  }

  return {
    updateFile(filePath: string, content: string): UtilityDiff {
      const oldUtilities = fileUtilities.get(filePath) || new Set<string>();
      const newUtilities = extractUtilities(content);

      // Check if there are any changes
      const diff = computeDiff(oldUtilities, newUtilities);

      if (diff.hasChanges) {
        fileUtilities.set(filePath, newUtilities);
        invalidateCache();
      }

      return diff;
    },

    removeFile(filePath: string): UtilityDiff {
      const oldUtilities = fileUtilities.get(filePath) || new Set<string>();

      if (fileUtilities.has(filePath)) {
        fileUtilities.delete(filePath);
        invalidateCache();
      }

      return {
        added: new Set<string>(),
        removed: oldUtilities,
        hasChanges: oldUtilities.size > 0,
      };
    },

    getAllUtilities(): Set<string> {
      if (!cachedAllUtilities) {
        cachedAllUtilities = recomputeAllUtilities();
      }
      return cachedAllUtilities;
    },

    getFileUtilities(filePath: string): Set<string> | undefined {
      return fileUtilities.get(filePath);
    },

    getState(): CollectorState {
      const all = this.getAllUtilities();
      return {
        fileUtilities: new Map(fileUtilities),
        allUtilities: new Set(all),
        safelistedUtilities: new Set(safelistedUtilities),
        hash: this.getHash(),
      };
    },

    getHash(): string {
      if (!cachedHash) {
        cachedHash = createHash(this.getAllUtilities());
      }
      return cachedHash;
    },

    hasChanged(previousHash: string): boolean {
      return this.getHash() !== previousHash;
    },

    clear(): void {
      fileUtilities.clear();
      invalidateCache();
    },
  };
}
