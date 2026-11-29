/**
 * Layout taint — the mechanism that lets components measure freely on a server.
 *
 * These tests exist HERE rather than in `@pithyjs/ui-kit` on purpose. Under this
 * design a component genuinely does measure and genuinely does write the result;
 * nothing about it is SSR-aware, so there is nothing to assert about it. The
 * protection lives in this package, so this is where it is pinned.
 */

import { describe, it, expect } from 'vitest';
import { Window } from 'happy-dom';

import {
  findSuspiciousGeometry,
  installLayoutTaint,
  stripTaintedStyles,
} from '../layout-taint';

function tainted(): { window: Window; restore: () => void } {
  const window = new Window({ url: 'http://localhost' });
  const restore = installLayoutTaint(window);
  return { window, restore };
}

describe('installLayoutTaint()', () => {
  it('answers NaN for layout, where an untainted DOM answers a plausible 0', () => {
    const plain = new Window({ url: 'http://localhost' });
    const el = plain.document.createElement('div');
    plain.document.body.appendChild(el);

    // The lie this whole mechanism exists to remove.
    expect((el as unknown as { offsetWidth: number }).offsetWidth).toBe(0);

    const { window, restore } = tainted();
    try {
      const el2 = window.document.createElement('div');
      window.document.body.appendChild(el2);
      expect(
        Number.isNaN((el2 as unknown as { offsetWidth: number }).offsetWidth)
      ).toBe(true);
    } finally {
      restore();
    }
  });

  it('answers an EMPTY list for getClientRects, not a tainted one', () => {
    const { window, restore } = tainted();
    try {
      const el = window.document.createElement('div');
      window.document.body.appendChild(el);

      // The second standard "am I rendered?" idiom. A browser returns an empty
      // list for an element with no boxes, so `length === 0` must stay true —
      // tainting it to NaN would turn a working guard into one that falls
      // through, which is exactly the failure this module prevents.
      expect(el.getClientRects().length).toBe(0);
      expect(el.getClientRects().length === 0).toBe(true);
    } finally {
      restore();
    }
  });

  it('taints every field of a rect', () => {
    const { window, restore } = tainted();
    try {
      const el = window.document.createElement('div');
      const rect = el.getBoundingClientRect() as unknown as Record<
        string,
        number
      >;

      for (const field of ['width', 'height', 'top', 'left']) {
        expect(Number.isNaN(rect[field])).toBe(true);
      }
    } finally {
      restore();
    }
  });

  it('propagates through arithmetic, which is why no tracking is needed', () => {
    const { window, restore } = tainted();
    try {
      const el = window.document.createElement('div') as unknown as Record<
        string,
        number
      >;

      // The real expression from the Tabs indicator.
      const x = el.offsetLeft - el.clientWidth + el.offsetWidth;
      expect(Number.isNaN(x)).toBe(true);
    } finally {
      restore();
    }
  });

  it('reports offsetParent as null — the platform signal for "no box"', () => {
    const { window, restore } = tainted();
    try {
      const el = window.document.createElement('div');
      window.document.body.appendChild(el);

      // Not a trick: a browser reports null for a display:none subtree, and on
      // a server nothing has a box. Components that already branch on this take
      // their existing unrendered path.
      expect(
        (el as unknown as { offsetParent: unknown }).offsetParent
      ).toBeNull();
    } finally {
      restore();
    }
  });

  it('restores the original accessors', () => {
    const { window, restore } = tainted();
    const el = window.document.createElement('div');
    window.document.body.appendChild(el);

    restore();

    expect(
      Number.isNaN((el as unknown as { offsetWidth: number }).offsetWidth)
    ).toBe(false);
  });

  it('leaves value reads alone — those are correct on the server', () => {
    const { window, restore } = tainted();
    try {
      const root = window.document.documentElement;
      root.style.setProperty('--token', '7px');

      expect(
        (
          window as unknown as {
            getComputedStyle: (e: unknown) => CSSStyleDeclaration;
          }
        )
          .getComputedStyle(root)
          .getPropertyValue('--token')
          .trim()
      ).toBe('7px');
    } finally {
      restore();
    }
  });
});

/** Build a detached tree from HTML so the strip can walk real elements. */
function tree(html: string): { root: Element; html: () => string } {
  const window = new Window({ url: 'http://localhost' });
  const root = window.document.createElement('div');
  root.innerHTML = html;
  return { root: root as unknown as Element, html: () => root.innerHTML };
}

describe('stripTaintedStyles()', () => {
  it('removes a style attribute that is entirely measurement-derived', () => {
    const t = tree('<i style="inline-size: NaNpx;"></i>');
    stripTaintedStyles(t.root);
    expect(t.html()).toBe('<i></i>');
  });

  it('keeps untainted declarations alongside tainted ones', () => {
    const t = tree(
      '<i style="opacity: 1; inline-size: NaNpx; color: red;"></i>'
    );
    stripTaintedStyles(t.root);
    expect(t.html()).toContain('opacity: 1');
    expect(t.html()).toContain('color: red');
    expect(t.html()).not.toContain('NaN');
  });

  it('preserves custom properties, which are never measurements', () => {
    // SmartContainer writes --space-density-ratio during render and it must ship.
    const t = tree(
      '<i style="transform: translateX(NaNpx); --space-density-ratio: 1;"></i>'
    );
    stripTaintedStyles(t.root);
    expect(t.html()).toContain('--space-density-ratio: 1');
    expect(t.html()).not.toContain('NaN');
  });

  it('leaves untainted markup untouched', () => {
    const t = tree('<i style="color: red;"><b>x</b></i>');
    stripTaintedStyles(t.root);
    expect(t.html()).toContain('color: red');
    expect(t.html()).toContain('<b>x</b>');
  });

  it('never touches content outside a style attribute', () => {
    // The reason this walks the DOM instead of the serialized string: a regex
    // cannot tell an element's style attribute from the same characters inside
    // app-authored content, and renderToString accepts arbitrary markup.
    const t = tree(
      '<script>const s = \'style="width: NaNpx"\';</script><p>NaN is a number</p>'
    );
    stripTaintedStyles(t.root);

    expect(t.html()).toContain('style="width: NaNpx"');
    expect(t.html()).toContain('NaN is a number');
  });

  it('keeps a NaN that an author quoted deliberately', () => {
    const t = tree('<i style="content: \'NaN\'; color: red;"></i>');
    stripTaintedStyles(t.root);

    expect(t.html()).toContain('NaN');
    expect(t.html()).toContain('color: red');
  });

  it('the real Tabs indicator case: geometry goes, state stays', () => {
    const t = tree(
      '<span class="ui-tabs-indicator" aria-hidden="true" ' +
        'style="opacity: 0; inline-size: NaNpx; transform: translateX(NaNpx);"></span>'
    );
    stripTaintedStyles(t.root);

    expect(t.html()).toContain('opacity: 0');
    expect(t.html()).not.toContain('NaN');
  });

  it('cleans the root element itself, not only descendants', () => {
    const window = new Window({ url: 'http://localhost' });
    const root = window.document.createElement('div');
    root.setAttribute('style', 'inline-size: NaNpx;');

    stripTaintedStyles(root as unknown as Element);

    expect(root.getAttribute('style')).toBeNull();
  });
});

describe('stripTaintedStyles() reporting', () => {
  it('reports each dropped declaration, so the strip is never silent', () => {
    const dropped: string[] = [];
    const t = tree(
      '<i style="opacity: 1; inline-size: NaNpx; transform: translateX(NaNpx);"></i>'
    );
    stripTaintedStyles(t.root, d => dropped.push(d));

    expect(dropped).toHaveLength(2);
    expect(dropped.join(' ')).toContain('inline-size');
    expect(dropped.join(' ')).toContain('transform');
  });

  it('reports nothing when nothing is dropped', () => {
    const dropped: string[] = [];
    const t = tree('<i style="color: red;"></i>');
    stripTaintedStyles(t.root, d => dropped.push(d));

    expect(dropped).toEqual([]);
  });
});

describe('findSuspiciousGeometry()', () => {
  // The hole the taint cannot close: a comparison launders NaN back to a clean
  // number, so the output is indistinguishable from a legitimate zero. This is
  // a detector, not a fix — it reports and never throws.
  it.each([
    ['<i style="inline-size: 0px;">', 'inline-size: 0px'],
    ['<i style="block-size: 0;">', 'block-size: 0'],
    ['<i style="transform: translateX(0px);">', 'transform: translateX(0px)'],
    [
      '<i style="transform: translate(0px, 0px);">',
      'transform: translate(0px, 0px)',
    ],
    ['<html style="--app-header-offset: 0px;">', '--app-header-offset: 0px'],
  ])('flags %s', (html, expected) => {
    expect(findSuspiciousGeometry(html)).toContain(expected);
  });

  // Found by the detector's own first run against a real build: `width` matched
  // inside `min-width: 0`, the standard flexbox idiom. The property must start
  // at a declaration boundary.
  it.each([
    [
      '<i style="flex: 1 1 300px; min-width: 0;">',
      'the flexbox min-width idiom',
    ],
    ['<i style="min-height: 0;">', 'min-height'],
    ['<i style="max-width: 0;">', 'max-width'],
    ['<i style="opacity: 0;">', 'a zero that is not geometry'],
    ['<i style="inline-size: 42px;">', 'a real measurement'],
    ['<i style="--space-density-ratio: 0;">', 'a custom property'],
    ['<i class="a">', 'no style at all'],
  ])('does not flag %s (%s)', html => {
    expect(findSuspiciousGeometry(html)).toEqual([]);
  });

  it('reproduces the known laundering shape end to end', () => {
    // `publishHeaderOffset` reduces with `height > tallest`; NaN > 0 is false,
    // so `tallest` stays 0 and this clean value is what gets written.
    const publishers = [Number.NaN];
    let tallest = 0;
    for (const h of publishers) if (h > tallest) tallest = h;
    const html = `<html style="--app-header-offset: ${Math.round(tallest)}px;">`;

    // Nothing for the strip to find — that is the whole point of the hole.
    expect(html).not.toContain('NaN');
    expect(findSuspiciousGeometry(html)).toEqual(['--app-header-offset: 0px']);
  });
});
