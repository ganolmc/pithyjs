import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SKILLS } from './clusters.js';
import { readKnowledge } from './generate.js';
import {
  callParams,
  classMembers,
  exportsOf,
  PACKAGE_DIR,
  propNames,
  readRepoFile,
  readSkill,
  REPO_ROOT,
} from './test-support/repo.js';

const skills = SKILLS.map(def => ({ def, text: readSkill(def.name) }));

/** Fenced code blocks, with their language. */
function codeBlocks(text: string): Array<{ lang: string; code: string }> {
  const out: Array<{ lang: string; code: string }> = [];
  const re = /^( *)```(\w*)\n([\s\S]*?)\n\1```$/gm;
  for (const m of text.matchAll(re)) {
    const indent = m[1].length;
    const code = m[3]
      .split('\n')
      .map(l => l.slice(Math.min(indent, l.length - l.trimStart().length)))
      .join('\n');
    out.push({ lang: m[2], code });
  }
  return out;
}

/** `@codexApi` signatures for `entry`/`name`, parsed straight from the file. */
function annotatedSignatures(
  file: string,
  entry: string,
  name: string
): string[] {
  const text = readRepoFile(file);
  const out: string[] = [];
  for (const m of text.matchAll(/@codexApi\s*(\{[^\n]*\})\s*\*\//g)) {
    const a = JSON.parse(m[1]) as {
      parent: string;
      name: string;
      signature?: string;
    };
    if (a.parent === entry && a.name === name && a.signature)
      out.push(a.signature);
  }
  return out;
}

describe('listed APIs', () => {
  // @codex:example pithy.skills-pack.clusters
  it('are real exports of the package entry an app imports', () => {
    const specs = [...new Set(SKILLS.flatMap(d => d.apis.map(a => a.from)))];
    const exported = exportsOf(specs);
    for (const def of SKILLS) {
      for (const api of def.apis) {
        const names = exported.get(api.from)!;
        const what = `${def.name}: ${api.from} ${api.on?.cls ?? ''}.${api.name}`;
        if (api.on) {
          expect(names.has(api.on.cls), what).toBe(true);
          expect(classMembers(api.from, api.on.cls).has(api.name), what).toBe(
            true
          );
        } else {
          expect(names.has(api.name), what).toBe(true);
        }
      }
    }
  });

  it('render the signature their source annotation declares', () => {
    for (const { def, text } of skills) {
      for (const api of def.apis) {
        const display = api.on ? `${api.on.as}.${api.name}` : api.name;
        const line = text
          .split('\n')
          .find(
            l =>
              l.startsWith(`- \`${display}(`) ||
              l.startsWith(`- \`${display}<`) ||
              l.startsWith(`- \`${display}: `)
          );
        expect(line, `${def.name}: ${display} is not rendered`).toBeDefined();
        const code = /^- `([^`]+)`/.exec(line!)![1];
        const signature = code.slice(display.length).replace(/^: /, '');
        const declared = annotatedFiles(api.from, api.entry, api.name).flatMap(
          f => annotatedSignatures(f, api.entry, api.name)
        );
        expect(declared, `${display} has no @codexApi`).not.toEqual([]);
        expect(declared, `${def.name}: ${display} is stale`).toContain(
          signature
        );
        if (!api.on) expect(line).toContain(`from \`${api.from}\``);
      }
    }
  });

  it('render parameters the TypeScript declaration really takes', () => {
    let compared = 0;
    for (const { def, text } of skills) {
      for (const api of def.apis) {
        const display = api.on ? `${api.on.as}.${api.name}` : api.name;
        const line = text
          .split('\n')
          .find(l =>
            ['(', '<', ':'].some(c => l.startsWith(`- \`${display}${c}`))
          );
        const rendered = renderedParams(
          /^- `([^`]+)`/.exec(line!)![1].slice(display.length)
        );
        if (!rendered) continue;
        const real = callParams(api.from, api.name, api.on?.cls);
        expect(real.length, `${display} is not callable`).toBeGreaterThan(0);
        const matches = real.some(
          names =>
            names.length === rendered.length &&
            names.every((n, i) => /^__\d+$/.test(n) || n === rendered[i])
        );
        expect(
          matches,
          `${def.name}: ${display}(${rendered}) vs ${JSON.stringify(real)}`
        ).toBe(true);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(40);
  });

  it('list only props the component accepts', () => {
    for (const { def, text } of skills) {
      for (const api of def.apis.filter(a => a.pidl)) {
        const lines = text.split('\n');
        const at = lines.findIndex(l => l.startsWith(`- \`${api.name}(`));
        const props = lines[at + 1];
        expect(props, `${api.name} props`).toMatch(/^ {2}Props: /);
        const accepted = propNames(api.from, api.name);
        expect(accepted.size, api.name).toBeGreaterThan(0);
        for (const [, name] of props.matchAll(/(?:Props: |; )(\w+)\??:/g)) {
          expect(accepted.has(name), `${api.name}.${name}`).toBe(true);
        }
      }
    }
  });
});

/** Parameter names of a rendered `<T>(a: A, b?: B) => R`, or null if not a call. */
function renderedParams(signature: string): string[] | null {
  let i = 0;
  if (signature[0] === '<') {
    for (let depth = 0; i < signature.length; i++) {
      if (signature[i] === '<') depth++;
      else if (signature[i] === '>' && --depth === 0) break;
    }
    i++;
  }
  if (signature[i] !== '(') return null;
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (i++; i < signature.length; i++) {
    const c = signature[i];
    if ('([{<'.includes(c)) depth++;
    else if (')]}>'.includes(c) && !(c === '>' && signature[i - 1] === '=')) {
      if (depth === 0) break;
      depth--;
    }
    if (c === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map(p =>
    p
      .trim()
      .replace(/^\.\.\./, '')
      .split(/[?:]/)[0]
      .trim()
  );
}

/** Source files of `from`'s package holding a `@codexApi` for `entry`/`name`. */
function annotatedFiles(from: string, entry: string, name: string): string[] {
  const pkg = from.split('/').slice(0, 2).join('/');
  const dir = readdirSync(join(REPO_ROOT, 'packages')).find(d => {
    const m = join(REPO_ROOT, 'packages', d, 'package.json');
    return existsSync(m) && JSON.parse(readFileSync(m, 'utf8')).name === pkg;
  });
  const needle = `"parent":"${entry}","name":"${name}"`;
  return [...walk(join(REPO_ROOT, 'packages', dir!, 'src'))]
    .filter(f => readFileSync(f, 'utf8').includes(needle))
    .map(f => f.slice(REPO_ROOT.length));
}

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (name.endsWith('.ts') && !/\.(test|spec)\.ts$/.test(name))
      yield path;
  }
}

describe('imports in code blocks', () => {
  it('name real exports', () => {
    const wanted = new Map<string, Set<string>>();
    for (const { text } of skills) {
      for (const { code } of codeBlocks(text)) {
        for (const m of code.matchAll(
          /import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+'(@pithyjs\/[^']+)'/g
        )) {
          const set = wanted.get(m[2]) ?? new Set();
          for (const n of m[1].split(',')) {
            const name = n
              .trim()
              .replace(/^type\s+/, '')
              .split(/\s+as\s+/)[0];
            if (name) set.add(name);
          }
          wanted.set(m[2], set);
        }
      }
    }
    expect(wanted.size).toBeGreaterThan(3);
    const exported = exportsOf([...wanted.keys()]);
    for (const [spec, names] of wanted) {
      for (const name of names) {
        expect(exported.get(spec)!.has(name), `${spec} ${name}`).toBe(true);
      }
    }
  });
});

describe('token names', () => {
  const tokens = new Set<string>(
    JSON.parse(
      readRepoFile(
        'packages/design-system/src/manifest/_generated/token-names.json'
      )
    ).tokens
  );
  const CLI_FLAGS = new Set(['--filter']);
  // Named in a skill precisely because they do not exist.
  const ABSENT = new Set([
    '--font-size-md',
    '--space-0',
    '--state-active-opacity',
  ]);

  it('exist in the design system, except the ones a rule says are absent', () => {
    let seen = 0;
    for (const { def, text } of skills) {
      for (const [, prefix] of text.matchAll(/(--[a-z][a-z0-9-]*)\*/g)) {
        expect(
          [...tokens].some(t => t.startsWith(prefix)),
          prefix
        ).toBe(true);
      }
      const plain = text.replace(/--[a-z][a-z0-9-]*\*/g, '');
      for (const [name] of plain.matchAll(
        /(?<![\w-])--[a-z][a-z0-9-]*[a-z0-9]/g
      )) {
        if (CLI_FLAGS.has(name)) continue;
        seen++;
        if (ABSENT.has(name)) expect(tokens.has(name), name).toBe(false);
        else expect(tokens.has(name), `${def.name}: ${name}`).toBe(true);
      }
    }
    expect(seen).toBeGreaterThan(100);
  });
});

describe('curated knowledge', () => {
  it('cites, for every item, a file that contains its anchor', () => {
    for (const def of SKILLS) {
      const items = readKnowledge(PACKAGE_DIR, def.knowledge);
      expect(items.length, def.knowledge).toBeGreaterThanOrEqual(5);
      for (const item of items) {
        const where = `${def.knowledge}: ${item.rule}`;
        expect(existsSync(join(REPO_ROOT, item.source.file)), where).toBe(true);
        expect(item.source.anchor.length, where).toBeGreaterThanOrEqual(10);
        expect(readRepoFile(item.source.file), where).toContain(
          item.source.anchor
        );
        expect(['gotcha', 'decision', 'invariant']).toContain(item.kind);
      }
    }
  });
});

describe('rules backed only by prose', () => {
  // A behaviour stated only in a doc can be wrong and still match its anchor.
  it('prove every invariant cited from a doc with a runtime test', () => {
    const titles = readRepoFile('packages/skills-pack/src/behaviour.test.ts');
    let proven = 0;
    for (const def of SKILLS) {
      for (const item of readKnowledge(PACKAGE_DIR, def.knowledge)) {
        const where = `${def.knowledge}: ${item.rule}`;
        if (item.kind === 'invariant' && item.source.file.endsWith('.md'))
          expect(item.proof, where).toBeTruthy();
        if (item.proof) {
          expect(titles, where).toContain(`it('${item.proof}'`);
          proven++;
        }
      }
    }
    expect(proven).toBe(3);
  });
});

describe('contributor-only content', () => {
  const DENY: Array<[string, RegExp]> = [
    ['bug id', /\bBUG-\d+/],
    ['PR number', /(?<![\w&])#\d{3,}\b/],
    ['repo path', /(?<![\w@/-])(packages|apps|docs|\.claude)\//],
    [
      'test seam',
      /\b(subscriberCount|assertInvariants|__PITHY_TEST__|internals)\b/,
    ],
    ['engine internal', /\b(activeSub|batchEpoch|cleanupMap)\b/],
    ['test harness', /\b(vi\.fn|createTestRouter|expect\()/],
  ];

  it('never reaches a public skill', () => {
    for (const { def, text } of skills) {
      for (const [what, re] of DENY) {
        const hit = re.exec(text);
        expect(hit?.[0], `${def.name}: ${what}`).toBeUndefined();
      }
    }
  });
});

describe('code blocks', () => {
  const blocks = skills.flatMap(({ def, text }) =>
    codeBlocks(text).map(b => ({ ...b, skill: def.name }))
  );

  it('follow the template rules', () => {
    expect(blocks.length).toBeGreaterThan(10);
    for (const { skill, code } of blocks) {
      const where = `${skill}:\n${code}`;
      expect(code, where).not.toMatch(
        /<([A-Z]\w*)(\s+[\w:@.[\]-]+(="[^"]*")?)*\s*><\/\1>/
      );
      expect(code, where).not.toMatch(/="'(\d+(\.\d+)?|true|false)'"/);
      expect(code, where).not.toMatch(
        /\+(page|layout|loader|error|loading|config)\.(ts|js)/
      );
      expect(code, where).not.toMatch(/\bpage\.pithy\b/);
      expect(code, where).not.toMatch(/\$index\b/);
    }
  });

  it('pass the Vite plugin template check', async () => {
    const [{ validateTemplate }, { componentScopes }] = await Promise.all([
      import('@pithyjs/vite-plugin'),
      import('@pithyjs/ui-kit/compiler'),
    ]);
    const modules = blocks.filter(
      b => b.lang === 'ts' && /\bhtml`/.test(b.code)
    );
    expect(modules.length).toBeGreaterThan(3);
    for (const { skill, code } of modules) {
      const findings = await validateTemplate(code, {
        filename: 'snippet.ts',
        componentScopes,
        tsconfigRaw: '{}',
      });
      expect(findings, `${skill}:\n${code}`).toEqual([]);
    }
  });
});
