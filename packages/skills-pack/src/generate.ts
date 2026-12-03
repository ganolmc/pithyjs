/** @codex { "id": "pithy.skills-pack.generate", "title": "Skills Pack Generator", "category": "feature", "risk": "medium" } */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type CodexData, readCodex } from '@pithyjs/codex/reader';

import {
  type ApiRef,
  SKILLS,
  type SkillDef,
  type TokenFamily,
} from './clusters.js';
import {
  type KnowledgeItem,
  renderSkill,
  type ResolvedApi,
  type TokenGroup,
} from './render.js';
import { createZip, type ZipFile } from './zip.js';

/** @codexApi {"parent":"pithy.skills-pack.generate","name":"PidlProp","stability":"experimental","signature":"interface PidlProp { name: string; type: string; enum?: string[]; valueKinds?: string[]; default?: unknown }"} */
/** The fields of a PIDL prop the generator reads. */
export interface PidlProp {
  name: string;
  type: string;
  enum?: Array<string | number>;
  valueKinds?: string[];
  default?: unknown;
}

/** @codexApi {"parent":"pithy.skills-pack.generate","name":"PackInputs","stability":"experimental","signature":"interface PackInputs { codex: CodexData; knowledge: Record<string, KnowledgeItem[]>; tokens: string[]; pidl: Record<string, PidlProp[]>; stabilities: Record<string, string> }"} */
/** Everything the skills are generated from, read once from a checkout. */
export interface PackInputs {
  codex: CodexData;
  knowledge: Record<string, KnowledgeItem[]>;
  tokens: string[];
  /** PIDL props by component name. */
  pidl: Record<string, PidlProp[]>;
  /** `@codexApi` stability by `<entry> <name> <signature>`. */
  stabilities: Record<string, string>;
}

/** @codexApi {"parent":"pithy.skills-pack.generate","name":"GeneratedSkill","stability":"experimental","signature":"interface GeneratedSkill { name: string; path: string; content: string }"} */
/** One generated file: `path` is relative to the `skills/` directory. */
export interface GeneratedSkill {
  name: string;
  path: string;
  content: string;
}

const TOKENS_FILE =
  'packages/design-system/src/manifest/_generated/token-names.json';
const PIDL_DIR = 'packages/pidl-catalog/specs';
const PACKAGE_DIR = 'packages/skills-pack';
const PROPS_SHOWN = 16;
const TOKENS_SHOWN = 24;

const byString = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Reads a skill's curated items from `knowledge/<file>.json`, in file order.
 *
 * @param packageDir - The skills-pack package directory.
 * @param file - The knowledge file's base name.
 * @returns The items.
 */
/** @codexApi {"parent":"pithy.skills-pack.generate","name":"readKnowledge","stability":"experimental","signature":"(packageDir: string, file: string) => KnowledgeItem[]"} */
export function readKnowledge(
  packageDir: string,
  file: string
): KnowledgeItem[] {
  const raw = JSON.parse(
    readFileSync(join(packageDir, 'knowledge', `${file}.json`), 'utf8')
  ) as { items: KnowledgeItem[] };
  return raw.items;
}

function readPidl(root: string): Record<string, PidlProp[]> {
  const out: Record<string, PidlProp[]> = {};
  const walk = (dir: string) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, d.name);
      if (d.isDirectory()) walk(path);
      else if (d.name.endsWith('.pidl.json')) {
        const spec = JSON.parse(readFileSync(path, 'utf8'));
        if (spec.name in out)
          throw new Error(`Two PIDL specs named ${spec.name}`);
        out[spec.name] = spec.props ?? [];
      }
    }
  };
  if (existsSync(join(root, PIDL_DIR))) walk(join(root, PIDL_DIR));
  return out;
}

/**
 * Reads Codex (public scope), the curated knowledge, the design-token names
 * and the PIDL specs from a PithyJS checkout.
 *
 * @param root - The repository root.
 * @returns The generator's inputs.
 */
/** @codexApi {"parent":"pithy.skills-pack.generate","name":"loadInputs","stability":"experimental","signature":"(root: string) => PackInputs"} */
export function loadInputs(root: string): PackInputs {
  const knowledge: Record<string, KnowledgeItem[]> = {};
  for (const def of SKILLS) {
    knowledge[def.knowledge] = readKnowledge(
      join(root, PACKAGE_DIR),
      def.knowledge
    );
  }
  const tokens = JSON.parse(readFileSync(join(root, TOKENS_FILE), 'utf8'))
    .tokens as string[];
  const codex = readCodex({ root, scope: 'public' });
  return {
    codex,
    knowledge,
    tokens,
    pidl: readPidl(root),
    stabilities: readStabilities(root, codex),
  };
}

// Stability is read from the source annotation, not codex.index.json, which
// CI re-syncs after merge and so can lag the source.
function readStabilities(
  root: string,
  codex: CodexData
): Record<string, string> {
  const files = new Set(
    SKILLS.flatMap(d =>
      d.apis.flatMap(a =>
        (codex.sources.apis[`${a.entry} ${a.name}`] ?? []).map(p => p.file)
      )
    )
  );
  const out: Record<string, string> = {};
  for (const file of [...files].sort(byString)) {
    const text = readFileSync(join(root, file), 'utf8');
    for (const m of text.matchAll(/@codexApi\s*(\{[^\n]*?\})\s*\*\//g)) {
      const a = JSON.parse(m[1]) as {
        parent: string;
        name: string;
        signature?: string;
        stability?: string;
      };
      if (a.stability) {
        out[`${a.parent} ${a.name} ${a.signature ?? ''}`] = a.stability;
      }
    }
  }
  return out;
}

// Codex joins a JSDoc's lines with spaces, so an unpunctuated summary line
// runs into the next: "…navigation Delegates to…". Cut there too, but not
// inside a Title Case name ("for Pithy Design System").
const firstSentence = (text: string | null) => {
  if (!text) return null;
  const trimmed = text.trim();
  const m =
    /^(.+?)(?:[.!?](?:\s|$)|(?<=[a-z0-9)])\s(?=[A-Z][a-z]+\s[a-z]))/.exec(
      trimmed
    );
  return m ? m[1] : trimmed;
};

function renderProp(p: PidlProp): string {
  const type = p.enum
    ? [
        ...(p.valueKinds?.includes('boolean') ? ['boolean'] : []),
        ...p.enum.map(v => (typeof v === 'string' ? `'${v}'` : String(v))),
      ].join(' | ')
    : p.type;
  const dflt =
    p.default === undefined || p.default === null
      ? ''
      : ` = ${JSON.stringify(p.default).replace(/"/g, "'")}`;
  return `${p.name}: ${type}${dflt}`;
}

function resolveApi(
  { codex, pidl, stabilities }: PackInputs,
  ref: ApiRef
): ResolvedApi {
  const places = [...(codex.sources.apis[`${ref.entry} ${ref.name}`] ?? [])]
    .filter(p => p.signature)
    .sort((a, b) => byString(a.file, b.file) || a.line - b.line);
  const place = places[0];
  if (!place?.signature) {
    throw new Error(`Codex has no public @codexApi ${ref.entry} ${ref.name}`);
  }
  const stability =
    stabilities[`${ref.entry} ${ref.name} ${place.signature}`] ?? 'unlisted';
  let props: string[] = [];
  if (ref.pidl) {
    const spec = pidl[ref.pidl];
    if (!spec) throw new Error(`No PIDL spec named ${ref.pidl}`);
    props = spec.slice(0, PROPS_SHOWN).map(renderProp);
    if (spec.length > PROPS_SHOWN)
      props.push(`and ${spec.length - PROPS_SHOWN} more`);
  }
  return {
    ref,
    signature: place.signature,
    summary: firstSentence(place.summary),
    stability,
    props,
  };
}

/** Segments after the prefix, then name: base roles before their variants. */
const tokenOrder = (prefix: string) => (a: string, b: string) =>
  a.slice(prefix.length).split('-').length -
    b.slice(prefix.length).split('-').length || byString(a, b);

function tokenGroup(tokens: string[], family: TokenFamily): TokenGroup {
  const all = tokens.filter(t => t.startsWith(family.prefix));
  if (all.length === 0)
    throw new Error(`No tokens start with ${family.prefix}`);
  const exclude = family.exclude ? new RegExp(family.exclude) : null;
  const visible = all
    .filter(t => !exclude?.test(t))
    .sort(tokenOrder(family.prefix));
  return {
    label: family.label,
    prefix: family.prefix,
    total: visible.length,
    shown: visible.slice(0, TOKENS_SHOWN),
  };
}

function resolveExamples(codex: CodexData, def: SkillDef) {
  return def.examples.map(({ entry, name }) => {
    const found = (codex.sources.examples[entry] ?? [])
      .filter(e => e.name === name)
      .sort((a, b) => byString(a.file, b.file) || a.line - b.line)[0];
    if (!found)
      throw new Error(`${def.name}: no @codex:example "${name}" in ${entry}`);
    return { name, code: found.code.replace(/\r\n?/g, '\n') };
  });
}

/**
 * Generates every skill's SKILL.md. Output depends only on the inputs'
 * content, never on their order.
 *
 * @param inputs - From {@link loadInputs}.
 * @param defs - The skills to generate; default all five.
 * @returns One file per skill, in `defs` order.
 * @throws When a listed API, example, PIDL spec or token family is missing.
 */
/** @codexApi {"parent":"pithy.skills-pack.generate","name":"generateSkills","stability":"experimental","signature":"(inputs: PackInputs, defs?: readonly SkillDef[]) => GeneratedSkill[]"} */
export function generateSkills(
  inputs: PackInputs,
  defs: readonly SkillDef[] = SKILLS
): GeneratedSkill[] {
  return defs.map(def => {
    const content = renderSkill({
      def,
      items: inputs.knowledge[def.knowledge] ?? [],
      apis: def.apis.map(ref => resolveApi(inputs, ref)),
      examples: resolveExamples(inputs.codex, def),
      tokens: (def.tokenFamilies ?? []).map(f => tokenGroup(inputs.tokens, f)),
    });
    return { name: def.name, path: `${def.name}/SKILL.md`, content };
  });
}

/**
 * The version of every package the skills import from, read from the
 * workspace's package.json files.
 *
 * @param repoRoot - The repository root.
 * @returns Package name to version, sorted by name.
 */
/** @codexApi {"parent":"pithy.skills-pack.generate","name":"packageVersions","stability":"experimental","signature":"(repoRoot: string) => Record<string, string>"} */
export function packageVersions(repoRoot: string): Record<string, string> {
  const wanted = new Set(
    SKILLS.flatMap(def =>
      def.apis.map(a => a.from.split('/').slice(0, 2).join('/'))
    )
  );
  const found: Record<string, string> = {};
  const dir = join(repoRoot, 'packages');
  for (const d of readdirSync(dir)) {
    const file = join(dir, d, 'package.json');
    if (!existsSync(file)) continue;
    const { name, version } = JSON.parse(readFileSync(file, 'utf8'));
    if (wanted.has(name)) found[name] = version;
  }
  return Object.fromEntries(
    [...wanted].sort().map(n => {
      if (!found[n]) throw new Error(`skills-pack: no package ${n}`);
      return [n, found[n]];
    })
  );
}

/**
 * The release line a zip is named after: major.minor and the prerelease
 * tag of `version`, e.g. `0.1.0-beta.23` gives `0.1-beta`.
 *
 * @param version - A semver version.
 * @returns The release line.
 */
/** @codexApi {"parent":"pithy.skills-pack.generate","name":"releaseLine","stability":"experimental","signature":"(version: string) => string"} */
export function releaseLine(version: string): string {
  const m = /^(\d+)\.(\d+)\.\d+(?:-([0-9A-Za-z-]+))?/.exec(version);
  if (!m) throw new Error(`skills-pack: not a version: ${version}`);
  return `${m[1]}.${m[2]}${m[3] ? `-${m[3]}` : ''}`;
}

/**
 * Each skill's committed SKILL.md and, with `versions`,
 * `pithyjs-skills.json` naming the package versions the skills describe.
 *
 * @param packageDir - The skills-pack package directory.
 * @param versions - Package name to version, from {@link packageVersions}.
 * @returns The files, paths relative to the skills root.
 */
/** @codexApi {"parent":"pithy.skills-pack.generate","name":"skillFiles","stability":"experimental","signature":"(packageDir: string, versions?: Record<string, string>) => ZipFile[]"} */
export function skillFiles(
  packageDir: string,
  versions?: Record<string, string>
): ZipFile[] {
  const dir = join(packageDir, 'skills');
  return [
    ...SKILLS.map(def => ({
      path: `${def.name}/SKILL.md`,
      data: readFileSync(join(dir, def.name, 'SKILL.md')),
    })),
    ...(versions
      ? [
          {
            path: 'pithyjs-skills.json',
            data: Buffer.from(`${JSON.stringify({ versions }, null, 2)}\n`),
          },
        ]
      : []),
  ];
}

/**
 * Zips {@link skillFiles}, byte-stable.
 *
 * @param packageDir - The skills-pack package directory.
 * @param versions - Package name to version, from {@link packageVersions}.
 * @returns The zip: `pithy-<name>/SKILL.md` at its root.
 */
/** @codexApi {"parent":"pithy.skills-pack.generate","name":"packSkills","stability":"experimental","signature":"(packageDir: string, versions?: Record<string, string>) => Buffer"} */
export function packSkills(
  packageDir: string,
  versions?: Record<string, string>
): Buffer {
  return createZip(skillFiles(packageDir, versions));
}
