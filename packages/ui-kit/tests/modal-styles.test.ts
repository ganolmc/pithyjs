// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { compileStylesEntry } from './helpers/styles-entry';

const bodyOf = (css: string, selector: string): string => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  const open = css.indexOf('{', at);
  return css.slice(open + 1, css.indexOf('}', open));
};

/** Every body written for `selector`, including those inside @media. */
const bodiesOf = (css: string, selector: string): string => {
  const out: string[] = [];
  let at = 0;
  const find = `${selector} {`;
  while ((at = css.indexOf(find, at)) !== -1) {
    const before = css[at - 1];
    if (before === '\n' || before === ' ') {
      const open = at + find.length - 1;
      out.push(css.slice(open + 1, css.indexOf('}', open)));
    }
    at += find.length;
  }
  return out.join('\n');
};

describe('@pithyjs/ui-kit/styles: Modal', () => {
  let css: string;

  beforeAll(async () => {
    css = await compileStylesEntry();
  }, 20000);

  // The -rgb tokens hold comma channels ("0, 0, 0"), so the slash form is
  // invalid and the backdrop paints nothing.
  it('dims with the comma form of the overlay channels', () => {
    expect(bodyOf(css, '.ui-modal-backdrop')).toMatch(
      /background:\s*rgba\(var\(--color-overlay-rgb\),\s*0\.55\)/
    );
    expect(css).not.toMatch(/-rgb\)\s*\//);
  });

  it('docks the end placement to the inline-end edge at full height', () => {
    const backdrop = bodyOf(css, '.ui-modal-backdrop[data-placement=end]');
    expect(backdrop).toMatch(/justify-content:\s*flex-end/);
    expect(backdrop).toMatch(/align-items:\s*stretch/);
    const dialog = bodyOf(
      css,
      '.ui-modal-backdrop[data-placement=end] > .ui-modal'
    );
    expect(dialog).toMatch(/max-block-size:\s*none/);
    expect(dialog).toMatch(/border-radius:\s*0/);
  });

  it('fades with the design-system keyframes, in and out', () => {
    expect(bodiesOf(css, '.ui-modal-backdrop')).toMatch(
      /animation:\s*var\(--motion-animation-fade-in\)/
    );
    expect(bodiesOf(css, '.ui-modal')).toMatch(
      /animation:\s*var\(--motion-animation-fade-scale-in\)/
    );
    const closing = bodiesOf(css, '.ui-modal-backdrop[data-state=closing]');
    expect(closing).toMatch(/pointer-events:\s*none/);
    expect(closing).toMatch(
      /animation:\s*var\(--motion-animation-fade-out\)[^;]*forwards/
    );
  });

  // emphasized overshoots (y2 1.2): a full-width drawer visibly bounces.
  it('slides the drawer without overshoot, and out again on close', () => {
    const drawer = bodiesOf(
      css,
      '.ui-modal-backdrop[data-placement=end] > .ui-modal'
    );
    expect(drawer).toMatch(
      /animation:\s*ui-modal-drawer-in [^;]*var\(--motion-easing-entrance\)/
    );
    expect(
      bodiesOf(
        css,
        '.ui-modal-backdrop[data-placement=end][data-state=closing] > .ui-modal'
      )
    ).toMatch(/animation:\s*ui-modal-drawer-out [^;]*forwards/);
    const modalRules = css
      .split('}')
      .filter(rule => /\.ui-modal[\s{.[>]/.test(rule));
    expect(modalRules.join('}')).not.toContain('--motion-easing-emphasized');
  });

  // The listbox portals to <body>, out of the Modal's stacking context.
  it('lifts a Select dropdown opened in a Modal above it', () => {
    expect(bodyOf(css, '.ui-select-dropdown[data-in-modal]')).toMatch(
      /--_select-dropdown-z:\s*calc\(var\(--z-modal\) \+ 1\)/
    );
    expect(bodyOf(css, '.ui-select-dropdown')).toMatch(
      /z-index:\s*var\(--_select-dropdown-z\)/
    );
  });
});
