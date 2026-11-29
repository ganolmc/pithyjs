/** @codex { "id": "pithy.mcp", "title": "@pithyjs/mcp", "category": "feature", "risk": "medium" } */

export { connectPithyServer, createPithyServer, TOOL_NAMES } from './server.js';
export {
  buildKnowledge,
  findRepoRoot,
  loadSnapshot,
  type Citation,
  type Knowledge,
  type KnowledgeApi,
  type KnowledgeComponent,
  type KnowledgeEntry,
  type KnowledgeExample,
  type KnowledgeScope,
} from './knowledge.js';
export {
  bundledSkillsDir,
  installSkills,
  readProjectVersions,
  skillsMismatch,
  type InstallOptions,
  type InstallResult,
} from './skills.js';
export {
  GuardError,
  guardInput,
  guardTransport,
  type GuardLimits,
} from './guard.js';
