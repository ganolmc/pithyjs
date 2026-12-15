/** @codex
{
  "id": "pithy.design-system.tokens.io",
  "title": "Token I/O Utilities",
  "category": "runtime"
}
*/

/**
 * File I/O and header generation utilities for token generation
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

/**
 * Write via temp file + rename so a concurrent reader (parallel test workers
 * import these files while a generator test rewrites them) never sees a
 * truncated file.
 * @param {string} path
 * @param {string} content
 */
export function writeFileAtomic(path, content) {
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, content, "utf-8");
    renameSync(tmp, path);
  } catch (error) {
    // A leftover temp file is untracked output under `_generated`, which the
    // drift check fails on.
    try {
      rmSync(tmp, { force: true });
    } catch {
      // Keep the write error; it is the one that explains the failure.
    }
    throw error;
  }
}

// Patterns for validating token keys and string values to prevent code injection
// Allows keys starting with digits (e.g., "2xl") - safe when used as quoted strings in TS/SCSS
const SAFE_KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const UNSAFE_STRING_RE = /[`$\\{}]/;

/**
 * Auto-generated file header
 */
export const HEADER = `// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens
`;

/**
 * Validate that a token key is safe for interpolation into generated TS/SCSS output.
 * Allows alphanumeric characters, hyphens, and underscores; may start with a letter
 * or digit (e.g., "2xl"). Keys starting with a digit are not valid unquoted
 * identifiers in TS/SCSS and must be emitted as quoted strings or bracket-accessed.
 * @param {string} key - Token key to validate
 * @param {string} context - Description for error messages
 */
function assertSafeKey(key, context) {
  if (typeof key !== "string" || !SAFE_KEY_RE.test(key)) {
    throw new Error(
      `Unsafe token key ${JSON.stringify(key)} in ${context}. ` +
        `Keys must match ${SAFE_KEY_RE}.`
    );
  }
}

/**
 * Validate that a string value is safe for interpolation into TS/SCSS output.
 * Rejects template-literal metacharacters that could enable code injection.
 * @param {string} value - String value to validate
 * @param {string} context - Description for error messages
 */
function assertSafeStringValue(value, context) {
  if (typeof value !== "string") return;
  if (UNSAFE_STRING_RE.test(value)) {
    throw new Error(
      `Unsafe string value ${JSON.stringify(value)} in ${context}. ` +
        `Values must not contain backticks, $, \\, or curly braces.`
    );
  }
}

/**
 * Recursively validate all token keys and string values in a config object.
 * @param {any} obj - Object to validate
 * @param {string} path - Dot-separated path for error context
 */
export function validateTokenConfig(obj, path = "root") {
  if (obj === null || typeof obj !== "object") return;

  if (Array.isArray(obj)) {
    obj.forEach((item, i) => {
      if (typeof item === "string") {
        assertSafeStringValue(item, `${path}[${i}]`);
      } else {
        validateTokenConfig(item, `${path}[${i}]`);
      }
    });
    return;
  }

  for (const [key, value] of Object.entries(obj)) {
    assertSafeKey(key, path);

    if (typeof value === "string") {
      assertSafeStringValue(value, `${path}.${key}`);
    } else if (typeof value === "object" && value !== null) {
      validateTokenConfig(value, `${path}.${key}`);
    }
  }
}

/**
 * Read and parse tokens.json from a module directory
 * @param {string} moduleDir - Absolute path to module directory
 * @returns {object|null} Parsed config or null if not found
 */
export function readTokensJson(moduleDir) {
  const tokensPath = join(moduleDir, "tokens.json");
  if (!existsSync(tokensPath)) {
    return null;
  }
  const config = JSON.parse(readFileSync(tokensPath, "utf-8"));
  validateTokenConfig(config);
  return config;
}

/**
 * Ensure _generated directory exists
 * @param {string} moduleDir - Absolute path to module directory
 * @returns {string} Path to _generated directory
 */
function ensureGeneratedDir(moduleDir) {
  const generatedDir = join(moduleDir, "_generated");
  if (!existsSync(generatedDir)) {
    mkdirSync(generatedDir, { recursive: true });
  }
  return generatedDir;
}

/**
 * Write generated TypeScript and SCSS files
 * @param {string} moduleDir - Absolute path to module directory
 * @param {object} content - Object with ts and scss content strings
 */
export function writeGeneratedFiles(moduleDir, { ts, scss }) {
  const generatedDir = ensureGeneratedDir(moduleDir);

  const tsPath = join(generatedDir, "tokens.ts");
  writeFileAtomic(tsPath, ts.endsWith("\n") ? ts : ts + "\n");

  const scssPath = join(generatedDir, "_tokens.scss");
  writeFileAtomic(scssPath, scss.endsWith("\n") ? scss : scss + "\n");

  return { tsPath, scssPath };
}

/**
 * Get the src directory path (two levels up from scripts/utils)
 * @param {string} importMetaUrl - import.meta.url from calling module
 * @returns {string} Absolute path to src directory
 */
function getSrcDir(importMetaUrl) {
  const __filename = fileURLToPath(importMetaUrl);
  const __dirname = dirname(__filename);
  // Navigate from tokens/scripts/utils or {module}/_scripts to src
  return join(__dirname, "../../..");
}

/**
 * Get module directory path
 * @param {string} srcDir - Path to src directory
 * @param {string} moduleName - Name of the module
 * @returns {string} Absolute path to module directory
 */
export function getModuleDir(srcDir, moduleName) {
  return join(srcDir, moduleName);
}
