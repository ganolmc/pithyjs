import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import {
  optimizeIcon,
  generateSprite,
  extractViewBox,
  extractSvgInner,
  extractRootAttrs,
} from '../src/iconsPlugin/optimize';
import { pithyIcons } from '../src/iconsPlugin/plugin';
import {
  VIRTUAL_MODULE_ID,
  RESOLVED_VIRTUAL_MODULE_ID,
} from '../src/iconsPlugin/types';

/* ------------------------------------------------------------------ */
/*  SVG Optimization                                                   */
/* ------------------------------------------------------------------ */

describe('optimizeIcon', () => {
  it('strips XML PI and DOCTYPE', () => {
    const raw = `<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "..."><svg viewBox="0 0 24 24"><path d="M10 10"/></svg>`;
    const result = optimizeIcon(raw, 'test');
    expect(result.inner).not.toContain('<?xml');
    expect(result.inner).not.toContain('<!DOCTYPE');
  });

  it('strips metadata elements', () => {
    const raw = `<svg viewBox="0 0 24 24"><title>Icon</title><desc>An icon</desc><metadata><rdf/></metadata><path d="M10 10"/></svg>`;
    const result = optimizeIcon(raw, 'test');
    expect(result.inner).not.toContain('<title>');
    expect(result.inner).not.toContain('<desc>');
    expect(result.inner).not.toContain('<metadata>');
    expect(result.inner).toContain('<path d="M10 10"/>');
  });

  it('strips editor-specific attributes', () => {
    const raw = `<svg viewBox="0 0 24 24" xmlns:inkscape="http://example.com" inkscape:version="1.0"><path id="p1" class="cls-1" data-name="Layer 1" d="M10 10"/></svg>`;
    const result = optimizeIcon(raw, 'test');
    expect(result.inner).not.toContain('inkscape');
    // id is preserved — needed for url(#id) references (gradients, clip paths)
    expect(result.inner).toContain('id="p1"');
    // class is preserved — needed for <style>-based SVGs
    expect(result.inner).toContain('class="cls-1"');
    expect(result.inner).not.toContain('data-name');
  });

  it('strips XML comments', () => {
    const raw = `<svg viewBox="0 0 24 24"><!-- comment --><path d="M10 10"/></svg>`;
    const result = optimizeIcon(raw, 'test');
    expect(result.inner).not.toContain('<!--');
  });

  // @codex:example pithy.vite-plugin-icons
  it('enforces currentColor on fill', () => {
    const raw = `<svg viewBox="0 0 24 24"><path fill="#333" d="M10 10"/></svg>`;
    const result = optimizeIcon(raw, 'test');
    expect(result.inner).toContain('fill="currentColor"');
    expect(result.inner).not.toContain('#333');
  });

  it('enforces currentColor on stroke', () => {
    const raw = `<svg viewBox="0 0 24 24"><path stroke="rgb(0,0,0)" d="M10 10"/></svg>`;
    const result = optimizeIcon(raw, 'test');
    expect(result.inner).toContain('stroke="currentColor"');
    expect(result.inner).not.toContain('rgb(0,0,0)');
  });

  it('preserves fill=none and stroke=none', () => {
    const raw = `<svg viewBox="0 0 24 24"><circle fill="none" stroke="none" r="10"/></svg>`;
    const result = optimizeIcon(raw, 'test');
    expect(result.inner).toContain('fill="none"');
    expect(result.inner).toContain('stroke="none"');
  });

  it('skips currentColor enforcement when disabled', () => {
    const raw = `<svg viewBox="0 0 24 24"><path fill="#f00" d="M10 10"/></svg>`;
    const result = optimizeIcon(raw, 'test', { enforceCurrentColor: false });
    expect(result.inner).toContain('fill="#f00"');
  });

  it('extracts viewBox', () => {
    const raw = `<svg viewBox="0 0 20 20"><path d="M0 0"/></svg>`;
    const result = optimizeIcon(raw, 'test');
    expect(result.viewBox).toBe('0 0 20 20');
  });

  it('falls back to 0 0 24 24 when no viewBox', () => {
    const raw = `<svg width="24" height="24"><path d="M0 0"/></svg>`;
    const result = optimizeIcon(raw, 'test');
    expect(result.viewBox).toBe('0 0 24 24');
  });

  it('uses filename as symbol ID', () => {
    const result = optimizeIcon(
      `<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>`,
      'arrow-left'
    );
    expect(result.id).toBe('arrow-left');
  });

  it('applies prefix to symbol ID', () => {
    const result = optimizeIcon(
      `<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>`,
      'arrow-left',
      { prefix: 'icon-' }
    );
    expect(result.id).toBe('icon-arrow-left');
  });

  // @codex:example pithy.vite-plugin-icons
  it('sanitizes unsafe characters in icon name', () => {
    const result = optimizeIcon(
      `<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>`,
      'icon#with?special>chars'
    );
    expect(result.id).toBe('icon-with-special-chars');
    expect(result.tags).toEqual(['icon', 'with', 'special', 'chars']);
  });

  it('derives search tags from filename', () => {
    const result = optimizeIcon(
      `<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>`,
      'arrow-up-right'
    );
    expect(result.tags).toEqual(['arrow', 'up', 'right']);
  });

  it('handles underscores in filename for tags', () => {
    const result = optimizeIcon(
      `<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>`,
      'chevron_down'
    );
    expect(result.tags).toEqual(['chevron', 'down']);
  });
});

/* ------------------------------------------------------------------ */
/*  extractViewBox                                                     */
/* ------------------------------------------------------------------ */

describe('extractViewBox', () => {
  it('extracts viewBox from SVG string', () => {
    expect(extractViewBox('<svg viewBox="0 0 32 32">')).toBe('0 0 32 32');
  });

  it('returns fallback when no viewBox', () => {
    expect(extractViewBox('<svg>')).toBe('0 0 24 24');
  });
});

/* ------------------------------------------------------------------ */
/*  extractSvgInner                                                    */
/* ------------------------------------------------------------------ */

describe('extractSvgInner', () => {
  it('extracts content between svg tags', () => {
    const svg = '<svg viewBox="0 0 24 24"><path d="M10 10"/></svg>';
    expect(extractSvgInner(svg)).toBe('<path d="M10 10"/>');
  });

  it('handles multiline SVG', () => {
    const svg = `<svg viewBox="0 0 24 24">
  <path d="M10 10"/>
  <circle r="5"/>
</svg>`;
    const inner = extractSvgInner(svg);
    expect(inner).toContain('<path d="M10 10"/>');
    expect(inner).toContain('<circle r="5"/>');
  });
});

/* ------------------------------------------------------------------ */
/*  extractRootAttrs                                                   */
/* ------------------------------------------------------------------ */

describe('extractRootAttrs', () => {
  it('extracts fill and stroke from root svg', () => {
    const svg =
      '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path/></svg>';
    expect(extractRootAttrs(svg)).toBe('fill="none" stroke="currentColor"');
  });

  it('extracts stroke-width, stroke-linecap, stroke-linejoin', () => {
    const svg =
      '<svg stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path/></svg>';
    expect(extractRootAttrs(svg)).toBe(
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
    );
  });

  it('returns empty string when no presentational attrs', () => {
    const svg =
      '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path/></svg>';
    expect(extractRootAttrs(svg)).toBe('');
  });

  it('ignores non-presentational attributes', () => {
    const svg =
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none"><path/></svg>';
    expect(extractRootAttrs(svg)).toBe('fill="none"');
  });
});

/* ------------------------------------------------------------------ */
/*  Sprite Generation                                                  */
/* ------------------------------------------------------------------ */

describe('generateSprite', () => {
  // @codex:example pithy.vite-plugin-icons
  it('generates a valid SVG sprite', () => {
    const icons = [
      optimizeIcon('<svg viewBox="0 0 24 24"><path d="M1"/></svg>', 'search'),
      optimizeIcon('<svg viewBox="0 0 24 24"><path d="M2"/></svg>', 'home'),
    ];

    const sprite = generateSprite(icons);

    expect(sprite).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(sprite).toContain('<symbol id="search" viewBox="0 0 24 24">');
    expect(sprite).toContain('<symbol id="home" viewBox="0 0 24 24">');
    expect(sprite).toContain('</symbol>');
    expect(sprite).toContain('</svg>');
  });

  it('generates empty sprite for zero icons', () => {
    const sprite = generateSprite([]);
    expect(sprite).toContain('<svg');
    expect(sprite).toContain('</svg>');
    expect(sprite).not.toContain('<symbol');
  });

  it('preserves inner content in symbols', () => {
    const icons = [
      optimizeIcon(
        '<svg viewBox="0 0 24 24"><path d="M10 10"/><circle r="5"/></svg>',
        'complex'
      ),
    ];

    const sprite = generateSprite(icons);
    expect(sprite).toContain('<path d="M10 10"/>');
    expect(sprite).toContain('<circle r="5"/>');
  });

  it('includes root presentational attrs on symbols', () => {
    const icons = [
      optimizeIcon(
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1"/></svg>',
        'stroke-icon'
      ),
    ];

    const sprite = generateSprite(icons);
    expect(sprite).toContain(
      '<symbol id="stroke-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">'
    );
  });

  it('applies prefix to symbol IDs', () => {
    const icons = [
      optimizeIcon('<svg viewBox="0 0 24 24"><path d="M1"/></svg>', 'search', {
        prefix: 'ico-',
      }),
    ];

    const sprite = generateSprite(icons);
    expect(sprite).toContain('id="ico-search"');
  });
});

/* ------------------------------------------------------------------ */
/*  Security hardening                                                 */
/* ------------------------------------------------------------------ */

describe('security hardening', () => {
  it('falls back viewBox when it contains injection attempt', () => {
    const svg = `<svg viewBox='0 0 24 24" onload="alert(1)'><path d="M0 0"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.viewBox).toBe('0 0 24 24');
  });

  it('strips <script> tags without closing tag (safety net)', () => {
    const svg = `<svg viewBox="0 0 24 24"><script>alert(1)<path d="M0 0"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).not.toContain('<script');
    expect(result.inner).not.toContain('alert');
  });

  it('strips matched <script> tags normally', () => {
    const svg = `<svg viewBox="0 0 24 24"><script>alert(1)</script><path d="M0 0"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).not.toContain('<script');
    expect(result.inner).not.toContain('alert');
  });

  it('escapes id and viewBox in generateSprite output', () => {
    const sprite = generateSprite([
      {
        id: 'safe-id',
        viewBox: '0 0 24 24',
        inner: '<path/>',
        rootAttrs: '',
        tags: [],
      },
    ]);
    expect(sprite).toContain('id="safe-id"');
    expect(sprite).toContain('viewBox="0 0 24 24"');
  });

  it('strips single-quoted editor attributes', () => {
    const raw = `<svg viewBox="0 0 24 24"><path data-name='Layer 1' d="M10 10"/></svg>`;
    const result = optimizeIcon(raw, 'test');
    expect(result.inner).not.toContain('data-name');
  });

  it('preserves colors inside <defs> blocks', () => {
    const svg = `<svg viewBox="0 0 24 24"><defs><linearGradient id="g1"><stop offset="0%" stop-color="#ff0000"/></linearGradient></defs><path fill="#333" d="M0 0"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    // fill on path gets replaced
    expect(result.inner).toContain('fill="currentColor"');
    // color inside defs is preserved
    expect(result.inner).toContain('#ff0000');
  });

  it('preserves gradient stops in defs when enforcing currentColor', () => {
    const svg = `<svg viewBox="0 0 24 24"><defs><radialGradient id="rg"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient></defs><circle fill="url(#rg)" r="10"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).toContain('#fff');
    expect(result.inner).toContain('#000');
  });

  it('strips inline event handler attributes (onload)', () => {
    const svg = `<svg viewBox="0 0 24 24"><image onload="alert(1)" href="x.png"/><path d="M0 0"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).not.toContain('onload');
    expect(result.inner).not.toContain('alert');
    expect(result.inner).toContain('<path d="M0 0"/>');
  });

  it('strips inline event handler attributes (onclick, onerror)', () => {
    const svg = `<svg viewBox="0 0 24 24"><rect onclick="alert(1)" onerror="alert(2)" width="10"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).not.toContain('onclick');
    expect(result.inner).not.toContain('onerror');
    expect(result.inner).toContain('width="10"');
  });

  it('strips single-quoted event handlers', () => {
    const svg = `<svg viewBox="0 0 24 24"><rect onload='alert(1)' width="10"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).not.toContain('onload');
  });

  it("strips href='javascript:...' attributes", () => {
    const svg = `<svg viewBox="0 0 24 24"><a href="javascript:alert(1)"><text>click</text></a></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).not.toContain('javascript' + ':');
    expect(result.inner).toContain('<text>click</text>');
  });

  it("strips xlink:href='javascript:...' attributes", () => {
    const svg = `<svg viewBox="0 0 24 24"><a xlink:href="javascript:void(0)"><rect/></a></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).not.toContain('javascript' + ':');
  });

  it('preserves legitimate href attributes', () => {
    const svg = `<svg viewBox="0 0 24 24"><use href="#icon-ref"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).toContain('href="#icon-ref"');
  });
});

/* ------------------------------------------------------------------ */
/*  Real-world SVG samples                                             */
/* ------------------------------------------------------------------ */

describe('real-world SVG optimization', () => {
  it('handles Heroicons-style SVG', () => {
    const heroicon = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
  <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
</svg>`;

    const result = optimizeIcon(heroicon, 'search');
    expect(result.viewBox).toBe('0 0 24 24');
    expect(result.inner).toContain('stroke-linecap');
    // Root presentational attrs preserved for <symbol> inheritance
    expect(result.rootAttrs).toContain('fill="none"');
    expect(result.rootAttrs).toContain('stroke="currentColor"');
    expect(result.rootAttrs).toContain('stroke-width="1.5"');
  });

  it('handles Feather-style SVG with hardcoded stroke on children', () => {
    const feather = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" fill="none" stroke="#333"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke="#333"/></svg>`;

    const result = optimizeIcon(feather, 'search');
    // stroke on child elements gets replaced with currentColor
    expect(result.inner).toContain('stroke="currentColor"');
    expect(result.inner).not.toContain('#333');
    // fill="none" on child elements is preserved
    expect(result.inner).toContain('fill="none"');
  });

  it('handles Material-style SVG with hardcoded fill on children', () => {
    const material = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960"><path fill="#5f6368" d="M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56Z"/></svg>`;

    const result = optimizeIcon(material, 'search');
    expect(result.viewBox).toBe('0 -960 960 960');
    expect(result.inner).toContain('fill="currentColor"');
    expect(result.inner).not.toContain('#5f6368');
  });

  it('preserves fill=url(#...) references', () => {
    const svg = `<svg viewBox="0 0 24 24"><defs><linearGradient id="g1"><stop offset="0%" stop-color="#ff0"/></linearGradient></defs><circle fill="url(#g1)" r="10"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).toContain('fill="url(#g1)"');
  });

  it('preserves stroke=url(#...) references', () => {
    const svg = `<svg viewBox="0 0 24 24"><defs><linearGradient id="g1"><stop offset="0%" stop-color="#ff0"/></linearGradient></defs><circle stroke="url(#g1)" fill="none" r="10"/></svg>`;
    const result = optimizeIcon(svg, 'test');
    expect(result.inner).toContain('stroke="url(#g1)"');
  });
});

/* ------------------------------------------------------------------ */
/*  Plugin hooks                                                       */
/* ------------------------------------------------------------------ */

describe('pithyIcons plugin hooks', () => {
  const tmpDir = join(__dirname, '__tmp_icons__');

  beforeEach(() => {
    mkdirSync(tmpDir, { recursive: true });
    writeFileSync(
      join(tmpDir, 'search.svg'),
      '<svg viewBox="0 0 24 24"><path d="M10 10"/></svg>'
    );
    writeFileSync(
      join(tmpDir, 'home.svg'),
      '<svg viewBox="0 0 24 24"><path d="M5 5"/></svg>'
    );
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  function createPlugin() {
    const plugin = pithyIcons({ dir: tmpDir });
    // Simulate Vite's configResolved with minimal config
    (plugin as any).configResolved({
      root: '/',
      base: '/',
      command: 'serve',
    });
    return plugin;
  }

  describe('resolveId', () => {
    it('resolves virtual:pithy-icons to prefixed ID', () => {
      const plugin = createPlugin();
      const result = (plugin as any).resolveId(VIRTUAL_MODULE_ID);
      expect(result).toBe(RESOLVED_VIRTUAL_MODULE_ID);
    });

    it('returns null for non-matching IDs', () => {
      const plugin = createPlugin();
      expect((plugin as any).resolveId('some-other-module')).toBeNull();
    });
  });

  describe('load', () => {
    it('generates virtual module with SPRITE_URL, ICON_NAMES, ICON_META', () => {
      const plugin = createPlugin();
      // Trigger scan via buildStart
      (plugin as any).buildStart.call({ emitFile: () => null });

      const code = (plugin as any).load(RESOLVED_VIRTUAL_MODULE_ID);
      expect(code).toContain('export const SPRITE_URL');
      expect(code).toContain('export const ICON_NAMES');
      expect(code).toContain('export const ICON_META');
      expect(code).toContain('"home"');
      expect(code).toContain('"search"');
    });

    it('returns null for non-matching IDs', () => {
      const plugin = createPlugin();
      expect((plugin as any).load('some-other-id')).toBeNull();
    });

    it('includes icon metadata with viewBox and tags', () => {
      const plugin = createPlugin();
      (plugin as any).buildStart.call({ emitFile: () => null });

      const code = (plugin as any).load(RESOLVED_VIRTUAL_MODULE_ID);
      // Parse ICON_META from the generated code
      expect(code).toContain('"viewBox"');
      expect(code).toContain('"0 0 24 24"');
      expect(code).toContain('"tags"');
    });

    it('includes HMR self-accept with re-registration callback in dev mode', () => {
      const plugin = createPlugin();
      (plugin as any).buildStart.call({ emitFile: () => null });

      const code = (plugin as any).load(RESOLVED_VIRTUAL_MODULE_ID);
      expect(code).toContain('import.meta.hot');
      expect(code).toContain('import.meta.hot.accept(');
      expect(code).toContain('registerIconSprite');
    });

    it('does not include HMR accept in build mode', () => {
      const plugin = pithyIcons({ dir: tmpDir });
      (plugin as any).configResolved({
        root: '/',
        base: '/',
        command: 'build',
      });
      (plugin as any).buildStart.call({
        emitFile: () => 'asset-id',
      });

      const code = (plugin as any).load(RESOLVED_VIRTUAL_MODULE_ID);
      expect(code).not.toContain('import.meta.hot');
    });
  });

  describe('buildStart', () => {
    it('scans icons directory and populates cache', () => {
      const plugin = createPlugin();
      (plugin as any).buildStart.call({ emitFile: () => null });

      // Verify by loading the virtual module — should contain both icons
      const code = (plugin as any).load(RESOLVED_VIRTUAL_MODULE_ID);
      expect(code).toContain('"home"');
      expect(code).toContain('"search"');
    });

    it('emits sprite asset in build mode', () => {
      const plugin = pithyIcons({ dir: tmpDir });
      (plugin as any).configResolved({
        root: '/',
        base: '/',
        command: 'build',
      });

      let emittedSource: string | undefined;
      (plugin as any).buildStart.call({
        emitFile: (opts: { source?: string }) => {
          emittedSource = opts.source;
          return 'asset-id';
        },
      });

      expect(emittedSource).toBeDefined();
      expect(emittedSource).toContain('<svg');
      expect(emittedSource).toContain('<symbol id="home"');
      expect(emittedSource).toContain('<symbol id="search"');
    });

    it('invalidates cache between builds', () => {
      const plugin = createPlugin();
      (plugin as any).buildStart.call({ emitFile: () => null });

      // Add a new icon
      writeFileSync(
        join(tmpDir, 'star.svg'),
        '<svg viewBox="0 0 24 24"><path d="M12 2"/></svg>'
      );

      // Second build should pick up the new icon
      (plugin as any).buildStart.call({ emitFile: () => null });
      const code = (plugin as any).load(RESOLVED_VIRTUAL_MODULE_ID);
      expect(code).toContain('"star"');
    });
  });
});
