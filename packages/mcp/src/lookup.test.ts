import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { assembleKnowledge } from './knowledge.js';
import { getApi, getComponent } from './lookup.js';
import { REPO_ROOT, readRepoFile, repoKnowledge } from './test-support/repo.js';

const noExamples = assembleKnowledge(
  {
    index: {
      entries: [
        {
          id: 'pithy.y',
          title: 'Y',
          apis: [{ name: 'make', signature: '(n: number) => Y' }],
        },
      ],
    },
    sources: {
      entries: { 'pithy.y': [{ pkg: 'y', file: 'packages/y/y.ts', line: 1 }] },
      apis: {
        'pithy.y make': [
          {
            pkg: 'y',
            file: 'packages/y/y.ts',
            line: 5,
            kind: 'function',
            signature: '(n: number) => Y',
            summary: 'Makes a Y',
            params: [{ name: 'n', type: null, description: 'How many' }],
            returns: 'The Y',
          },
        ],
      },
      examples: {},
    },
  },
  'public',
  [],
  { file: 't.json', names: [] }
);

describe('getApi', () => {
  // @codex:example pithy.mcp.lookup
  it('returns an entry with its APIs, test examples and citations', async () => {
    const k = await repoKnowledge('public');
    const entry = k.entries.find(
      e => e.examples.length > 0 && e.apis.length > 0
    )!;
    const r = getApi(k, entry.id);
    expect(r.found).toBe(true);
    if (!r.found) return;
    expect(r.entries.map(e => e.id)).toEqual([entry.id]);
    expect(r.entries[0].examples).toEqual(entry.examples);
    for (const ex of r.entries[0].examples) {
      expect(readRepoFile(ex.file)).toContain(`@codex:example ${entry.id}`);
    }
    expect(r.citations.length).toBeGreaterThan(0);
    for (const c of r.citations) {
      expect(existsSync(join(REPO_ROOT, c.file))).toBe(true);
      expect(c.entryId).toBe(entry.id);
    }
  });

  it('finds an API by name and cites the declaring line', async () => {
    const k = await repoKnowledge('public');
    const r = getApi(k, 'validateTemplate');
    expect(r.found).toBe(true);
    if (!r.found) return;
    const api = r.entries
      .flatMap(e => e.apis)
      .find(a => a.name === 'validateTemplate')!;
    expect(api.signature).toContain('Promise<TemplateFinding[]>');
    const cite = r.citations.find(
      c => c.line === api.place!.line && c.file === api.place!.file
    )!;
    expect(readRepoFile(cite.file).split('\n')[cite.line! - 1]).toContain(
      'validateTemplate'
    );
  });

  it('never synthesises an example for an API that has none', () => {
    const r = getApi(noExamples, 'make');
    expect(r.found).toBe(true);
    if (!r.found) return;
    expect(r.entries[0].examples).toEqual([]);
    expect(r.entries[0].apis[0]).toMatchObject({
      summary: 'Makes a Y',
      returns: 'The Y',
    });
    expect(r.citations).toEqual([
      { entryId: 'pithy.y', file: 'packages/y/y.ts', line: 1 },
      { entryId: 'pithy.y', file: 'packages/y/y.ts', line: 5 },
    ]);
  });

  it('says not found instead of guessing', async () => {
    const k = await repoKnowledge('public');
    const r = getApi(k, 'definitelyNotAPithyThing');
    expect(r).toMatchObject({
      found: false,
      query: 'definitelyNotAPithyThing',
    });
    expect(r).not.toHaveProperty('entries');
    expect(Array.isArray((r as { suggestions: unknown[] }).suggestions)).toBe(
      true
    );
  });
});

describe('getComponent', () => {
  it('returns the PIDL spec by name, id or display name, case-insensitively', async () => {
    const k = await repoKnowledge('public');
    for (const q of ['Button', 'button', 'ui.button']) {
      const r = getComponent(k, q);
      expect(r.found).toBe(true);
      if (!r.found) continue;
      expect(r.component.spec).toEqual(
        JSON.parse(readRepoFile(r.component.file))
      );
      expect(r.citations).toEqual([{ file: r.component.file }]);
    }
  });

  it('says not found, with suggestions, for an unknown component', async () => {
    const k = await repoKnowledge('public');
    for (const [q, name] of [
      ['cta-section', 'CTASection'],
      ['page-section', 'PageSection'],
    ]) {
      const hit = getComponent(k, q);
      expect(hit.found && hit.component.name, q).toBe(name);
    }
    const r = getComponent(k, 'Butt0nz');
    expect(r.found).toBe(false);
    expect(r).not.toHaveProperty('component');
  });
});
