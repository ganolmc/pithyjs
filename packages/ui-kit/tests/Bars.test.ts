// @vitest-environment jsdom
//
// jsdom rather than the package default (happy-dom) because this file runs
// axe-core, which needs Range/getComputedStyle support happy-dom does not
// fully implement. See tests/helpers/a11y.ts.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { Bars, type BarDatum } from '../src/atoms/data/bars/Bars';
import { MIN_VISIBLE_BAR_PERCENT } from '../src/atoms/data/chart/geometry';
import { expectNoA11yViolations } from './helpers/a11y';
import { trackListenerLeaks } from './helpers/listener-leaks';

/* ------------------------------------------------------------------ */
/*  Setup                                                              */
/* ------------------------------------------------------------------ */

let main: HTMLElement;
let destroyers: Array<() => void>;

const BARS: BarDatum[] = [
  { label: 'Search', value: 40 },
  { label: 'Direct', value: 25 },
  { label: 'Referral', value: 10 },
];

beforeEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
  destroyers = [];
  main = document.createElement('main');
  document.body.appendChild(main);
});

afterEach(() => {
  destroyers.forEach(d => d());
  destroyers = [];
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
});

function mount(props: Parameters<typeof Bars>[0]): HTMLElement {
  const { el, destroy } = Bars(props);
  destroyers.push(destroy);
  main.appendChild(el);
  return el;
}

const fillsOf = (el: HTMLElement): HTMLElement[] =>
  Array.from(el.querySelectorAll<HTMLElement>('.ui-bars-fill'));

const widthsOf = (el: HTMLElement): string[] =>
  fillsOf(el).map(f => f.style.getPropertyValue('--_bar-fill'));

const labelsOf = (el: HTMLElement): (string | null)[] =>
  Array.from(el.querySelectorAll('.ui-bars-label')).map(n => n.textContent);

const valuesOf = (el: HTMLElement): (string | null)[] =>
  Array.from(el.querySelectorAll('.ui-bars-value')).map(n => n.textContent);

const rowsOf = (el: HTMLElement): HTMLTableRowElement[] =>
  Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr'));

/* ------------------------------------------------------------------ */
/*  Structure                                                          */
/* ------------------------------------------------------------------ */

describe('<Bars> structure', () => {
  it('renders a <figure> carrying both chart classes', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS });
    expect(el.tagName).toBe('FIGURE');
    expect(el.classList.contains('ui-chart')).toBe(true);
    expect(el.classList.contains('ui-bars')).toBe(true);
    expect(el.getAttribute('data-status')).toBe('ready');
  });

  it('hides the drawing from assistive technology — the table is the data', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS });
    const graphic = el.querySelector('.ui-chart-graphic')!;
    expect(graphic.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws no SVG at all — a bar row is text, a track and a numeral', () => {
    // DOM rather than SVG on purpose: native ellipsis, tabular numerals and
    // text reflow are things SVG text cannot do. If this ever starts failing,
    // the rendering medium changed and the SCSS assumptions went with it.
    const el = mount({ label: 'Traffic by source', bars: BARS });
    expect(el.querySelector('svg')).toBeNull();
  });

  it('emits a label, a track with one fill, and a value per row', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS });
    expect(labelsOf(el)).toEqual(['Search', 'Direct', 'Referral']);
    expect(el.querySelectorAll('.ui-bars-track')).toHaveLength(3);
    expect(fillsOf(el)).toHaveLength(3);
    expect(valuesOf(el)).toEqual(['40', '25', '10']);
  });

  it('indexes every cell so a row can be addressed as a unit', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS });
    for (const part of ['.ui-bars-label', '.ui-bars-track', '.ui-bars-value']) {
      expect(
        Array.from(el.querySelectorAll(part)).map(n =>
          n.getAttribute('data-index')
        )
      ).toEqual(['0', '1', '2']);
    }
  });

  it('names a row whose label is empty', () => {
    // `??` lets '' through, and a blank row is a category a reader can neither
    // name nor look up — the same bug Donut carries a note for.
    const el = mount({
      label: 'Traffic by source',
      bars: [
        { label: '', value: 1 },
        { label: '   ', value: 1 },
      ],
    });
    expect(labelsOf(el)).toEqual(['Series 1', 'Series 2']);
    expect(rowsOf(el).map(r => r.firstElementChild!.textContent)).toEqual([
      'Series 1',
      'Series 2',
    ]);
  });
});

/* ------------------------------------------------------------------ */
/*  Scale                                                              */
/* ------------------------------------------------------------------ */

describe('<Bars> scale', () => {
  it('measures every bar against the greatest value by default', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS });
    expect(widthsOf(el)).toEqual(['100%', '62.5%', '25%']);
  });

  it('honours an explicit ceiling — the thing that makes two charts comparable', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS, max: 100 });
    expect(widthsOf(el)).toEqual(['40%', '25%', '10%']);
  });

  it('reads the ceiling from an accessor', () => {
    const ceiling = signal(100);
    const el = mount({
      label: 'Traffic by source',
      bars: BARS,
      max: () => ceiling(),
    });
    expect(widthsOf(el)[0]).toBe('40%');
    ceiling.set(40);
    expect(widthsOf(el)[0]).toBe('100%');
  });

  it('draws a bar past the ceiling full and still reports its true value', () => {
    const el = mount({
      label: 'Budget use',
      bars: [
        { label: 'Over', value: 150 },
        { label: 'Under', value: 50 },
      ],
      max: 100,
    });
    expect(widthsOf(el)).toEqual(['100%', '50%']);
    // The drawn width is clamped; the numbers are not.
    expect(valuesOf(el)[0]).toBe('150');
    expect(rowsOf(el)[0].lastElementChild!.textContent).toBe('150');
  });

  it('floors a real-but-tiny bar so a category never renders as nothing', () => {
    const el = mount({
      label: 'Long tail',
      bars: [
        { label: 'Bulk', value: 100_000 },
        { label: 'Speck', value: 1 },
      ],
    });
    expect(widthsOf(el)[1]).toBe(`${MIN_VISIBLE_BAR_PERCENT}%`);
    // …and the table carries the exact value, not the floored width.
    expect(rowsOf(el)[1].lastElementChild!.textContent).toBe('1');
  });

  it('draws a genuine zero at no width at all', () => {
    const el = mount({
      label: 'With a zero',
      bars: [
        { label: 'Some', value: 5 },
        { label: 'None', value: 0 },
      ],
    });
    expect(widthsOf(el)[1]).toBe('0%');
    // Still a row in the table — it is a category, it just has nothing.
    expect(rowsOf(el)).toHaveLength(2);
  });

  it('renders no NaN for an all-zero chart', () => {
    const el = mount({
      label: 'Nothing yet',
      bars: [
        { label: 'A', value: 0 },
        { label: 'B', value: 0 },
      ],
    });
    expect(el.innerHTML).not.toContain('NaN');
    expect(el.innerHTML).not.toContain('Infinity');
  });
});

/* ------------------------------------------------------------------ */
/*  Colour                                                             */
/* ------------------------------------------------------------------ */

describe('<Bars> colour', () => {
  it('paints every uncoloured row the same slot', () => {
    // NOT a categorical slot per index. Identity encoding earns its keep where
    // colour is the only thing naming a part — a donut, a stack. Every row here
    // carries its own name and number, so a different hue per row encodes
    // nothing, and cycling ran out: see the ten-row case below.
    const el = mount({ label: 'Traffic by source', bars: BARS });
    expect(fillsOf(el).map(f => f.getAttribute('data-color'))).toEqual([
      'categorical-1',
      'categorical-1',
      'categorical-1',
    ]);
  });

  it('honours an explicit per-row colour token', () => {
    const el = mount({
      label: 'Outcomes',
      bars: [
        { label: 'Passed', value: 9, color: 'success' },
        { label: 'Failed', value: 1, color: 'danger' },
      ],
    });
    expect(fillsOf(el).map(f => f.getAttribute('data-color'))).toEqual([
      'success',
      'danger',
    ]);
  });

  it('has no palette to exhaust, at the row count the docs recommend', () => {
    // Cycling by index degraded exactly where the guidance sends authors:
    // `bars.pidl.json` says "keep to a dozen or so rows" and "leave colour
    // unset", and ten uncoloured rows then produced four DEV warnings about an
    // exhausted palette and drew rows 1-6 categorical with 7-10 dropped to the
    // neutral — a split that means nothing to a reader.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const many = Array.from({ length: 10 }, (_, i) => ({
      label: `S${i}`,
      value: i + 1,
    }));
    const el = mount({ label: 'Ten rows', bars: many });
    const colors = fillsOf(el).map(f => f.getAttribute('data-color'));
    expect(new Set(colors)).toEqual(new Set(['categorical-1']));
    expect(colors).toHaveLength(10);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  Accessible data table                                              */
/* ------------------------------------------------------------------ */

describe('<Bars> value axis', () => {
  const ticksOf = (el: HTMLElement): string[] =>
    [...el.querySelectorAll('.ui-bars-axis-tick')].map(
      t => t.textContent ?? ''
    );

  it('states the ceiling, which is the whole point of passing max', () => {
    // Without an axis a full-width track means "the ceiling" and the ceiling
    // appears nowhere: a reader sees that 40 beats 25, not that 40 is 40% of a
    // budget of 100. The last tick IS the ceiling.
    const el = mount({
      label: 'Budget use',
      bars: [
        { label: 'Platform', value: 40 },
        { label: 'Growth', value: 25 },
      ],
      max: 100,
    });
    expect(ticksOf(el)).toEqual(['0', '20', '40', '60', '80', '100']);
  });

  it('never labels a tick past the ceiling the track actually ends at', () => {
    // The first version extended the scale to a nice number ABOVE the ceiling
    // and then drew it across a track that ends AT the ceiling, so every mark
    // was wrong: 0-520 extended to 600, the full-width bar got "600" under its
    // end where the value is 520, and the midpoint got "300" where it is 260.
    // Ticks stop short instead; the bar running past the last mark is the
    // reading.
    const el = mount({
      label: 'Sources',
      bars: [{ label: 'a', value: 520 }],
    });
    const ticks = ticksOf(el).map(Number);
    expect(ticks[0]).toBe(0);
    expect(Math.max(...ticks)).toBeLessThanOrEqual(520);
    expect(ticks.at(-1)).toBe(500);
  });

  it('positions a clamped tick on its own value, not on the track end', () => {
    // The corollary. A tick at 500 of 520 belongs at 96.15%, and the anchoring
    // that keeps an end label inside the track must not fire on it — keyed on
    // `:last-child` it did, dragging "500" nearly a whole label off its mark.
    const el = mount({ label: 'Sources', bars: [{ label: 'a', value: 520 }] });
    const last = [...el.querySelectorAll<HTMLElement>('.ui-bars-axis-tick')].at(
      -1
    )!;
    expect(last.textContent).toBe('500');
    expect(last.style.getPropertyValue('--_tick-at')).toBe('96.1538%');
    expect(last.dataset.align).toBeUndefined();
  });

  it('places each tick on its own value, as a fraction of the track', () => {
    const el = mount({ label: 'Budget', bars: [{ label: 'a', value: 100 }] });
    const at = [...el.querySelectorAll<HTMLElement>('.ui-bars-axis-tick')].map(
      t => t.style.getPropertyValue('--_tick-at')
    );
    expect(at[0]).toBe('0.0000%');
    expect(at[at.length - 1]).toBe('100.0000%');

    // Only a tick that genuinely sits on an end is anchored; everything between
    // stays centred on its value.
    const ticks = [...el.querySelectorAll<HTMLElement>('.ui-bars-axis-tick')];
    expect(ticks[0]!.dataset.align).toBe('start');
    expect(ticks.at(-1)!.dataset.align).toBe('end');
    expect(ticks.slice(1, -1).map(t => t.dataset.align)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('removes the row entirely when there is no scale to state', () => {
    // An all-zero chart has a ceiling of zero, so `niceTicks` returns nothing.
    // Left in place the row still reserved its height, and a blank strip under
    // a chart reads as a MISSING axis rather than an absent one.
    const el = mount({
      label: 'Nothing yet',
      bars: [
        { label: 'a', value: 0 },
        { label: 'b', value: 0 },
      ],
    });
    expect(ticksOf(el)).toEqual([]);
    for (const cell of el.querySelectorAll<HTMLElement>(
      '.ui-bars-axis, .ui-bars-axis-spacer'
    )) {
      expect(cell.hidden).toBe(true);
    }
  });

  it('draws no axis at all for scale="none"', () => {
    const el = mount({
      label: 'Stat tile',
      bars: [{ label: 'a', value: 40 }],
      max: 100,
      scale: 'none',
    });
    expect(el.querySelector('.ui-bars-axis')).toBeNull();
  });

  it('is hidden from assistive technology — the table carries the scale', () => {
    const el = mount({ label: 'Budget', bars: [{ label: 'a', value: 40 }] });
    expect(el.querySelector('.ui-bars-axis')!.getAttribute('aria-hidden')).toBe(
      'true'
    );
  });

  it('survives a change in the number of rows', () => {
    // The axis cells go into the SAME `replaceChildren` that rebuilds the bars.
    // Appended separately they were dropped by the next rebuild — and only when
    // the row count changed, so an axis that vanished on some data and not
    // others.
    const data = signal<BarDatum[]>([{ label: 'a', value: 10 }]);
    const el = mount({ label: 'Live', bars: () => data() });
    expect(ticksOf(el).length).toBeGreaterThan(0);
    data.set([
      { label: 'a', value: 10 },
      { label: 'b', value: 90 },
    ]);
    expect(ticksOf(el).length).toBeGreaterThan(0);
    // Redrawn against the NEW ceiling of 90 — the last clamped step below it,
    // not the 10 the axis was built for.
    expect(Number(ticksOf(el).at(-1))).toBe(80);
  });
});

describe("<Bars> labels its axis at the scale's own precision", () => {
  const ticksOf = (el: HTMLElement): string[] =>
    [...el.querySelectorAll('.ui-bars-axis-tick')].map(
      t => t.textContent ?? ''
    );

  it("tells a sub-unit scale's ticks apart", () => {
    // `formatChartNumber`'s default of two places threw away the step
    // `niceTicks` had just chosen: a ceiling of 0.02 labelled three consecutive
    // ticks "0.01", a ceiling of 0.005 labelled the tick sitting ON the ceiling
    // "0.01" — twice its value — and 0.002 made every one of five read "0". An
    // error rate or conversion budget expressed as a fraction is an ordinary
    // input, and this axis is default-on for every existing consumer.
    for (const max of [0.02, 0.01, 0.005, 0.002]) {
      const el = mount({
        label: 'Rate',
        bars: [{ label: 'a', value: max * 0.4 }],
        max,
      });
      const labels = ticksOf(el);
      expect(labels.length).toBeGreaterThan(1);
      expect(
        new Set(labels).size,
        `max=${max} labelled its ticks ${labels.join(', ')}`
      ).toBe(labels.length);
    }
  });

  it('names the ceiling correctly on a sub-unit scale', () => {
    // The tick that sits ON the ceiling said 0.01 for a value of 0.005.
    const el = mount({
      label: 'Rate',
      bars: [{ label: 'a', value: 0.002 }],
      max: 0.005,
    });
    expect(ticksOf(el).at(-1)).toBe('0.005');
  });

  it('asks for no extra places on an integer scale', () => {
    const el = mount({
      label: 'B',
      bars: [{ label: 'a', value: 40 }],
      max: 100,
    });
    expect(ticksOf(el)).toEqual(['0', '20', '40', '60', '80', '100']);
  });
});

describe('<Bars> tells the stylesheet how long its tick labels are', () => {
  const graphic = (el: HTMLElement): HTMLElement =>
    el.querySelector<HTMLElement>('.ui-chart-graphic')!;

  it('flags a ceiling whose ticks are wide', () => {
    // A container query cannot ask how long a label is, and length is what
    // makes the two END ticks collide with each other: "0" and "1000000"
    // overlap by 7.2px below a 220px body, where "0" and "100" are clear down
    // to 140px. The character count is the one thing the component can supply
    // without forcing layout inside a reactive effect.
    const el = mount({
      label: 'Spend',
      bars: [{ label: 'a', value: 480000 }],
      max: 1200000,
    });
    expect(graphic(el).hasAttribute('data-wide-ticks')).toBe(true);
  });

  it('does not flag ordinary ceilings', () => {
    for (const max of [100, 520, 7, 0.37]) {
      const el = mount({
        label: 'Spend',
        bars: [{ label: 'a', value: max * 0.4 }],
        max,
      });
      expect(
        graphic(el).hasAttribute('data-wide-ticks'),
        `max=${max} was flagged wide, so its axis is dropped on a phone`
      ).toBe(false);
    }
  });

  it('clears the flag when the data stops needing it', () => {
    // Written on every render, so a chart that polls down from millions to
    // hundreds must get its axis back.
    const max = signal(1200000);
    const el = mount({
      label: 'Spend',
      bars: [{ label: 'a', value: 10 }],
      max: () => max(),
    });
    expect(graphic(el).hasAttribute('data-wide-ticks')).toBe(true);
    max.set(100);
    expect(graphic(el).hasAttribute('data-wide-ticks')).toBe(false);
  });
});

describe('<Bars> accessible table', () => {
  it('carries the same numbers as the graphic', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS });
    const table = el.querySelector('table')!;
    // Hidden on a wrapping block: a table box ignores `width: 1px`.
    expect(table.parentElement!.parentElement).toBe(el);
    expect(table.parentElement!.classList.contains('u-sr-only')).toBe(true);
    expect(table.classList.contains('u-sr-only')).toBe(false);
    expect(table.querySelector('caption')!.textContent).toBe(
      'Traffic by source'
    );
    expect(
      Array.from(table.querySelectorAll('thead th')).map(th => th.textContent)
    ).toEqual(['Category', 'Value']);
    expect(
      rowsOf(el).map(r => Array.from(r.children).map(c => c.textContent))
    ).toEqual([
      ['Search', '40'],
      ['Direct', '25'],
      ['Referral', '10'],
    ]);
  });

  it('states the scale in a <tfoot> — it is otherwise invisible', () => {
    // A bar's length means nothing without the ceiling it is measured against,
    // and nothing on screen states that ceiling.
    const el = mount({ label: 'Traffic by source', bars: BARS, max: 100 });
    const row = el.querySelector('tfoot tr')!;
    expect(row.firstElementChild!.tagName).toBe('TH');
    expect(row.firstElementChild!.getAttribute('scope')).toBe('row');
    expect(Array.from(row.children).map(c => c.textContent)).toEqual([
      'Scale maximum',
      '100',
    ]);
  });

  it('reports the derived ceiling when none was given', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS });
    expect(el.querySelector('tfoot td')!.textContent).toBe('40');
  });

  it('scopes its header cells so the table is navigable', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS });
    for (const th of Array.from(el.querySelectorAll('thead th'))) {
      expect(th.getAttribute('scope')).toBe('col');
    }
    for (const row of rowsOf(el)) {
      expect(row.firstElementChild!.tagName).toBe('TH');
      expect(row.firstElementChild!.getAttribute('scope')).toBe('row');
    }
  });
});

/* ------------------------------------------------------------------ */
/*  Size                                                               */
/* ------------------------------------------------------------------ */

describe('<Bars> size', () => {
  for (const size of ['sm', 'md', 'lg'] as const) {
    it(`reflects size="${size}" onto data-size`, () => {
      const el = mount({ label: 'Traffic by source', bars: BARS, size });
      expect(el.getAttribute('data-size')).toBe(size);
    });
  }

  it('carries data-size even when none is given', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS });
    expect(el.getAttribute('data-size')).toBe('md');
  });

  it('falls back to md and warns for an unknown size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Traffic by source',
      bars: BARS,
      size: 'huge' as never,
    });
    expect(el.getAttribute('data-size')).toBe('md');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Invalid size'));
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  DEV warnings                                                       */
/* ------------------------------------------------------------------ */

describe('<Bars> DEV warnings', () => {
  it('warns about values that are not finite numbers >= 0', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Bad data',
      bars: [
        { label: 'Fine', value: 10 },
        { label: 'Negative', value: -5 },
      ],
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('index 1'));
    // Counted as zero, and still listed.
    expect(widthsOf(el)[1]).toBe('0%');
    expect(rowsOf(el)).toHaveLength(2);
    warn.mockRestore();
  });

  it('warns once, not once per signal write', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const data = signal<BarDatum[]>([{ label: 'Bad', value: Number.NaN }]);
    mount({ label: 'Live', bars: () => data() });
    const afterFirst = warn.mock.calls.length;
    for (let i = 0; i < 5; i += 1) {
      data.set([
        { label: 'Bad', value: Number.NaN },
        { label: 'B', value: i },
      ]);
    }
    expect(afterFirst).toBe(1);
    expect(warn.mock.calls.length).toBe(1);
    warn.mockRestore();
  });

  it('warns when an explicit ceiling cannot be used as one', () => {
    // Falling back silently would leave a chart claiming a shared scale while
    // quietly using its own data's maximum — two charts that look comparable
    // and are not.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({ label: 'Traffic by source', bars: BARS, max: 0 });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('max'));
    expect(widthsOf(el)[0]).toBe('100%');
    warn.mockRestore();
  });

  it('warns about an empty accessible name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ label: '  ', bars: BARS });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('label is empty')
    );
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  States                                                             */
/* ------------------------------------------------------------------ */

describe('<Bars> states', () => {
  it('is ready with data, with an empty live region present', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS });
    const status = el.querySelector<HTMLElement>('.ui-chart-status')!;
    expect(el.getAttribute('data-status')).toBe('ready');
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('');
    expect(status.getAttribute('role')).toBe('status');
  });

  it('reports loading, hides the drawing and the table, and marks the body busy', () => {
    const el = mount({ label: 'Traffic by source', bars: BARS, loading: true });
    expect(el.getAttribute('data-status')).toBe('loading');
    const busy = el.querySelector<HTMLElement>('.ui-chart-body')!;
    expect(busy.getAttribute('aria-busy')).toBe('true');
    // Never on the root: the live region is a child of the root, and a region
    // inside an aria-busy subtree has its updates deferred until busy clears.
    expect(el.hasAttribute('aria-busy')).toBe(false);
    expect(busy.contains(el.querySelector('.ui-chart-status'))).toBe(false);
    expect(el.querySelector<HTMLElement>('.ui-chart-graphic')!.hidden).toBe(
      true
    );
    expect(el.querySelector<HTMLElement>('table')!.hidden).toBe(true);
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'Loading chart…'
    );
  });

  it('reports empty for no rows', () => {
    const el = mount({ label: 'Traffic by source', bars: [] });
    expect(el.getAttribute('data-status')).toBe('empty');
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'No data to display'
    );
  });

  it('is READY for named rows that all hold zero, and keeps them in the table', () => {
    // The divergence from <Donut> and <StackedBar>, and the reason for it: a
    // bar row labels itself. "Errors 0 / Warnings 0" is two named tracks and
    // two numerals — a real chart, which a sighted reader can see. Calling it
    // `empty` sets `table.hidden`, which takes those two <th>s out of the
    // accessible tree and hands a screen reader "No data to display" for a
    // chart that is on screen saying something else.
    const el = mount({
      label: 'Traffic by source',
      bars: [
        { label: 'Errors', value: 0 },
        { label: 'Warnings', value: 0 },
      ],
    });
    expect(el.getAttribute('data-status')).toBe('ready');

    const table = el.querySelector('table')!;
    expect(table.hidden).toBe(false);
    expect(
      [...table.querySelectorAll('tbody th')].map(th => th.textContent)
    ).toEqual(['Errors', 'Warnings']);
    // Drawn, at no width — which is the honest picture of a zero.
    expect(widthsOf(el)).toEqual(['0%', '0%']);
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe('');
    // And no division by zero anywhere in the newly-visible markup.
    expect(el.innerHTML).not.toContain('NaN');
  });

  it('still states the author scale in the table when every value is zero', () => {
    // Reachable only now that the all-zero chart is `ready`. `barsGeometry`
    // used to report `ceiling: 0` whenever it called itself empty, so this row
    // announced a scale maximum of 0 for a chart explicitly given one.
    const el = mount({
      label: 'Traffic by source',
      bars: [{ label: 'Errors', value: 0 }],
      max: 500,
    });
    const foot = el.querySelector('tfoot')!;
    expect(foot.querySelector('th')!.textContent).toBe('Scale maximum');
    expect(foot.querySelector('td')!.textContent).toBe('500');
  });

  it('reports empty only for genuinely no rows', () => {
    const el = mount({ label: 'Traffic by source', bars: [] });
    expect(el.getAttribute('data-status')).toBe('empty');
    expect(el.querySelector('table')!.hidden).toBe(true);
  });

  it('reports an error, and the error outranks emptiness', () => {
    const el = mount({
      label: 'Traffic by source',
      bars: [],
      error: true,
      errorMessage: 'Upstream timed out',
    });
    expect(el.getAttribute('data-status')).toBe('error');
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'Upstream timed out'
    );
  });

  it('lets loading outrank an error', () => {
    const el = mount({
      label: 'Traffic by source',
      bars: BARS,
      loading: true,
      error: true,
    });
    expect(el.getAttribute('data-status')).toBe('loading');
  });

  it('accepts custom state copy', () => {
    const el = mount({
      label: 'Traffic by source',
      bars: [],
      emptyMessage: 'No traffic recorded yet',
    });
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'No traffic recorded yet'
    );
  });

  it('keeps the same live-region element across a state change', () => {
    const busy = signal(true);
    const el = mount({
      label: 'Traffic by source',
      bars: BARS,
      loading: () => busy(),
    });
    const before = el.querySelector('.ui-chart-status');
    busy.set(false);
    expect(el.querySelector('.ui-chart-status')).toBe(before);
    expect(before!.isConnected).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/*  Reactivity                                                         */
/* ------------------------------------------------------------------ */

describe('<Bars> reactivity', () => {
  it('redraws the bars AND the table together when the data changes', () => {
    // The two must never drift: the table is the accessible representation of
    // exactly what is drawn, so they are written inside one effect.
    const data = signal<BarDatum[]>([{ label: 'A', value: 1 }]);
    const el = mount({ label: 'Live', bars: () => data() });
    expect(fillsOf(el)).toHaveLength(1);
    expect(rowsOf(el)).toHaveLength(1);

    data.set([
      { label: 'A', value: 1 },
      { label: 'B', value: 4 },
    ]);
    expect(widthsOf(el)).toEqual(['25%', '100%']);
    expect(rowsOf(el)).toHaveLength(2);
    expect(
      rowsOf(el).map(r => Array.from(r.children).map(c => c.textContent))
    ).toEqual([
      ['A', '1'],
      ['B', '4'],
    ]);
    // …and the stated scale followed the data.
    expect(el.querySelector('tfoot td')!.textContent).toBe('4');
  });

  it('reuses the fill elements when only the values change', () => {
    // Not a performance nicety — it is what makes the fill's width transition
    // possible at all. A rebuilt node has no previous width, so the stylesheet's
    // `transition: inline-size` would never fire and the chart would snap
    // between values. jsdom runs no transitions, so this node-identity check is
    // the only thing standing between that stylesheet rule and dead code.
    const data = signal<BarDatum[]>([
      { label: 'A', value: 1 },
      { label: 'B', value: 2 },
    ]);
    const el = mount({ label: 'Live', bars: () => data() });
    const before = fillsOf(el);
    data.set([
      { label: 'A', value: 2 },
      { label: 'B', value: 2 },
    ]);
    const after = fillsOf(el);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    // …and they carry the new widths, so reuse did not mean staleness.
    expect(widthsOf(el)).toEqual(['100%', '100%']);
  });

  it('rebuilds when the row count changes', () => {
    const data = signal<BarDatum[]>([{ label: 'A', value: 1 }]);
    const el = mount({ label: 'Live', bars: () => data() });
    const before = fillsOf(el)[0];
    data.set([
      { label: 'A', value: 1 },
      { label: 'B', value: 2 },
    ]);
    expect(fillsOf(el)).toHaveLength(2);
    expect(fillsOf(el)[0]).not.toBe(before);
  });

  it('clears a colour a reused row no longer has', () => {
    // A reused fill keeps whatever attribute it was last given, so dropping a
    // colour has to actively REMOVE it rather than simply not set it.
    //
    // An UNRECOGNISED token is the case that exercises it, and now the only
    // one: dropping a valid colour resolves to the default slot, so the
    // attribute is overwritten rather than removed and the bug hides. A token
    // that is not a token resolves to null, and there is nothing to overwrite
    // it with — a stale 'danger' would survive, painting a row the colour of
    // data it no longer holds.
    const withColor = (color?: BarDatum['color']): BarDatum[] =>
      Array.from({ length: 7 }, (_, i) => ({
        label: `S${i}`,
        value: i + 1,
        ...(i === 6 ? { color: color ?? ('not-a-token' as never) } : {}),
      }));
    const data = signal<BarDatum[]>(withColor('danger'));
    const el = mount({ label: 'Live', bars: () => data() });
    expect(fillsOf(el)[6].getAttribute('data-color')).toBe('danger');
    // Same row count, so the fills are reused rather than rebuilt.
    const before = fillsOf(el)[6];
    data.set(withColor(undefined));
    expect(fillsOf(el)[6]).toBe(before);
    expect(fillsOf(el)[6].hasAttribute('data-color')).toBe(false);
  });

  it('treats a plain array exactly as it treats an accessor', () => {
    const live = mount({ label: 'Live', bars: () => BARS });
    const still = mount({ label: 'Still', bars: BARS });
    expect(widthsOf(live)).toEqual(widthsOf(still));
    expect(labelsOf(live)).toEqual(labelsOf(still));
    expect(valuesOf(live)).toEqual(valuesOf(still));
  });

  it('moves between states when the loading accessor flips', () => {
    const busy = signal(true);
    const el = mount({
      label: 'Live',
      bars: BARS,
      loading: () => busy(),
    });
    expect(el.getAttribute('data-status')).toBe('loading');
    busy.set(false);
    expect(el.getAttribute('data-status')).toBe('ready');
    expect(el.querySelector('.ui-chart-body')!.hasAttribute('aria-busy')).toBe(
      false
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Teardown                                                           */
/* ------------------------------------------------------------------ */

describe('<Bars> destroy()', () => {
  it('leaves no event listener behind', async () => {
    const leaks = await trackListenerLeaks(() => {
      const data = signal<BarDatum[]>(BARS);
      const { el, destroy } = Bars({ label: 'Leak check', bars: () => data() });
      main.appendChild(el);
      data.set([{ label: 'A', value: 1 }]);
      destroy();
    });
    expect(leaks).toEqual([]);
  });

  it('stops every effect — a later signal write must not touch the DOM', () => {
    const data = signal<BarDatum[]>([{ label: 'A', value: 1 }]);
    let reads = 0;
    const { el, destroy } = Bars({
      label: 'Leak check',
      bars: () => {
        reads += 1;
        return data();
      },
    });
    main.appendChild(el);
    const readsAfterMount = reads;
    expect(readsAfterMount).toBeGreaterThan(0);

    destroy();
    data.set([
      { label: 'A', value: 1 },
      { label: 'B', value: 2 },
    ]);
    expect(reads).toBe(readsAfterMount);
    expect(el.querySelectorAll('.ui-bars-fill')).toHaveLength(0);
  });

  it('empties the element and is safe to call twice', () => {
    const { el, destroy } = Bars({ label: 'Twice', bars: BARS });
    main.appendChild(el);
    destroy();
    expect(el.childElementCount).toBe(0);
    expect(() => destroy()).not.toThrow();
  });
});

/* ------------------------------------------------------------------ */
/*  Accessibility                                                      */
/* ------------------------------------------------------------------ */

/** Kill transitions before an axe run — see CLAUDE.md / KB note on theme flips. */
function freezeMotion(): () => void {
  const style = document.createElement('style');
  style.textContent =
    '*,*::before,*::after{transition:none!important;animation:none!important}';
  document.head.appendChild(style);
  return () => style.remove();
}

describe('<Bars> a11y', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`has no axe violations in the ${theme} theme`, async () => {
      document.documentElement.setAttribute('data-theme', theme);
      const unfreeze = freezeMotion();
      try {
        const el = mount({ label: 'Traffic by source', bars: BARS });
        await expectNoA11yViolations(el);
      } finally {
        unfreeze();
      }
    });
  }

  it('has no axe violations while loading', async () => {
    const unfreeze = freezeMotion();
    try {
      const el = mount({
        label: 'Traffic by source',
        bars: BARS,
        loading: true,
      });
      await expectNoA11yViolations(el);
    } finally {
      unfreeze();
    }
  });

  it('has no axe violations when empty', async () => {
    const unfreeze = freezeMotion();
    try {
      const el = mount({ label: 'Traffic by source', bars: [] });
      await expectNoA11yViolations(el);
    } finally {
      unfreeze();
    }
  });

  it('has no axe violations for named rows that all hold zero', async () => {
    // A newly reachable RENDERED state — this used to resolve to `empty` and be
    // covered by the case above, where there is no table and no row markup.
    const unfreeze = freezeMotion();
    try {
      const el = mount({
        label: 'Traffic by source',
        bars: [
          { label: 'Errors', value: 0 },
          { label: 'Warnings', value: 0 },
        ],
      });
      await expectNoA11yViolations(el);
    } finally {
      unfreeze();
    }
  });

  it('has no axe violations in the error state', async () => {
    const unfreeze = freezeMotion();
    try {
      const el = mount({ label: 'Traffic by source', bars: [], error: true });
      await expectNoA11yViolations(el);
    } finally {
      unfreeze();
    }
  });
});
