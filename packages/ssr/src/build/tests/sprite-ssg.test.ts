import { describe, it, expect, vi } from 'vitest';
import { loadSpriteForSsg, clearSpriteForSsg } from '../sprite-ssg.js';
import { finalizePageHtml } from '../vite-ssg.js';
import {
  createSpriteBundle,
  EMPTY_SPRITE_BUNDLE,
  SPRITE_BLOCK_ATTR,
  SPRITE_FRAGMENT_PREFIX,
} from '@pithyjs/shared/sprite';

const SPRITE_URL = '/@pithy-icons-sprite.svg';

const SPRITE = `<svg xmlns="http://www.w3.org/2000/svg">
<symbol id="pithy-mark" viewBox="0 0 24 24"><path d="M1 1"/></symbol>
<symbol id="lock" viewBox="0 0 24 24"><rect x="3" y="11"/></symbol>
</svg>`;

interface FakeVite {
  ssrLoadModule: (id: string) => Promise<Record<string, unknown>>;
}

function fakeVite(
  overrides: Record<string, Record<string, unknown> | Error> = {}
): {
  vite: FakeVite;
  registerIconSprite: ReturnType<typeof vi.fn>;
  clearIconRegistry: ReturnType<typeof vi.fn>;
} {
  const registerIconSprite = vi.fn();
  const clearIconRegistry = vi.fn();
  const modules: Record<string, Record<string, unknown> | Error> = {
    'virtual:pithy-icons': {
      SPRITE_URL,
      ICON_NAMES: ['pithy-mark', 'lock'],
      ICON_META: { 'pithy-mark': { viewBox: '0 0 24 24', tags: [] } },
    },
    'virtual:pithy-icons/sprite': { SPRITE_CONTENT: SPRITE },
    '@pithyjs/ui-kit/icons': { registerIconSprite, clearIconRegistry },
    ...overrides,
  };

  return {
    registerIconSprite,
    clearIconRegistry,
    vite: {
      ssrLoadModule: async (id: string) => {
        const mod = modules[id];
        if (mod === undefined) throw new Error(`no module ${id}`);
        if (mod instanceof Error) throw mod;
        return mod;
      },
    },
  };
}

describe('loadSpriteForSsg', () => {
  // @codex:example pithy.ssr.build.sprite-ssg
  it('registers the sprite into the SSR-side icon registry and returns its symbols', async () => {
    const { vite, registerIconSprite } = fakeVite();

    const bundle = await loadSpriteForSsg(vite);

    // Registration is what makes `resolveIconSvg()` emit `<use href>` at all —
    // `src/main.ts` never runs server-side, so without this every sprite icon
    // renders the dashed-circle placeholder.
    expect(registerIconSprite).toHaveBeenCalledWith(
      SPRITE_URL,
      ['pithy-mark', 'lock'],
      { 'pithy-mark': { viewBox: '0 0 24 24', tags: [] } }
    );
    expect([...bundle.symbols.keys()].sort()).toEqual(['lock', 'pithy-mark']);
  });

  it('records the sprite URL so a foreign <use> cannot be repointed at it', async () => {
    const { vite } = fakeVite();
    expect([...(await loadSpriteForSsg(vite)).urlKeys]).toEqual([
      '@pithy-icons-sprite.svg',
    ]);
  });

  it('returns an empty bundle when the app has no icons plugin', async () => {
    const { vite, registerIconSprite } = fakeVite({
      'virtual:pithy-icons': new Error('Failed to resolve import'),
    });

    expect((await loadSpriteForSsg(vite)).symbols.size).toBe(0);
    expect(registerIconSprite).not.toHaveBeenCalled();
  });

  it('does NOT register when the sprite text module is unavailable', async () => {
    // Registering is what makes SSR emit `<use href="SPRITE_URL#name">`. With
    // no sprite text there is nothing to inline those against, and static
    // output does not ship the sprite file — so registering here would turn a
    // load failure into dangling references and empty icons on a build that
    // reported success. Better to leave the registry empty and let the icons
    // fall back to built-ins or the visible placeholder.
    const logs: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation(m => {
      logs.push(String(m));
    });

    const { vite, registerIconSprite } = fakeVite({
      'virtual:pithy-icons/sprite': new Error('not found'),
    });

    expect((await loadSpriteForSsg(vite)).symbols.size).toBe(0);
    spy.mockRestore();

    expect(registerIconSprite).not.toHaveBeenCalled();
    // ...and it says so, rather than failing quietly.
    expect(logs.join('\n')).toMatch(/no <symbol> could be parsed/i);
  });

  it('tolerates a missing ui-kit registry', async () => {
    const { vite } = fakeVite({
      '@pithyjs/ui-kit/icons': new Error('not resolvable'),
    });

    // Symbols are still returned — a page rendered without registration simply
    // has no `<use>` to rewrite, and nothing throws.
    expect((await loadSpriteForSsg(vite)).symbols.size).toBe(2);
  });

  it('does not register when the sprite declares no icons', async () => {
    const { vite, registerIconSprite } = fakeVite({
      'virtual:pithy-icons': { SPRITE_URL, ICON_NAMES: [], ICON_META: {} },
    });

    await loadSpriteForSsg(vite);
    expect(registerIconSprite).not.toHaveBeenCalled();
  });

  it('does not register when SPRITE_URL is empty', async () => {
    const { vite, registerIconSprite } = fakeVite({
      'virtual:pithy-icons': {
        SPRITE_URL: '',
        ICON_NAMES: ['lock'],
        ICON_META: {},
      },
    });

    await loadSpriteForSsg(vite);
    expect(registerIconSprite).not.toHaveBeenCalled();
  });
});

describe('clearSpriteForSsg', () => {
  // @codex:example pithy.ssr.build.sprite-ssg
  it('releases the module-singleton registry the build wrote to', async () => {
    const { vite, clearIconRegistry } = fakeVite();
    await loadSpriteForSsg(vite);
    await clearSpriteForSsg(vite);
    expect(clearIconRegistry).toHaveBeenCalledTimes(1);
  });

  it('is a no-op when the UI Kit is not resolvable', async () => {
    const { vite } = fakeVite({
      '@pithyjs/ui-kit/icons': new Error('not resolvable'),
    });
    await expect(clearSpriteForSsg(vite)).resolves.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// The SSG wiring itself. `buildSSG()` cannot run in CI, so the two properties
// an end-to-end build would have caught are pinned here instead: the ordering
// relative to makeLinksRelative, and that no dev-virtual sprite path survives
// into an emitted document in *either* mode.
// ---------------------------------------------------------------------------

describe('finalizePageHtml', () => {
  const bundle = createSpriteBundle([{ url: SPRITE_URL, text: SPRITE }]);

  const page = (body: string) =>
    `<!DOCTYPE html><html><head></head><body>${body}</body></html>`;

  const iconPage = page(
    `<a href="/about">a</a><svg><use href="${SPRITE_URL}#lock"></use></svg>`
  );

  // @codex:example pithy.ssr.build.vite-ssg
  it('static mode leaves no non-fragment <use href> in the emitted page', () => {
    const { html } = finalizePageHtml(iconPage, '/', {
      relativeLinks: true,
      hydrate: false,
      sprite: bundle,
    });

    const external = [
      ...html.matchAll(/<use\b[^>]*?(?:xlink:)?href="([^"]*)"/g),
    ]
      .map(m => m[1])
      .filter(href => !href.startsWith('#'));

    expect(external).toEqual([]);
    // …and every fragment resolves to a symbol that is present.
    expect(html).toContain(`href="#${SPRITE_FRAGMENT_PREFIX}lock"`);
    expect(html).toContain(`id="${SPRITE_FRAGMENT_PREFIX}lock"`);
    expect(html).toContain(SPRITE_BLOCK_ATTR);
  });

  // @codex:example pithy.ssr.build.vite-ssg
  it('runs AFTER makeLinksRelative — the href it sees is already rebased', () => {
    // The registered URL is root-absolute; by the time inlining runs, the page
    // contains the relative form. Matching had to survive that rewrite, and
    // asserting against the pre-rebase URL is the false negative that once made
    // this bug read as fixed.
    const { html } = finalizePageHtml(iconPage, '/deep/page', {
      relativeLinks: true,
      hydrate: false,
      sprite: bundle,
    });

    expect(html).toContain(`href="#${SPRITE_FRAGMENT_PREFIX}lock"`);
    expect(html.includes('pithy-icons-sprite.svg#')).toBe(false);
  });

  // @codex:example pithy.ssr.build.vite-ssg
  it('hydrate mode inlines too — a prerendered page owns its icons', () => {
    // This used to be gated off, on the theory that the client build emits the
    // hashed sprite so hydrate output could keep the external reference. True
    // of the client bundle, false of the prerendered document: the URL these
    // pages carry comes from the app's module-scope
    // `registerIconSprite(SPRITE_URL, …)`, loaded through the SSG's *dev* Vite
    // server, so it is the dev virtual path — a route no build ever emits.
    const { html, missingIcons } = finalizePageHtml(iconPage, '/', {
      relativeLinks: true,
      hydrate: true,
      sprite: bundle,
    });

    expect(html).toContain(`href="#${SPRITE_FRAGMENT_PREFIX}lock"`);
    expect(html).toContain(`id="${SPRITE_FRAGMENT_PREFIX}lock"`);
    expect(html).toContain(SPRITE_BLOCK_ATTR);
    expect(missingIcons).toEqual([]);
  });

  // The regression itself, stated as the property rather than as one URL: no
  // `@pithy-*` dev-virtual path may survive into an emitted document, in either
  // mode. Shipping one is two 404s a page load and a blank brand mark until
  // hydrate() discards the DOM — and permanently blank with JS off.
  for (const [label, hydrate] of [
    ['static', false],
    ['hydrate', true],
  ] as const) {
    // @codex:example pithy.ssr.build.vite-ssg
    it(`${label} mode emits no dev-virtual @pithy- path`, () => {
      // Both the page root and a nested route: the nested one is where the
      // rebase turns the href into `../@pithy-icons-sprite.svg`, so a check
      // written against the root-absolute form alone would miss it.
      for (const routePath of ['/', '/login', '/a/b/c']) {
        const { html } = finalizePageHtml(iconPage, routePath, {
          relativeLinks: true,
          hydrate,
          sprite: bundle,
        });

        expect(html).not.toContain('@pithy-');

        // And nothing external is left pointing anywhere at all.
        const external = [
          ...html.matchAll(/<use\b[^>]*?(?:xlink:)?href="([^"]*)"/g),
        ]
          .map(m => m[1])
          .filter(href => !href.startsWith('#'));
        expect(external).toEqual([]);
      }
    });
  }

  it('still reports missing icons when the sprite parsed to no symbols', () => {
    // The suppressed case: SSR emitted `<use href>` but the sprite carried no
    // symbols. Returning early on an empty bundle would drop the diagnostic as
    // well as the inlining, so a dangling reference would reach a published
    // page on a build that reported success.
    const emptied = createSpriteBundle([
      { url: SPRITE_URL, text: '<svg></svg>' },
    ]);
    expect(emptied.symbols.size).toBe(0);
    expect(emptied.urlKeys.size).toBeGreaterThan(0);

    const { missingIcons } = finalizePageHtml(iconPage, '/', {
      relativeLinks: true,
      hydrate: false,
      sprite: emptied,
    });

    expect(missingIcons.length).toBeGreaterThan(0);
  });

  it('reports icons the sprite does not define instead of swallowing them', () => {
    const { html, missingIcons } = finalizePageHtml(
      page(`<svg><use href="${SPRITE_URL}#nope"></use></svg>`),
      '/',
      { relativeLinks: true, hydrate: false, sprite: bundle }
    );

    expect(missingIcons).toEqual(['nope']);
    expect(html).not.toContain(SPRITE_BLOCK_ATTR);
  });

  it('is a no-op with an empty sprite', () => {
    const relativeOnly = finalizePageHtml(iconPage, '/', {
      relativeLinks: true,
      hydrate: false,
      sprite: EMPTY_SPRITE_BUNDLE,
    });
    expect(relativeOnly.html).not.toContain(SPRITE_BLOCK_ATTR);
  });

  it('honours relativeLinks: false', () => {
    const { html } = finalizePageHtml(iconPage, '/deep/page', {
      relativeLinks: false,
      hydrate: false,
      sprite: bundle,
    });
    expect(html).toContain('href="/about"');
    expect(html).toContain(`href="#${SPRITE_FRAGMENT_PREFIX}lock"`);
  });
});
