import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { validatePidl } from './pidl.js';
import {
  scaffoldComponent,
  scaffoldRoute,
  takenComponentNames,
  type ScaffoldFile,
} from './scaffold.js';
import { checkTemplate } from './template.js';
import { repoKnowledge } from './test-support/repo.js';
import { checkTokens } from './tokens.js';

const byPath = (files: ScaffoldFile[]) =>
  Object.fromEntries(files.map(f => [f.path, f.contents]));

/** Every file must pass the checks this package's own tools run. */
async function expectClean(files: ScaffoldFile[]) {
  const names = (await repoKnowledge('public')).tokens.names;
  for (const f of files) {
    if (f.path.endsWith('.ts')) {
      const parsed = ts.transpileModule(f.contents, {
        fileName: f.path,
        reportDiagnostics: true,
        compilerOptions: { target: ts.ScriptTarget.ES2022 },
      });
      expect(
        (parsed.diagnostics ?? []).map(d =>
          ts.flattenDiagnosticMessageText(d.messageText, '\n')
        ),
        f.path
      ).toEqual([]);
      const r = await checkTemplate(f.contents, f.path);
      expect({ path: f.path, ...r }).toMatchObject({
        path: f.path,
        checked: true,
        ok: true,
        findings: [],
      });
    } else if (f.path.endsWith('.scss')) {
      expect({ path: f.path, ...checkTokens(f.contents, names) }).toMatchObject(
        { ok: true, issues: [] }
      );
    } else if (f.path.endsWith('.pidl.json')) {
      expect({ path: f.path, ...validatePidl(f.contents) }).toMatchObject({
        valid: true,
        errors: [],
      });
    }
  }
}

const componentTags = (code: string) =>
  [...code.matchAll(/<\/?([A-Z][A-Za-z]*)\b[^>]*>/g)].map(m => m[0]);

describe('scaffoldRoute', () => {
  // @codex:example pithy.mcp.scaffold
  it('writes page.ts under src/routes, with no + prefix', async () => {
    const { files } = scaffoldRoute('/blog/[slug]');
    expect(files.map(f => f.path)).toEqual(['src/routes/blog/[slug]/page.ts']);
    expect(files[0].contents).toMatch(/export default function BlogSlugPage\(/);
    await expectClean(files);
  });

  it('adds loader.ts and layout.ts on request, and the page reads the loader', async () => {
    const { files } = scaffoldRoute('products', { loader: true, layout: true });
    const out = byPath(files);
    expect(Object.keys(out)).toEqual([
      'src/routes/products/page.ts',
      'src/routes/products/loader.ts',
      'src/routes/products/layout.ts',
    ]);
    expect(out['src/routes/products/loader.ts']).toMatch(
      /export const loader: LoaderFunction<ProductsData>/
    );
    expect(out['src/routes/products/page.ts']).toMatch(/from '\.\/loader'/);
    expect(out['src/routes/products/layout.ts']).toContain('@routerOutlet');
    await expectClean(files);
  });

  it('maps the root path to src/routes/page.ts and keeps groups', () => {
    expect(scaffoldRoute('/').files[0].path).toBe('src/routes/page.ts');
    expect(scaffoldRoute('(mkt)/about').files[0].path).toBe(
      'src/routes/(mkt)/about/page.ts'
    );
    expect(scaffoldRoute('docs/[...rest]').files[0].path).toBe(
      'src/routes/docs/[...rest]/page.ts'
    );
  });

  it('rejects segments the router scanner would not read as intended', () => {
    for (const bad of [
      '../etc',
      '+page',
      'a/page.pithy',
      'Foo Bar',
      'a//b/[x',
      '[1x]',
    ]) {
      expect(() => scaffoldRoute(bad), bad).toThrow(/segment/);
    }
  });
});

describe('scaffoldRoute identifiers and catch-alls', () => {
  it('prefixes identifiers for routes that start with a digit', async () => {
    for (const path of ['/404', '/2026/release', '/(marketing)/123']) {
      const { files } = scaffoldRoute(path, { loader: true, layout: true });
      for (const f of files)
        expect(f.contents, `${path} ${f.path}`).not.toMatch(
          /(?:function|interface|<|type \{ ) ?\d/
        );
      await expectClean(files);
    }
    expect(scaffoldRoute('/404').files[0].contents).toMatch(
      /export default function Route404Page\(/
    );
  });

  it('rejects a catch-all that another URL segment follows', () => {
    for (const bad of ['/docs/[...rest]/edit', '/[...path]/admin']) {
      expect(() => scaffoldRoute(bad), bad).toThrow(/catch-all/);
    }
    expect(scaffoldRoute('/docs/[...rest]/(g)').files[0].path).toBe(
      'src/routes/docs/[...rest]/(g)/page.ts'
    );
  });

  it('rejects a param name used twice', () => {
    for (const bad of ['/blog/[slug]/[slug]', '/[id]/(g)/[...id]']) {
      expect(() => scaffoldRoute(bad), bad).toThrow(/twice/);
    }
  });

  it('names a param route after its param, never Home', async () => {
    const page = (p: string) => scaffoldRoute(p).files[0].contents;
    expect(page('/[_]')).toMatch(/export default function ParamPage\(/);
    expect(page('/[__]/x')).toMatch(/export default function ParamXPage\(/);
    expect(page('/')).toMatch(/export default function HomePage\(/);
    await expectClean(scaffoldRoute('/[_]', { loader: true }).files);
  });
});

describe('scaffoldComponent', () => {
  it('writes a ui-kit composed component, its SCSS and its PIDL spec', async () => {
    const { files } = scaffoldComponent('ProfileCard');
    const out = byPath(files);
    expect(Object.keys(out)).toEqual([
      'src/components/ProfileCard/ProfileCard.ts',
      'src/components/ProfileCard/profile-card.scss',
      'src/components/ProfileCard/profile-card.pidl.json',
    ]);
    const ts = out['src/components/ProfileCard/ProfileCard.ts'];
    expect(ts).toMatch(/return html`/);
    expect(ts).toMatch(/from '@pithyjs\/ui-kit'/);
    for (const tag of componentTags(ts)) expect(tag).toMatch(/\/>$/);
    expect(
      JSON.parse(out['src/components/ProfileCard/profile-card.pidl.json'])
    ).toMatchObject({
      id: 'ui.profile-card',
      name: 'ProfileCard',
      level: 'molecule',
    });
    await expectClean(files);
  });

  it('writes a section with a heading and its own level', async () => {
    const { files } = scaffoldComponent('PricingSection', 'section');
    const ts = files[0].contents;
    expect(ts).toMatch(/<Heading level="2"/);
    expect(JSON.parse(files[2].contents).level).toBe('section');
    await expectClean(files);
  });

  it('kebab-cases an acronym as separate words', () => {
    const { files } = scaffoldComponent('FAQSection', 'section');
    expect(files.map(f => f.path)).toEqual([
      'src/components/FAQSection/FAQSection.ts',
      'src/components/FAQSection/faq-section.scss',
      'src/components/FAQSection/faq-section.pidl.json',
    ]);
  });

  it('rejects a name that is not PascalCase', () => {
    for (const bad of ['profileCard', 'Profile-Card', '', 'X'.repeat(80)]) {
      expect(() => scaffoldComponent(bad), bad).toThrow(/PascalCase/);
    }
  });

  it('refuses a name that is already a ui-kit component', async () => {
    const taken = (await repoKnowledge('public')).components.map(c => c.name);
    expect(taken).toContain('Card');
    for (const name of ['Card', 'Button']) {
      expect(() => scaffoldComponent(name, 'atom', taken), name).toThrow(
        /already a @pithyjs\/ui-kit export/
      );
    }
    expect(() => scaffoldComponent('ProfileTile', 'atom', taken)).not.toThrow();
  });

  it('refuses a ui-kit export that has no PIDL spec', async () => {
    const k = await repoKnowledge('public');
    const taken = takenComponentNames(k);
    for (const name of [
      'Show',
      'For',
      'NavLink',
      'ErrorBoundary',
      'Lazy',
      'Card',
    ]) {
      expect(() => scaffoldComponent(name, 'atom', taken), name).toThrow(
        /already a @pithyjs\/ui-kit/
      );
    }
    // Types are not component names.
    expect(taken).not.toContain('TextProps');
    expect(() => scaffoldComponent('ProfileTile', 'atom', taken)).not.toThrow();
  });

  it('writes the border style as a token', () => {
    const scss = scaffoldComponent('ProfileCard').files[1].contents;
    expect(scss).toMatch(
      /border: var\(--border-width-thin\) var\(--border-style-solid\)/
    );
  });

  it('never touches the filesystem', () => {
    const src = readFileSync(new URL('./scaffold.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/['"](node:)?fs(\/promises)?['"]/);
    expect(src).not.toMatch(/writeFile|mkdir/);
  });
});
