import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { checkTemplate } from './template.js';

const IMPORTS =
  "import { html } from '@pithyjs/core';\nimport { For, Heading, Text } from '@pithyjs/ui-kit';\n";
const mod = (template: string, prelude = '') =>
  `${IMPORTS}${prelude}\nexport const view = () => html\`${template}\`;\n`;

describe('checkTemplate', () => {
  // @codex:example pithy.mcp.template
  it('reports a bare word that reads an unbound name, with the quoted fix', async () => {
    const r = await checkTemplate(mod('<Text as="strong" />'));
    expect(r.checked).toBe(true);
    expect(r.ok).toBe(false);
    expect(r.findings).toEqual([
      expect.objectContaining({
        kind: 'unbound',
        tag: 'Text',
        attr: 'as',
        fix: `as="'strong'"`,
      }),
    ]);
  });

  it('passes quoted strings, literals and bound names', async () => {
    const r = await checkTemplate(
      mod(
        `<Text as="'strong'" /><Heading level="3" /><Text text="status" />`,
        "const status = 'ok';"
      )
    );
    expect(r).toMatchObject({ checked: true, ok: true, findings: [] });
  });

  it('passes ui-kit componentScopes, so For loop names are bound', async () => {
    const r = await checkTemplate(
      mod(
        '<For each="rows"><Text text="item" /></For>',
        'const rows: string[] = [];'
      )
    );
    expect(r.findings).toEqual([]);
  });

  it('returns a parse error instead of throwing', async () => {
    const r = await checkTemplate('const x = html`<Text />`; const = ;');
    expect(r).toMatchObject({ checked: true, ok: false, findings: [] });
    expect(r.error).toEqual(expect.any(String));
  });

  it('strips a query from the filename and reports what it checked', async () => {
    const r = await checkTemplate(
      mod('<Text as="strong" />'),
      'src/page.ts?import'
    );
    expect(r.filename).toBe('src/page.ts');
    expect(r.findings[0].file).toBe('src/page.ts');
  });

  it('keeps a # in a path that names a .pithy file', async () => {
    const r = await checkTemplate(
      `<template><Text aria-label="Copy it" /></template><script lang="ts">import { Text } from '@pithyjs/ui-kit';</script>`,
      '/app/Badge#1.pithy?v=1'
    );
    expect(r).toMatchObject({ checked: true, filename: '/app/Badge#1.pithy' });
    expect(r.findings.map(f => f.attr)).toEqual(['aria-label']);
  });

  it('says it did not check a file type the plugin skips', async () => {
    const r = await checkTemplate(mod('<Text as="strong" />'), 'notes.md');
    expect(r).toMatchObject({ checked: false, ok: false, findings: [] });
    expect(r.error).toMatch(/\.ts.*\.pithy/);
  });

  it('checks a .pithy single-file component', async () => {
    const r = await checkTemplate(
      `<template><Text aria-label="Copy install command" /></template><script lang="ts">import { Text } from '@pithyjs/ui-kit';</script>`,
      'Card.pithy'
    );
    expect(r.checked).toBe(true);
    expect(r.findings.map(f => [f.kind, f.attr])).toEqual([
      ['unparsed', 'aria-label'],
    ]);
  });

  it('says a .pithy check flags only values that do not parse', async () => {
    const r = await checkTemplate(
      `<template><Text as="strong" /></template><script lang="ts">import { Text } from '@pithyjs/ui-kit';</script>`,
      'Card.pithy'
    );
    expect(r).toMatchObject({ checked: true, ok: true, findings: [] });
    expect(r.note).toMatch(/\.pithy.*parse/);
    expect((await checkTemplate(mod('<Text />'), 'a.ts')).note).toBeUndefined();
  });

  it('reads no tsconfig.json from the folders above the filename', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pithy-mcp-'));
    writeFileSync(join(dir, 'tsconfig.json'), '{ not json');
    mkdirSync(join(dir, 'sub'));
    const r = await checkTemplate(
      `<template><Text aria-label="Copy install command" /></template><script lang="ts">import { Text } from '@pithyjs/ui-kit';</script>`,
      join(dir, 'sub', 'Card.pithy')
    );
    expect(r.error).toBeUndefined();
    expect(r.findings.map(f => f.attr)).toEqual(['aria-label']);
  });
});
