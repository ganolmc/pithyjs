/**
 * @codex
 * {
 *   "id": "pithy.codex.extraction",
 *   "title": "Code Extraction Pipeline",
 *   "category": "feature"
 * }
 *
 * Multi-source extraction pipeline for documentation generation.
 * Extracts JSDoc, examples, test patterns, and links to source code.
 */

// Types
export type {
  SourceLocation,
  ParamDoc,
  ReturnDoc,
  ExtractedExample,
  ParsedJSDoc,
  ExtractedTestCase,
  TestFileAnalysis,
  EnrichedApiEntry,
  TestReference,
  EnrichedComponent,
  ReadmeSection,
  ExtractionConfig,
  ExtractionResult,
  ExtractionStats,
  ExtractedTypeDefinition,
  TypeMember,
  TestExample,
  TestStatus,
  ExtendedExtractionResult,
  TestLevel,
  TestingRequirements,
  RiskLevel,
} from './types.js';

export { DEFAULT_EXTRACTION_CONFIG } from './types.js';

// JSDoc Parser
export {
  parseJSDocComment,
  extractJSDocBlocks,
  linkJSDocToDeclarations,
  extractSignature,
} from './jsdoc-parser.js';

// Example Extractor
export {
  extractExamples,
  validateExample,
  wrapDoctestInHarness,
  extractExamplesFromSource,
  generateRunnableExampleFile,
} from './example-extractor.js';

// Test Pattern Extractor
export {
  extractTestCases,
  extractTestImports,
  identifyCoveredApis,
  analyzeTestFile,
  testCasesToReferences,
  matchTestToEntry,
  generateCoverageSummary,
} from './test-pattern-extractor.js';

// Source Linker
export type { DeclarationLocation } from './source-linker.js';
export {
  findDeclarationLocation,
  extractAllDeclarations,
  parseReadmeSections,
  linkReadmeToEntries,
  generateSourceLink,
  toRelativePath,
  enrichSourceLocation,
} from './source-linker.js';

// Pipeline
export {
  runExtractionPipeline,
  extractSingleFile,
  generateExtractionReport,
  exportToCodexFormat,
} from './pipeline.js';

// Type Extractor (TypeScript Compiler API)
export {
  extractTypesFromFile,
  getTypeSignature,
  generateMethodTable,
} from './type-extractor.js';

// Test Example Extractor (@codex:example markers)
export {
  extractTestExamples,
  parseVitestOutput,
  matchExamplesToStatuses,
  generateExampleReport,
  validateTestExamples,
} from './test-example-extractor.js';

// Test Limitation Extractor (@codex:limitation markers)
export type { CallSpan, TestLimitation } from './test-limitation-extractor.js';
export { extractTestLimitations } from './test-limitation-extractor.js';

// README Marker Sync
export type { ReadmeSyncResult, ReadmeSyncConfig } from './types.js';

export { syncReadmeContent, syncAllReadmes } from './readme-sync.js';

// Breaking Change Detection
export type {
  SnapshotEntry,
  ApiSnapshot,
  ChangeKind,
  ApiChange,
  SnapshotDiff,
  ChangeClassification,
} from './types.js';

export {
  createApiSnapshot,
  snapshotFromTypeDefinitions,
  diffSnapshots,
  classifyChange,
  detectBreakingChanges,
  generateMigrationGuide,
  generateChangelog,
} from './breaking-changes.js';

// Snapshot Store (Version Persistence)
export {
  saveSnapshot,
  loadSnapshot,
  listSnapshots,
  getSnapshotPath,
} from './snapshot-store.js';

// Testing Pyramid
export {
  getTestingDefaults,
  applyRiskModifiers,
  resolveTestingRequirements,
  computeTestingStatus,
} from './testing-pyramid.js';
