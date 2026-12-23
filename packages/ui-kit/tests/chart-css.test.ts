import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sass from 'sass';
import {
  MIN_VISIBLE_BAR_PERCENT,
  LINE_AREA_PLOT_HEIGHT,
  LINE_AREA_VIEWBOX_WIDTH,
  LINE_PLOT_HEIGHT,
  LINE_VIEWBOX_WIDTH,
  LINE_STROKE_WIDTH,
  LINE_DOT_RADIUS,
} from '../src/atoms/data/chart/geometry';
import { CAPTIONLESS_CHART_SIZES } from '../src/atoms/data/chart/types';

/**
 * Invariants that only exist in COMPILED CSS.
 *
 * Everything here is a property of the cascade or of a rule's shape, which no
 * jsdom test can see: jsdom applies no stylesheets, so a component test can
 * assert an element's classes and attributes and never whether the rules hanging
 * off them do anything. Both bugs below shipped green suites.
 *
 * ## 1. A centre label must never have a size its drawing cannot override.
 *
 * Three revisions of this rule, each wrong in a way the one before it hid:
 *
 *   1. Absolute `@container` rungs, unqualified. `@container` contributes
 *      NOTHING to specificity, so `.ui-donut-total` at (0,1,0) lost to
 *      `.ui-donut[data-size='lg'] .ui-donut-total` at (0,3,0) — and `md` is the
 *      only size with no such rule to lose to, so `md` was the only size that
 *      ever stepped. Measured at 96px: md 14px, lg 24px, sm 16px.
 *
 *   2. Rungs qualified by `[data-size]` and expressed as fractions of each
 *      size's cap. That fixed the score and left the AXIS wrong: the cap is not
 *      what a label has to fit inside. `lg` stepped down with 132px of
 *      clearance while `md` at the same width kept a bigger label over a
 *      smaller ring, so asking for the larger size produced smaller text. It
 *      also put `sm`'s caption rung at 5.33rem, below the 6rem floor charts
 *      stop at, so `sm` stopped dropping its caption at all.
 *
 *      And the version of this file written for it asserted only that
 *      `[data-size]` was present. After (2), the container rule and the size
 *      step were the IDENTICAL selector — specificity tied, source order alone
 *      decided, and nothing checked order. Moving the include above the size
 *      steps would have restored bug (1) with the suite green.
 *
 *   3. `clamp(floor, Ncqi, ceiling)`. The size step's ceiling and the drawing's
 *      constraint are now one declaration, so there is no cascade left to lose
 *      and no schedule to get wrong.
 *
 * So the assertion is on the SHAPE of the rule, not on a tiebreak that no
 * longer exists: every declaration that sets a label's `font-size` must carry
 * the container-relative term. A rule that sets a bare size is one that pins
 * the label independently of the drawing, which is the whole family of bugs
 * above.
 *
 * ## 2. A size whose caption is inert must be the size TypeScript says it is.
 *
 * `CAPTIONLESS_CHART_SIZES` mirrors two numbers that live only in SCSS — the
 * caption-drop threshold and the per-size caps — and drives a DEV warning. A
 * mirror nothing checks is a warning that quietly becomes a lie, so both
 * directions are asserted against the compiled stylesheet.
 *
 * ## 3. A loading key must not still answer questions about the last poll.
 *
 * The key keeps its box while loading so the chart does not resize when data
 * arrives. The first attempt blanked its text with `color: transparent`, which
 * is invisible and still THERE — selectable with the mouse, findable with
 * Ctrl+F. `visibility: hidden` takes it out of both while keeping the box.
 *
 * ## Why this compiles the SCSS
 *
 * Nesting, `@use` namespaces, mixins and interpolation all mean the source text
 * and the emitted rule are different strings. Sass is the parser that gets that
 * right; same reasoning as `sections-entrance-gating.test.ts`.
 */

const ROOT = path.resolve(__dirname, '..');

/** Resolve workspace `@pithyjs/*` imports to source, as the build does. */
const workspaceImporter: sass.FileImporter<'sync'> = {
  findFileUrl(url) {
    if (!url.startsWith('@pithyjs/')) return null;
    const rest = url.slice('@pithyjs/'.length);
    const slash = rest.indexOf('/');
    const pkg = slash === -1 ? rest : rest.slice(0, slash);
    const sub = slash === -1 ? '' : rest.slice(slash);
    const roots: Record<string, string> = {
      'design-system': '../design-system/src',
      'ui-kit': './src',
    };
    const root = roots[pkg];
    if (!root) return null;
    // Reconstructed with the GLOBAL URL: under vitest, `node:url`'s class
    // belongs to another realm and Sass rejects it with "must return a URL".
    return new URL(pathToFileURL(path.resolve(ROOT, root + sub)).href);
  },
};

const compile = (file: string): string =>
  sass.compile(path.resolve(ROOT, file), {
    style: 'expanded',
    importers: [workspaceImporter],
  }).css;

/**
 * One `{ selector, body }` per selector in `css` whose text includes `part`.
 *
 * A grouped selector list is split, so a rule written for three classes at once
 * is three entries and an exact-match assertion still works. Matching on
 * `[^{}]` rather than line shapes is what makes that possible: Sass wraps a
 * long group across lines, and the line-anchored version this replaced silently
 * found NOTHING for the skeleton rules while reporting a green suite.
 */
function rulesFor(
  css: string,
  part: string
): Array<{ selector: string; body: string }> {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  return rules.flatMap(m =>
    m[1]
      .split(',')
      .map(sel => sel.trim())
      .filter(sel => sel.length > 0 && sel.includes(part))
      .map(selector => ({ selector, body: m[2] }))
  );
}

/**
 * `css` with every at-rule block starting `prefix` removed, braces balanced.
 *
 * Brace-counted rather than regex-matched. The version this replaced handled
 * exactly one level of nesting, so wrapping a declaration in a second at-rule
 * made the strip silently match NOTHING — and a test whose job is to prove a
 * declaration is inside a block passes trivially when the block it strips is
 * still there.
 */
function withoutAtRule(css: string, prefix: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const start = css.indexOf(prefix, at);
    if (start === -1) return out + css.slice(at);
    out += css.slice(at, start);
    let depth = 0;
    let i = css.indexOf('{', start);
    for (; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}' && (depth -= 1) === 0) break;
    }
    at = i + 1;
  }
}

const LABELS = [
  [
    'donut',
    'src/atoms/data/donut/donut.scss',
    '.ui-donut-total',
    '.ui-donut-caption',
  ],
  [
    'gauge',
    'src/atoms/data/gauge/gauge.scss',
    '.ui-gauge-percent',
    '.ui-gauge-caption',
  ],
] as const;

describe('chart centre labels are sized by their drawing', () => {
  for (const [name, file, label, caption] of LABELS) {
    describe(name, () => {
      const css = compile(file);
      const labelRules = rulesFor(css, label);
      const sized = labelRules.filter(r => /font-size\s*:/.test(r.body));

      it('emits label rules at all', () => {
        // Guards every assertion below: an empty list would make them vacuous,
        // and a renamed class or a changed output style would produce one.
        expect(sized.length).toBeGreaterThanOrEqual(3);
      });

      it('sets no font-size that the container cannot override', () => {
        const pinned = sized
          .filter(r => !/\d+(\.\d+)?cqi/.test(r.body))
          .map(r => `${r.selector} { ${r.body.trim()} }`);
        expect(pinned).toEqual([]);
      });

      it('gives every size step a ceiling, and three DIFFERENT ones', () => {
        // Asserting the rules merely exist is not enough: three identical
        // ceilings would pass while `size` silently stopped meaning anything.
        // `md` takes the unqualified base rule.
        const ceilings = new Map<string, string>();
        for (const rule of sized) {
          // The ceiling is the LAST var() inside the clamp. `[^)]` cannot be
          // used to skip the first two arguments — they are themselves var()
          // calls, so the first `)` is not the clamp's.
          const token = /clamp\(.*,\s*(var\(--font-size-[a-z0-9]+\))\s*\)/.exec(
            rule.body
          );
          expect(token, `no clamp ceiling in: ${rule.selector}`).not.toBeNull();
          const size =
            /\[data-size=([a-z]+)\]/.exec(rule.selector)?.[1] ?? 'md';
          ceilings.set(size, token![1]);
        }
        expect([...ceilings.keys()].sort()).toEqual(['lg', 'md', 'sm']);
        expect(new Set(ceilings.values()).size).toBe(3);
      });

      it('drops the caption on one threshold shared by every size', () => {
        // Per-size caption rungs put `sm`'s below the floor charts stop at, so
        // `sm` never dropped its caption: measured at 96px, a `sm` gauge
        // caption was 103px wide over a 96px drawing. A sentence's minimum
        // width has nothing to do with how big the chart was asked to be.
        const dropped = rulesFor(css, caption).filter(r =>
          /display\s*:\s*none/.test(r.body)
        );
        expect(dropped).toHaveLength(1);
        expect(dropped[0].selector).toBe(caption);
      });
    });
  }
});

describe('a loading key states nothing', () => {
  const css = compile('src/atoms/data/chart/_chart-base.scss');
  const skeleton = rulesFor(css, '.ui-chart-legend-name').filter(
    r =>
      r.selector.includes("data-status='ready'") ||
      r.selector.includes('data-status=ready')
  );

  it('emits the non-ready key rules', () => {
    // Guards the two assertions below against a renamed class or selector.
    expect(skeleton.length).toBeGreaterThanOrEqual(2);
  });

  it('hides the text rather than only decolouring it', () => {
    const text = skeleton.filter(r => !r.selector.includes('::before'));
    expect(text.length).toBeGreaterThanOrEqual(1);
    for (const rule of text) {
      // `color: transparent` leaves the words selectable and findable, so a
      // loading chart went on answering questions about the previous poll.
      expect(rule.body).not.toMatch(/color\s*:\s*transparent/);
      expect(rule.body).toMatch(/visibility\s*:\s*hidden/);
    }
  });

  it('draws the bar on a child, which can opt back into visibility', () => {
    const bars = skeleton.filter(r => r.selector.includes('::before'));
    expect(bars.length).toBeGreaterThanOrEqual(1);
    for (const rule of bars) {
      // A hidden element's own background is hidden with it; a child may opt
      // back in, which is why the bar is a pseudo-element and not the span.
      expect(rule.body).toMatch(/visibility\s*:\s*visible/);
      expect(rule.body).toMatch(/background-color\s*:/);
    }
  });
});

describe('CAPTIONLESS_CHART_SIZES matches the stylesheet', () => {
  // A component stylesheet, not the partial: `caption-drop` is a mixin, so the
  // threshold only exists in CSS where a component calls it. `@use` folds the
  // partial's own rules in, so the caps come along with it.
  const css = compile('src/atoms/data/donut/donut.scss');

  /** `rem` value of the single `@container` threshold that drops a caption. */
  const captionDropRem = (): number => {
    const found = [
      ...css.matchAll(/@container[^{]*\(max-width:\s*([\d.]+)rem\)/g),
    ];
    expect(found).toHaveLength(1);
    return Number(found[0][1]);
  };

  /** `rem` cap per size step, read from the `--_chart-cap` each one sets. */
  const capsRem = (): Map<string, number> => {
    const caps = new Map<string, number>();
    for (const rule of rulesFor(css, '.ui-chart[data-size=')) {
      const size = /\[data-size=([a-z]+)\]/.exec(rule.selector)?.[1];
      const cap = /--_chart-cap:\s*([\d.]+)rem/.exec(rule.body)?.[1];
      if (size && cap) caps.set(size, Number(cap));
    }
    return caps;
  };

  it('reads a threshold and every cap', () => {
    // Guards the assertion below against a silently empty scrape, which would
    // make "no size is inert" trivially agree with an empty constant.
    expect(captionDropRem()).toBeGreaterThan(0);
    expect([...capsRem().keys()].sort()).toEqual(['lg', 'md', 'sm']);
  });

  it('lists exactly the sizes whose cap never clears the threshold', () => {
    // `max-width` is inclusive, so a cap EQUAL to the threshold is captionless
    // at every width — precisely the `sm` case the DEV warning exists for.
    // Asserted in BOTH directions: moving either number in the stylesheet
    // without moving the constant is a red test, not a warning that has
    // quietly become a lie.
    const drop = captionDropRem();
    const inert = [...capsRem().entries()]
      .filter(([, cap]) => cap <= drop)
      .map(([size]) => size)
      .sort();
    expect(inert).toEqual([...CAPTIONLESS_CHART_SIZES].sort());
  });
});

/* ------------------------------------------------------------------ */
/*  Rectangular charts                                                 */
/* ------------------------------------------------------------------ */
//
// `<Bars>` and `<StackedBar>` are DOM, not SVG, and that changes what only the
// compiled stylesheet can verify. Three things, each of which passes vitest and
// stylelint while being broken:
//
//   1. The per-size inline CAPS in `_chart-base.scss` are written
//      `.ui-chart[data-size='md']` — (0,2,0). A bar chart has to clear that cap
//      (its width is its SCALE, not its size), and a one- or two-class selector
//      either loses outright or merely TIES and depends on `@use` order. A tie
//      is the bug `chart-css` was written for the first time: the suite was
//      green while source order alone decided the outcome.
//
//   2. `forced-color-adjust: none` in the shared partial selects
//      `.ui-chart-graphic > svg`. There is no `<svg>` in either of these
//      charts, so the rule that keeps colour-as-data from being flattened
//      reaches them only if each restates it. Nothing in a jsdom test can see
//      that: jsdom applies no stylesheets and emulates no forced-colors mode.
//
//   3. `background-colors()` is a mixin over the palette. Whether it was
//      actually invoked for a DOM mark — and for every slot, not the first — is
//      a property of the emitted rules, not of the source line calling it.

const RECTANGULAR = [
  ['bars', 'src/atoms/data/bars/bars.scss', '.ui-bars', '.ui-bars-fill'],
  [
    'stacked-bar',
    'src/atoms/data/stacked-bar/stacked-bar.scss',
    '.ui-stacked-bar',
    '.ui-stacked-bar-segment',
  ],
] as const;

/**
 * Class-level specificity of a selector — the `b` of `(a, b, c)`.
 *
 * Enough to compare these rules, which use no ids: every `.class`, `[attr]`
 * and `:pseudo-class` scores one. `::pseudo-element` is excluded (it is a `c`),
 * which is why the colons are matched singly.
 */
function classSpecificity(selector: string): number {
  const parts = selector.match(
    /\.[\w-]+|\[[^\]]*\]|(?<!:):[\w-]+(\([^)]*\))?/g
  );
  return parts === null ? 0 : parts.length;
}

describe('a bar chart clears the inline cap it must not obey', () => {
  const base = compile('src/atoms/data/chart/_chart-base.scss');

  /** Highest class-specificity among the per-size cap rules. */
  const capRuleScore = Math.max(
    ...rulesFor(base, '.ui-chart[data-size=').map(r =>
      classSpecificity(r.selector)
    )
  );

  it('reads the per-size cap rules it has to beat', () => {
    // Guards both assertions below: an empty scrape would make "outscores the
    // caps" trivially true against nothing at all.
    expect(rulesFor(base, '.ui-chart[data-size=')).toHaveLength(3);
    expect(capRuleScore).toBeGreaterThanOrEqual(2);
  });

  for (const [name, file, root] of RECTANGULAR) {
    describe(name, () => {
      const css = compile(file);
      const clearing = rulesFor(css, root).filter(r =>
        /--_chart-cap:\s*none/.test(r.body)
      );

      it('clears the cap exactly once', () => {
        expect(clearing).toHaveLength(1);
        // …and drops `max-inline-size` with it, since the cap is read there.
        expect(clearing[0].body).toMatch(/max-inline-size:\s*none/);
      });

      it('does so with a selector that OUTSCORES the caps, not one that ties', () => {
        // A tie leaves the outcome to `@use` order in `styles/index.scss`,
        // which is a different file that nothing stops anyone reordering.
        expect(classSpecificity(clearing[0].selector)).toBeGreaterThan(
          capRuleScore
        );
      });
    });
  }
});

describe('a DOM mark keeps its colour in forced-colors', () => {
  for (const [name, file, , mark] of RECTANGULAR) {
    describe(name, () => {
      const css = compile(file);

      it('paints every palette slot onto the mark', () => {
        // Both families, not just the first: `mark-colors` loops the semantic
        // colours and the categorical slots separately, and a mixin invoked
        // with the wrong property emits neither.
        const painted = rulesFor(css, mark).filter(r =>
          /background-color:\s*var\(--color-/.test(r.body)
        );
        expect(painted.length).toBeGreaterThanOrEqual(13);
        expect(
          painted.some(r => r.selector.includes('data-color=categorical-6'))
        ).toBe(true);
        expect(
          painted.some(r => r.selector.includes('data-color=danger'))
        ).toBe(true);
      });

      it('opts out of colour substitution — the shared rule only covers SVG', () => {
        // In a chart the colour IS the data, so flattening the slots to one
        // system colour would delete the encoding rather than raise contrast.
        const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
        expect(forced).toContain(mark);
        const markRule = rulesFor(forced, mark).find(r =>
          /forced-color-adjust:\s*none/.test(r.body)
        );
        expect(
          markRule,
          `${mark} never opts out in forced-colors`
        ).toBeDefined();
      });
    });
  }
});

describe('the bar growth animation is motion-safe', () => {
  for (const [name, file] of RECTANGULAR) {
    it(`${name} transitions inline-size only under no-preference`, () => {
      // The one animation these charts have. Outside a motion-safe block it
      // would animate for a reader who asked for no motion — and stylelint has
      // no rule that can see the difference.
      const css = compile(file);
      expect(css).toMatch(/transition:\s*inline-size/);
      const withoutMotionSafe = css.replace(
        /@media \(prefers-reduced-motion: no-preference\)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,
        ''
      );
      expect(withoutMotionSafe).not.toMatch(/transition:\s*inline-size/);
    });
  }
});

describe('a fill with no width set falls to zero, not to full', () => {
  // `inline-size: var(--_bar-fill)` with no fallback and no declared default
  // resolves to `auto`, which for a block child of a track is 100% — an unset
  // bar would read as a full one. The default must be declared, at 0%.
  for (const [name, file, , mark] of RECTANGULAR) {
    it(`${name} declares a zero default for its width custom property`, () => {
      const css = compile(file);
      const sized = rulesFor(css, mark).find(r =>
        /inline-size:\s*var\(--_/.test(r.body)
      );
      expect(
        sized,
        `${mark} sets no inline-size from a custom property`
      ).toBeDefined();
      const prop = /inline-size:\s*var\((--_[\w-]+)\)/.exec(sized!.body)![1];
      expect(sized!.body).toMatch(new RegExp(`${prop}:\\s*0%`));
    });
  }
});

describe('a forced-colors divider stays inside the segment it divides', () => {
  // `.ui-stacked-bar-segment` has a PERCENTAGE `inline-size`, and the
  // forced-colors block gives it a `border-inline-end` so neighbouring stripes
  // stay distinguishable when hue is overridden. This repo ships no global
  // `* { box-sizing: border-box }` — `callout.scss` and `_card-root.scss` both
  // say so in as many words and both set it locally — so under the default
  // content-box that border is added ON TOP of the percentage. N segments then
  // overrun the track by N hairlines and `.ui-stacked-bar-track`'s
  // `overflow: hidden` clips the excess away: the last category silently gone,
  // in the one mode where losing a division is worst, and exactly the failure
  // the geometry backstop exists to prevent — reintroduced in CSS.
  const css = compile('src/atoms/data/stacked-bar/stacked-bar.scss');
  const SEGMENT = '.ui-stacked-bar-segment';

  it('borders the segment in forced-colors at all', () => {
    // Guards the assertion below: with no border there is nothing to contain,
    // and "the border is inside the width" would pass against nothing.
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
    const bordered = rulesFor(forced, SEGMENT).filter(r =>
      /border-inline-end:/.test(r.body)
    );
    expect(bordered).toHaveLength(1);
  });

  it('declares box-sizing: border-box, so the hairline does not widen it', () => {
    const boxed = rulesFor(css, SEGMENT).filter(r =>
      /box-sizing:\s*border-box/.test(r.body)
    );
    expect(
      boxed.length,
      `${SEGMENT} never declares box-sizing: border-box, so its forced-colors ` +
        `border is added to a percentage width and the track clips a segment`
    ).toBeGreaterThanOrEqual(1);
    // On the rule that sets the percentage width itself, not tucked inside the
    // forced-colors block: the box model must not change between modes, or the
    // segment's painted width would shift by a hairline when one is entered.
    const sized = rulesFor(css, SEGMENT).find(r =>
      /inline-size:\s*var\(--_stack-part\)/.test(r.body)
    );
    expect(sized, `${SEGMENT} never sets its width`).toBeDefined();
    expect(sized!.body).toMatch(/box-sizing:\s*border-box/);
  });
});

describe('a chart element hidden by applyChartState really goes away', () => {
  // `applyChartState` hides the graphic with the `hidden` PROPERTY, and an
  // author `display` BEATS the UA `[hidden]` rule. The design system ships
  // `[hidden] { display: none !important }`, so this works today — but a
  // consumer importing only a component partial does not get that file, and
  // would see the rows still drawn under the loading skeleton and beside "No
  // data to display". `docs-sidebar.scss` documents the same trap and guards it
  // the same way.
  const GRAPHICS = [
    ['bars', 'src/atoms/data/bars/bars.scss', '.ui-bars-rows'],
    [
      'point plot',
      'src/atoms/data/line/line.scss',
      '.ui-chart-graphic[data-plot]',
    ],
    ['readout card', 'src/atoms/data/line/line.scss', '.ui-chart-inspect-card'],
  ] as const;

  for (const [name, file, graphic] of GRAPHICS) {
    it(`${name} guards its graphic's own display against [hidden]`, () => {
      const css = compile(file);
      const declaresDisplay = rulesFor(css, graphic).some(
        r =>
          /(?:^|;)\s*display:/.test(r.body) && !r.selector.includes('[hidden]')
      );
      if (!declaresDisplay) return; // Nothing to beat; the UA rule suffices.
      const guard = rulesFor(css, `${graphic}[hidden]`).find(r =>
        /display:\s*none/.test(r.body)
      );
      expect(
        guard,
        `${graphic} sets a display but never resets it under [hidden], so it ` +
          `stays on screen in every non-ready chart state`
      ).toBeDefined();
    });
  }
});

describe('a key placed under the drawing is sized by its rows, not by a column basis', () => {
  // The shared `.ui-chart-legend` basis is `flex: 1 1 10rem`, sized for a key
  // sitting BESIDE a drawing where the flex axis is inline. `legend="bottom"`
  // turns the body into a column, so the same basis becomes a BLOCK size and a
  // two-row key reserves 10rem of height whatever it contains.
  //
  // The reset belongs to the PLACEMENT, not to one chart: it is as true of
  // `<Donut legend="bottom">` as of `<StackedBar>`. Asserted on the shared
  // partial so a component-local copy cannot be mistaken for the fix.
  const base = compile('src/atoms/data/chart/_chart-base.scss');

  it('resets the basis on the shared partial, under the bottom placement', () => {
    const reset = rulesFor(base, '.ui-chart[data-legend=bottom]').filter(r =>
      /flex:\s*0\s+0\s+auto/.test(r.body)
    );
    expect(reset).toHaveLength(1);
    expect(reset[0].selector).toContain('.ui-chart-legend');
  });

  it('does so with a selector that outscores the shared basis rule', () => {
    const shared = rulesFor(base, '.ui-chart-legend').find(r =>
      /flex:\s*1\s+1\s/.test(r.body)
    );
    expect(
      shared,
      'the shared basis rule is gone — rewrite this test'
    ).toBeDefined();
    const reset = rulesFor(base, '.ui-chart[data-legend=bottom]').find(r =>
      /flex:\s*0\s+0\s+auto/.test(r.body)
    )!;
    expect(classSpecificity(reset.selector)).toBeGreaterThan(
      classSpecificity(shared!.selector)
    );
  });

  it('resets the <li> margin the base layer puts on every legend entry', () => {
    // The design system ships `li { margin-bottom: 0.5em }` with an
    // `li:last-child { margin-bottom: 0 }` exception — right for prose, wrong
    // for a grid. Every entry but the last got 7px of block margin, so each
    // grid ROW measured 7px taller than its content and the last entry in a row
    // stretched to fill the surplus. Its swatch and text then sat 3.5px BELOW
    // the entry beside it.
    //
    // Reported three times as "the legend is not aligned" and missed twice,
    // because every measurement taken was of the INLINE axis, which was
    // correct. The `<ul>` carries a reset; the `<li>` did not.
    const entry = rulesFor(base, '.ui-chart-legend-item').find(
      r => r.selector === '.ui-chart-legend-item'
    );
    expect(entry!.body).toMatch(/margin-block:\s*0/);
  });

  it('makes misalignment structurally impossible, with subgrid', () => {
    // Three earlier attempts each corrected a symptom: a wrapping flex line
    // (entries ragged), entry-sized grid tracks (entries aligned, their
    // contents free — 18px of spread between "430" and "130"), and `ch`
    // minimums per field (aligned only while the guess held). All three asked
    // separate boxes to agree about a width none of them could see.
    //
    // One track list on the key, with every entry a `subgrid` of it, is the
    // shape in which they cannot disagree. That is what is asserted here —
    // not a gap, not a track count.
    const list = rulesFor(base, '.ui-chart-legend').find(
      r => r.selector === '.ui-chart-legend' && /display:\s*grid/.test(r.body)
    );
    expect(
      list,
      'the key is no longer a grid — rewrite this test'
    ).toBeDefined();
    expect(list!.body).toMatch(/grid-template-columns:[^;]*minmax\(0,\s*1fr\)/);

    const entry = rulesFor(base, '.ui-chart-legend-item').find(
      r => r.selector === '.ui-chart-legend-item'
    );
    expect(entry).toBeDefined();
    expect(entry!.body).toMatch(/grid-template-columns:\s*subgrid/);
    expect(entry!.body).toMatch(/grid-column:\s*1\s*\/\s*-1/);

    // Inline padding on the entry would inset its tracks from the shared ones
    // and reintroduce the drift the subgrid removes. Block padding only.
    expect(entry!.body).toMatch(/padding-block:/);
    expect(entry!.body).not.toMatch(/padding-inline/);
  });

  it('does not wrap a body that is already a column', () => {
    // The shared `flex-wrap: wrap` is for the `end` placement, where the key
    // sits beside the drawing and must drop under it. Left on once the
    // direction is column, it wraps into COLUMNS: the key was stretched to
    // 169px where its rows measured 72, and its grid then spread two auto rows
    // to fill, putting every entry in an 81px band. Measured in Chromium.
    const body = rulesFor(base, '.ui-chart[data-legend=bottom]').find(r =>
      r.selector.endsWith('.ui-chart-body')
    );
    expect(body).toBeDefined();
    expect(body!.body).toMatch(/flex-direction:\s*column/);
    expect(body!.body).toMatch(/flex-wrap:\s*nowrap/);
  });

  it('leaves the stacked bar declaring no key layout of its own', () => {
    // Three overrides used to live here. None was specific to a BAR — they
    // were specific to being BELOW something, which is a placement. A copy
    // here is the thing this move exists to remove.
    const css = compile('src/atoms/data/stacked-bar/stacked-bar.scss');
    const local = rulesFor(css, '.ui-stacked-bar .ui-chart-legend');
    expect(local).toEqual([]);
  });
});

describe('every @container query names a container the queried element is inside', () => {
  const base = compile('src/atoms/data/chart/_chart-base.scss');

  it('queries the key against a container that is its ANCESTOR', () => {
    // The two-up rule shipped as dead CSS. It queried `ui-chart`, which is the
    // DRAWING's width: `.ui-chart[data-legend]` revokes the figure's
    // container-type and hands it to `.ui-chart-graphic`, and the key is that
    // element's SIBLING. So the key had no `ui-chart` container above it at all
    // and the rule could never match — measured at 900px, one entry per row
    // stretching a 794px name track. It compiled, linted, and read correctly.
    const revoked = rulesFor(base, '.ui-chart[data-legend]').find(r =>
      /container-type:\s*normal/.test(r.body)
    );
    expect(
      revoked,
      'the figure no longer revokes its container — re-derive this test'
    ).toBeDefined();

    const body = rulesFor(base, '.ui-chart-body').find(
      r => r.selector === '.ui-chart-body'
    );
    expect(body!.body).toMatch(/container:\s*ui-chart-body\s*\/\s*inline-size/);

    // The key's own rules must query THAT name, never the drawing's.
    const queries = [
      ...base.matchAll(/@container\s+([\w-]+)[^{]*\{([\s\S]*?)\n\}/g),
    ];
    const keyQueries = queries.filter(m => m[2].includes('.ui-chart-legend'));
    expect(keyQueries.length).toBeGreaterThanOrEqual(1);
    for (const q of keyQueries) expect(q[1]).toBe('ui-chart-body');
  });

  it('queries the centre label against the drawing, not the body', () => {
    // The other half of the same rule: the label's `cqi` and steps must read
    // the DRAWING's width, which is what `ui-chart` names.
    const queries = [
      ...base.matchAll(/@container\s+([\w-]+)[^{]*\{([\s\S]*?)\n\}/g),
    ];
    const labelQueries = queries.filter(m =>
      /-total|-percent|-caption/.test(m[2])
    );
    for (const q of labelQueries) expect(q[1]).toBe('ui-chart');
  });
});

describe('size containment never leaves an element with no intrinsic width', () => {
  const base = compile('src/atoms/data/chart/_chart-base.scss');

  it('gives every inline-size container a min-inline-size floor', () => {
    // `container-type: inline-size` is inline-axis SIZE CONTAINMENT: the
    // element stops contributing its contents to any intrinsic width above it.
    // In a shrink-to-fit context — an `inline-block`, a grid `auto` track, a
    // `flex: 0 0 auto` item — that resolves to ZERO unless something floors it.
    //
    // Adding a container to `.ui-chart-body` (to give the key a container it is
    // actually inside) collapsed every chart with a key to 0px, measured in all
    // three contexts, regressing the already-merged <Donut> and <Gauge>. The
    // figure's own floor had been zeroed by `.ui-chart[data-legend]` when the
    // cap moved onto the drawing, so nothing was left to catch it.
    //
    // The rule is general because the trap is: declaring the container and
    // forgetting the floor is one line, and the failure is invisible in any
    // layout that hands the element a width.
    const contained = rulesFor(base, '').filter(r =>
      /container(-type)?:[^;]*inline-size/.test(r.body)
    );
    expect(
      contained.length,
      'no inline-size containers found — re-derive this test'
    ).toBeGreaterThanOrEqual(2);

    const unfloored = contained
      .filter(r => !/min-inline-size:/.test(r.body))
      .map(r => r.selector);
    expect(unfloored).toEqual([]);
  });

  it('keeps a layout for browsers without subgrid', () => {
    // Asserted because it LOOKS like dead code — this same review removed a
    // genuinely unused `!default` constant, and this block would read the same
    // way to the next reader. Without it, an entry keeps `display: grid` with
    // one column and its four fields stack: a four-entry key becomes sixteen
    // rows. Losing the shared columns is a degradation; losing the row is not.
    expect(base).toMatch(/@supports not \(grid-template-columns: subgrid\)/);
  });

  it('does not zero that floor back out for the legend case', () => {
    // `.ui-chart[data-legend]` legitimately drops the FIGURE's floor, because
    // the cap moves down onto the drawing. The body is what must keep one.
    const zeroed = rulesFor(base, '.ui-chart[data-legend]').find(r =>
      /min-inline-size:\s*0/.test(r.body)
    );
    expect(zeroed).toBeDefined();
    const body = rulesFor(base, '.ui-chart-body').find(
      r => r.selector === '.ui-chart-body'
    );
    expect(body!.body).toMatch(
      /min-inline-size:\s*\$?[\w-]*chart-min-size|min-inline-size:\s*6rem/
    );
  });
});

describe('the visibility floor, measured against the real track floors', () => {
  const base = compile('src/atoms/data/chart/_chart-base.scss');
  const bars = compile('src/atoms/data/bars/bars.scss');
  const REM = 16;

  /** The `min-inline-size` floor a chart stops shrinking at, in px. */
  const chartFloorPx = (): number => {
    const rule = rulesFor(base, '.ui-chart').find(
      r => r.selector === '.ui-chart'
    );
    const m = /min-inline-size:\s*([\d.]+)rem/.exec(rule!.body);
    expect(m, 'no chart floor found — re-derive this test').not.toBeNull();
    return Number(m![1]) * REM;
  };

  /** The floor of the `<Bars>` bar track, from its grid template, in px. */
  const barTrackFloorPx = (): number => {
    const rule = rulesFor(bars, '.ui-bars-rows').find(r =>
      /grid-template-columns/.test(r.body)
    );
    const m = /minmax\(\s*([\d.]+)rem\s*,\s*1fr\s*\)/.exec(rule!.body);
    expect(
      m,
      'the bar track has no floor — a bar chart can then have no bar'
    ).not.toBeNull();
    return Number(m![1]) * REM;
  };

  it('buys about a device pixel on a stacked bar, whose track IS the chart', () => {
    // The claim the docblock makes, pinned against the floor the stylesheet
    // actually declares rather than against a literal. The previous gate was
    // `(1 / 100) * 96 >= 0.9` — arithmetic on a hard-coded number, which would
    // have passed unchanged while a real track sat at zero.
    const px = (MIN_VISIBLE_BAR_PERCENT / 100) * chartFloorPx();
    expect(px).toBeGreaterThanOrEqual(0.9);
  });

  it('signals a shortened number instead of silently cutting one', () => {
    // Without an ellipsis on the value itself, `1234567` rendered as `12345` —
    // a plausible figure understated by two orders of magnitude — while the
    // accessible table beside it carried the true number.
    const value = rulesFor(bars, '.ui-bars-value').find(
      r => r.selector === '.ui-bars-value'
    );
    expect(value!.body).toMatch(/text-overflow:\s*ellipsis/);
    expect(value!.body).toMatch(/overflow:\s*hidden/);
  });

  it('lets nothing outside the value clip the value', () => {
    // `text-overflow` paints its ellipsis at the RIGHT EDGE OF THE VALUE BOX,
    // so an ancestor clipping that box removes the cue along with the digits.
    // `.ui-bars-rows` used to do exactly that: a row 12px wider than its
    // container — one density step — rendered `9876543210` as `9`, silently.
    // Overflowing the figure is the better failure, because it is visible.
    const rows = rulesFor(bars, '.ui-bars-rows').find(r =>
      /grid-template-columns/.test(r.body)
    );
    expect(rows!.body).not.toMatch(/overflow:\s*hidden/);
  });

  /**
   * The tracks of a `grid-template-columns`, split at top-level whitespace.
   *
   * Whitespace, not commas: `minmax(a, b) minmax(c, d)` separates TRACKS by
   * spaces and arguments by commas, so a comma split returns the whole
   * template as one item and every assertion below reads the wrong track.
   */
  const tracksOf = (template: string): string[] => {
    const out: string[] = [];
    let depth = 0;
    let current = '';
    for (const ch of template.trim()) {
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      if (/\s/.test(ch) && depth === 0) {
        if (current.trim()) out.push(current.trim());
        current = '';
      } else current += ch;
    }
    if (current.trim()) out.push(current.trim());
    return out;
  };

  const barsTemplate = (): string[] => {
    const rule = rulesFor(bars, '.ui-bars-rows').find(r =>
      /grid-template-columns/.test(r.body)
    );
    const m = /grid-template-columns:\s*([^;]+);/.exec(rule!.body);
    const parsed = tracksOf(m![1]);
    expect(parsed, 'the bars grid is no longer three columns').toHaveLength(3);
    return parsed;
  };

  it('floors the NAME column wide enough to show it was truncated', () => {
    // Pinned BY POSITION, because the previous version was not pinned at all:
    // it matched the first rem-valued `minmax(` anywhere in the template, so
    // `$bars-label-min: 0.25rem` passed the whole suite. 4px cannot render the
    // ellipsis that is the floor's entire purpose — the name is then absent,
    // not truncated, which is the round-four finding restored.
    //
    // The third mutant of that round died by coincidence: deleting the floor
    // made the regex fall through to the TRACK's 2rem, and the arithmetic broke
    // for an unrelated reason.
    const [label] = barsTemplate();
    const min = /minmax\(\s*([\d.]+)rem/.exec(label);
    expect(min, `the name column has no rem floor: ${label}`).not.toBeNull();
    // An ellipsis glyph measures 7-13px depending on the face. 1rem is the
    // smallest floor that shows one in any of them.
    expect(Number(min![1]) * REM).toBeGreaterThanOrEqual(16);
  });

  it('floors all three columns inside the narrowest chart, at the widest gap', () => {
    // The previous version hard-coded `2 * 8` for the gap — which is the very
    // thing the gate it replaced was removed for. `--space-sm` is a `clamp()`
    // whose upper bound scales with `--space-density-ratio`, so the real gap is
    // 12px at the default and more once a consumer calls `applyElementDensity`.
    // Asserted against the clamp's MAXIMUM, since that is the case that has to
    // fit, not the case that usually does.
    const spacing = compile('../design-system/src/spacing/styles/index.scss');
    const clampMax =
      /--space-sm:\s*clamp\([\s\S]*?calc\(\s*([\d.]+)rem\s*\*\s*var\(--space-density-ratio\)\s*\)\s*\)/.exec(
        spacing
      );
    expect(
      clampMax,
      '--space-sm is no longer a density-scaled clamp — re-derive this test'
    ).not.toBeNull();
    const gapPx = Number(clampMax![1]) * REM;
    expect(gapPx).toBeGreaterThan(8); // it is 12, not the 8 this used to assume

    const [label, track, value] = barsTemplate();
    const remMin = (t: string): number =>
      Number(/minmax\(\s*([\d.]+)rem/.exec(t)![1]) * REM;
    const chMin = Number(/minmax\(\s*([\d.]+)ch/.exec(value)![1]);

    // A generous upper bound for one `ch` of the mono face at this type step.
    const valueMinPx = chMin * 12;
    const total = remMin(label) + remMin(track) + valueMinPx + 2 * gapPx;
    expect(total).toBeLessThanOrEqual(chartFloorPx());
  });

  it('does NOT buy one on a `<Bars>` row, which the docblock now says', () => {
    // A `<Bars>` track is one column of three, so it floors far below the
    // chart. Asserted rather than left implicit: the honest statement is that
    // the floor is sub-pixel here, and the reason it is tolerable — rows are
    // independent and self-labelling — is in the docblock. A future change
    // that makes this WORSE, or that quietly makes it true and invalidates the
    // prose, goes red either way.
    const px = (MIN_VISIBLE_BAR_PERCENT / 100) * barTrackFloorPx();
    expect(px).toBeLessThan(0.9);
    // …and the track floor is real, which is the part that stops the bar
    // vanishing entirely.
    expect(barTrackFloorPx()).toBeGreaterThanOrEqual(16);
  });
});

/* ------------------------------------------------------------------ */
/*  Point charts                                                       */
/* ------------------------------------------------------------------ */
//
// `<LineArea>` and `<Line>` are HALF SVG: the plot is a path, and the axis
// labels under it are DOM for the three reasons `<Bars>` gives. That split is
// what puts them in this file, because five of the six things that can go
// wrong with it are invisible to jsdom:
//
//   1. Both charts must clear the per-size inline CAP, exactly as `<Bars>`
//      does and for the same reason — a line chart's width is its TIME AXIS,
//      so capping it at `md`'s 12rem compresses the axis rather than shrinking
//      the chart. The caps are `.ui-chart[data-size='md']` at (0,2,0), so a
//      one- or two-class selector either loses or merely TIES on `@use` order.
//
//   2. NOTHING may clip an axis label from outside. `text-overflow` paints its
//      ellipsis at the label's OWN end edge, so an ancestor `overflow: hidden`
//      removes the cue along with the characters — a silently wrong category
//      name, which is the `<Bars>` value-column bug in a different column.
//
//   3. The LAST label cannot use `text-align: end` in an LTR box: the overflow
//      then runs off the START edge, where no ellipsis is ever painted. The box
//      has to flip instead.
//
//   4. `stroke-colors` / `mark-colors` are mixins over the palette. Whether one
//      was invoked for a mark, and for every slot rather than the first, is a
//      property of the emitted rules and not of the source line calling it.
//
//   5. A series past the last palette slot is painted neutral, and two neutral
//      LINES cross where two neutral arcs would not. The dash that keeps them
//      distinguishable is CSS, and nothing in a jsdom test can see it.
//
//   6. The axis grid must not introduce an unfloored `inline-size` container,
//      which resolves to 0px in any shrink-to-fit context.

const POINT_CHARTS = [
  [
    'line-area',
    'src/atoms/data/line-area/line-area.scss',
    '.ui-line-area',
    '.ui-line-area-line',
  ],
  ['line', 'src/atoms/data/line/line.scss', '.ui-line', '.ui-line-path'],
] as const;

describe('a point chart clears the inline cap it must not obey', () => {
  const base = compile('src/atoms/data/chart/_chart-base.scss');
  const capRuleScore = Math.max(
    ...rulesFor(base, '.ui-chart[data-size=').map(r =>
      classSpecificity(r.selector)
    )
  );

  for (const [name, file, root] of POINT_CHARTS) {
    describe(name, () => {
      const css = compile(file);
      const clearing = rulesFor(css, root).filter(r =>
        /--_chart-cap:\s*none/.test(r.body)
      );

      it('clears the cap exactly once', () => {
        expect(clearing).toHaveLength(1);
        expect(clearing[0].body).toMatch(/max-inline-size:\s*none/);
      });

      it('does so with a selector that OUTSCORES the caps, not one that ties', () => {
        // A tie leaves the outcome to `@use` order in `styles/index.scss`,
        // which is a different file that nothing stops anyone reordering.
        expect(classSpecificity(clearing[0].selector)).toBeGreaterThan(
          capRuleScore
        );
      });
    });
  }

  it('reaches the legend case too, where the cap moves onto the drawing', () => {
    // `.ui-chart[data-legend] .ui-chart-graphic` reads `--_chart-cap`, so the
    // `none` set on the root has to be what it inherits — otherwise a `<Line>`
    // WITH a key is capped at 12rem while the same chart without one is not.
    const handoff = rulesFor(base, '.ui-chart[data-legend]').find(r =>
      r.selector.includes('.ui-chart-graphic')
    );
    expect(handoff).toBeDefined();
    expect(handoff!.body).toMatch(/max-inline-size:\s*var\(--_chart-cap\)/);
  });
});

describe('a point chart paints its marks from the palette', () => {
  for (const [name, file, , mark] of POINT_CHARTS) {
    it(`${name} strokes every palette slot onto its line`, () => {
      // Both families, not just the first: `mark-colors` loops the semantic
      // colours and the categorical slots separately, and a mixin invoked with
      // the wrong property emits neither.
      const css = compile(file);
      const painted = rulesFor(css, mark).filter(r =>
        /stroke:\s*var\(--color-/.test(r.body)
      );
      expect(painted.length).toBeGreaterThanOrEqual(13);
      expect(
        painted.some(r => r.selector.includes('data-color=categorical-6'))
      ).toBe(true);
      expect(painted.some(r => r.selector.includes('data-color=danger'))).toBe(
        true
      );
    });
  }

  it('fills the area chart, which needs `fill` and not `stroke`', () => {
    const css = compile('src/atoms/data/line-area/line-area.scss');
    for (const mark of ['.ui-line-area-fill', '.ui-line-area-dot']) {
      const painted = rulesFor(css, mark).filter(r =>
        /(?:^|;)\s*fill:\s*var\(--color-/.test(r.body)
      );
      expect(
        painted.length,
        `${mark} takes no palette fill — mark-colors was invoked with the wrong property`
      ).toBeGreaterThanOrEqual(13);
    }
  });

  it('gives the area a wash rather than a second colour', () => {
    const css = compile('src/atoms/data/line-area/line-area.scss');
    const fill = rulesFor(css, '.ui-line-area-fill').find(
      r => r.selector === '.ui-line-area-fill'
    );
    expect(fill!.body).toMatch(
      /fill-opacity:\s*var\(--_line-area-fill-opacity\)/
    );
    const root = rulesFor(css, '.ui-line-area').find(
      r => r.selector === '.ui-line-area'
    );
    // Declared, so an unset wash cannot resolve to a fully opaque fill that
    // would bury the stroke it belongs to.
    expect(root!.body).toMatch(/--_line-area-fill-opacity:\s*0?\.\d+/);
  });

  it('marks an off-palette series with a dash, not with neutral alone', () => {
    // Two neutral ARCS sit in different places on a ring; two neutral LINES
    // cross each other, and a reader has no way to tell which reading belongs
    // to which. The dash is the only thing left saying "off the palette".
    const css = compile('src/atoms/data/line/line.scss');
    const dashed = rulesFor(css, '.ui-line-path[data-overflow]').filter(r =>
      /stroke-dasharray:/.test(r.body)
    );
    expect(dashed.length).toBeGreaterThanOrEqual(1);
    // …and it must survive forced-colors, where hue is no longer reliable and
    // the dash is the ONLY distinguishing feature left.
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
    expect(
      rulesFor(forced, '.ui-line-path[data-overflow]').some(r =>
        /forced-color-adjust:\s*none/.test(r.body)
      )
    ).toBe(true);
  });
});

describe('the line shape animation is motion-safe', () => {
  for (const [name, file] of POINT_CHARTS) {
    it(`${name} transitions its path only under no-preference`, () => {
      // The one animation these charts have. Outside a motion-safe block it
      // would animate for a reader who asked for no motion — and stylelint has
      // no rule that can see the difference.
      const css = compile(file);
      expect(css).toMatch(/transition:\s*d\s/);
      const withoutMotionSafe = css.replace(
        /@media \(prefers-reduced-motion: no-preference\)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,
        ''
      );
      expect(withoutMotionSafe).not.toMatch(/transition:\s*d\s/);
    });
  }
});

describe('every mark that moves transitions with the line it belongs to', () => {
  // The line carried `transition: d` and nothing beside it did, so on every
  // data change the wash held its old shape and every marker jumped straight to
  // its new reading while the stroke eased between them. For
  // `--motion-duration-slow` the chart showed an area whose top edge was not
  // its own line, and markers sitting off the lines they mark — which on a
  // multi-series chart means a dot adrift between two lines, unattributable to
  // either. jsdom runs no transitions, so only compiled CSS or a browser can
  // see this.
  const MOVING = [
    [
      'line-area',
      'src/atoms/data/line-area/line-area.scss',
      [
        ['.ui-line-area-line', /transition:\s*d\s/],
        ['.ui-line-area-fill', /transition:\s*d\s/],
        ['.ui-line-area-dot', /transition:[\s\S]*\bcx\b/],
      ],
    ],
    [
      'line',
      'src/atoms/data/line/line.scss',
      [
        ['.ui-line-path', /transition:\s*d\s/],
        ['.ui-line-dot', /transition:[\s\S]*\bcx\b/],
      ],
    ],
  ] as const;

  for (const [name, file, marks] of MOVING) {
    describe(name, () => {
      const css = compile(file);

      for (const [selector, pattern] of marks) {
        it(`${selector} transitions the property the component writes`, () => {
          const rule = rulesFor(css, selector).find(r => pattern.test(r.body));
          expect(
            rule,
            `${selector} does not transition — it will jump while its ` +
              `neighbours ease, and the chart will briefly show a shape that ` +
              `is not its data`
          ).toBeDefined();
        });
      }

      it('gives every one of them the SAME duration and easing', () => {
        // Different timings are the same desync with extra steps.
        const durations = new Set<string>();
        for (const [selector] of marks) {
          const rule = rulesFor(css, selector).find(r =>
            /transition:/.test(r.body)
          );
          for (const m of rule!.body.matchAll(
            /var\(--motion-duration-[a-z]+\)\s+var\(--motion-easing-[a-z]+\)/g
          )) {
            durations.add(m[0]);
          }
        }
        expect(durations.size, `${name}: ${[...durations].join(' | ')}`).toBe(
          1
        );
      });

      it('keeps all of them inside the motion-safe block', () => {
        expect(
          withoutAtRule(css, '@media (prefers-reduced-motion: no-preference)')
        ).not.toMatch(/transition:/);
      });
    });
  }
});

describe('an axis label is never truncated in silence', () => {
  const base = compile('src/atoms/data/chart/_chart-base.scss');
  const LABEL = '.ui-chart-axis-label';

  it('signals a shortened category name instead of cutting one', () => {
    const label = rulesFor(base, LABEL).find(r => r.selector === LABEL);
    expect(
      label,
      'the axis label rule is gone — rewrite this test'
    ).toBeDefined();
    expect(label!.body).toMatch(/text-overflow:\s*ellipsis/);
    expect(label!.body).toMatch(/overflow:\s*hidden/);
    expect(label!.body).toMatch(/white-space:\s*nowrap/);
  });

  it('keeps a dropped label in the row, so the fit cannot change its height', () => {
    // A row whose height depends on which labels fit resizes inside its own
    // observer's delivery: "ResizeObserver loop completed with undelivered
    // notifications", seen with one fallback-font label (東京).
    const DROPPED = `${LABEL}[hidden]:not([data-thinned])`;
    const hidden = rulesFor(base, DROPPED).find(r => r.selector === DROPPED);
    expect(hidden, 'dropped labels fall back to display: none').toBeDefined();
    expect(hidden!.body).toMatch(/display:\s*block\s*!important/);
    expect(hidden!.body).toMatch(/visibility:\s*hidden/);
    // And cannot widen the page: no inline padding, nothing painted past it.
    expect(hidden!.body).toMatch(/padding-inline:\s*0/);
    expect(hidden!.body).toMatch(/overflow:\s*hidden/);
  });

  it('gives the type sample every declaration a label has, out of the grid', () => {
    const shared = rulesFor(base, LABEL).find(r => r.selector === LABEL)!;
    const SAMPLE = '.ui-chart-axis-sample';
    const sample = rulesFor(base, SAMPLE).filter(r => r.selector === SAMPLE);
    expect(sample.some(r => r.body === shared.body)).toBe(true);
    const own = sample.find(r => r.body !== shared.body)!;
    expect(own.body).toMatch(/position:\s*absolute/);
    expect(own.body).toMatch(/inline-size:\s*max-content/);
    expect(own.body).toMatch(/visibility:\s*hidden/);
    // Clipped by a zero-size box, so a long sample cannot widen the page.
    const BOX = '.ui-chart-axis-sample-box';
    const box = rulesFor(base, BOX).find(r => r.selector === BOX);
    expect(box, 'the sample is no longer contained').toBeDefined();
    expect(box!.body).toMatch(/position:\s*absolute/);
    expect(box!.body).toMatch(/inline-size:\s*0/);
    expect(box!.body).toMatch(/overflow:\s*hidden/);
  });

  it('lets NOTHING outside the label clip the label', () => {
    // `text-overflow` paints its ellipsis at the RIGHT EDGE OF THE LABEL BOX,
    // so an ancestor clipping that box removes the cue along with the
    // characters. `.ui-bars-rows` did exactly this to the value column once:
    // `9876543210` rendered as `9`, silently. Overflowing is the better
    // failure, because it is visible.
    for (const ancestor of ['.ui-chart-axis', '.ui-chart-graphic']) {
      const rules = rulesFor(base, ancestor).filter(
        r => r.selector === ancestor
      );
      expect(rules.length).toBeGreaterThanOrEqual(1);
      for (const rule of rules) {
        expect(
          rule.body,
          `${ancestor} clips its children, which deletes the axis ellipsis`
        ).not.toMatch(/overflow(-inline)?:\s*hidden|overflow:\s*clip/);
      }
    }
  });

  it('anchors the ends of the axis outward, with no bidi hack', () => {
    // The first and last labels are edge-aligned rather than centred, because a
    // label centred on x=0 hangs half of itself off the plot.
    //
    // The last one was briefly `direction: rtl; text-align: start`, on the
    // theory that `text-align: end` pushes the overflow off the START edge
    // where `text-overflow` never paints. Measured in Chromium, that theory is
    // false: an `end`-aligned box that overflows anchors its text at the start
    // and ellipsises at the end, so both forms show a cue — and the plain one
    // keeps "Week 55 (…" where the rtl form kept "…visional)". Four categories
    // reading "Week 5N (provisional)" are told apart by their opening.
    //
    // Asserted as an ABSENCE as well as a presence, so re-adding the hack is a
    // red test rather than a silent regression to the worse half of the string.
    const last = rulesFor(base, `${LABEL}[data-anchor=end]`);
    expect(
      last.length,
      'the final axis label has no rule at all — it is no longer edge-anchored'
    ).toBeGreaterThanOrEqual(1);
    expect(last.some(r => /text-align:\s*end/.test(r.body))).toBe(true);
    for (const rule of last) expect(rule.body).not.toMatch(/direction:/);

    const first = rulesFor(base, `${LABEL}[data-anchor=start]`);
    expect(first.some(r => /text-align:\s*start/.test(r.body))).toBe(true);
  });

  it('keeps the axis columns exact, with no gap eating into them', () => {
    // Every inner label is centred on the grid line its point sits on, which
    // holds only while the tracks are equal FRACTIONS of the width. A
    // `column-gap` takes a fixed amount out of each, so the labels drift away
    // from the plot above them — by more at the ends than in the middle. The
    // labels carry their own inline padding instead, which insets the text
    // without moving the track it is centred in.
    const axis = rulesFor(base, '.ui-chart-axis').find(
      r => r.selector === '.ui-chart-axis'
    );
    expect(axis!.body).toMatch(/column-gap:\s*0/);
    expect(axis!.body).toMatch(/grid-auto-columns:\s*minmax\(0,\s*1fr\)/);
    const label = rulesFor(base, LABEL).find(r => r.selector === LABEL);
    expect(label!.body).toMatch(/padding-inline:/);
    // Placed explicitly, and pinned to one row: auto-placement with explicit
    // columns and no row is free to push a label down and make a staircase.
    expect(label!.body).toMatch(
      /grid-column:\s*var\(--_axis-col[^)]*\)\s*\/\s*span\s*var\(--_axis-span/
    );
    expect(label!.body).toMatch(/grid-row:\s*1/);
  });

  // @codex:example pithy.ui-kit.chart-axis
  it('sizes a label by its grid span alone, which the fit widens to its text', () => {
    // `chart/axis.ts` sizes a kept label's span to its measured text. A fixed
    // or capped inline size would clip a label its span had room for.
    // The one exception is the measuring pass, which is never painted: it
    // takes each label out of the grid at `max-content` to read its text.
    const MEASURING = `.ui-chart-axis[data-measuring] ${LABEL}`;
    const rules = rulesFor(base, LABEL).filter(r => r.selector !== MEASURING);
    expect(rules.length).toBeGreaterThanOrEqual(1);
    for (const rule of rules) {
      expect(rule.body, rule.selector).not.toMatch(
        /(?:^|[;\s{])(?:min-|max-)?(?:inline-size|width):/
      );
    }
    const measuring = rulesFor(base, MEASURING).find(
      r => r.selector === MEASURING
    );
    expect(measuring, 'the measuring rule is gone').toBeDefined();
    expect(measuring!.body).toMatch(/position:\s*absolute/);
    expect(measuring!.body).toMatch(/inline-size:\s*max-content/);
  });
});

describe('the point charts introduce no unfloored size container', () => {
  it('finds containers to check, so the gate below is not vacuous', () => {
    // This gate was written believing these sheets declared no container at
    // all, which would have made the assertion below `expect([]).toEqual([])` —
    // true of nothing. They declare three each, because `@use '../chart/
    // chart-base'` folds the partial's own rules into every component sheet:
    // `.ui-chart`, `.ui-chart-body`, and `.ui-chart[data-legend]
    // .ui-chart-graphic` are all in the compiled output a consumer imports.
    //
    // That makes the gate live rather than decorative, and it makes it matter
    // MORE than the base-sheet copy: a consumer importing one component partial
    // gets these rules and nothing else, so a floor that went missing from the
    // partial would collapse the chart for them with the base-sheet suite still
    // green. The red-check is the same one the base sheet carries.
    for (const [name, file] of POINT_CHARTS) {
      const css = compile(file);
      const contained = rulesFor(css, '').filter(r =>
        /container(-type)?:[^;]*inline-size/.test(r.body)
      );
      expect(
        contained.length,
        `${name}: no inline-size containers found — re-derive this test`
      ).toBeGreaterThanOrEqual(2);
    }
  });

  it('floors every inline-size container they carry', () => {
    // `container-type: inline-size` is inline-axis SIZE CONTAINMENT: the
    // element stops contributing its contents to any intrinsic width above it,
    // and in a shrink-to-fit context that resolves to ZERO unless something
    // floors it. That regressed the merged <Donut> and <Gauge> once.
    //
    // Neither of these sheets declares one of its OWN — the axis is a plain
    // grid and the thinning is decided in TypeScript from the category COUNT,
    // so there is no width query to need a container. What they do carry is the
    // three the shared partial folds in through `@use`, which is what a
    // consumer importing a single component partial actually gets. So this
    // checks both: the inherited three today, and the first sheet-local one
    // whenever it is added.
    for (const [name, file] of POINT_CHARTS) {
      const css = compile(file);
      const contained = rulesFor(css, '').filter(r =>
        /container(-type)?:[^;]*inline-size/.test(r.body)
      );
      const unfloored = contained
        .filter(r => !/min-inline-size:/.test(r.body))
        .map(r => `${name}: ${r.selector}`);
      expect(unfloored).toEqual([]);
    }
  });

  it('derives its skeleton aspect from the plot geometry, not from a guess', () => {
    // TRAP 6: an SCSS constant mirroring a TypeScript one, ungated.
    //
    // `$line-area-placeholder-aspect` and `$line-placeholder-aspect` exist to
    // make the loading skeleton reserve the block size the drawing will take,
    // and their own comments say they come from the viewBox — 540/140 and
    // 540/130 plus the axis row. Nothing tied them to the constants they were
    // read off. Change a plot height in `geometry/series.ts` and the skeleton reserves
    // the wrong height, causing precisely the layout shift the placeholder
    // exists to prevent, with a green suite.
    //
    // `$categorical-slot-count: 6` is gated for exactly this reason; so is
    // `CAPTIONLESS_CHART_SIZES`. This follows them.
    const cases = [
      [
        'line-area',
        'src/atoms/data/line-area/line-area.scss',
        '.ui-line-area',
        LINE_AREA_VIEWBOX_WIDTH / LINE_AREA_PLOT_HEIGHT,
      ],
      [
        'line',
        'src/atoms/data/line/line.scss',
        '.ui-line',
        LINE_VIEWBOX_WIDTH / LINE_PLOT_HEIGHT,
      ],
    ] as const;

    for (const [name, file, root, plotAspect] of cases) {
      const css = compile(file);
      const rule = rulesFor(css, root).find(
        r => r.selector === root && /--_chart-aspect:/.test(r.body)
      );
      expect(rule, `${name} sets no --_chart-aspect`).toBeDefined();
      const declared = Number(
        /--_chart-aspect:\s*([\d.]+)/.exec(rule!.body)![1]
      );
      expect(Number.isFinite(declared)).toBe(true);

      // The skeleton stands for the PLOT PLUS THE AXIS ROW under it, so it is
      // wider-than-tall by less than the plot alone. It must therefore be
      // strictly below the plot's own ratio, and not far below — a tolerance
      // rather than an equality, because the axis row's height is type and
      // cannot be derived from a viewBox.
      expect(
        declared,
        `${name}: the skeleton is TALLER than the plot it stands in for`
      ).toBeLessThan(plotAspect);
      expect(
        declared,
        `${name}: the skeleton no longer tracks a ${plotAspect.toFixed(2)}:1 ` +
          `plot — a plot height moved in geometry/series.ts and this constant did not`
      ).toBeGreaterThan(plotAspect * 0.8);
    }
  });

  it('queries the caption drop against a container it is INSIDE', () => {
    // `caption-drop` queries `ui-chart`, which is `.ui-chart` — and the area
    // chart has no key, so nothing hands that container down to
    // `.ui-chart-graphic` and revokes it from the figure. Asserted because the
    // two-up legend rule shipped as dead CSS for exactly this reason.
    const css = compile('src/atoms/data/line-area/line-area.scss');
    const queries = [
      ...css.matchAll(/@container\s+([\w-]+)[^{]*\{([\s\S]*?)\n\}/g),
    ];
    const captionQueries = queries.filter(m =>
      m[2].includes('.ui-line-area-caption')
    );
    expect(captionQueries).toHaveLength(1);
    expect(captionQueries[0][1]).toBe('ui-chart');
  });
});

/* ------------------------------------------------------------------ */
/*  Review findings — the defects only compiled CSS can see            */
/* ------------------------------------------------------------------ */

describe('hover emphasis cannot paint a mark the component withheld', () => {
  const css = compile('src/atoms/data/line/line.scss');

  it('gates the grown marker radius on the `r` attribute being present', () => {
    // A CSS `r` OVERRIDES an absent presentation attribute. A hole's marker has
    // its `r` removed rather than zeroed — precisely so nothing is painted for
    // it — so an unqualified `.ui-line-dot[data-emphasis] { r: … }` re-inflated
    // every hole in the hovered series, with `cx`/`cy` falling back to 0.
    // Measured in Chromium: three markers stacked in the plot's top-left
    // corner, reading as a series that peaked at the scale maximum.
    const grown = rulesFor(css, '.ui-line-dot').filter(r =>
      /\br\s*:/.test(r.body)
    );
    expect(grown.length).toBeGreaterThan(0);
    for (const rule of grown) {
      expect(
        rule.selector,
        `"${rule.selector}" sets r without requiring [r], so it paints holes too`
      ).toMatch(/\[r\]/);
    }
  });

  it('gives the radius a unit', () => {
    // Blink accepts a unitless `r` via an SVG quirk; CSS Values does not.
    const grown = rulesFor(css, '.ui-line-dot').filter(r =>
      /\br\s*:/.test(r.body)
    );
    for (const rule of grown) {
      expect(rule.body).toMatch(/\br:\s*[\d.]+(px|rem|em)\b/);
    }
  });
});

describe('the marker transition is gated on the line transition', () => {
  // CSS `d` is Chromium-only (MDN: Limited availability, not Baseline); `cx`
  // and `cy` are Baseline since July 2020. The marker transition exists ONLY to
  // keep the markers with the line, so ungated it produced the very desync it
  // was added to fix — in Firefox and Safari rather than in Chromium.

  for (const [name, file, dot] of [
    ['line', 'src/atoms/data/line/line.scss', '.ui-line-dot'],
    [
      'line-area',
      'src/atoms/data/line-area/line-area.scss',
      '.ui-line-area-dot',
    ],
  ] as const) {
    it(`${name}: ${dot} transitions cx/cy only under @supports (d: …)`, () => {
      const css = compile(file);
      // The transition exists at all — the guard must not have deleted it.
      expect(
        rulesFor(css, dot).filter(r => /transition:[\s\S]*\bcx\b/.test(r.body))
      ).not.toHaveLength(0);
      // And it exists ONLY there.
      expect(
        rulesFor(withoutAtRule(css, '@supports (d:'), dot).filter(r =>
          /transition:[\s\S]*\bcx\b/.test(r.body)
        ),
        `${dot} moves its marker where the line beside it cannot move`
      ).toHaveLength(0);
    });
  }
});

/** The `@container` block that thins the value axis, found by its selector. */
function thinningQuery(css: string): string | undefined {
  return [
    ...css.matchAll(
      /@container\s+ui-chart-body\s*\(max-width:[^)]*\)\s*\{[\s\S]*?\n\}/g
    ),
  ]
    .map(m => m[0])
    .find(block =>
      /\.ui-bars-axis-tick:not\(:first-child\):not\(:last-child\)/.test(block)
    );
}

describe('the Bars value axis thins rather than colliding', () => {
  const css = compile('src/atoms/data/bars/bars.scss');

  it('keeps only the two end ticks in a narrow container', () => {
    // `niceTicks` targets four intervals whatever the width, and unlike the
    // category axis there is no thinning in the geometry — which cannot know
    // how wide a track it is drawn on. Measured on the demo's 0-100 chart the
    // labels overlap by 16.8px at a 200px body and 0.9px at 280px; the two ends
    // cannot collide with each other because one is anchored to each edge.
    // Selected by CONTENT, not by being the first such query — there is now a
    // second, narrower one for long labels, and matching the first silently
    // asserted against the wrong rule.
    const query = thinningQuery(css);
    expect(
      query,
      'no narrow-container thinning rule for the axis'
    ).toBeTruthy();
    expect(query).toMatch(/display:\s*none/);
  });

  it('thins by child position, not by the alignment attribute', () => {
    // Under a clamped scale the last tick usually is NOT at fraction 1 and so
    // carries no `data-align` — but it is still the last one drawn and still
    // the highest number on the axis.
    expect(thinningQuery(css)).not.toMatch(/data-align/);
  });
});

describe('the SCSS mirrors of the TS mark constants', () => {
  // `$line-placeholder-aspect` is gated against the TS constants and the
  // docblocks of these two say they mirror them — but nothing checked.
  const css = compile('src/atoms/data/line/line.scss');

  it('$line-stroke-emphasis is 1.5x LINE_STROKE_WIDTH', () => {
    const rule = rulesFor(css, '.ui-line-path').find(r =>
      /stroke-width/.test(r.body)
    );
    const width = Number(rule!.body.match(/stroke-width:\s*([\d.]+)/)![1]);
    expect(width).toBeCloseTo(LINE_STROKE_WIDTH * 1.5, 6);
  });

  it('$line-dot-emphasis is 1.5x LINE_DOT_RADIUS', () => {
    const rule = rulesFor(css, '.ui-line-dot').find(r =>
      /\br\s*:/.test(r.body)
    );
    const radius = Number(rule!.body.match(/\br:\s*([\d.]+)px/)![1]);
    expect(radius).toBeCloseTo(LINE_DOT_RADIUS * 1.5, 6);
  });
});

describe('a long tick label drops the axis rather than colliding', () => {
  const css = compile('src/atoms/data/bars/bars.scss');

  it('hides the axis under a narrower container when the labels are wide', () => {
    // Thinning keeps the two END ticks, on the reasoning that one is anchored
    // to each edge — but two SEVEN-character numbers do not fit however they
    // are anchored. Measured: "0" and "1000000" overlap by 7.2px from 140px to
    // 220px, where every shorter ceiling is clear at every width. A container
    // query cannot ask how long a label is, so the component says so.
    const queries = [
      ...css.matchAll(
        /@container\s+ui-chart-body\s*\(max-width:\s*([\d.]+)rem\)\s*\{([\s\S]*?)\n\}/g
      ),
    ];
    const crowded = queries.find(q => /data-wide-ticks/.test(q[2]!));
    expect(crowded, 'no wide-label rule for the axis').toBeTruthy();
    expect(crowded![2]).toMatch(/\.ui-bars-axis\b/);
    expect(crowded![2]).toMatch(/\.ui-bars-axis-spacer\b/);
    expect(crowded![2]).toMatch(/display:\s*none/);

    // And it fires EARLIER than the thinning, which it has to: this is the
    // case thinning cannot rescue.
    // Thinning for SHORT labels, and thinning for long ones, which has to fire
    // at a WIDER width: without it there was a band just above the short-label
    // threshold where thinning had switched off and the full set returned to a
    // track that could not hold it — measured 320-368px, up to 7.7px of
    // overlap between "10000" and "20000". The full drop fires narrower than
    // both, because it is what happens once thinning has already run and still
    // left two ticks that do not fit.
    const thinShort = queries.find(
      q => /:not\(:first-child\)/.test(q[2]!) && !/data-wide-ticks/.test(q[2]!)
    );
    const thinWide = queries.find(
      q => /:not\(:first-child\)/.test(q[2]!) && /data-wide-ticks/.test(q[2]!)
    );
    expect(thinShort, 'no short-label thinning rule').toBeTruthy();
    expect(thinWide, 'no wide-label thinning rule').toBeTruthy();
    expect(Number(thinWide![1])).toBeGreaterThan(Number(thinShort![1]));
    expect(Number(crowded![1])).toBeLessThan(Number(thinShort![1]));
  });
});

/** Every `@media (forced-colors: active)` block in `css`, braces balanced. */
function forcedColorBlocks(css: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const start = css.indexOf('@media (forced-colors: active)', at);
    if (start === -1) return out;
    let depth = 0;
    let i = css.indexOf('{', start);
    const open = i;
    for (; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}' && (depth -= 1) === 0) break;
    }
    out += css.slice(open + 1, i);
    at = i + 1;
  }
}

describe('a forced-colors declaration must WIN, not merely be present', () => {
  // The gates above slice the sheet from `@media (forced-colors: active)` and
  // assert a declaration is THERE. A rule that is there and loses passes every
  // one of them — which is what happened: `.ui-line-area-fill { fill: none }`
  // is specificity (0,1,0) against the fourteen
  // `.ui-line-area-fill[data-color=…] { fill: … }` rules `mark-colors` emits at
  // (0,2,0), and a media query adds no specificity. Measured under forced-colors
  // emulation, `fill` computed to the brand colour while the grid line and
  // marker beside it correctly took CanvasText and Canvas.
  //
  // The FIRST version of this gate was vacuous in the same way it exists to
  // catch: a compiled chart sheet carries TWO forced-colors blocks (its own and
  // `_chart-base`'s), `indexOf` found the base one, and slicing before it hid
  // every rival. Both sides are now collected by brace matching.

  const CASES = [
    [
      'line-area',
      'src/atoms/data/line-area/line-area.scss',
      '.ui-line-area-fill',
      'fill',
    ],
    ['line', 'src/atoms/data/line/line.scss', '.ui-line-path', 'stroke'],
    ['line', 'src/atoms/data/line/line.scss', '.ui-line-dot', 'stroke'],
    ['donut', 'src/atoms/data/donut/donut.scss', '.ui-donut-arc', 'stroke'],
    [
      'bars',
      'src/atoms/data/bars/bars.scss',
      '.ui-bars-fill',
      'background-color',
    ],
  ] as const;

  const declares = (body: string, prop: string): boolean =>
    new RegExp(`(^|;|\\})\\s*${prop}\\s*:`).test(body);

  for (const [name, file, mark, prop] of CASES) {
    it(`${name}: nothing outranks the forced-colors rule for ${mark}`, () => {
      const css = compile(file);
      const forced = forcedColorBlocks(css);
      const fallbacks = rulesFor(forced, mark).filter(r =>
        declares(r.body, prop)
      );
      // Nothing declared for this mark here — there is no fallback to protect.
      if (fallbacks.length === 0) return;

      const strongest = Math.max(
        ...fallbacks.map(r => classSpecificity(r.selector))
      );
      // Everything OUTSIDE every forced-colors block that sets the same
      // property on the same mark. Order cannot save the fallback: a rival may
      // come later in the sheet, and a media query adds no specificity.
      const rivals = rulesFor(
        withoutAtRule(css, '@media (forced-colors: active)'),
        mark
      ).filter(r => declares(r.body, prop));

      for (const rival of rivals) {
        expect(
          classSpecificity(rival.selector),
          `"${rival.selector}" sets ${prop} at a higher specificity than the ` +
            `forced-colors rule for ${mark}, so the fallback never applies`
        ).toBeLessThanOrEqual(strongest);
      }
    });
  }

  it('finds the rivals at all — the slicing is not vacuous', () => {
    // Without this the suite above passes trivially the day the extraction
    // breaks, reporting that nothing outranks a fallback it never looked for.
    const css = compile('src/atoms/data/line-area/line-area.scss');
    const outside = withoutAtRule(css, '@media (forced-colors: active)');
    expect(
      rulesFor(outside, '.ui-line-area-fill').filter(r => /fill:/.test(r.body))
        .length
    ).toBeGreaterThan(10);
    expect(forcedColorBlocks(css)).toContain('.ui-line-area-fill');
  });
});

describe('the axis row can be hidden by a consumer without the DS reset', () => {
  // The component hides these with the `hidden` PROPERTY, and an author
  // `display` beats the UA `[hidden]` rule. It works in the full build only
  // because the design system ships `[hidden] { display: none !important }` —
  // which a consumer importing this partial alone does not get, and for them an
  // all-zero chart keeps two zero-height grid items and their row-gap: the
  // blank strip the component says it removes. The same trap this file already
  // documents for `.ui-bars-rows`.
  const css = compile('src/atoms/data/bars/bars.scss');

  for (const sel of [
    '.ui-bars-axis',
    '.ui-bars-axis-spacer',
    '.ui-bars-rows',
  ]) {
    it(`${sel} carries its own [hidden] escape`, () => {
      const escape = rulesFor(css, sel).find(
        r => r.selector === `${sel}[hidden]`
      );
      expect(escape, `${sel}[hidden] is missing`).toBeDefined();
      expect(escape!.body).toMatch(/display:\s*none/);
    });
  }
});

describe('the readout card fits its plot', () => {
  // Clamping its position cannot help a box wider than the plot.
  it('caps its width at the plot, and the name gives way', () => {
    const css = compile('src/atoms/data/line/line.scss');
    const card = rulesFor(css, '.ui-chart-inspect-card').find(
      r => r.selector === '.ui-chart-inspect-card'
    );
    expect(card!.body).toMatch(/max-inline-size:\s*min\([^;]*100%\)/);
    // Otherwise padding and border spill past the cap.
    expect(card!.body).toMatch(/box-sizing:\s*border-box/);
    const name = rulesFor(css, '.ui-chart-inspect-name').find(
      r => r.selector === '.ui-chart-inspect-name'
    );
    expect(name!.body).toMatch(/text-overflow:\s*ellipsis/);
  });

  it('wraps a long title or value inside the cap', () => {
    const css = compile('src/atoms/data/line/line.scss');
    for (const selector of [
      '.ui-chart-inspect-title',
      '.ui-chart-inspect-value',
    ]) {
      const rule = rulesFor(css, selector).find(r => r.selector === selector);
      expect(rule!.body).toMatch(/white-space:\s*normal/);
      expect(rule!.body).toMatch(/overflow-wrap:\s*anywhere/);
      expect(rule!.body).toMatch(/min-inline-size:\s*0/);
    }
  });
});
