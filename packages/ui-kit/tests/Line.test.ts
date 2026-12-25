// @vitest-environment jsdom
//
// jsdom rather than the package default (happy-dom) because this file runs
// axe-core, which needs Range/getComputedStyle support happy-dom does not
// fully implement. See tests/helpers/a11y.ts.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { Line, type LineSeries } from '../src/atoms/data/line/Line';
import {
  LINE_DOT_RADIUS,
  LINE_PLOT_HEIGHT,
  LINE_VIEWBOX_WIDTH,
} from '../src/atoms/data/chart/geometry';
import { buildAxisRow } from '../src/atoms/data/chart/axis';
import { expectNoA11yViolations } from './helpers/a11y';
import { installAxisLayout, type AxisLayout } from './helpers/axis-layout';
import { trackListenerLeaks } from './helpers/listener-leaks';

/* ------------------------------------------------------------------ */
/*  Setup                                                              */
/* ------------------------------------------------------------------ */

let main: HTMLElement;
let destroyers: Array<() => void>;

const LABELS = ['Mon', 'Tue', 'Wed', 'Thu'];
const SERIES: LineSeries[] = [
  { name: 'eu-west', values: [120, 118, 131, 126] },
  { name: 'us-east', values: [96, 101, 99, 143] },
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

function mount(props: Parameters<typeof Line>[0]): HTMLElement {
  const { el, destroy } = Line(props);
  destroyers.push(destroy);
  main.appendChild(el);
  return el;
}

const pathsOf = (el: HTMLElement): SVGElement[] =>
  Array.from(el.querySelectorAll<SVGElement>('.ui-line-path'));

const dotsOf = (el: HTMLElement): SVGElement[] =>
  Array.from(el.querySelectorAll<SVGElement>('.ui-line-dot'));

const axisOf = (el: HTMLElement): HTMLElement[] =>
  Array.from(el.querySelectorAll<HTMLElement>('.ui-chart-axis-label'));

const headOf = (el: HTMLElement): (string | null)[] =>
  Array.from(el.querySelectorAll('thead th')).map(th => th.textContent);

const rowsOf = (el: HTMLElement): HTMLTableRowElement[] =>
  Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr'));

const bodyOf = (el: HTMLElement): string[][] =>
  rowsOf(el).map(r =>
    Array.from(r.querySelectorAll('td')).map(c => c.textContent ?? '')
  );

const footOf = (el: HTMLElement): string[] =>
  Array.from(el.querySelectorAll('tfoot th, tfoot td')).map(
    c => c.textContent ?? ''
  );

const legendOf = (el: HTMLElement): HTMLElement[] =>
  Array.from(el.querySelectorAll<HTMLElement>('.ui-chart-legend-item'));

const BASE = { label: 'Latency by region', series: SERIES, labels: LABELS };

const manySeries = (count: number): LineSeries[] =>
  Array.from({ length: count }, (_, i) => ({
    name: `s${i + 1}`,
    values: [i + 1, i + 2],
  }));

/* ------------------------------------------------------------------ */
/*  Structure                                                          */
/* ------------------------------------------------------------------ */

describe('<Line> structure', () => {
  // @codex:example pithy.ui-kit.line
  it('renders a <figure> carrying both chart classes', () => {
    const el = mount(BASE);
    expect(el.tagName).toBe('FIGURE');
    expect(el.classList.contains('ui-chart')).toBe(true);
    expect(el.classList.contains('ui-line')).toBe(true);
    expect(el.getAttribute('data-status')).toBe('ready');
  });

  it('hides the drawing, the axis and the key from assistive technology', () => {
    // All three are pictures of the table beside them; exposing any of them
    // would read the dataset twice, the second time in a flatter form.
    const el = mount(BASE);
    expect(el.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(
      el.querySelector('.ui-chart-axis')!.getAttribute('aria-hidden')
    ).toBe('true');
    // The key is a control by default: only its buttons speak.
    const row = el.querySelector('.ui-chart-legend-item')!;
    expect(
      [...row.children].map(c => [c.tagName, c.getAttribute('aria-hidden')])
    ).toEqual([
      ['SPAN', 'true'],
      ['BUTTON', null],
      ['SPAN', 'true'],
    ]);
  });

  it('hides the whole key when it is not a control', () => {
    const el = mount({ ...BASE, toggleSeries: false });
    expect(
      el.querySelector('.ui-chart-legend')!.getAttribute('aria-hidden')
    ).toBe('true');
    expect(el.querySelector('.ui-chart-legend button')).toBeNull();
  });

  it('sizes the plot by its own viewBox, shallower than the area chart', () => {
    const el = mount(BASE);
    expect(el.querySelector('svg')!.getAttribute('viewBox')).toBe(
      `0 0 ${LINE_VIEWBOX_WIDTH} ${LINE_PLOT_HEIGHT}`
    );
  });

  it('rules the plot on its value-axis ticks', () => {
    // Readings top out at 143, so the scale snaps to 0-150 in steps of 50.
    const el = mount(BASE);
    const rules = [...el.querySelectorAll('.ui-chart-grid-line')];
    const ys = rules.map(r => Number(r.getAttribute('y1')));
    expect(ys).toHaveLength(4);
    [130, 86.667, 43.333, 0].forEach((y, i) => expect(ys[i]).toBeCloseTo(y, 2));
  });

  it('draws one path per series and a marker on EVERY point', () => {
    // Unlike the area chart, which marks only its terminus: with lines
    // crossing, a marker is what says which line owns a reading at a crossing.
    const el = mount(BASE);
    expect(pathsOf(el)).toHaveLength(2);
    expect(dotsOf(el)).toHaveLength(8);
    expect(dotsOf(el)[0].getAttribute('r')).toBe(String(LINE_DOT_RADIUS));
  });

  it('draws every line UNDER every marker', () => {
    // A marker buried by a later series' line is the one moment a marker is
    // load bearing rather than decorative.
    const el = mount(BASE);
    const svg = el.querySelector('svg')!;
    const groups = Array.from(svg.children).map(c => c.getAttribute('class'));
    expect(groups.indexOf('ui-line-lines')).toBeLessThan(
      groups.indexOf('ui-line-dots')
    );
  });

  it('draws no SVG text — the axis is DOM', () => {
    const el = mount(BASE);
    expect(el.querySelectorAll('svg text')).toHaveLength(0);
    expect(axisOf(el).map(n => n.textContent)).toEqual(LABELS);
  });

  it('names a series whose name is empty', () => {
    const el = mount({
      label: 'Latency',
      labels: ['a'],
      series: [
        { name: '', values: [1] },
        { name: '   ', values: [2] },
      ],
    });
    expect(headOf(el)).toEqual(['Point', 'Series 1', 'Series 2']);
  });
});

/* ------------------------------------------------------------------ */
/*  Scale                                                              */
/* ------------------------------------------------------------------ */

describe('<Line> scale', () => {
  it('measures every series against ONE domain', () => {
    // A per-series domain would draw a series peaking at 10 and one peaking at
    // 1000 as the same shape at the same height.
    const el = mount({
      label: 'Two scales',
      labels: ['a', 'b'],
      series: [
        { name: 'small', values: [0, 10] },
        { name: 'large', values: [0, 100] },
      ],
    });
    const y = (node: SVGElement): number[] =>
      [...node.getAttribute('d')!.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map(m =>
        Number(m[1])
      );
    const [small, large] = pathsOf(el).map(y);
    // 3 places, not 6: these are read back off the path, which is rounded to
    // PATH_PRECISION, so a tighter tolerance would assert the rounding rather
    // than the shared domain.
    expect(LINE_PLOT_HEIGHT - small[1]).toBeCloseTo(
      (LINE_PLOT_HEIGHT - large[1]) / 10,
      3
    );
  });

  it('honours an explicit domain', () => {
    const el = mount({
      label: 'Latency',
      labels: ['a'],
      series: [{ name: 'a', values: [50] }],
      min: 0,
      max: 100,
    });
    expect(Number(dotsOf(el)[0].getAttribute('cy'))).toBeCloseTo(
      LINE_PLOT_HEIGHT / 2,
      6
    );
  });

  it('draws a reading past the ceiling AT it, and still reports the truth', () => {
    const el = mount({
      label: 'Latency',
      labels: ['a'],
      series: [{ name: 'a', values: [150] }],
      min: 0,
      max: 100,
    });
    expect(Number(dotsOf(el)[0].getAttribute('cy'))).toBe(0);
    expect(bodyOf(el)).toEqual([['150']]);
  });

  it('renders no NaN for a SINGLE reading, and still marks it', () => {
    const el = mount({
      label: 'Latency',
      labels: ['Mon'],
      series: [{ name: 'a', values: [42] }],
    });
    expect(el.innerHTML).not.toMatch(/NaN/);
    expect(pathsOf(el)[0].getAttribute('d')).toBeNull();
    expect(Number(dotsOf(el)[0].getAttribute('cx'))).toBe(
      LINE_VIEWBOX_WIDTH / 2
    );
    expect(el.getAttribute('data-status')).toBe('ready');
  });

  it('renders no NaN for all-zero series, and stays READY', () => {
    const el = mount({
      label: 'Latency',
      labels: ['a', 'b'],
      series: [{ name: 'a', values: [0, 0] }],
      legend: 'none',
    });
    expect(el.innerHTML).not.toMatch(/NaN|Infinity/);
    expect(el.getAttribute('data-status')).toBe('ready');
  });

  it('takes null as a gap, without a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Rate',
      labels: ['a', 'b', 'c'],
      series: [{ name: 'a', values: [1, null, 0] }],
    });
    expect(el.querySelectorAll('tbody tr')[1].textContent).toContain('—');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('breaks a line across a hole and leaves no marker there', () => {
    const el = mount({
      label: 'Latency',
      labels: ['a', 'b', 'c', 'd', 'e'],
      series: [{ name: 'a', values: [1, 2, Number.NaN, 3, 4] }],
      legend: 'none',
    });
    expect(pathsOf(el)[0].getAttribute('d')!.match(/M/g)).toHaveLength(2);
    expect(dotsOf(el)[2].hasAttribute('cx')).toBe(false);
    expect(dotsOf(el)[2].hasAttribute('r')).toBe(false);
    expect(el.innerHTML).not.toMatch(/NaN/);
  });

  it('does NOT warn about a series shorter than its axis', () => {
    // The shape both docblocks call supported — "a metric that has not reported
    // yet". Warning that its absent readings "are not finite numbers" accuses
    // the author of supplying data they never supplied, and trains them to
    // ignore the warning that matters.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      label: 'Latency',
      labels: ['a', 'b', 'c', 'd'],
      series: [
        { name: 'full', values: [1, 2, 3, 4] },
        { name: 'partial', values: [1, 2] },
      ],
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('STILL warns about a genuine hole in a short series', () => {
    // The other half: shortening a series must not silence a real fault in it.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      label: 'Latency',
      labels: ['a', 'b', 'c', 'd'],
      series: [{ name: 'partial', values: [1, Number.NaN] }],
      legend: 'none',
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/"partial" at 1/);
    // …and names only the broken index, never the two that never arrived.
    expect(warn.mock.calls[0][0]).not.toMatch(/at 1, 2, 3/);
    warn.mockRestore();
  });

  it('stops a short series where its data does, on the shared axis', () => {
    const el = mount({
      label: 'Latency',
      labels: ['a', 'b', 'c', 'd'],
      series: [
        { name: 'full', values: [1, 2, 3, 4] },
        { name: 'partial', values: [1, 2] },
      ],
    });
    // Four markers each, but the last two of the short series are unplotted.
    expect(dotsOf(el)).toHaveLength(8);
    expect(dotsOf(el)[6].hasAttribute('cx')).toBe(false);
    expect(bodyOf(el)[3]).toEqual(['4', '—']);
  });
});

/* ------------------------------------------------------------------ */
/*  Colour                                                             */
/* ------------------------------------------------------------------ */

describe('<Line> colour', () => {
  it('takes a categorical slot per series index by default', () => {
    const el = mount(BASE);
    expect(pathsOf(el).map(p => p.getAttribute('data-color'))).toEqual([
      'categorical-1',
      'categorical-2',
    ]);
    expect(dotsOf(el)[0].getAttribute('data-color')).toBe('categorical-1');
  });

  it('honours an explicit per-series token', () => {
    const el = mount({
      label: 'Outcomes',
      labels: ['a'],
      series: [
        { name: 'ok', values: [1], color: 'success' },
        { name: 'bad', values: [2], color: 'danger' },
      ],
    });
    expect(pathsOf(el).map(p => p.getAttribute('data-color'))).toEqual([
      'success',
      'danger',
    ]);
  });

  it('fills all six palette slots and no more', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Six',
      labels: ['a', 'b'],
      series: manySeries(6),
    });
    expect(pathsOf(el).map(p => p.getAttribute('data-color'))).toEqual([
      'categorical-1',
      'categorical-2',
      'categorical-3',
      'categorical-4',
      'categorical-5',
      'categorical-6',
    ]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('marks a SEVENTH series off-palette rather than cycling', () => {
    // Cycling would hand series 7 series 1's colour — a wrong answer rendered
    // as a key entry. Neutral alone would make two overflow LINES
    // indistinguishable from each other where two neutral arcs would not be,
    // so the path is also flagged for the dash the stylesheet gives it.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Seven',
      labels: ['a', 'b'],
      series: manySeries(7),
    });
    const seventh = pathsOf(el)[6];
    expect(seventh.hasAttribute('data-color')).toBe(false);
    expect(seventh.dataset.overflow).toBe('true');
    expect(pathsOf(el)[0].dataset.overflow).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/no categorical slot/);
    warn.mockRestore();
  });

  it('clears a colour a reused series no longer has', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const series = signal<LineSeries[]>([
      { name: 'a', values: [1, 2], color: 'danger' },
    ]);
    const el = mount({
      label: 'Latency',
      labels: ['a', 'b'],
      series: () => series(),
      legend: 'none',
    });
    expect(pathsOf(el)[0].getAttribute('data-color')).toBe('danger');
    // @ts-expect-error deliberately invalid token, to force the neutral
    series.set([{ name: 'a', values: [1, 2], color: 'chartreuse' }]);
    expect(pathsOf(el)[0].hasAttribute('data-color')).toBe(false);
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  Key                                                                */
/* ------------------------------------------------------------------ */

describe('<Line> key', () => {
  it('is on by default for more than one series', () => {
    // A line is named by its colour and by nothing else on screen (WCAG 1.4.1).
    const el = mount(BASE);
    expect(el.getAttribute('data-legend')).toBe('end');
    expect(legendOf(el).map(i => i.textContent)).toEqual([
      'eu-west118 to 131',
      'us-east96 to 143',
    ]);
  });

  it('APPEARS when async data resolves to more than one series', () => {
    // The regression this exists for: `series: () => data() ?? []` reads `[]`
    // while a fetch is in flight, so a construction-time decision withheld the
    // key permanently. The chart then drew three coloured lines with colour as
    // the sole carrier of meaning — WCAG 1.4.1 — and said nothing about it.
    const series = signal<LineSeries[]>([]);
    const el = mount({
      label: 'Latency by region',
      labels: LABELS,
      series: () => series(),
    });
    expect(el.hasAttribute('data-legend')).toBe(false);

    series.set(SERIES);
    expect(el.getAttribute('data-legend')).toBe('end');
    expect(el.querySelector<HTMLElement>('.ui-chart-legend')!.hidden).toBe(
      false
    );
    expect(
      legendOf(el).map(
        i => i.querySelector('.ui-chart-legend-name')!.textContent
      )
    ).toEqual(['eu-west', 'us-east']);
  });

  it('WITHDRAWS again when the data falls back to one series', () => {
    const series = signal<LineSeries[]>(SERIES);
    const el = mount({
      label: 'Latency by region',
      labels: LABELS,
      series: () => series(),
    });
    expect(el.getAttribute('data-legend')).toBe('end');

    series.set([SERIES[0]]);
    expect(el.hasAttribute('data-legend')).toBe(false);
    // Emptied as well as hidden: `hidden` leaves text selectable and findable,
    // so a populated key would go on naming a series count the chart lost.
    expect(el.querySelector<HTMLElement>('.ui-chart-legend')!.hidden).toBe(
      true
    );
    expect(legendOf(el)).toHaveLength(0);
  });

  it('keeps the SAME key element across the toggle', () => {
    // Built once and kept, so nothing is created or destroyed mid-life — the
    // half of the construction-time argument that was right.
    const series = signal<LineSeries[]>([]);
    const el = mount({
      label: 'Latency by region',
      labels: LABELS,
      series: () => series(),
    });
    const first = el.querySelector('.ui-chart-legend');
    expect(first).not.toBeNull();
    series.set(SERIES);
    expect(el.querySelector('.ui-chart-legend')).toBe(first);
  });

  it('honours an explicit placement whatever the count, including one series', () => {
    // An explicit `legend` is a statement about the CHART, not about its
    // current data, so it never toggles.
    const series = signal<LineSeries[]>([]);
    const el = mount({
      label: 'Latency',
      labels: LABELS,
      series: () => series(),
      legend: 'bottom',
    });
    expect(el.getAttribute('data-legend')).toBe('bottom');
    series.set([SERIES[0]]);
    expect(el.getAttribute('data-legend')).toBe('bottom');
  });

  it('is OFF by default for a single series', () => {
    // Colour distinguishes nothing there, and the chart label names the line.
    //
    // The ELEMENT still exists — it is built once and kept, so a chart whose
    // data later grows a second series gets its key without any structure being
    // created mid-life. What is off is `data-legend`, the layout handoff it
    // gates, and every row in it.
    const el = mount({
      label: 'Latency',
      labels: ['a', 'b'],
      series: [{ name: 'only', values: [1, 2] }],
    });
    expect(el.hasAttribute('data-legend')).toBe(false);
    expect(el.querySelector<HTMLElement>('.ui-chart-legend')!.hidden).toBe(
      true
    );
    expect(legendOf(el)).toHaveLength(0);
  });

  it('honours an explicit placement, including "none"', () => {
    expect(
      mount({ ...BASE, legend: 'bottom' }).getAttribute('data-legend')
    ).toBe('bottom');
    const off = mount({ ...BASE, legend: 'none' });
    expect(off.hasAttribute('data-legend')).toBe(false);
  });

  it('falls back and warns for an unknown placement', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // @ts-expect-error deliberately invalid placement
    const el = mount({ ...BASE, legend: 'sideways' });
    expect(el.getAttribute('data-legend')).toBe('end');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('paints the key from the SAME resolution as the graphic', () => {
    // A key painted by a second `resolveSeriesColor` call is a key that can
    // disagree with the drawing, and disagree quietly.
    const el = mount(BASE);
    const swatches = Array.from(
      el.querySelectorAll<HTMLElement>('.ui-chart-legend-swatch')
    ).map(s => s.dataset.color);
    expect(swatches).toEqual(
      pathsOf(el).map(p => p.getAttribute('data-color') ?? undefined)
    );
  });

  it('states each series range in the key, matching the <tfoot>', () => {
    const el = mount(BASE);
    const values = Array.from(
      el.querySelectorAll('.ui-chart-legend-value')
    ).map(v => v.textContent);
    expect(values).toEqual(footOf(el).slice(1));
  });
});

/* ------------------------------------------------------------------ */
/*  Accessible table                                                   */
/* ------------------------------------------------------------------ */

describe('<Line> hover emphasis', () => {
  const hover = (t: Element): void => {
    t.dispatchEvent(new Event('pointerover', { bubbles: true }));
  };
  const litIndex = (el: HTMLElement, sel: string): string | null =>
    el.querySelector(`${sel}[data-emphasis]`)?.getAttribute('data-index') ??
    null;

  it('pairs a key row with its line, in both directions', () => {
    // `<Donut>` and `<StackedBar>` had this; `<Line>` shipped with key rows
    // that already carried `data-index` and no listener behind them, so the
    // gesture looked wired and did nothing. Several thin strokes of similar
    // hue are harder to match to a key by eye than a donut's wedges, so this
    // chart needs it more, not less.
    const el = mount({ label: 'Latency', labels: LABELS, series: SERIES });
    const rows = [...el.querySelectorAll('.ui-chart-legend-item')];

    hover(rows[1]);
    expect(litIndex(el, '.ui-line-path')).toBe('1');
    expect(litIndex(el, '.ui-chart-legend-item')).toBe('1');

    hover(pathsOf(el)[0]);
    expect(litIndex(el, '.ui-line-path')).toBe('0');
    expect(litIndex(el, '.ui-chart-legend-item')).toBe('0');
  });

  it('lights a series from its own marker, not a different one', () => {
    // The markers used to carry their POSITION IN THE SERIES as `data-index`,
    // which nothing read. Emphasis resolves `closest('[data-index]')`, so the
    // third point of series 0 would have lit series 3.
    const el = mount({ label: 'Latency', labels: LABELS, series: SERIES });
    const dots = dotsOf(el);
    const last = dots[dots.length - 1];
    hover(last);
    expect(litIndex(el, '.ui-line-path')).toBe(last.getAttribute('data-index'));
  });

  it('lights a series and its markers together', () => {
    const el = mount({ label: 'Latency', labels: LABELS, series: SERIES });
    hover([...el.querySelectorAll('.ui-chart-legend-item')][0]);
    const litDots = [...el.querySelectorAll('.ui-line-dot[data-emphasis]')];
    expect(litDots.length).toBeGreaterThan(0);
    for (const dot of litDots) expect(dot.getAttribute('data-index')).toBe('0');
  });

  it('clears when the pointer leaves', () => {
    const el = mount({ label: 'Latency', labels: LABELS, series: SERIES });
    hover([...el.querySelectorAll('.ui-chart-legend-item')][0]);
    el.querySelector('.ui-chart-body')!.dispatchEvent(
      new Event('pointerleave')
    );
    expect(el.querySelectorAll('[data-emphasis]')).toHaveLength(0);
  });

  it('carries the emphasis across a rebuild that keeps the series', () => {
    // Adding a SERIES forces a mark rebuild — dropping a point does not, since
    // the axis comes from `labels` and a shorter series is the documented "has
    // not reported yet" case with an unchanged mark count.
    //
    // The remembered index is stale against the NEW elements and `set`
    // short-circuits on a repeat, so this is only correct because the redraw
    // resets and then re-applies. Both halves must agree afterwards.
    const data = signal(SERIES);
    const el = mount({ label: 'Live', labels: LABELS, series: () => data() });
    hover([...el.querySelectorAll('.ui-chart-legend-item')][1]!);
    expect(litIndex(el, '.ui-line-path')).toBe('1');

    data.set([...SERIES, { name: 'ap-south', values: [88, 91, 85, 90] }]);
    expect(litIndex(el, '.ui-line-path')).toBe('1');
    expect(litIndex(el, '.ui-chart-legend-item')).toBe('1');

    // And it is still live — hovering elsewhere still moves it.
    hover([...el.querySelectorAll('.ui-chart-legend-item')][2]!);
    expect(litIndex(el, '.ui-line-path')).toBe('2');
    expect(litIndex(el, '.ui-chart-legend-item')).toBe('2');
  });

  it('drops the emphasis when the rebuild removes the series it held', () => {
    const data = signal(SERIES);
    const el = mount({ label: 'Live', labels: LABELS, series: () => data() });
    hover([...el.querySelectorAll('.ui-chart-legend-item')][1]!);
    expect(litIndex(el, '.ui-line-path')).toBe('1');

    data.set([SERIES[0]!]);
    expect(el.querySelectorAll('[data-emphasis]')).toHaveLength(0);
  });

  it('wires nothing when the chart has no key', () => {
    const el = mount({
      label: 'Latency',
      labels: LABELS,
      series: SERIES,
      legend: 'none',
    });
    hover(pathsOf(el)[0]);
    expect(el.querySelectorAll('[data-emphasis]')).toHaveLength(0);
  });
});

describe('<Line> hover emphasis — review findings', () => {
  const hover = (t: Element): void => {
    t.dispatchEvent(new Event('pointerover', { bubbles: true }));
  };
  const litIndex = (el: HTMLElement, sel: string): string | null =>
    el.querySelector(`${sel}[data-emphasis]`)?.getAttribute('data-index') ??
    null;

  it('keeps the two halves in step across a VALUES-only update', () => {
    // `legend.render()` rebuilds every key row from scratch on every effect
    // run; the marks are only rebuilt when the shape changes. So after a poll
    // that changed nothing but numbers, the line stayed lit and its key row
    // went dark — and because `set` short-circuits on a repeated index, the
    // pairing could not recover until the pointer left the body entirely.
    const data = signal(SERIES);
    const el = mount({ label: 'Live', labels: LABELS, series: () => data() });
    const rows = (): Element[] => [
      ...el.querySelectorAll('.ui-chart-legend-item'),
    ];

    hover(rows()[1]!);
    expect(litIndex(el, '.ui-line-path')).toBe('1');
    expect(litIndex(el, '.ui-chart-legend-item')).toBe('1');

    // Same shape, new numbers: the marks are REUSED while every key row is
    // rebuilt from scratch.
    data.set(SERIES.map(s => ({ ...s, values: s.values.map(v => v! + 1) })));

    // The invariant is that the two halves AGREE — never one lit and one dark.
    // They now agree by both staying lit: dropping the highlight a reader is
    // resting on would be consistent but needlessly lossy, and it would be lost
    // from the graphic only, since the rebuilt rows re-light themselves under a
    // stationary pointer.
    expect(litIndex(el, '.ui-line-path')).toBe('1');
    expect(litIndex(el, '.ui-chart-legend-item')).toBe('1');

    // And it is still live rather than stuck.
    hover(rows()[0]!);
    expect(litIndex(el, '.ui-line-path')).toBe('0');
    expect(litIndex(el, '.ui-chart-legend-item')).toBe('0');
  });

  it("leaves a hole's marker with no radius to grow", () => {
    // The CSS gate is asserted in `chart-css.test.ts`; this is the other half
    // of the contract — the component must not hand a hole an `r` for the
    // emphasis rule to find.
    const el = mount({
      label: 'Latency',
      labels: LABELS,
      series: [
        { name: 'eu-west', values: [120, 118, 131, 126] },
        { name: 'us-east', values: [96, 101] },
      ],
    });
    hover([...el.querySelectorAll('.ui-chart-legend-item')][1]!);
    const dots = [...el.querySelectorAll('.ui-line-dot')].filter(
      d => d.getAttribute('data-index') === '1'
    );
    expect(dots).toHaveLength(4);
    expect(dots.filter(d => d.hasAttribute('r'))).toHaveLength(2);
    for (const dot of dots.filter(d => !d.hasAttribute('r'))) {
      expect(dot.hasAttribute('cx')).toBe(false);
      expect(dot.hasAttribute('cy')).toBe(false);
    }
  });
});

describe('<Line> axis labels do not drive series emphasis', () => {
  it('carries no index a series-emphasis handler could read', () => {
    // `wireChartEmphasis` delegates on `.ui-chart-body` and resolves
    // `closest('[data-index]')`, and the axis row sits inside it. The labels
    // carried their POINT index, so moving the pointer off a line and onto the
    // "Wed" label relit series 2 — a different series, silently. Same class as
    // the dot bug this file already records fixing, reintroduced through the
    // axis. Nothing read the attribute.
    const el = mount({
      label: 'Latency',
      labels: LABELS,
      series: SERIES,
    });
    for (const label of el.querySelectorAll<HTMLElement>(
      '.ui-chart-axis-label'
    )) {
      expect(label.dataset.index).toBeUndefined();
      expect(label.closest('[data-index]')).toBeNull();
    }
  });

  it('does not move the emphasis when the pointer reaches the axis', () => {
    const el = mount({ label: 'Latency', labels: LABELS, series: SERIES });
    const rows = [...el.querySelectorAll('.ui-chart-legend-item')];
    rows[0]!.dispatchEvent(new Event('pointerover', { bubbles: true }));
    const lit = (): string | null =>
      el
        .querySelector('.ui-line-path[data-emphasis]')
        ?.getAttribute('data-index') ?? null;
    expect(lit()).toBe('0');

    const labels = [...el.querySelectorAll('.ui-chart-axis-label')];
    labels[2]!.dispatchEvent(new Event('pointerover', { bubbles: true }));
    // Cleared, because the axis is not a mark — never switched to series 2.
    expect(lit()).toBeNull();
  });
});

describe('<Line> invalid legend value', () => {
  it('takes the AUTOMATIC default, which is what the warning promises', () => {
    // Falling back to the placement alone left `autoPlacement` false, pinning
    // `data-legend` on and forcing the key — so a SINGLE-series chart given a
    // bad value got an always-on key, the opposite of the warning's wording.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Latency',
      labels: LABELS,
      series: [SERIES[0]!],
      legend: 'left' as never,
    });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    expect(el.querySelectorAll('.ui-chart-legend-item')).toHaveLength(0);
    expect(
      el.querySelector('.ui-chart-body')!.hasAttribute('data-legend')
    ).toBe(false);
  });
});

describe('<Line> accessible table', () => {
  it('gives every series a column and every point a row', () => {
    const el = mount(BASE);
    expect(el.querySelector('caption')!.textContent).toBe('Latency by region');
    expect(headOf(el)).toEqual(['Point', 'eu-west', 'us-east']);
    expect(rowsOf(el).map(r => r.querySelector('th')!.textContent)).toEqual(
      LABELS
    );
    expect(bodyOf(el)).toEqual([
      ['120', '96'],
      ['118', '101'],
      ['131', '99'],
      ['126', '143'],
    ]);
  });

  it('states the plotted range per series in a <tfoot>, not a total', () => {
    const el = mount(BASE);
    expect(footOf(el)).toEqual([
      'Plotted range (low to high)',
      '118 to 131',
      '96 to 143',
    ]);
  });

  it('keeps that footer true under an explicit domain', () => {
    // The Bars bug this avoids: a footer derived from geometry that
    // contradicts the props it was given.
    const el = mount({ ...BASE, min: 0, max: 100 });
    expect(footOf(el)).toEqual([
      'Plotted range (low to high)',
      '118 to 131',
      '96 to 143',
    ]);
  });

  it('scopes its header cells so the table is navigable', () => {
    const el = mount(BASE);
    expect(
      Array.from(el.querySelectorAll('thead th')).map(th =>
        th.getAttribute('scope')
      )
    ).toEqual(['col', 'col', 'col']);
    expect(
      rowsOf(el).every(
        r => r.querySelector('th')!.getAttribute('scope') === 'row'
      )
    ).toBe(true);
  });

  it('is visually hidden, never display:none — that would remove it', () => {
    const table = mount(BASE).querySelector('table')!;
    // On a wrapping block, not the table: a table box ignores `width: 1px`
    // and its nowrap rows widened a 320px page by the table's width.
    expect(table.parentElement!.tagName).toBe('DIV');
    expect(table.parentElement!.classList.contains('u-sr-only')).toBe(true);
    expect(table.classList.contains('u-sr-only')).toBe(false);
    expect(table.hidden).toBe(false);
  });

  it('stays exposed inside its wrapper — caption, scopes, no axe violations', async () => {
    const el = mount(BASE);
    const table = el.querySelector('table')!;
    expect(table.parentElement!.parentElement).toBe(el);
    expect(table.caption!.textContent).toBe('Latency by region');
    await expectNoA11yViolations(el);
  });
});

/* ------------------------------------------------------------------ */
/*  Size                                                               */
/* ------------------------------------------------------------------ */

describe('<Line> size', () => {
  for (const size of ['sm', 'md', 'lg'] as const) {
    it(`reflects size="${size}" onto data-size`, () => {
      expect(mount({ ...BASE, size }).getAttribute('data-size')).toBe(size);
    });
  }

  it('carries data-size even when none is given', () => {
    expect(mount(BASE).getAttribute('data-size')).toBe('md');
  });

  it('falls back to md and warns for an unknown size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // @ts-expect-error deliberately invalid size
    const el = mount({ ...BASE, size: 'huge' });
    expect(el.getAttribute('data-size')).toBe('md');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  DEV warnings                                                       */
/* ------------------------------------------------------------------ */

describe('<Line> DEV warnings', () => {
  it('names the series a hole belongs to', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      label: 'Latency',
      labels: ['a', 'b'],
      series: [{ name: 'eu-west', values: [1, Number.NaN] }],
      legend: 'none',
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/"eu-west" at 1/);
    warn.mockRestore();
  });

  it('warns once, not once per signal write', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const series = signal<LineSeries[]>([
      { name: 'a', values: [Number.NaN, 1] },
    ]);
    mount({
      label: 'Latency',
      labels: ['a', 'b'],
      series: () => series(),
      legend: 'none',
    });
    series.set([{ name: 'a', values: [Number.NaN, 2] }]);
    series.set([{ name: 'a', values: [Number.NaN, 3] }]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('warns when the domain cannot be used as one', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ ...BASE, min: 100, max: 100 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/not a usable domain/);
    warn.mockRestore();
  });

  it('warns when a reading is drawn at the edge of the plot', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ ...BASE, min: 0, max: 100 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/outside min\/max/);
    warn.mockRestore();
  });

  it('warns about an empty accessible name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ ...BASE, label: '  ' });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/label is empty/);
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  States                                                             */
/* ------------------------------------------------------------------ */

describe('<Line> states', () => {
  it('is ready with data, with an empty live region present', () => {
    const status = mount(BASE).querySelector('.ui-chart-status')!;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toBe('');
  });

  it('reports loading, hides the drawing and the table, and marks the body busy', () => {
    const el = mount({ ...BASE, loading: true });
    expect(el.getAttribute('data-status')).toBe('loading');
    expect(el.querySelector<HTMLElement>('.ui-chart-graphic')!.hidden).toBe(
      true
    );
    expect(el.querySelector<HTMLElement>('table')!.hidden).toBe(true);
    expect(el.querySelector('.ui-chart-body')!.getAttribute('aria-busy')).toBe(
      'true'
    );
    expect(el.hasAttribute('aria-busy')).toBe(false);
  });

  it('reports empty for no series at all', () => {
    const el = mount({ label: 'Latency', labels: [], series: [] });
    expect(el.getAttribute('data-status')).toBe('empty');
  });

  it('reports empty when every reading is a hole', () => {
    const el = mount({
      label: 'Latency',
      labels: ['a'],
      series: [{ name: 'a', values: [Number.NaN] }],
    });
    expect(el.getAttribute('data-status')).toBe('empty');
  });

  it('reports an error, and the error outranks emptiness', () => {
    const el = mount({
      label: 'Latency',
      labels: [],
      series: [],
      error: true,
      errorMessage: 'Metrics service unavailable',
    });
    expect(el.getAttribute('data-status')).toBe('error');
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'Metrics service unavailable'
    );
  });

  it('lets loading outrank an error', () => {
    expect(
      mount({ ...BASE, loading: true, error: true }).getAttribute('data-status')
    ).toBe('loading');
  });

  it('accepts custom state copy', () => {
    const el = mount({
      label: 'Latency',
      labels: [],
      series: [],
      emptyMessage: 'No probes reported yet',
    });
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'No probes reported yet'
    );
  });

  it('keeps the same live-region element across a state change', () => {
    const loading = signal(true);
    const el = mount({ ...BASE, loading: () => loading() });
    const first = el.querySelector('.ui-chart-status');
    loading.set(false);
    expect(el.querySelector('.ui-chart-status')).toBe(first);
  });
});

/* ------------------------------------------------------------------ */
/*  Reactivity                                                         */
/* ------------------------------------------------------------------ */

describe('<Line> reactivity', () => {
  it('redraws the lines, the key AND the table together', () => {
    const series = signal<LineSeries[]>(SERIES);
    const el = mount({
      label: 'Latency',
      labels: LABELS,
      series: () => series(),
    });
    const before = pathsOf(el)[0].getAttribute('d');
    series.set([
      { name: 'eu-west', values: [10, 20, 30, 40] },
      { name: 'us-east', values: [40, 30, 20, 10] },
    ]);
    expect(pathsOf(el)[0].getAttribute('d')).not.toBe(before);
    expect(bodyOf(el)[0]).toEqual(['10', '40']);
    expect(footOf(el)[1]).toBe('10 to 40');
    expect(el.querySelectorAll('.ui-chart-legend-value')[0].textContent).toBe(
      '10 to 40'
    );
  });

  it('reuses the path elements when only the readings change', () => {
    // A brand-new node has no previous `d`, so the motion-safe transition on it
    // never fires. jsdom runs no transitions, so nothing else could catch it.
    const series = signal<LineSeries[]>(SERIES);
    const el = mount({
      label: 'Latency',
      labels: LABELS,
      series: () => series(),
    });
    const [first] = pathsOf(el);
    series.set([
      { name: 'eu-west', values: [1, 2, 3, 4] },
      { name: 'us-east', values: [4, 3, 2, 1] },
    ]);
    expect(pathsOf(el)[0]).toBe(first);
  });

  it('rebuilds when the series count changes', () => {
    const series = signal<LineSeries[]>(SERIES);
    const el = mount({
      label: 'Latency',
      labels: LABELS,
      series: () => series(),
    });
    series.set([{ name: 'eu-west', values: [1, 2, 3, 4] }]);
    expect(pathsOf(el)).toHaveLength(1);
    expect(headOf(el)).toEqual(['Point', 'eu-west']);
    // …and the key withdraws with the second series, because colour is no
    // longer carrying anything. Covered as its own case in the key block.
    expect(legendOf(el)).toHaveLength(0);
  });

  it('rebuilds the key rows when the series count changes under an explicit placement', () => {
    const series = signal<LineSeries[]>(SERIES);
    const el = mount({
      label: 'Latency',
      labels: LABELS,
      series: () => series(),
      legend: 'end',
    });
    expect(legendOf(el)).toHaveLength(2);
    series.set([{ name: 'eu-west', values: [1, 2, 3, 4] }]);
    expect(legendOf(el)).toHaveLength(1);
    expect(el.getAttribute('data-legend')).toBe('end');
  });

  it('leaves the head row alone when only the readings change', () => {
    // A <thead> swapped on every signal write moves a screen reader's cursor
    // out of the table it is reading.
    const series = signal<LineSeries[]>(SERIES);
    const el = mount({
      label: 'Latency',
      labels: LABELS,
      series: () => series(),
    });
    const head = el.querySelector('thead tr');
    series.set([
      { name: 'eu-west', values: [1, 2, 3, 4] },
      { name: 'us-east', values: [4, 3, 2, 1] },
    ]);
    expect(el.querySelector('thead tr')).toBe(head);
  });

  it('treats plain arrays exactly as it treats accessors', () => {
    const a = mount(BASE);
    const b = mount({
      label: 'Latency by region',
      labels: () => LABELS,
      series: () => SERIES,
    });
    expect(pathsOf(b)[0].getAttribute('d')).toBe(
      pathsOf(a)[0].getAttribute('d')
    );
  });

  it('moves between states when the loading accessor flips', () => {
    const loading = signal(true);
    const el = mount({ ...BASE, loading: () => loading() });
    expect(el.getAttribute('data-status')).toBe('loading');
    loading.set(false);
    expect(el.getAttribute('data-status')).toBe('ready');
  });
});

/* ------------------------------------------------------------------ */
/*  Teardown                                                           */
/* ------------------------------------------------------------------ */

describe('<Line> destroy()', () => {
  it('leaves no event listener behind', async () => {
    const leaks = await trackListenerLeaks(() => {
      const series = signal<LineSeries[]>(SERIES);
      const { el, destroy } = Line({
        label: 'Leak check',
        labels: LABELS,
        series: () => series(),
      });
      main.appendChild(el);
      series.set([{ name: 'one', values: [1, 2, 3, 4] }]);
      destroy();
    });
    expect(leaks).toEqual([]);
  });

  it('stops every effect — a later signal write must not touch the DOM', () => {
    const series = signal<LineSeries[]>(SERIES);
    const { el, destroy } = Line({
      label: 'Latency',
      labels: LABELS,
      series: () => series(),
    });
    main.appendChild(el);
    destroy();
    expect(() => series.set([{ name: 'x', values: [1] }])).not.toThrow();
    expect(el.children).toHaveLength(0);
  });

  it('empties the element and is safe to call twice', () => {
    const { el, destroy } = Line(BASE);
    main.appendChild(el);
    destroy();
    expect(el.children).toHaveLength(0);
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

describe('<Line> a11y', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`has no axe violations in the ${theme} theme`, async () => {
      document.documentElement.setAttribute('data-theme', theme);
      const unfreeze = freezeMotion();
      try {
        await expectNoA11yViolations(mount(BASE));
      } finally {
        unfreeze();
      }
    });
  }

  it('has no axe violations with the key under the plot', async () => {
    const unfreeze = freezeMotion();
    try {
      await expectNoA11yViolations(mount({ ...BASE, legend: 'bottom' }));
    } finally {
      unfreeze();
    }
  });

  it('has no axe violations while loading', async () => {
    const unfreeze = freezeMotion();
    try {
      await expectNoA11yViolations(mount({ ...BASE, loading: true }));
    } finally {
      unfreeze();
    }
  });

  it('has no axe violations when empty', async () => {
    const unfreeze = freezeMotion();
    try {
      await expectNoA11yViolations(
        mount({ label: 'Latency', labels: [], series: [] })
      );
    } finally {
      unfreeze();
    }
  });

  it('has no axe violations in the error state', async () => {
    const unfreeze = freezeMotion();
    try {
      await expectNoA11yViolations(
        mount({ label: 'Latency', labels: [], series: [], error: true })
      );
    } finally {
      unfreeze();
    }
  });
});

/* ------------------------------------------------------------------ */
/*  Value axis                                                         */
/* ------------------------------------------------------------------ */

describe('<Line> value axis', () => {
  const ticksOf = (el: HTMLElement): string[] =>
    [...el.querySelectorAll('.ui-chart-value-axis-label')].map(
      t => t.textContent ?? ''
    );

  it('labels every rule, bottom to top, beside the plot', () => {
    const el = mount(BASE);
    expect(ticksOf(el)).toEqual(['0', '50', '100', '150']);
    const graphic = el.querySelector('.ui-chart-graphic')!;
    expect(graphic.hasAttribute('data-value-axis')).toBe(true);
    expect(graphic.firstElementChild?.classList).toContain(
      'ui-chart-value-axis'
    );
    expect(
      el.querySelector('.ui-chart-value-axis')?.getAttribute('aria-hidden')
    ).toBe('true');
  });

  it('puts the top reading on the plot, not past it', () => {
    const el = mount(BASE);
    const top = dotsOf(el).map(d => Number(d.getAttribute('cy')));
    expect(Math.min(...top)).toBeGreaterThan(0);
  });

  it('writes the ticks in the chart’s format, in one unit', () => {
    const el = mount({
      ...BASE,
      format: 'bytes',
      series: [
        { name: 'heap', values: [0.4, 1.2, 1.8, 0.9].map(g => g * 1024 ** 3) },
      ],
    });
    expect(ticksOf(el)).toEqual([
      '0 GiB',
      '0.5 GiB',
      '1 GiB',
      '1.5 GiB',
      '2 GiB',
    ]);
  });

  it('holds an explicit max and drops ticks past it', () => {
    const el = mount({ ...BASE, max: 160 });
    expect(ticksOf(el)).toEqual(['0', '50', '100', '150']);
    const rules = [...el.querySelectorAll('.ui-chart-grid-line')];
    // 150 of 160 sits a sixteenth below the top.
    expect(Number(rules.at(-1)!.getAttribute('y1'))).toBeCloseTo(130 / 16, 1);
  });

  it('valueAxis=false hides the numbers and keeps the scale', () => {
    const el = mount({ ...BASE, valueAxis: false });
    expect(el.querySelector('.ui-chart-value-axis')).toBeNull();
    expect(
      el.querySelector('.ui-chart-graphic')!.hasAttribute('data-value-axis')
    ).toBe(false);
    expect(el.querySelectorAll('.ui-chart-grid-line')).toHaveLength(4);
  });

  it('follows the data', () => {
    const data = signal<LineSeries[]>(SERIES);
    const el = mount({ ...BASE, series: () => data() });
    data.set([{ name: 'eu-west', values: [4, 8, 6, 7] }]);
    // 8 would sit on the top tick, so the scale steps out to 10.
    expect(ticksOf(el)).toEqual(['0', '2', '4', '6', '8', '10']);
  });

  it('hides every other label when the plot is too short for all of them', () => {
    // The axis and the readout each observe; run them all.
    const observers: Array<() => void> = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          observers.push(callback);
        }
        observe(): void {}
        disconnect(): void {}
      }
    );
    const el = mount(BASE);
    const column = el.querySelector<HTMLElement>('.ui-chart-value-axis')!;
    const labels = [
      ...el.querySelectorAll<HTMLElement>('.ui-chart-value-axis-label'),
    ];
    Object.defineProperty(column, 'clientHeight', {
      configurable: true,
      value: 45,
    });
    for (const label of labels) {
      Object.defineProperty(label, 'offsetHeight', {
        configurable: true,
        value: 12,
      });
    }
    observers.forEach(callback => callback());
    // 45px over three gaps is 15px a label, under the 21px a pair needs.
    expect(labels.map(l => l.hidden)).toEqual([false, true, false, true]);
    vi.unstubAllGlobals();
  });
});

describe('<Line> axis labels fit their width', () => {
  const DAYS = Array.from({ length: 30 }, (_, i) =>
    new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10)
  );
  const DAILY: LineSeries[] = [
    { name: 'signals', values: DAYS.map((_, i) => 10 + (i % 7)) },
    { name: 'errors', values: DAYS.map((_, i) => 2 + (i % 3)) },
  ];

  type Observer = {
    targets: Element[];
    unobserved: Element[];
    disconnected: boolean;
  };
  let callbacks: Array<() => void>;
  let observers: Observer[];
  let rowWidth: number;

  beforeEach(() => {
    callbacks = [];
    observers = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        record: Observer = {
          targets: [],
          unobserved: [],
          disconnected: false,
        };
        constructor(callback: () => void) {
          callbacks.push(callback);
          observers.push(this.record);
        }
        observe(target: Element): void {
          this.record.targets.push(target);
        }
        unobserve(target: Element): void {
          this.record.unobserved.push(target);
        }
        disconnect(): void {
          this.record.disconnected = true;
        }
      }
    );
  });

  // jsdom has no layout: every label's text is 70px wide, and nothing inside
  // a hidden ancestor has a box — see the helper.
  let layout: AxisLayout;
  beforeEach(() => {
    layout = installAxisLayout();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    layout.restore();
  });

  /** Model the browser: a label's box is its grid span; its text is 70px. */
  function measured(el: HTMLElement): HTMLElement[] {
    const labels = axisOf(el);
    const columns = 2 * (labels.length - 1);
    Object.defineProperty(el.querySelector('.ui-chart-axis'), 'clientWidth', {
      configurable: true,
      get: () => rowWidth,
    });
    for (const label of labels) {
      Object.defineProperty(label, 'clientWidth', {
        configurable: true,
        get: () =>
          (Number(label.style.getPropertyValue('--_axis-span')) * rowWidth) /
          columns,
      });
      Object.defineProperty(label, 'scrollWidth', {
        configurable: true,
        get: () => 70,
      });
    }
    return labels;
  }

  const shownOf = (labels: HTMLElement[]): number[] =>
    labels.map((l, i) => (l.hidden ? -1 : i)).filter(i => i >= 0);

  const resize = (width: number): void => {
    rowWidth = width;
    callbacks.forEach(callback => callback());
  };

  it('shows fewer labels rather than clipping them when the plot narrows', () => {
    const el = mount({ label: 'Signals per day', series: DAILY, labels: DAYS });
    const labels = measured(el);
    resize(4000);
    expect(shownOf(labels)).toEqual([0, 5, 10, 15, 20, 29]);

    resize(330);
    const shown = shownOf(labels);
    expect(shown.length).toBeLessThan(6);
    expect(shown[0]).toBe(0);
    expect(shown.at(-1)).toBe(29);
    for (let i = 1; i < shown.length; i += 1) {
      expect(shown[i]! - shown[i - 1]!).toBeGreaterThan(1);
    }
    for (const index of shown) {
      expect(
        labels[index]!.scrollWidth,
        `${labels[index]!.textContent} still clipped`
      ).toBeLessThanOrEqual(labels[index]!.clientWidth);
    }
  });

  it('restores the labels when the plot widens again', () => {
    const el = mount({ label: 'Signals per day', series: DAILY, labels: DAYS });
    const labels = measured(el);
    resize(330);
    expect(shownOf(labels).length).toBeLessThan(6);
    resize(4000);
    expect(shownOf(labels)).toEqual([0, 5, 10, 15, 20, 29]);
  });

  it('keeps first and last when even two cannot fit — the ellipsis is the last resort', () => {
    const el = mount({ label: 'Signals per day', series: DAILY, labels: DAYS });
    const labels = measured(el);
    resize(40);
    expect(shownOf(labels)).toEqual([0, 29]);
  });

  it('thins an unthinned axis too, never leaving two adjacent', () => {
    const el = mount({
      ...BASE,
      labels: ['2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24'],
    });
    const labels = measured(el);
    resize(4000);
    expect(shownOf(labels)).toEqual([0, 1, 2, 3]);
    resize(200);
    expect(shownOf(labels)).toEqual([0, 3]);
  });

  it('disconnects its observers on destroy', () => {
    const { el, destroy } = Line({
      label: 'Signals per day',
      series: DAILY,
      labels: DAYS,
    });
    main.appendChild(el);
    const row = el.querySelector('.ui-chart-axis')!;
    const own = observers.filter(o => o.targets.includes(row));
    expect(own).toHaveLength(1);
    destroy();
    expect(own[0]!.disconnected).toBe(true);
  });

  it('shows the middle label in a narrow card, and widens its box to the text', () => {
    const el = mount({ label: 'Signals per day', series: DAILY, labels: DAYS });
    const labels = measured(el);
    resize(310);
    expect(shownOf(labels)).toEqual([0, 15, 29]);
    for (const index of [0, 15, 29]) {
      expect(labels[index]!.clientWidth).toBeGreaterThanOrEqual(70);
    }
  });

  it('re-fits when a web font finishes loading, and stops listening on destroy', () => {
    const fonts = new EventTarget();
    const remove = vi.spyOn(fonts, 'removeEventListener');
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: fonts,
    });
    try {
      const { el, destroy } = Line({
        label: 'Signals per day',
        series: DAILY,
        labels: DAYS,
      });
      main.appendChild(el);
      const labels = measured(el);
      rowWidth = 310;
      // No observer callback: only the font event can re-fit.
      fonts.dispatchEvent(new Event('loadingdone'));
      expect(shownOf(labels)).toEqual([0, 15, 29]);

      destroy();
      expect(remove).toHaveBeenCalledWith('loadingdone', expect.any(Function));
      expect(() => fonts.dispatchEvent(new Event('loadingdone'))).not.toThrow();
    } finally {
      delete (document as { fonts?: unknown }).fonts;
    }
  });

  it('does not re-measure on a render with the same names at the same width', () => {
    const data = signal<LineSeries[]>(DAILY);
    const el = mount({
      label: 'Signals per day',
      series: () => data(),
      labels: DAYS,
    });
    measured(el);
    resize(310);
    const once = layout.reads;
    expect(once).toBeGreaterThan(0);

    data.set(DAILY.map(s => ({ ...s, values: s.values.map(v => v! + 1) })));
    expect(layout.reads).toBe(once);

    resize(320);
    expect(layout.reads).toBeGreaterThan(once);
  });

  /** Deliver a real entry, height included, as the browser does. */
  const observe = (width: number, height: number): void => {
    rowWidth = width;
    const entry = { contentRect: { width, height } };
    callbacks.forEach(callback =>
      (callback as (entries: unknown[]) => void)([entry])
    );
  };

  it('re-observes a row it could not measure, so a parent reveal re-fits it', () => {
    const names = signal(DAYS.map((_, i) => `d${i}`));
    const el = mount({
      label: 'Signals per day',
      series: DAILY,
      labels: () => names(),
    });
    const labels = measured(el);
    observe(330, 14);
    const row = el.querySelector('.ui-chart-axis')!;
    const own = observers.find(o => o.targets.includes(row))!;

    // A parent tab hides the chart while its names change, then shows it at
    // the size it had. The chart itself does not render on the reveal.
    main.hidden = true;
    names.set(DAYS);
    main.hidden = false;
    expect(shownOf(labels)).toEqual([0, 5, 10, 15, 20, 29]);
    expect(own.unobserved).toContain(row);
    expect(own.targets.filter(t => t === row)).toHaveLength(2);

    // Re-observing delivers on the next layout with a box.
    observe(330, 14);
    expect(shownOf(labels)).toEqual([0, 15, 29]);
    for (const index of [0, 15, 29]) {
      expect(labels[index]!.clientWidth).toBeGreaterThanOrEqual(70);
    }
  });

  it('fits on the reveal when loading clears, with no resize', () => {
    const names = signal(DAYS.map((_, i) => `d${i}`));
    const loading = signal(false);
    const el = mount({
      label: 'Signals per day',
      series: DAILY,
      labels: () => names(),
      loading: () => loading(),
    });
    const labels = measured(el);
    observe(330, 14);

    loading.set(true);
    names.set(DAYS);
    loading.set(false);

    expect(shownOf(labels)).toEqual([0, 15, 29]);
    for (const index of [0, 15, 29]) {
      expect(labels[index]!.clientWidth).toBeGreaterThanOrEqual(70);
    }
  });

  it('widens a kept label whose midpoint box is narrower than its text', () => {
    const el = mount({ label: 'Signals per day', series: DAILY, labels: DAYS });
    const labels = measured(el);
    // At 400px two kept labels' midpoint boxes are under 70px.
    resize(400);
    const shown = shownOf(labels);
    expect(shown.length).toBeGreaterThan(3);
    for (const index of shown) {
      expect(
        labels[index]!.clientWidth,
        `${labels[index]!.textContent} box`
      ).toBeGreaterThanOrEqual(70);
    }
  });

  it('keeps thinned labels out of layout, and dropped ones in it', () => {
    const el = mount({ label: 'Signals per day', series: DAILY, labels: DAYS });
    const labels = measured(el);
    resize(310);
    const thinned = labels.filter(l => l.hasAttribute('data-thinned'));
    // 30 dates thin to 6 candidates.
    expect(thinned).toHaveLength(24);
    expect(thinned.every(l => l.hidden)).toBe(true);
    const dropped = labels.filter(
      l => l.hidden && !l.hasAttribute('data-thinned')
    );
    expect(dropped.map(l => labels.indexOf(l))).toEqual([5, 10, 20]);
  });

  it('lets one label measure zero without giving up on the row', () => {
    layout.textWidth = text => (text === '\u200B' ? 0 : 70);
    const el = mount({
      label: 'Signals per day',
      series: DAILY,
      labels: DAYS.map((day, i) => (i === 5 ? '\u200B' : day)),
    });
    const labels = measured(el);
    resize(310);
    expect(shownOf(labels)).toEqual([0, 15, 29]);
  });

  it('reads layout widths, so neither a transform nor rounding shrinks text', () => {
    const spans = (scale: number, offset: number): string[] => {
      main.replaceChildren();
      const el = mount({
        label: 'Signals per day',
        series: DAILY,
        labels: DAYS,
      });
      measured(el);
      // What the rendered geometry would say: a 0.97 modal entrance, an
      // `offsetWidth` rounded from 270.390625. The fit must read neither.
      const row = el.querySelector<HTMLElement>('.ui-chart-axis')!;
      Object.defineProperty(row, 'offsetWidth', {
        configurable: true,
        get: () => offset,
      });
      row.getBoundingClientRect = () =>
        ({ width: 270.390625 * scale }) as DOMRect;
      const proto = Range.prototype as { getBoundingClientRect?: unknown };
      const real = proto.getBoundingClientRect;
      proto.getBoundingClientRect = () => ({ width: 70 * scale }) as DOMRect;
      observe(270.390625, 14);
      if (real === undefined) delete proto.getBoundingClientRect;
      else proto.getBoundingClientRect = real;
      return axisOf(el).map(l => l.style.getPropertyValue('--_axis-span'));
    };
    const plain = spans(1, 270.390625);
    expect(spans(0.97, 270.390625)).toEqual(plain);
    expect(spans(1, 270)).toEqual(plain);
    expect(spans(0, 270)).toEqual(plain);
  });

  it('re-measures when the label type changes but the row does not resize', () => {
    const el = mount({ label: 'Signals per day', series: DAILY, labels: DAYS });
    measured(el);
    const sample = el.querySelector('.ui-chart-axis-sample')!;
    expect(sample).not.toBeNull();
    const deliver = (target: Element, width: number, height: number): void =>
      callbacks.forEach(callback =>
        (callback as (entries: unknown[]) => void)([
          { target, contentRect: { width, height } },
        ])
      );
    rowWidth = 310;
    deliver(sample, 80, 14);
    const once = layout.reads;
    expect(once).toBeGreaterThan(0);

    // An unchanged sample keeps the cache.
    deliver(sample, 80, 14);
    expect(layout.reads).toBe(once);

    // A larger `--font-size-xs` under a fixed `line-height`: the sample
    // widens, the row does not resize.
    deliver(sample, 128, 14);
    expect(layout.reads).toBeGreaterThan(once);
  });

  it('re-measures on the first sample delivery, for a type change made before it', () => {
    const el = mount({ label: 'Signals per day', series: DAILY, labels: DAYS });
    measured(el);
    rowWidth = 310;
    // Fits and caches before the sample was ever delivered.
    resize(310);
    const once = layout.reads;
    expect(once).toBeGreaterThan(0);

    const target = el.querySelector('.ui-chart-axis-sample')!;
    callbacks.forEach(callback =>
      (callback as (entries: unknown[]) => void)([
        { target, contentRect: { width: 128, height: 14 } },
      ])
    );
    expect(layout.reads).toBeGreaterThan(once);
  });

  it('fits at the current width after reset, and on an explicit fit()', () => {
    const axis = buildAxisRow('ui-line-axis');
    main.appendChild(axis.el);
    Object.defineProperty(axis.el, 'clientWidth', {
      configurable: true,
      get: () => rowWidth,
    });
    const all = DAYS.map(() => true);
    const visible = (): number[] => shownOf([...axis.items]);
    const row = observers.at(-1)!;

    // What a row created at 310px shows.
    const fresh = buildAxisRow('ui-line-axis');
    main.appendChild(fresh.el);
    Object.defineProperty(fresh.el, 'clientWidth', { get: () => 310 });
    fresh.render(DAYS, all);
    const at310 = shownOf([...fresh.items]);
    fresh.reset();
    expect(at310.length).toBeLessThan(30);

    axis.render(DAYS, all);
    observe(4000, 14);
    expect(visible()).toHaveLength(30);

    // The caller resized the host; the observer has not delivered yet.
    rowWidth = 310;
    axis.fit();
    expect(visible()).toEqual(at310);

    // The fresh width is kept: later renders read no width until a resize.
    let reads = 0;
    Object.defineProperty(axis.el, 'clientWidth', {
      configurable: true,
      get: () => {
        reads += 1;
        return rowWidth;
      },
    });
    for (let i = 0; i < 10; i += 1) axis.render(DAYS, all);
    expect(reads).toBe(0);
    expect(visible()).toEqual(at310);

    // An explicit fit re-measures the text even at an unchanged width.
    const before = layout.reads;
    axis.fit();
    expect(layout.reads).toBeGreaterThan(before);

    observe(4000, 14);
    axis.reset();
    expect(row.disconnected).toBe(true);
    rowWidth = 310;
    axis.render(DAYS, all);
    expect(visible()).toEqual(at310);
    // Reused after reset, it is observed again.
    expect(row.targets.filter(t => t === axis.el)).toHaveLength(2);
    axis.reset();
  });

  it('renders without a ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const el = mount({ label: 'Signals per day', series: DAILY, labels: DAYS });
    expect(shownOf(axisOf(el))).toEqual([0, 5, 10, 15, 20, 29]);
  });
});

describe('<Line> includeZero', () => {
  const NARROW: LineSeries[] = [{ name: 'p95', values: [121, 128, 134, 126] }];

  it('keeps zero in the scale by default', () => {
    const el = mount({ ...BASE, series: NARROW });
    expect(el.querySelector('.ui-chart-value-axis-label')?.textContent).toBe(
      '0'
    );
  });

  it('includeZero=false fits the scale to the readings', () => {
    const el = mount({ ...BASE, series: NARROW, includeZero: false });
    const ticks = [...el.querySelectorAll('.ui-chart-value-axis-label')].map(
      t => t.textContent
    );
    expect(ticks).toEqual(['120', '125', '130', '135']);
    // The lowest reading now sits near the floor rather than at the top.
    const ys = dotsOf(el).map(d => Number(d.getAttribute('cy')));
    expect(Math.max(...ys)).toBeGreaterThan(LINE_PLOT_HEIGHT * 0.8);
  });

  it('an explicit min still wins', () => {
    const el = mount({ ...BASE, series: NARROW, includeZero: false, min: 0 });
    expect(el.querySelector('.ui-chart-value-axis-label')?.textContent).toBe(
      '0'
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Series toggle                                                      */
/* ------------------------------------------------------------------ */

describe('<Line> hides and shows a series from its key', () => {
  const buttons = (el: HTMLElement): HTMLButtonElement[] => [
    ...el.querySelectorAll<HTMLButtonElement>('.ui-chart-legend button'),
  ];
  const valueTicks = (el: HTMLElement): string[] =>
    [...el.querySelectorAll('.ui-chart-value-axis-label')].map(
      t => t.textContent ?? ''
    );

  it('names each toggle by its series and starts every one pressed', () => {
    const el = mount(BASE);
    expect(
      buttons(el).map(b => [b.textContent, b.getAttribute('aria-pressed')])
    ).toEqual([
      ['eu-west', 'true'],
      ['us-east', 'true'],
    ]);
  });

  it('a click hides the line, refits the scale and keeps the table whole', () => {
    const el = mount({
      ...BASE,
      series: [
        { name: 'small', values: [1, 2, 3, 4] },
        { name: 'big', values: [100, 400, 300, 200] },
      ],
    });
    expect(valueTicks(el).at(-1)).toBe('500');
    buttons(el)[1].click();

    const [small, big] = pathsOf(el);
    expect(big.hasAttribute('d')).toBe(false);
    expect(small.getAttribute('d')).toBeTruthy();
    expect(valueTicks(el).at(-1)).toBe('5');
    expect(buttons(el)[1].getAttribute('aria-pressed')).toBe('false');
    expect(
      el.querySelectorAll('.ui-chart-legend-item')[1].hasAttribute('data-off')
    ).toBe(true);
    // The table is the record, not the view.
    expect(rowsOf(el)[1].textContent).toContain('400');
    expect(el.querySelector('tfoot')!.textContent).toContain('100 to 400');

    buttons(el)[1].click();
    expect(big.getAttribute('d')).toBeTruthy();
    expect(valueTicks(el).at(-1)).toBe('500');
  });

  it('a click anywhere on the row toggles it', () => {
    const el = mount(BASE);
    el.querySelector<HTMLElement>('.ui-chart-legend-value')!.click();
    expect(buttons(el)[0].getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps keyboard focus on the toggle across the redraw', () => {
    const el = mount(BASE);
    buttons(el)[1].focus();
    buttons(el)[1].click();
    expect(document.activeElement).toBe(buttons(el)[1]);
  });

  it('follows the series by name when a poll reorders them', () => {
    const data = signal<LineSeries[]>(SERIES);
    const el = mount({ ...BASE, series: () => data() });
    buttons(el)[0].click(); // hide eu-west
    data.set([SERIES[1], SERIES[0]]);
    expect(
      buttons(el).map(b => [b.textContent, b.getAttribute('aria-pressed')])
    ).toEqual([
      ['us-east', 'true'],
      ['eu-west', 'false'],
    ]);
    expect(pathsOf(el)[1].hasAttribute('d')).toBe(false);
  });

  it('keeps focus on the same series when a poll reorders them', () => {
    const data = signal<LineSeries[]>(SERIES);
    const el = mount({ ...BASE, series: () => data() });
    buttons(el)[0].focus(); // eu-west
    data.set([SERIES[1], SERIES[0]]);
    expect(document.activeElement).toBe(buttons(el)[1]);
    expect(document.activeElement!.textContent).toBe('eu-west');
  });

  it('restores focus without scrolling the page', () => {
    const data = signal<LineSeries[]>(SERIES);
    const el = mount({ ...BASE, series: () => data() });
    buttons(el)[0].focus();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    data.set([...SERIES]);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it('a hidden series comes back when it is the only one left', () => {
    const data = signal<LineSeries[]>(SERIES);
    const el = mount({ ...BASE, series: () => data() });
    buttons(el)[0].click(); // hide eu-west
    data.set([SERIES[0]]);
    // The automatic key is gone, so nothing could show it again.
    expect(el.querySelector<HTMLElement>('.ui-chart-legend')!.hidden).toBe(
      true
    );
    expect(pathsOf(el)[0].getAttribute('d')).toBeTruthy();
  });

  it('hiding every line leaves a ready chart, not an empty one', () => {
    const el = mount(BASE);
    buttons(el)[0].click();
    buttons(el)[1].click();
    expect(el.getAttribute('data-status')).toBe('ready');
  });

  it('hiding every line keeps the full scale and its grid', () => {
    const el = mount(BASE);
    const ys = () =>
      [...el.querySelectorAll('.ui-chart-grid-line')].map(r =>
        r.getAttribute('y1')
      );
    const grid = ys();
    const ticks = valueTicks(el);
    buttons(el)[0].click();
    buttons(el)[1].click();
    expect(ys()).toEqual(grid);
    expect(valueTicks(el)).toEqual(ticks);
  });

  it('forgets a hidden name the data no longer has', () => {
    const data = signal<LineSeries[]>(SERIES);
    const el = mount({ ...BASE, series: () => data() });
    buttons(el)[0].click(); // hide eu-west
    data.set([{ ...SERIES[0], name: 'eu-central' }, SERIES[1]]);
    data.set(SERIES);
    expect(buttons(el)[0].getAttribute('aria-pressed')).toBe('true');
    expect(pathsOf(el)[0].getAttribute('d')).toBeTruthy();
  });

  it('keeps a focused toggle on the chart when the key empties', () => {
    const data = signal<LineSeries[]>(SERIES);
    const el = mount({ ...BASE, legend: 'end', series: () => data() });
    buttons(el)[1].focus();
    data.set([]);
    expect(document.activeElement).toBe(el);
  });

  it('keeps a focused toggle on the chart when the automatic key goes', () => {
    const data = signal<LineSeries[]>(SERIES);
    const el = mount({ ...BASE, series: () => data() });
    buttons(el)[1].focus();
    data.set([SERIES[0]]);
    expect(document.activeElement).toBe(el);
  });

  it('has no axe violations with a series hidden', async () => {
    const el = mount(BASE);
    buttons(el)[0].click();
    await expectNoA11yViolations(el);
  });
});
