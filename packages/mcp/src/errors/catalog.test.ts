import { describe, expect, it } from 'vitest';

import { checkTemplate } from '../template.js';
import { readRepoFile, repoKnowledge } from '../test-support/repo.js';
import { ERROR_CATALOG, explainError } from './catalog.js';

describe('ERROR_CATALOG', () => {
  it('cites, for every entry, a file that really emits the message', () => {
    expect(ERROR_CATALOG.length).toBeGreaterThan(10);
    for (const e of ERROR_CATALOG) {
      expect(readRepoFile(e.source.file), e.id).toContain(e.source.text);
      expect(e.sample, e.id).toContain(e.source.text);
      expect(e.pattern.test(e.sample), e.id).toBe(true);
    }
  });

  it('copies the router taxonomy as error-codes.ts declares it', () => {
    const file = 'packages/router/src/router/features/errors/error-codes.ts';
    const text = readRepoFile(file);
    const enumValue = (enumName: string, member: string) =>
      new RegExp(`${member} = '([^']+)'`).exec(
        text.slice(text.indexOf(`export enum ${enumName}`))
      )![1];
    const router = ERROR_CATALOG.filter(e => e.source.file === file);
    expect(router.length).toBe(19);
    for (const e of router) {
      const block = new RegExp(
        `\\[RouterErrorCode\\.${e.id}\\]: \\{([\\s\\S]*?)\\n  \\}`
      ).exec(text)![1];
      const severity = /severity: ErrorSeverity\.(\w+)/.exec(block)![1];
      const strategy = /defaultStrategy: ErrorRecoveryStrategy\.(\w+)/.exec(
        block
      )![1];
      expect(e.facts, e.id).toEqual({
        severity: enumValue('ErrorSeverity', severity),
        recommendedRecovery: enumValue('ErrorRecoveryStrategy', strategy),
        retryable: /retryable: true/.test(block),
        userMessage: /userMessage:\s*(['"])(.*)\1,/.exec(block)![2],
      });
    }
  });

  it('has unique ids', () => {
    const ids = ERROR_CATALOG.map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('explainError', () => {
  // @codex:example pithy.mcp.errors
  it('explains the message the vite plugin really prints', async () => {
    const { findings } = await checkTemplate(
      "import { html } from '@pithyjs/core';\nimport { Text } from '@pithyjs/ui-kit';\nexport const v = () => html`<Text aria-label=\"Copy install command\" />`;\n",
      'src/page.ts'
    );
    expect(findings).toHaveLength(1);
    const r = explainError(await repoKnowledge('public'), findings[0].message);
    expect(r).toMatchObject({
      found: true,
      id: 'component-attribute-expression',
    });
    if (r.found) {
      expect(r.citations).toEqual([
        { file: 'packages/template-transform/src/babelPlugin/babelPlugin.ts' },
      ]);
    }
  });

  it('matches a router code by name or by its user message', async () => {
    const k = await repoKnowledge('public');
    expect(
      explainError(k, 'RouterError: LOADER_TIMEOUT after 5000ms')
    ).toMatchObject({
      found: true,
      id: 'LOADER_TIMEOUT',
    });
    expect(explainError(k, 'Circular redirect detected')).toMatchObject({
      found: true,
      id: 'CIRCULAR_REDIRECT',
    });
  });

  it('says it has no explanation rather than inventing one', async () => {
    const r = explainError(
      await repoKnowledge('public'),
      'TypeError: frobnicate is not a function'
    );
    expect(r).toMatchObject({
      found: false,
      message: expect.stringMatching(/no known explanation/i),
    });
    expect(r).not.toHaveProperty('explanation');
    expect(Array.isArray((r as { related: unknown[] }).related)).toBe(true);
  });

  it('does not match a router user message inside an unrelated message', async () => {
    const k = await repoKnowledge('public');
    for (const message of [
      'Error: An unexpected error occurred while fetching /api',
      'fetch: Failed to load data from API (500)',
      'Page not found: /favicon.ico',
    ]) {
      expect(explainError(k, message).found, message).toBe(false);
    }
    expect(explainError(k, '  Page not found ')).toMatchObject({
      found: true,
      id: 'ROUTE_NOT_FOUND',
    });
  });

  it('presents recovery as the taxonomy recommendation, not router behavior', async () => {
    const k = await repoKnowledge('public');
    for (const code of ['GUARD_EXECUTION_ERROR', 'ROUTE_NOT_FOUND']) {
      const r = explainError(k, `RouterError [${code}]`);
      expect(r.found).toBe(true);
      if (!r.found) continue;
      expect(r.explanation, code).not.toMatch(
        /by default (redirects|shows|retries|throws)/
      );
      expect(r.explanation, code).toMatch(/recommends/);
      expect(r.facts).toMatchObject({
        recommendedRecovery: expect.any(String),
      });
    }
    // The one recommendation the router acts on itself.
    expect(
      readRepoFile('packages/router/src/router/features/outlet/errors.ts')
    ).toContain('strategy === ErrorRecoveryStrategy.SILENT_FAIL');
  });
});
