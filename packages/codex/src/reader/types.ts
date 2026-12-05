/** @codex { "id": "pithy.codex.reader", "title": "Codex Reader", "category": "feature", "risk": "medium" } */
import type { CallSpan } from '../extraction/test-limitation-extractor.js';

/** The fields read from `codex.index.json`; the rest are ignored. */
/** @codexApi {"parent":"pithy.codex.reader","name":"RawIndex","stability":"experimental","signature":"interface RawIndex"} */
export interface RawIndex {
  updatedAt?: string;
  entries: RawEntry[];
}

/** @codexApi {"parent":"pithy.codex.reader","name":"RawEntry","stability":"experimental","signature":"interface RawEntry"} */
export interface RawEntry {
  id: string;
  title?: string;
  category?: string;
  tags?: string[];
  updated?: string;
  path?: string;
  related?: string[];
  dependsOn?: string[];
  apis?: Array<{ name: string; stability?: string; signature?: string }>;
}

/** Where an annotation sits, and the package that holds it. */
/** @codexApi {"parent":"pithy.codex.reader","name":"SourcePlace","stability":"experimental","signature":"interface SourcePlace { pkg: string; file: string; line: number }"} */
export interface SourcePlace {
  pkg: string;
  file: string;
  line: number;
}

/** @codexApi {"parent":"pithy.codex.reader","name":"SourceParam","stability":"experimental","signature":"interface SourceParam { name: string; type: string | null; description: string }"} */
export interface SourceParam {
  name: string;
  type: string | null;
  description: string;
}

/** @codexApi {"parent":"pithy.codex.reader","name":"SourceApi","stability":"experimental","signature":"interface SourceApi extends SourcePlace"} */
export interface SourceApi extends SourcePlace {
  kind: string | null;
  /** The annotation's `signature`. */
  signature: string | null;
  summary: string | null;
  params: SourceParam[];
  returns: string | null;
}

/** @codexApi {"parent":"pithy.codex.reader","name":"SourceExample","stability":"experimental","signature":"interface SourceExample { name: string; file: string; line: number; code: string }"} */
export interface SourceExample {
  name: string;
  file: string;
  line: number;
  code: string;
}

/**
 * A known limitation that `codex check` passes: a `@codex:limitation` marker
 * on an `it.fails` (`test`), or an item of a `@codex` entry's `limitations`
 * (`entry`).
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"SourceLimitation","stability":"experimental","signature":"interface SourceLimitation"} */
export interface SourceLimitation {
  id: string;
  severity: 'high' | 'medium' | 'low';
  title: string;
  workaround: string | null;
  issue: number | null;
  kind: 'test' | 'entry';
  /** The test's file and line, or the entry annotation's. */
  file: string;
  line: number;
  /** The test's name; `null` for an entry field. */
  test: string | null;
  /** The test call's source span; `null` for an entry field. */
  span: CallSpan | null;
}

/** A limitation as written, before any check. */
/** @codexApi {"parent":"pithy.codex.reader","name":"FoundLimitation","stability":"experimental","signature":"interface FoundLimitation"} */
export interface FoundLimitation {
  kind: 'test' | 'entry';
  entryId: string;
  fields: unknown;
  /** Why the marker could not be read. */
  error: string | null;
  /** The marker's or the annotation's place. */
  file: string;
  line: number;
  /** The test call after the marker; `null` for an entry field. */
  test: {
    name: string;
    line: number;
    span: CallSpan;
    problem: string | null;
  } | null;
}

/** @codexApi {"parent":"pithy.codex.reader","name":"LimitationIssue","stability":"experimental","signature":"interface LimitationIssue { file: string; line: number; entryId: string; message: string }"} */
export interface LimitationIssue {
  file: string;
  line: number;
  entryId: string;
  message: string;
}

/** Read from the annotated source. An API is keyed `<entry id> <name>`. */
/** @codexApi {"parent":"pithy.codex.reader","name":"CodexSources","stability":"experimental","signature":"interface CodexSources"} */
export interface CodexSources {
  /** Every `@codex` declaration of an id, in scan order. */
  entries: Record<string, SourcePlace[]>;
  apis: Record<string, SourceApi[]>;
  examples: Record<string, SourceExample[]>;
  /** Only those `codex check` passes, by entry id. */
  limitations: Record<string, SourceLimitation[]>;
}

/** Which packages a read covers: the published ones, or every one. */
/** @codexApi {"parent":"pithy.codex.reader","name":"CodexScope","stability":"experimental","signature":"type CodexScope = 'public' | 'all'"} */
export type CodexScope = 'public' | 'all';

/** The index and the source data, both cut to one scope. */
/** @codexApi {"parent":"pithy.codex.reader","name":"CodexData","stability":"experimental","signature":"interface CodexData { index: RawIndex; sources: CodexSources }"} */
export interface CodexData {
  index: RawIndex;
  sources: CodexSources;
}
