/**
 * @codex
 * {
 *   "id": "pithy.codex.schema",
 *   "title": "Entry Schema",
 *   "category": "feature"
 * }
 *
 * Zod validation schemas for codex entries.
 */
import { z } from 'zod';

/** Zod schema for a requirement ID (RID) with text and criticality flag. */
const Rid = z.object({
  id: z.string().min(1), // e.g. RID-FOR-001
  text: z.string().min(1), // human readable requirement
  critical: z.boolean().default(false), // CI may require coverage for critical ones
});

/** Zod schema for expected test coverage across testing levels. */
const TestsExpected = z.object({
  unit: z.array(z.string()).default([]), // list of RID ids
  integration: z.array(z.string()).default([]),
  e2e: z.array(z.string()).default([]),
  property: z.array(z.string()).default([]),
  contract: z.array(z.string()).default([]),
});

/** Zod schema for an API signature entry with name, stability, and optional signature.
 * @codexApi {"parent":"pithy.codex.schema","name":"ApiSig","stability":"stable","signature":"z.ZodObject<{ name: string; stability: string; signature?: string }>"} */
export const ApiSig = z.object({
  name: z.string(),
  // 'internal' marks exported-but-not-public APIs (e.g. helpers not in the
  // package barrel). Without it here, the indexer's schema validation silently
  // drops any atom whose API uses stability:"internal" from codex.index.json.
  stability: z
    .enum(['internal', 'experimental', 'stable', 'deprecated'])
    .default('stable'),
  signature: z.string().optional(),
});

/** Zod schema defining the full structure of a codex entry.
 * @codexApi {"parent":"pithy.codex.schema","name":"codexSchema","stability":"stable","signature":"z.ZodObject<CodexEntry>"} */
export const codexSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.string().min(1), // e.g. "feature", "directive", "runtime"
  tags: z.array(z.string()).default([]),

  updated: z.string().datetime(), // keep your field
  // additions for docs/testing
  public: z.boolean().default(true),
  status: z
    .enum(['draft', 'experimental', 'stable', 'deprecated'])
    .default('draft'),
  version: z.string().default('1.0'),
  owner: z.string().optional(), // e.g. "core@pithy"

  related: z.array(z.string()).default([]), // other entry ids
  dependsOn: z.array(z.string()).default([]), // stronger relation for impact analysis
  apis: z.array(ApiSig).default([]),

  // testing & traceability
  rids: z.array(Rid).default([]),
  acceptance: z.array(z.string()).default([]),
  tests_expected: TestsExpected.default({}),

  // optional free-form description (if you don't store content in md yet)
  summary: z.string().optional(),
  // future: point to .md body (front-matter) if you switch to md
  bodyPath: z.string().optional(),

  // change detection metadata
  meta: z
    .object({
      hash: z.string().optional(), // content hash for change detection
    })
    .optional(),
});

/** Inferred TypeScript type from the codex schema.
 * @codexApi {"parent":"pithy.codex.schema","name":"CodexEntry","stability":"stable","signature":"z.infer<typeof codexSchema>"} */
export type CodexEntry = z.infer<typeof codexSchema>;
