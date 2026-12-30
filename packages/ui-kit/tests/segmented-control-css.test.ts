import { describe, it, expect } from 'vitest';
import { compileScss, ruleBody } from './helpers/compiled-scss';

const css = compileScss(
  'atoms/actions/segmented-control/segmented-control.scss'
);

/** The contents of every block that `prelude` opens, joined. */
const inside = (prelude: string): string => {
  let out = '';
  for (let at = css.indexOf(prelude); at > -1; ) {
    const start = css.indexOf('{', at) + 1;
    let end = start;
    for (let depth = 1; depth > 0; end++) {
      if (css[end] === '{') depth++;
      else if (css[end] === '}') depth--;
    }
    out += css.slice(start, end - 1);
    at = css.indexOf(prelude, end);
  }
  return out;
};

const MOTION_OK = '@media(prefers-reduced-motion: no-preference)';
const FORCED = '@media(forced-colors: active)';
const BUSY = '.ui-segmented-control-option[aria-busy=true]';
const BAR = `${BUSY}::after`;

const animations = (sheet: string) => sheet.match(/animation[\w-]*:/g) ?? [];

describe('SegmentedControl loading bar styles', () => {
  it('runs only when motion is allowed', () => {
    expect(ruleBody(inside(MOTION_OK), BAR)).toEqual([
      expect.stringMatching(
        /^animation:ui-segmented-control-loading .*infinite$/
      ),
    ]);
    expect(animations(css)).toEqual(animations(inside(MOTION_OK)));
  });

  it('rests along the whole lower edge when it does not run', () => {
    const bar = ruleBody(css, BAR);
    expect(bar).toEqual(
      expect.arrayContaining(['content:""', 'position:absolute', 'inset:0'])
    );
    expect(bar.find(d => d.startsWith('background:'))).toMatch(
      /center bottom\/100% .* no-repeat$/
    );
    // Any of these outside the keyframes would shrink or shift the resting bar.
    expect(
      bar.filter(d => /^(inline-size|width|transform|background-)/.test(d))
    ).toEqual([]);
  });

  it('crosses from the start edge to the end edge in both directions', () => {
    expect(ruleBody(css, BUSY)).toContain('--_segmented-loading-run: 1');
    expect(ruleBody(css, `${BUSY}:dir(rtl)`)).toEqual([
      '--_segmented-loading-run: -1',
    ]);
    const steps = inside('@keyframes ui-segmented-control-loading');
    const x = (step: string) =>
      ruleBody(steps, step).find(d => d.startsWith('background-position-x'));
    // At full width a percentage position would not move it.
    for (const step of ['from', 'to']) {
      expect(ruleBody(steps, step).join()).toContain('background-size:40% ');
    }
    expect(x('from')).toMatch(/50% - var\(--_segmented-loading-run\)/);
    expect(x('to')).toMatch(/50% \+ var\(--_segmented-loading-run\)/);
  });

  it('is painted below the label', () => {
    expect(ruleBody(css, BUSY)).toContain('isolation:isolate');
    expect(ruleBody(css, BAR)).toContain('z-index:var(--z-below)');
  });

  it('clips nothing, so the label and the size of the control stay whole', () => {
    expect(css).not.toMatch(/overflow|clip-path|contain:/);
  });

  it('takes the label color in forced colors', () => {
    expect(ruleBody(inside(FORCED), BAR)).toEqual(['color:inherit']);
    expect(ruleBody(css, BAR).join()).toContain(
      'linear-gradient(currentColor, currentColor)'
    );
  });

  it('is thin enough to clear the label, at rest and while it runs', () => {
    const thickness = 'min(var(--border-width-medium), var(--space-xs) / 2)';
    expect(css.split(thickness)).toHaveLength(4); // the bar and both keyframes
  });

  it('gives a small control room for the bar whether or not it is loading', () => {
    const rule = ruleBody(
      css,
      '.ui-segmented-control[data-size=sm][data-loadable] .ui-segmented-control-option'
    );
    expect(rule).toContain('line-height:var(--control-line-height)');
    expect(rule).toContain(
      'padding-block-end:calc(var(--space-xs) + var(--border-width-hairline))'
    );
  });
});
