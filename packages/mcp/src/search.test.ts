import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { assembleKnowledge } from './knowledge.js';
import { search, tokenize } from './search.js';
import { REPO_ROOT, repoKnowledge } from './test-support/repo.js';

const tiny = assembleKnowledge(
  {
    index: {
      entries: [
        { id: 'pithy.a.router', title: 'Router', tags: ['navigation'] },
        {
          id: 'pithy.b.signals',
          title: 'Signals',
          tags: ['reactivity'],
          apis: [{ name: 'createSignal' }],
        },
      ],
    },
    sources: {
      entries: {
        'pithy.a.router': [{ pkg: 'a', file: 'packages/a/r.ts', line: 1 }],
        'pithy.b.signals': [{ pkg: 'b', file: 'packages/b/s.ts', line: 1 }],
      },
      apis: {
        'pithy.b.signals createSignal': [
          {
            pkg: 'b',
            file: 'packages/b/s.ts',
            line: 4,
            kind: 'function',
            signature: '() => Signal',
            summary: 'Makes a reactive value',
            params: [],
            returns: null,
          },
        ],
      },
      examples: {},
    },
  },
  'public',
  [
    {
      name: 'Button',
      id: 'ui.button',
      file: 'packages/p/button.pidl.json',
      spec: {
        name: 'Button',
        displayName: 'Button',
        description: 'A clickable action',
        ai: { synonyms: ['cta', 'call to action'] },
      },
    },
  ],
  { file: 't.json', names: [] }
);

describe('tokenize', () => {
  it('splits camelCase, kebab, dots and punctuation, lowercased', () => {
    expect(tokenize('validateTemplate pithy.ui-kit/For!')).toEqual([
      'validate',
      'template',
      'pithy',
      'ui',
      'kit',
      'for',
    ]);
    expect(tokenize('')).toEqual([]);
  });
});

describe('search', () => {
  // @codex:example pithy.mcp.search
  it('ranks an exact API name first and cites its declaration', () => {
    const [hit] = search(tiny, 'createSignal');
    expect(hit).toMatchObject({
      kind: 'api',
      id: 'pithy.b.signals createSignal',
      entryId: 'pithy.b.signals',
      citations: [
        { entryId: 'pithy.b.signals', file: 'packages/b/s.ts', line: 4 },
      ],
    });
  });

  it('finds components by AI synonym', () => {
    const [hit] = search(tiny, 'call to action');
    expect(hit).toMatchObject({
      kind: 'component',
      id: 'Button',
      citations: [{ file: 'packages/p/button.pidl.json' }],
    });
  });

  it('finds entries by tag and returns nothing for no match', () => {
    expect(search(tiny, 'navigation').map(h => h.id)).toEqual([
      'pithy.a.router',
    ]);
    expect(search(tiny, 'zzzqqq')).toEqual([]);
    expect(search(tiny, '   ')).toEqual([]);
  });

  it('honours and caps the limit', () => {
    expect(search(tiny, 'pithy', 1)).toHaveLength(1);
    expect(search(tiny, 'pithy', 0)).toHaveLength(0);
  });

  it('is deterministic and cites real files on the repo', async () => {
    const k = await repoKnowledge('public');
    const a = search(k, 'validate template', 20);
    expect(a.length).toBeGreaterThan(0);
    expect(search(k, 'validate template', 20)).toEqual(a);
    expect(a.map(h => h.title)).toContain('validateTemplate');
    for (const hit of a) {
      expect(hit.citations.length).toBeGreaterThan(0);
      for (const c of hit.citations)
        expect(existsSync(join(REPO_ROOT, c.file))).toBe(true);
    }
    for (let i = 1; i < a.length; i++)
      expect(a[i - 1].score).toBeGreaterThanOrEqual(a[i].score);
  });
});
