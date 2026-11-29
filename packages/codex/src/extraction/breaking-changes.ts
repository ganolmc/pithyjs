/**
 * @codex
 * {
 *   "id": "pithy.codex.breaking-changes",
 *   "title": "Breaking Change Detection",
 *   "category": "feature"
 * }
 *
 * Detects breaking changes between API snapshots by comparing
 * extracted API signatures, stability levels, and type definitions.
 * Generates migration guides and changelogs for version transitions.
 */

import type {
  ExtendedExtractionResult,
  ExtractedTypeDefinition,
  ApiSnapshot,
  SnapshotEntry,
  ApiChange,
  SnapshotDiff,
  ChangeClassification,
  TypeMember,
} from './types.js';
import { getTypeSignature } from './type-extractor.js';
import { basename } from 'node:path';

// ── Helpers ──────────────────────────────────────────────────────

/** Normalize a signature string for comparison (collapse whitespace, trim). */
function normalizeSignature(sig: string | undefined): string | undefined {
  if (sig === undefined) return undefined;
  return sig.replace(/\s+/g, ' ').trim();
}

/** Serialize members for deep comparison (order-independent). */
function membersKey(members: TypeMember[] | undefined): string {
  if (!members || members.length === 0) return '';
  return members
    .map(m => {
      const sig = normalizeSignature(m.signature) ?? m.type;
      const ro = m.readonly ? 'readonly ' : '';
      const opt = m.optional ? '?' : '';
      return `${m.name}|${ro}${opt}|${sig}`;
    })
    .sort()
    .join(';');
}

// ── createApiSnapshot ────────────────────────────────────────────

/**
 * Create an API snapshot from extraction results at a given version.
 * Captures all enriched API entries across all components.
 *
 * @codexApi {"parent":"pithy.codex.breaking-changes","name":"createApiSnapshot","stability":"stable","signature":"(result: ExtendedExtractionResult, version: string, timestamp?: string) => ApiSnapshot"}
 */
export function createApiSnapshot(
  result: ExtendedExtractionResult,
  version: string,
  timestamp?: string
): ApiSnapshot {
  const entries: SnapshotEntry[] = [];

  for (const component of result.components) {
    for (const api of component.apis) {
      entries.push({
        name: api.name,
        parent: component.id,
        qualifiedName: `${component.id}.${api.name}`,
        signature: api.signature,
        stability: api.stability,
      });
    }
  }

  return {
    version,
    timestamp: timestamp ?? new Date().toISOString(),
    entries,
  };
}

// ── snapshotFromTypeDefinitions ──────────────────────────────────

/**
 * Create an API snapshot from extracted type definitions.
 * Only includes exported types (public API surface).
 *
 * @codexApi {"parent":"pithy.codex.breaking-changes","name":"snapshotFromTypeDefinitions","stability":"stable","signature":"(types: ExtractedTypeDefinition[], version: string, timestamp?: string) => ApiSnapshot"}
 */
export function snapshotFromTypeDefinitions(
  types: ExtractedTypeDefinition[],
  version: string,
  timestamp?: string
): ApiSnapshot {
  const entries: SnapshotEntry[] = [];

  for (const type of types) {
    if (!type.exported) continue;

    const stability = type.jsdoc?.deprecated
      ? ('deprecated' as const)
      : ('stable' as const);

    const parent = basename(type.location.file);

    entries.push({
      name: type.name,
      parent,
      qualifiedName: `${parent}.${type.name}`,
      stability,
      signature: getTypeSignature(type),
      kind: type.kind,
      members: type.members,
    });
  }

  return {
    version,
    timestamp: timestamp ?? new Date().toISOString(),
    entries,
  };
}

// ── diffSnapshots ────────────────────────────────────────────────

/**
 * Compare two API snapshots and produce a structured diff.
 * Matches entries by qualifiedName (parent.name).
 *
 * @codexApi {"parent":"pithy.codex.breaking-changes","name":"diffSnapshots","stability":"stable","signature":"(before: ApiSnapshot, after: ApiSnapshot) => SnapshotDiff"}
 */
export function diffSnapshots(
  before: ApiSnapshot,
  after: ApiSnapshot
): SnapshotDiff {
  const beforeMap = new Map<string, SnapshotEntry>();
  for (const entry of before.entries) {
    beforeMap.set(entry.qualifiedName, entry);
  }

  const afterMap = new Map<string, SnapshotEntry>();
  for (const entry of after.entries) {
    afterMap.set(entry.qualifiedName, entry);
  }

  const added: ApiChange[] = [];
  const removed: ApiChange[] = [];
  const changed: ApiChange[] = [];
  let unchanged = 0;

  // Find removed and changed entries
  for (const [qn, beforeEntry] of beforeMap) {
    const afterEntry = afterMap.get(qn);
    if (!afterEntry) {
      removed.push({
        name: beforeEntry.name,
        parent: beforeEntry.parent,
        qualifiedName: qn,
        changeKind: 'removed',
        before: beforeEntry,
      });
      continue;
    }

    // Check for changes — priority: signature > members > stability
    // When multiple aspects change, the highest-priority changeKind is used.
    // The full before/after entries are always preserved so consumers can
    // detect secondary changes (e.g. stability shift alongside signature change).
    const beforeSig = normalizeSignature(beforeEntry.signature);
    const afterSig = normalizeSignature(afterEntry.signature);

    if (beforeSig !== afterSig) {
      changed.push({
        name: beforeEntry.name,
        parent: beforeEntry.parent,
        qualifiedName: qn,
        changeKind: 'signature-changed',
        before: beforeEntry,
        after: afterEntry,
      });
    } else if (
      membersKey(beforeEntry.members) !== membersKey(afterEntry.members)
    ) {
      changed.push({
        name: beforeEntry.name,
        parent: beforeEntry.parent,
        qualifiedName: qn,
        changeKind: 'members-changed',
        before: beforeEntry,
        after: afterEntry,
      });
    } else if (beforeEntry.stability !== afterEntry.stability) {
      changed.push({
        name: beforeEntry.name,
        parent: beforeEntry.parent,
        qualifiedName: qn,
        changeKind: 'stability-changed',
        before: beforeEntry,
        after: afterEntry,
      });
    } else {
      unchanged++;
    }
  }

  // Find added entries
  for (const [qn, afterEntry] of afterMap) {
    if (!beforeMap.has(qn)) {
      added.push({
        name: afterEntry.name,
        parent: afterEntry.parent,
        qualifiedName: qn,
        changeKind: 'added',
        after: afterEntry,
      });
    }
  }

  return {
    fromVersion: before.version,
    toVersion: after.version,
    added,
    removed,
    changed,
    unchanged,
  };
}

// ── classifyChange ───────────────────────────────────────────────

/**
 * Classify a single API change as major, minor, or patch
 * according to semver conventions.
 *
 * - **major**: removal or signature/member change of a stable API
 * - **minor**: addition, removal of experimental/deprecated, or changes to experimental APIs
 * - **patch**: stability level changes
 *
 * @codexApi {"parent":"pithy.codex.breaking-changes","name":"classifyChange","stability":"stable","signature":"(change: ApiChange) => ChangeClassification"}
 */
export function classifyChange(change: ApiChange): ChangeClassification {
  switch (change.changeKind) {
    case 'added':
      return 'minor';

    case 'removed': {
      const stability = change.before?.stability;
      // Removing internal (non-public), experimental, or deprecated APIs is
      // non-breaking — only stable public APIs count as breaking removals.
      if (
        stability === 'internal' ||
        stability === 'experimental' ||
        stability === 'deprecated'
      ) {
        return 'minor';
      }
      return 'major';
    }

    case 'signature-changed':
    case 'members-changed': {
      // Changing internal (non-public), experimental, or deprecated APIs is
      // non-breaking — only stable public APIs count as breaking changes.
      const stability = change.before?.stability;
      if (
        stability === 'internal' ||
        stability === 'experimental' ||
        stability === 'deprecated'
      ) {
        return 'minor';
      }
      return 'major';
    }

    case 'stability-changed':
      return 'patch';

    default: {
      const _exhaustive: never = change.changeKind;
      throw new Error(`Unknown change kind: ${_exhaustive}`);
    }
  }
}

// ── detectBreakingChanges ────────────────────────────────────────

/**
 * Filter a snapshot diff down to only breaking changes
 * (those classified as "major").
 *
 * @codexApi {"parent":"pithy.codex.breaking-changes","name":"detectBreakingChanges","stability":"stable","signature":"(diff: SnapshotDiff) => ApiChange[]"}
 */
export function detectBreakingChanges(diff: SnapshotDiff): ApiChange[] {
  const allChanges = [...diff.removed, ...diff.changed];
  return allChanges.filter(c => classifyChange(c) === 'major');
}

// ── generateMigrationGuide ───────────────────────────────────────

/**
 * Generate a human-readable migration guide for a set of breaking changes.
 * Groups changes by parent component and provides before/after comparisons.
 *
 * @codexApi {"parent":"pithy.codex.breaking-changes","name":"generateMigrationGuide","stability":"stable","signature":"(changes: ApiChange[]) => string"}
 */
export function generateMigrationGuide(changes: ApiChange[]): string {
  if (changes.length === 0) return '';

  const lines: string[] = ['# Migration Guide', ''];

  // Group changes by parent
  const grouped = new Map<string, ApiChange[]>();
  for (const change of changes) {
    const group = grouped.get(change.parent) ?? [];
    group.push(change);
    grouped.set(change.parent, group);
  }

  for (const [parent, groupChanges] of grouped) {
    lines.push(`## ${parent}`, '');

    for (const change of groupChanges) {
      switch (change.changeKind) {
        case 'removed':
          lines.push(
            `### \`${change.name}\` — removed`,
            '',
            `The \`${change.name}\` API has been removed.`
          );
          if (change.before?.signature) {
            lines.push(
              '',
              '**Previous signature:**',
              '```typescript',
              change.before.signature,
              '```'
            );
          }
          lines.push('');
          break;

        case 'signature-changed':
          lines.push(
            `### \`${change.name}\` — signature changed`,
            '',
            `The signature of \`${change.name}\` has changed.`,
            '',
            '**Before:**',
            '```typescript',
            change.before?.signature ?? '(unknown)',
            '```',
            '',
            '**After:**',
            '```typescript',
            change.after?.signature ?? '(unknown)',
            '```',
            ''
          );
          break;

        case 'members-changed':
          lines.push(
            `### \`${change.name}\` — members changed`,
            '',
            `The members of the \`${change.name}\` type have changed.`,
            ''
          );
          break;

        case 'stability-changed':
          lines.push(
            `### \`${change.name}\` — stability changed`,
            '',
            `Stability changed from \`${change.before?.stability}\` to \`${change.after?.stability}\`.`,
            ''
          );
          break;

        // "added" is not typically in a migration guide, skip
        default:
          break;
      }
    }
  }

  return lines.join('\n');
}

// ── generateChangelog ────────────────────────────────────────────

/**
 * Generate a changelog in Markdown from a snapshot diff.
 * Sections: Breaking Changes, Added, Changed. Omits empty sections.
 *
 * @codexApi {"parent":"pithy.codex.breaking-changes","name":"generateChangelog","stability":"stable","signature":"(diff: SnapshotDiff) => string"}
 */
export function generateChangelog(diff: SnapshotDiff): string {
  const breaking = detectBreakingChanges(diff);
  const hasBreaking = breaking.length > 0;
  const hasAdded = diff.added.length > 0;
  const hasChanged = diff.changed.length > 0;
  const hasRemoved = diff.removed.length > 0;

  if (!hasBreaking && !hasAdded && !hasChanged && !hasRemoved) {
    return '';
  }

  const lines: string[] = [`## ${diff.fromVersion} → ${diff.toVersion}`, ''];

  if (hasBreaking) {
    lines.push('### ⚠️ Breaking Changes', '');
    for (const change of breaking) {
      if (change.changeKind === 'removed') {
        lines.push(`- **Removed** \`${change.qualifiedName}\``);
      } else if (change.changeKind === 'signature-changed') {
        lines.push(`- **Changed** \`${change.qualifiedName}\` signature`);
      } else if (change.changeKind === 'members-changed') {
        lines.push(`- **Changed** \`${change.qualifiedName}\` members`);
      }
    }
    lines.push('');
  }

  if (hasAdded) {
    lines.push('### Added', '');
    for (const change of diff.added) {
      lines.push(`- \`${change.qualifiedName}\``);
    }
    lines.push('');
  }

  // Non-breaking changes (stability, non-breaking signature changes)
  const nonBreakingChanges = diff.changed.filter(
    c => classifyChange(c) !== 'major'
  );
  const nonBreakingRemovals = diff.removed.filter(
    c => classifyChange(c) !== 'major'
  );

  if (nonBreakingChanges.length > 0 || nonBreakingRemovals.length > 0) {
    lines.push('### Changed', '');
    for (const change of nonBreakingChanges) {
      if (change.changeKind === 'stability-changed') {
        lines.push(
          `- \`${change.qualifiedName}\` stability: ${change.before?.stability} → ${change.after?.stability}`
        );
      } else if (change.changeKind === 'signature-changed') {
        lines.push(
          `- \`${change.qualifiedName}\` signature changed (non-breaking)`
        );
      } else if (change.changeKind === 'members-changed') {
        lines.push(
          `- \`${change.qualifiedName}\` members changed (non-breaking)`
        );
      }
    }
    for (const change of nonBreakingRemovals) {
      lines.push(
        `- **Removed** \`${change.qualifiedName}\` (was ${change.before?.stability})`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}
