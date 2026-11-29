/** @codex { "id": "pithy.mcp.skills", "title": "Agent skills install", "category": "feature", "risk": "low" } */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MANIFEST = 'pithyjs-skills.json';
const INSTALL_COMMAND = 'npx @pithyjs/mcp skills install';

/** @codexApi {"parent":"pithy.mcp.skills","name":"InstallResult","stability":"experimental","signature":"interface InstallResult { ok: boolean; written: string[]; message: string }"} */
/** What {@link installSkills} did: `written` is relative to `.claude/skills`. */
export interface InstallResult {
  ok: boolean;
  written: string[];
  message: string;
}

/** @codexApi {"parent":"pithy.mcp.skills","name":"InstallOptions","stability":"experimental","signature":"interface InstallOptions { projectDir: string; force?: boolean; bundleDir?: string }"} */
/** Where to install, and whether to skip the version checks. */
export interface InstallOptions {
  projectDir: string;
  force?: boolean;
  /** Default {@link bundledSkillsDir}. */
  bundleDir?: string;
}

/**
 * The agent skills this package ships: `dist/skills`, beside the module.
 *
 * @returns The directory's path.
 */
/** @codexApi {"parent":"pithy.mcp.skills","name":"bundledSkillsDir","stability":"experimental","signature":"() => string"} */
export function bundledSkillsDir(): string {
  return fileURLToPath(new URL('./skills/', import.meta.url));
}

// Same rule as skills-pack's releaseLine, which names the zip.
function releaseLine(version: string): string {
  const m = /^(\d+)\.(\d+)\.\d+(?:-([0-9A-Za-z-]+))?/.exec(version);
  return m ? `${m[1]}.${m[2]}${m[3] ? `-${m[3]}` : ''}` : version;
}

const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(file, 'utf8'));

/** The manifest's versions, or null when it is not a `{ versions }` of strings. */
function readManifest(file: string): Record<string, string> | null {
  try {
    const v = (readJson(file) as { versions?: unknown } | null)?.versions;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const entries = Object.entries(v);
    return entries.every(([, x]) => typeof x === 'string')
      ? Object.fromEntries(entries)
      : null;
  } catch {
    return null;
  }
}

/**
 * The installed version of each named package, from the nearest
 * `node_modules/<name>/package.json` at or above the real path of
 * `projectDir`, as Node finds it.
 *
 * @param projectDir - The project root.
 * @param names - Package names.
 * @returns Name to version; a package not installed, or unreadable, is left out.
 */
/** @codexApi {"parent":"pithy.mcp.skills","name":"readProjectVersions","stability":"experimental","signature":"(projectDir: string, names: string[]) => Record<string, string>"} */
export function readProjectVersions(
  projectDir: string,
  names: string[]
): Record<string, string> {
  const out: Record<string, string> = {};
  // Node walks up from the real path, not a symlink's parents.
  let start = resolve(projectDir);
  try {
    start = realpathSync(start);
  } catch {
    // missing: nothing to find either way
  }
  for (const name of names) {
    for (let dir = start; ; dir = dirname(dir)) {
      const file = join(dir, 'node_modules', name, 'package.json');
      if (existsSync(file)) {
        try {
          const { version } = readJson(file) as { version?: unknown };
          if (typeof version === 'string') out[name] = version;
        } catch {
          // unreadable: left out
        }
        break;
      }
      if (dirname(dir) === dir) break;
    }
  }
  return out;
}

/** Installed packages whose release line differs from the manifest's. */
function mismatches(projectDir: string, versions: Record<string, string>) {
  const installed = readProjectVersions(projectDir, Object.keys(versions));
  const skewed = Object.entries(installed)
    .filter(([name, v]) => releaseLine(v) !== releaseLine(versions[name]))
    .map(([name, v]) => ({ name, installed: v, described: versions[name] }));
  return { installed, skewed };
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap(e =>
      e.isDirectory()
        ? listFiles(join(dir, e.name))
        : e.isFile()
          ? [join(dir, e.name)]
          : []
    )
    .sort();
}

/**
 * Copies the bundled skills and their manifest into
 * `<projectDir>/.claude/skills`, overwriting earlier copies. Refuses, writing
 * nothing, when the project installs none of the packages the skills describe,
 * or one on another release line (`0.1.0-beta.23` is line `0.1-beta`);
 * `force` skips both checks.
 *
 * @param options - See {@link InstallOptions}.
 * @returns Whether it installed, and a message for the user.
 */
/** @codexApi {"parent":"pithy.mcp.skills","name":"installSkills","stability":"experimental","signature":"(options: InstallOptions) => InstallResult"} */
export function installSkills({
  projectDir,
  force = false,
  bundleDir = bundledSkillsDir(),
}: InstallOptions): InstallResult {
  const fail = (message: string): InstallResult => ({
    ok: false,
    written: [],
    message,
  });
  const versions = readManifest(join(bundleDir, MANIFEST));
  if (!versions) {
    return fail(
      `pithy-mcp: no bundled skills at ${bundleDir}; this @pithyjs/mcp build is incomplete.`
    );
  }
  const project = resolve(projectDir);
  if (!force) {
    const { installed, skewed } = mismatches(project, versions);
    if (Object.keys(installed).length === 0) {
      return fail(
        `pithy-mcp: ${project} installs none of ${Object.keys(versions).join(', ')}. ` +
          'Run this in your project root (after installing it), pass --dir <project>, or pass --force.'
      );
    }
    if (skewed.length > 0) {
      const lines = skewed.map(
        s =>
          `${s.name} ${s.installed} is installed, but these skills describe ${s.described}.`
      );
      const wanted = [...new Set(skewed.map(s => releaseLine(s.installed)))];
      return fail(
        `pithy-mcp: ${lines.join(' ')} Install an @pithyjs/mcp release built for the ${wanted.join(', ')} line, or pass --force.`
      );
    }
  }
  const target = join(project, '.claude', 'skills');
  const written: string[] = [];
  for (const file of listFiles(bundleDir)) {
    const rel = relative(bundleDir, file);
    const dest = join(target, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, readFileSync(file));
    written.push(rel.split('\\').join('/'));
  }
  return {
    ok: true,
    written,
    message: `pithy-mcp: installed ${written.filter(f => f.endsWith('/SKILL.md')).length} skills into ${target}`,
  };
}

/**
 * A one-line warning when the skills in `<projectDir>/.claude/skills`
 * describe another release line than the project installs. Never throws.
 *
 * @param projectDir - The project root.
 * @returns The warning, or null when they match or no skills are installed.
 */
/** @codexApi {"parent":"pithy.mcp.skills","name":"skillsMismatch","stability":"experimental","signature":"(projectDir: string) => string | null"} */
export function skillsMismatch(projectDir: string): string | null {
  try {
    const versions = readManifest(
      join(projectDir, '.claude', 'skills', MANIFEST)
    );
    if (!versions) return null;
    const { skewed } = mismatches(projectDir, versions);
    if (skewed.length === 0) return null;
    const list = skewed
      .map(s => `${s.name} ${s.described} (${s.installed} installed)`)
      .join(', ');
    return `pithy-mcp: the agent skills in .claude/skills describe ${list}; run \`${INSTALL_COMMAND}\` to update them.`;
  } catch {
    return null;
  }
}
