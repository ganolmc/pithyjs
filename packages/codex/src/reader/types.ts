/** @codex { "id": "pithy.codex.reader", "title": "Codex Reader", "category": "feature", "risk": "medium" } */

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

/** Read from the annotated source. An API is keyed `<entry id> <name>`. */
/** @codexApi {"parent":"pithy.codex.reader","name":"CodexSources","stability":"experimental","signature":"interface CodexSources"} */
export interface CodexSources {
  /** Every `@codex` declaration of an id, in scan order. */
  entries: Record<string, SourcePlace[]>;
  apis: Record<string, SourceApi[]>;
  examples: Record<string, SourceExample[]>;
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
