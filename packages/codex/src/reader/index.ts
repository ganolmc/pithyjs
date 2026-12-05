export {
  checkLimitations,
  publishedPackageDirs,
  readCodex,
  readCodexExamples,
  readCodexSources,
  readLimitationIssues,
  scopeCodex,
} from './read.js';
export {
  limitationRunIssues,
  limitationRunReport,
  type LimitationOutcome,
  type LimitationRunReport,
} from './vitest-report.js';
export type {
  CodexData,
  CodexScope,
  CodexSources,
  FoundLimitation,
  LimitationIssue,
  RawEntry,
  RawIndex,
  SourceApi,
  SourceExample,
  SourceLimitation,
  SourceParam,
  SourcePlace,
} from './types.js';
export type { CallSpan } from '../extraction/test-limitation-extractor.js';
