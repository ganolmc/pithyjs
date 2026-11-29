import { describe, it, expect, beforeEach } from 'vitest';
import { resolveIconSvg } from '../src/atoms/content/icon/resolveIconSvg';
import { registerIconSprite, clearIconRegistry } from '../src/icons/registry';
import {
  registerBuiltinIcon,
  getBuiltinIcon,
  hasBuiltinIcon,
  getBuiltinIconNames,
  resetBuiltinIcons,
} from '../src/icons/builtin';
import { BUILTIN_ICONS } from '../src/icons/builtin-icons';

/** A built-in placeholder renders a dashed circle + "?" — real icons do not. */
const isPlaceholder = (svg: SVGSVGElement) =>
  svg.querySelector('text')?.textContent === '?';

beforeEach(() => {
  clearIconRegistry();
  resetBuiltinIcons();
});

describe('built-in icon catalog', () => {
  it('exposes the default functional icons', () => {
    const names = getBuiltinIconNames();
    expect(names).toContain('copy');
    expect(names).toContain('check');
    expect(names).toContain('close');
    expect(names).toContain('chevron-down');
  });

  it('hasBuiltinIcon reflects the catalog', () => {
    expect(hasBuiltinIcon('copy')).toBe(true);
    expect(hasBuiltinIcon('definitely-not-an-icon')).toBe(false);
  });

  it('getBuiltinIcon returns undefined for empty/unknown names', () => {
    expect(getBuiltinIcon('')).toBeUndefined();
    expect(getBuiltinIcon('   ')).toBeUndefined();
    expect(getBuiltinIcon('definitely-not-an-icon')).toBeUndefined();
  });
});

describe('resolveIconSvg — built-in fallback', () => {
  // @codex:example pithy.ui-kit.icon-builtin-registry
  it('resolves a built-in icon with NO sprite registered at all', () => {
    const result = resolveIconSvg('copy');

    expect(result).not.toBeNull();
    expect(result!.missing).toBe(false);
    expect(result!.svg.tagName.toLowerCase()).toBe('svg');
    expect(isPlaceholder(result!.svg)).toBe(false);
    // Inline built-in — not a sprite reference
    expect(result!.svg.querySelector('use')).toBeNull();
  });

  it('resolves a built-in when a sprite is registered but lacks the name', () => {
    registerIconSprite('/sprite.svg', ['home']);

    const result = resolveIconSvg('copy');
    expect(result!.missing).toBe(false);
    expect(result!.svg.querySelector('use')).toBeNull();
  });

  it('lets the app sprite OVERRIDE a built-in of the same name', () => {
    registerIconSprite('/sprite.svg', ['copy'], {
      copy: { viewBox: '0 0 32 32' },
    });

    const result = resolveIconSvg('copy');
    expect(result!.missing).toBe(false);
    // Sprite wins — rendered as a <use> reference, not inline
    const useEl = result!.svg.querySelector('use');
    expect(useEl).not.toBeNull();
    expect(useEl!.getAttribute('href')).toBe('/sprite.svg#copy');
    expect(result!.svg.getAttribute('viewBox')).toBe('0 0 32 32');
  });

  it('still returns the placeholder when neither sprite nor built-in has it', () => {
    const result = resolveIconSvg('definitely-not-an-icon');
    expect(result!.missing).toBe(true);
    expect(isPlaceholder(result!.svg)).toBe(true);
  });

  it('marks built-in icons aria-hidden', () => {
    const result = resolveIconSvg('check');
    expect(result!.svg.getAttribute('aria-hidden')).toBe('true');
  });

  it('returns a fresh element each call so one icon can mount in many places', () => {
    const a = resolveIconSvg('copy')!.svg;
    const b = resolveIconSvg('copy')!.svg;

    expect(a).not.toBe(b);
    // ...but identical markup
    expect(a.outerHTML).toBe(b.outerHTML);
  });
});

describe('registerBuiltinIcon', () => {
  it('registers a custom built-in that then resolves', () => {
    // Deliberately a name no shipped catalog can claim — the fixture's whole
    // premise is that it starts unregistered.
    expect(resolveIconSvg('zz-test-glyph')!.missing).toBe(true);

    registerBuiltinIcon(
      'zz-test-glyph',
      '<svg viewBox="0 0 24 24"><path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z"/></svg>'
    );

    const result = resolveIconSvg('zz-test-glyph');
    expect(result!.missing).toBe(false);
    expect(result!.svg.querySelector('path')).not.toBeNull();
  });

  it('overrides an existing built-in', () => {
    registerBuiltinIcon(
      'copy',
      '<svg viewBox="0 0 24 24"><rect id="custom"/></svg>'
    );
    expect(resolveIconSvg('copy')!.svg.querySelector('#custom')).not.toBeNull();
  });

  it('is a no-op for empty name or empty markup', () => {
    registerBuiltinIcon('', '<svg viewBox="0 0 24 24"></svg>');
    registerBuiltinIcon('blank-icon', '   ');

    expect(hasBuiltinIcon('')).toBe(false);
    expect(hasBuiltinIcon('blank-icon')).toBe(false);
  });

  it('ignores markup that is not an <svg> root', () => {
    registerBuiltinIcon('not-svg', '<div>nope</div>');
    // Falls through to the placeholder rather than mounting a stray element
    const result = resolveIconSvg('not-svg');
    expect(result!.missing).toBe(true);
    expect(isPlaceholder(result!.svg)).toBe(true);
  });

  it('rejects markup containing executable SVG features', () => {
    // registerBuiltinIcon is public API, so markup may come from somewhere
    // less trustworthy than our own catalog. Each of these must fall through
    // to the placeholder rather than mounting something that can run.
    const executable: Array<[string, string]> = [
      [
        'evt-handler',
        '<svg viewBox="0 0 24 24" onload="globalThis.__pwn = 1"></svg>',
      ],
      [
        'nested-handler',
        '<svg viewBox="0 0 24 24"><circle cx="1" cy="1" r="1" onclick="globalThis.__pwn = 1"/></svg>',
      ],
      [
        'script-el',
        '<svg viewBox="0 0 24 24"><script>globalThis.__pwn = 1</script></svg>',
      ],
      [
        'foreign-object',
        '<svg viewBox="0 0 24 24"><foreignObject><img src="x" onerror="globalThis.__pwn = 1"/></foreignObject></svg>',
      ],
      [
        'js-url',
        '<svg viewBox="0 0 24 24"><a href="javascript:globalThis.__pwn = 1"><circle cx="1" cy="1" r="1"/></a></svg>',
      ],
      // No on* handler here, so this only passes if the element selector
      // itself matches — foreignObject can host arbitrary HTML.
      [
        'foreign-object-plain',
        '<svg viewBox="0 0 24 24"><foreignObject><div>arbitrary html</div></foreignObject></svg>',
      ],
    ];

    for (const [name, markup] of executable) {
      registerBuiltinIcon(name, markup);
      const result = resolveIconSvg(name);
      expect(isPlaceholder(result!.svg), `${name} should be rejected`).toBe(
        true
      );
      expect(result!.missing, `${name} should be reported missing`).toBe(true);
    }
  });

  it('still accepts ordinary static icon markup', () => {
    registerBuiltinIcon(
      'safe-icon',
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 4 L20 20"/></svg>'
    );

    const result = resolveIconSvg('safe-icon');
    expect(result!.missing).toBe(false);
    expect(result!.svg.querySelector('path')).not.toBeNull();
  });

  it('BUILTIN_ICONS is frozen so reset stays reliable', () => {
    expect(Object.isFrozen(BUILTIN_ICONS)).toBe(true);
  });

  it('resetBuiltinIcons restores the default catalog', () => {
    registerBuiltinIcon('temp-icon', '<svg viewBox="0 0 24 24"></svg>');
    expect(hasBuiltinIcon('temp-icon')).toBe(true);

    resetBuiltinIcons();

    expect(hasBuiltinIcon('temp-icon')).toBe(false);
    expect(hasBuiltinIcon('copy')).toBe(true);
  });
});
