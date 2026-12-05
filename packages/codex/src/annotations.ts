/**
 * @codex
 * {
 *   "id": "pithy.codex.annotations",
 *   "title": "Codex Annotations",
 *   "category": "feature"
 * }
 *
 * Parses @codex and @codexApi annotations from source files to discover
 * components and APIs. Provides content normalization and fingerprinting
 * for change detection.
 */

import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import type { RiskLevel, TestingRequirements } from './extraction/types.js';

/**
 * Component/Feature annotation format
 */
export interface CodexAnnotation {
  id: string;
  title: string;
  category:
    | 'feature'
    | 'directive'
    | 'runtime'
    | 'compiler'
    | 'plugin'
    | 'types';
  /** Risk level — affects testing requirements via pyramid modifiers */
  risk?: RiskLevel;
  /** Explicit testing requirements (overrides category defaults) */
  testing?: TestingRequirements;
  /** Gaps no test can catch; checked by `codex check`, not here. */
  limitations?: CodexLimitation[];
}

/**
 * A known limitation, as a `@codex:limitation` marker or a `@codex` entry
 * field writes it. `title` and `workaround` are what users read.
 *
 * @codexApi {"parent":"pithy.codex.annotations","name":"CodexLimitation","stability":"experimental","signature":"interface CodexLimitation { id: string; severity: 'high' | 'medium' | 'low'; title: string; workaround?: string; issue?: number }"}
 */
export interface CodexLimitation {
  id: string;
  severity: 'high' | 'medium' | 'low';
  title: string;
  workaround?: string;
  /** A mirror issue number. */
  issue?: number;
}

/**
 * Public API annotation format
 */
export interface CodexApiAnnotation {
  parent: string;
  name: string;
  stability?: 'internal' | 'experimental' | 'stable' | 'deprecated';
  signature?: string;
}

/**
 * Discovered component with annotations and metadata
 */
export interface DiscoveredComponent {
  id: string;
  title: string;
  category: string;
  risk?: RiskLevel;
  testing?: TestingRequirements;
  apis: CodexApiAnnotation[];
  files: string[];
  sourceDigest: string;
}

/**
 * Regex patterns for extracting annotations from source files.
 *
 * CODEX_JSON_BODY supports up to 3 levels of nesting (enough for
 * `{ "testing": { "unit": { "required": true } } }`).
 *
 * Each BRACE_CONTENT level matches: non-brace/non-quote chars, quoted
 * strings, or a deeper nested `{ ... }` group.
 */
const BRACE_CONTENT_L2 = String.raw`[^{}"]|"(?:[^"\\]|\\.)*"`;
const BRACE_CONTENT_L1 = String.raw`${BRACE_CONTENT_L2}|\{(?:${BRACE_CONTENT_L2})*\}`;
const BRACE_CONTENT_L0 = String.raw`${BRACE_CONTENT_L2}|\{(?:${BRACE_CONTENT_L1})*\}`;
const CODEX_JSON_BODY = `(\\{(?:${BRACE_CONTENT_L0})*\\})`;

const CODEX_ANNOTATION_REGEX = new RegExp(
  String.raw`/\*\*[\s*]*@codex[\s*]*` +
    CODEX_JSON_BODY +
    String.raw`[\s\S]*?\*/`,
  'g'
);
// Matches @codexApi on a starred JSDoc line (e.g. ` * @codexApi {...}`).
// Used as a second pass inside JSDoc blocks found by JSDOC_BLOCK_REGEX
// to prevent false positives from regular /* ... */ block comments.
const CODEX_API_ANNOTATION_REGEX = new RegExp(
  String.raw`\*\s*@codexApi\s*` + CODEX_JSON_BODY,
  'g'
);
const JSDOC_BLOCK_REGEX = /\/\*\*[\s\S]*?\*\//g;

/**
 * Parses @codex annotations from source code
 * @param content - Source file content
 * @returns Array of parsed CodexAnnotation objects
 *
 * @codexApi {"parent":"pithy.codex.annotations","name":"parseCodexAnnotations","stability":"stable","signature":"(content: string) => CodexAnnotation[]"}
 */
export function parseCodexAnnotations(content: string): CodexAnnotation[] {
  const annotations: CodexAnnotation[] = [];
  let match;

  while ((match = CODEX_ANNOTATION_REGEX.exec(content)) !== null) {
    try {
      // Strip JSDoc line-prefix stars from multi-line JSON bodies
      const jsonStr = match[1].replace(/^\s*\*\s?/gm, '');
      const parsed = JSON.parse(jsonStr) as CodexAnnotation;

      // Validate required fields and optional field shapes
      if (validateAnnotation(parsed, 'codex')) {
        annotations.push(parsed);

        if (process.env.NODE_ENV === 'development') {
          console.log(`[Codex] Found @codex annotation: ${parsed.id}`);
        }
      }
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.warn(
          `[Codex] Failed to parse @codex annotation:`,
          match[1],
          error
        );
      }
    }
  }

  return annotations;
}

/**
 * Parses @codexApi annotations from source code
 * @param content - Source file content
 * @returns Array of parsed CodexApiAnnotation objects
 *
 * @codexApi {"parent":"pithy.codex.annotations","name":"parseCodexApiAnnotations","stability":"stable","signature":"(content: string) => CodexApiAnnotation[]"}
 */
export function parseCodexApiAnnotations(
  content: string
): CodexApiAnnotation[] {
  const annotations: CodexApiAnnotation[] = [];

  // Two-pass: first find JSDoc blocks (/** ... */), then extract
  // @codexApi within each. This prevents false positives from
  // regular /* ... */ block comments that happen to contain @codexApi.
  JSDOC_BLOCK_REGEX.lastIndex = 0;
  let blockMatch;

  while ((blockMatch = JSDOC_BLOCK_REGEX.exec(content)) !== null) {
    const block = blockMatch[0];
    CODEX_API_ANNOTATION_REGEX.lastIndex = 0;
    let match;

    while ((match = CODEX_API_ANNOTATION_REGEX.exec(block)) !== null) {
      try {
        const jsonStr = match[1];
        const parsed = JSON.parse(jsonStr) as CodexApiAnnotation;

        // Validate required fields
        if (parsed.parent && parsed.name) {
          annotations.push({
            ...parsed,
            stability: parsed.stability || 'stable',
          });

          if (process.env.NODE_ENV === 'development') {
            console.log(
              `[Codex] Found @codexApi annotation: ${parsed.parent}.${parsed.name}`
            );
          }
        } else {
          if (process.env.NODE_ENV === 'development') {
            console.warn(
              `[Codex] Invalid @codexApi annotation missing required fields:`,
              parsed
            );
          }
        }
      } catch (error) {
        if (process.env.NODE_ENV === 'development') {
          console.warn(
            `[Codex] Failed to parse @codexApi annotation:`,
            match[1],
            error
          );
        }
      }
    }
  }

  return annotations;
}

/**
 * Normalizes source content for stable hashing by:
 * - Removing comments (except annotations)
 * - Normalizing whitespace
 * - Preserving meaningful structure
 * @param content - Source file content
 * @returns Normalized content string
 */
export function normalizeSourceContent(content: string): string {
  return (
    content
      // Normalize line endings first for cross-platform consistency
      .replace(/\r\n/g, '\n')
      // Preserve JSDoc blocks (/** ... */) containing @codex or @codexApi annotations,
      // remove all other block comments. Only JSDoc blocks are preserved because
      // parseCodexApiAnnotations only extracts from /** ... */ blocks.
      .replace(/\/\*[\s\S]*?\*\//g, match =>
        /^\/\*\*/.test(match) && /@codex(?:Api)?/.test(match)
          ? `ANNOTATION:${createHash('md5').update(match).digest('hex')}`
          : ''
      )
      .replace(/\/\/.*$/gm, '')
      // Normalize whitespace
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * Creates a stable content hash for a source file
 * @param content - Source file content
 * @returns SHA-256 hash of normalized content
 *
 * @codexApi {"parent":"pithy.codex.annotations","name":"createSourceDigest","stability":"stable","signature":"(content: string) => string"}
 */
export function createSourceDigest(content: string): string {
  const normalized = normalizeSourceContent(content);
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/**
 * Creates a canonical fingerprint for a discovered component
 * @param component - DiscoveredComponent to fingerprint
 * @returns SHA-256 hash of canonical representation
 *
 * @codexApi {"parent":"pithy.codex.annotations","name":"createCanonicalFingerprint","stability":"stable","signature":"(component: DiscoveredComponent) => string"}
 */
export function createCanonicalFingerprint(
  component: DiscoveredComponent
): string {
  const canonical = JSON.stringify({
    id: component.id,
    title: component.title,
    category: component.category,
    apis: component.apis.sort((a, b) => a.name.localeCompare(b.name)), // deterministic order
    sourceDigest: component.sourceDigest,
  });

  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Discovers components from a single source file using annotations
 * @param filePath - Path to the source file
 * @param content - File content (optional, will read if not provided)
 * @returns Array of discovered components
 *
 * @codexApi {"parent":"pithy.codex.annotations","name":"discoverComponentsFromFile","stability":"stable","signature":"(filePath: string, content?: string) => Promise<DiscoveredComponent[]>"}
 */
export async function discoverComponentsFromFile(
  filePath: string,
  content?: string
): Promise<DiscoveredComponent[]> {
  const fileContent =
    content || (await fs.readFile(filePath, 'utf8').catch(() => ''));
  if (!fileContent) return [];

  const codexAnnotations = parseCodexAnnotations(fileContent);
  const apiAnnotations = parseCodexApiAnnotations(fileContent);
  const sourceDigest = createSourceDigest(fileContent);

  const components: DiscoveredComponent[] = [];

  for (const annotation of codexAnnotations) {
    // Find APIs that belong to this component
    const componentApis = apiAnnotations.filter(
      api => api.parent === annotation.id
    );

    components.push({
      id: annotation.id,
      title: annotation.title,
      category: annotation.category,
      risk: annotation.risk,
      testing: annotation.testing,
      apis: componentApis,
      files: [filePath],
      sourceDigest,
    });

    if (process.env.NODE_ENV === 'development') {
      console.log(
        `[Codex] Discovered component: ${annotation.id} with ${componentApis.length} APIs`
      );
    }
  }

  return components;
}

/**
 * Validates annotation format and logs issues in DEV mode
 * @param annotation - Annotation to validate
 * @param type - Type of annotation for logging
 * @returns True if valid
 *
 * @codexApi {"parent":"pithy.codex.annotations","name":"validateAnnotation","stability":"stable","signature":"(annotation: unknown, type: 'codex' | 'codexApi') => boolean"}
 */
export function validateAnnotation(
  annotation: unknown,
  type: 'codex' | 'codexApi'
): boolean {
  if (typeof annotation !== 'object' || annotation === null) {
    return false;
  }
  const obj = annotation as Record<string, unknown>;

  if (type === 'codex') {
    const required = ['id', 'title', 'category'];
    const missing = required.filter(field => !obj[field]);

    if (missing.length > 0) {
      if (process.env.NODE_ENV === 'development') {
        console.warn(
          `[Codex] Invalid @codex annotation missing: ${missing.join(', ')}`,
          obj
        );
      }
      return false;
    }

    const validCategories = [
      'feature',
      'directive',
      'runtime',
      'compiler',
      'plugin',
      'types',
    ];
    if (!validCategories.includes(obj.category as string)) {
      if (process.env.NODE_ENV === 'development') {
        console.warn(
          `[Codex] Invalid @codex category: ${obj.category}. Must be one of: ${validCategories.join(', ')}`
        );
      }
      return false;
    }

    // Validate optional risk field
    if (obj.risk !== undefined) {
      const validRiskLevels = ['critical', 'high', 'medium', 'low'];
      if (!validRiskLevels.includes(obj.risk as string)) {
        if (process.env.NODE_ENV === 'development') {
          console.warn(
            `[Codex] Invalid @codex risk level: ${obj.risk}. Must be one of: ${validRiskLevels.join(', ')}`
          );
        }
        return false;
      }
    }

    // Validate optional testing field structure
    if (obj.testing !== undefined) {
      if (typeof obj.testing !== 'object' || obj.testing === null) {
        if (process.env.NODE_ENV === 'development') {
          console.warn(
            `[Codex] Invalid @codex testing field: must be an object`
          );
        }
        return false;
      }
      const testing = obj.testing as Record<string, unknown>;
      const validTestLevels = ['unit', 'integration', 'e2e'];
      for (const key of Object.keys(testing)) {
        if (!validTestLevels.includes(key)) {
          if (process.env.NODE_ENV === 'development') {
            console.warn(
              `[Codex] Invalid @codex testing level: ${key}. Must be one of: ${validTestLevels.join(', ')}`
            );
          }
          return false;
        }
        const rawLevel = testing[key];
        if (typeof rawLevel !== 'object' || rawLevel === null) {
          if (process.env.NODE_ENV === 'development') {
            console.warn(
              `[Codex] Invalid @codex testing.${key}: must be an object`
            );
          }
          return false;
        }
        const level = rawLevel as Record<string, unknown>;
        if ('required' in level && typeof level.required !== 'boolean') {
          if (process.env.NODE_ENV === 'development') {
            console.warn(
              `[Codex] Invalid @codex testing.${key}.required: must be a boolean`
            );
          }
          return false;
        }
        if (
          'coverage' in level &&
          (typeof level.coverage !== 'number' ||
            (level.coverage as number) < 0 ||
            (level.coverage as number) > 100)
        ) {
          if (process.env.NODE_ENV === 'development') {
            console.warn(
              `[Codex] Invalid @codex testing.${key}.coverage: must be a number between 0 and 100`
            );
          }
          return false;
        }
        if ('covered' in level && typeof level.covered !== 'boolean') {
          if (process.env.NODE_ENV === 'development') {
            console.warn(
              `[Codex] Invalid @codex testing.${key}.covered: must be a boolean`
            );
          }
          return false;
        }
      }
    }
  }

  if (type === 'codexApi') {
    const required = ['parent', 'name'];
    const missing = required.filter(field => !obj[field]);

    if (missing.length > 0) {
      if (process.env.NODE_ENV === 'development') {
        console.warn(
          `[Codex] Invalid @codexApi annotation missing: ${missing.join(', ')}`,
          obj
        );
      }
      return false;
    }
  }

  return true;
}
