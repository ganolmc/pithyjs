// @vitest-environment jsdom
//
// jsdom rather than the package default (happy-dom) because this file runs
// axe-core, which needs Range/getComputedStyle support happy-dom does not
// fully implement. See tests/helpers/a11y.ts.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { LineArea } from '../src/atoms/data/line-area/LineArea';
import {
  LINE_AREA_DOT_RADIUS,
  LINE_AREA_PLOT_HEIGHT,
  LINE_AREA_VIEWBOX_WIDTH,
} from '../src/atoms/data/chart/geometry';
import { expectNoA11yViolations } from './helpers/a11y';
import { installAxisLayout, type AxisLayout } from './helpers/axis-layout';
import { trackListenerLeaks } from './helpers/listener-leaks';

/* ------------------------------------------------------------------ */
/*  Setup                                                              */
/* ------------------------------------------------------------------ */

let main: HTMLElement;
let destroyers: Array<() => void>;

const VALUES = [12, 18, 15, 24, 21];
const LABELS = ['W1', 'W2', 'W3', 'W4', 'W5'];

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

function mount(props: Parameters<typeof LineArea>[0]): HTMLElement {
  const { el, destroy } = LineArea(props);
  destroyers.push(destroy);
  main.appendChild(el);
  return el;
}

const lineOf = (el: HTMLElement): SVGElement =>
  el.querySelector<SVGElement>('.ui-line-area-line')!;

const fillOf = (el: HTMLElement): SVGElement =>
  el.querySelector<SVGElement>('.ui-line-area-fill')!;

const dotOf = (el: HTMLElement): SVGElement =>
  el.querySelector<SVGElement>('.ui-line-area-dot')!;

const axisOf = (el: HTMLElement): HTMLElement[] =>
  Array.from(el.querySelectorAll<HTMLElement>('.ui-chart-axis-label'));

const rowsOf = (el: HTMLElement): HTMLTableRowElement[] =>
  Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr'));

const cellsOf = (el: HTMLElement): string[] =>
  rowsOf(el).map(r => r.querySelector('td')!.textContent ?? '');

const footOf = (el: HTMLElement): string[] =>
  Array.from(el.querySelectorAll('tfoot th, tfoot td')).map(
    c => c.textContent ?? ''
  );

/** Every coordinate in a `d`, as numbers. Empty when there is no path. */
const coords = (node: SVGElement): number[] => {
  const d = node.getAttribute('d');
  if (d === null) return [];
  return [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map(m => Number(m[0]));
};

const BASE = { label: 'Sessions per week', values: VALUES, labels: LABELS };

/* ------------------------------------------------------------------ */
/*  Structure                                                          */
/* ------------------------------------------------------------------ */

describe('<LineArea> structure', () => {
  // @codex:example pithy.ui-kit.line-area
  it('renders a <figure> carrying both chart classes', () => {
    const el = mount(BASE);
    expect(el.tagName).toBe('FIGURE');
    expect(el.classList.contains('ui-chart')).toBe(true);
    expect(el.classList.contains('ui-line-area')).toBe(true);
    expect(el.getAttribute('data-status')).toBe('ready');
  });

  it('hides the drawing from assistive technology — the table is the data', () => {
    const el = mount(BASE);
    expect(el.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(
      el.querySelector('.ui-chart-axis')!.getAttribute('aria-hidden')
    ).toBe('true');
  });

  it('sizes the plot by its viewBox and nothing else', () => {
    const el = mount(BASE);
    expect(el.querySelector('svg')!.getAttribute('viewBox')).toBe(
      `0 0 ${LINE_AREA_VIEWBOX_WIDTH} ${LINE_AREA_PLOT_HEIGHT}`
    );
  });

  it('rules the plot on its value-axis ticks', () => {
    // Readings top out at 24, so the scale snaps to 0-25 in steps of 5.
    const el = mount(BASE);
    const rules = Array.from(el.querySelectorAll('.ui-chart-grid-line'));
    expect(rules.map(r => Number(r.getAttribute('y1')))).toEqual([
      LINE_AREA_PLOT_HEIGHT,
      112,
      84,
      56,
      28,
      0,
    ]);
    const ticks = [...el.querySelectorAll('.ui-chart-value-axis-label')];
    expect(ticks.map(t => t.textContent)).toEqual([
      '0',
      '5',
      '10',
      '15',
      '20',
      '25',
    ]);
  });

  it('valueAxis=false hides the numbers and keeps the scale', () => {
    const el = mount({ ...BASE, valueAxis: false });
    expect(el.querySelector('.ui-chart-value-axis')).toBeNull();
    expect(el.querySelectorAll('.ui-chart-grid-line')).toHaveLength(6);
  });

  it('keeps zero in the scale: the fill’s height is the reading', () => {
    const el = mount({ ...BASE, values: [121, 128, 134] });
    expect(el.querySelector('.ui-chart-value-axis-label')?.textContent).toBe(
      '0'
    );
  });

  it('draws a line, an area under it and ONE marker', () => {
    const el = mount(BASE);
    expect(lineOf(el).getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+( L.+)+$/);
    // Closed to the plot floor and back — that is what makes it an area.
    expect(fillOf(el).getAttribute('d')).toMatch(/Z$/);
    expect(el.querySelectorAll('.ui-line-area-dot')).toHaveLength(1);
  });

  it('parks that marker on the LAST reading, not the first', () => {
    const el = mount(BASE);
    expect(Number(dotOf(el).getAttribute('cx'))).toBe(LINE_AREA_VIEWBOX_WIDTH);
    expect(dotOf(el).getAttribute('r')).toBe(String(LINE_AREA_DOT_RADIUS));
  });

  it('emits the axis as DOM, not as SVG text', () => {
    // The reason the chart is split: SVG <text> has no ellipsis, no tabular
    // figures and no WCAG 1.4.4 text scaling. If this starts failing the
    // rendering medium changed and the SCSS assumptions went with it.
    const el = mount(BASE);
    expect(el.querySelectorAll('svg text')).toHaveLength(0);
    expect(axisOf(el).map(n => n.textContent)).toEqual(LABELS);
  });

  it('places each label on the grid line its point sits on', () => {
    // 2(N-1) implicit columns; the ends take one each and are edge-aligned,
    // every inner label straddles two so its centre IS its point's position.
    const el = mount(BASE);
    const placement = axisOf(el).map(n => [
      n.style.getPropertyValue('--_axis-col'),
      n.style.getPropertyValue('--_axis-span'),
      n.dataset.anchor,
    ]);
    expect(placement).toEqual([
      ['1', '1', 'start'],
      ['2', '2', 'middle'],
      ['4', '2', 'middle'],
      ['6', '2', 'middle'],
      ['8', '1', 'end'],
    ]);
  });

  it('names a point whose label is empty or missing', () => {
    const el = mount({
      label: 'Sessions',
      values: [1, 2, 3],
      labels: ['', '   '],
    });
    expect(axisOf(el).map(n => n.textContent)).toEqual([
      'Point 1',
      'Point 2',
      'Point 3',
    ]);
  });

  it('thins the axis past eight categories, keeping the first and the last', () => {
    const el = mount({
      label: 'Sessions',
      values: Array.from({ length: 10 }, (_, i) => i + 1),
      labels: Array.from({ length: 10 }, (_, i) => `W${i + 1}`),
    });
    const shown = axisOf(el).filter(n => !n.hidden);
    expect(shown.length).toBeLessThan(10);
    expect(shown[0].textContent).toBe('W1');
    // The design source drops `i % 2`, which loses the final label of every
    // even-length axis — the one reading a dashboard is looked at for.
    expect(shown[shown.length - 1].textContent).toBe('W10');
  });

  it('never leaves two SHOWN labels in adjacent grid slots', () => {
    // Keeping both ends on an even count also kept `total - 2`, so the final
    // pair abutted: measured at 600px over ten categories the gaps ran 66.7,
    // 66.7, 66.7, 66.7, 0.0 px. The version of the test above passes on that
    // output, because it only asks whether the two ends survived — which is how
    // the defect reached review.
    //
    // Asserted on the rendered PLACEMENT rather than on the visibility flags,
    // so a future change that keeps the right indices but places them wrongly
    // still goes red. Both parities, because the bug had only one.
    for (const count of [9, 10, 11, 12, 17, 20]) {
      const el = mount({
        label: 'Sessions',
        values: Array.from({ length: count }, (_, i) => i + 1),
        labels: Array.from({ length: count }, (_, i) => `W${i + 1}`),
      });
      const columns = axisOf(el)
        .filter(n => !n.hidden)
        .map(n => Number(n.style.getPropertyValue('--_axis-col')));
      for (let i = 1; i < columns.length; i += 1) {
        expect(
          columns[i] - columns[i - 1],
          `count=${count}: slots ${columns[i - 1]} and ${columns[i]} collide`
        ).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('widens a kept label into the slots thinning freed, centred on its point', () => {
    const el = mount({
      label: 'Signals per day',
      values: Array.from({ length: 30 }, (_, i) => i + 1),
      labels: Array.from({ length: 30 }, (_, i) => `Day ${i + 1}`),
    });
    const placed = axisOf(el)
      .map((n, i) => ({ n, i }))
      .filter(({ n }) => !n.hidden)
      .map(({ n, i }) => [
        i,
        Number(n.style.getPropertyValue('--_axis-col')),
        Number(n.style.getPropertyValue('--_axis-span')),
        n.dataset.anchor,
      ]);
    expect(placed).toEqual([
      [0, 1, 5, 'start'],
      [5, 6, 10, 'middle'],
      [10, 16, 10, 'middle'],
      [15, 26, 10, 'middle'],
      [20, 36, 10, 'middle'],
      [29, 50, 9, 'end'],
    ]);
  });

  it('keeps a thinned label placed, so the survivors do not shuffle', () => {
    const el = mount({
      label: 'Sessions',
      values: Array.from({ length: 10 }, (_, i) => i + 1),
      labels: Array.from({ length: 10 }, (_, i) => `W${i + 1}`),
    });
    const labels = axisOf(el);
    expect(labels).toHaveLength(10);
    expect(labels[1].hidden).toBe(true);
    expect(labels[1].style.getPropertyValue('--_axis-col')).toBe('2');
  });
});

/* ------------------------------------------------------------------ */
/*  Scale                                                              */
/* ------------------------------------------------------------------ */

describe('<LineArea> scale', () => {
  it('draws the highest reading near the top and the lowest near the floor', () => {
    const el = mount({
      label: 'Sessions',
      values: [0, 50],
      labels: ['a', 'b'],
    });
    const [, y0, , y1] = coords(lineOf(el));
    expect(y0).toBe(LINE_AREA_PLOT_HEIGHT);
    expect(y1).toBeLessThan(LINE_AREA_PLOT_HEIGHT / 4);
    // Headroom: the peak never touches y=0, or its marker would be half out.
    expect(y1).toBeGreaterThan(0);
  });

  it('honours an explicit domain — the thing that makes two charts comparable', () => {
    const el = mount({
      label: 'Sessions',
      values: [50],
      labels: ['a'],
      min: 0,
      max: 100,
    });
    // A single reading has no line; the marker carries it.
    expect(Number(dotOf(el).getAttribute('cy'))).toBeCloseTo(
      LINE_AREA_PLOT_HEIGHT / 2,
      6
    );
  });

  it('reads the domain from accessors', () => {
    const ceiling = signal(100);
    const el = mount({
      label: 'Sessions',
      values: [50],
      labels: ['a'],
      min: 0,
      max: () => ceiling(),
    });
    const first = Number(dotOf(el).getAttribute('cy'));
    ceiling.set(200);
    expect(Number(dotOf(el).getAttribute('cy'))).toBeGreaterThan(first);
  });

  it('draws a reading past the ceiling AT it, and still reports the truth', () => {
    const el = mount({
      label: 'Sessions',
      values: [150],
      labels: ['a'],
      min: 0,
      max: 100,
    });
    expect(Number(dotOf(el).getAttribute('cy'))).toBe(0);
    expect(cellsOf(el)).toEqual(['150']);
  });

  it('admits a NEGATIVE reading, which the bar and donut charts do not', () => {
    const el = mount({
      label: 'Net flow',
      values: [-10, 10],
      labels: ['a', 'b'],
    });
    const [, y0, , y1] = coords(lineOf(el));
    expect(y0).toBeGreaterThan(y1);
    expect(cellsOf(el)).toEqual(['-10', '10']);
  });

  it('renders no NaN for a SINGLE reading, and still marks it', () => {
    // `i / (n - 1)` is `0/0` — the design source's arithmetic bug, and the
    // shape a metric has on its first day.
    const el = mount({ label: 'Sessions', values: [42], labels: ['W1'] });
    expect(el.innerHTML).not.toMatch(/NaN/);
    expect(lineOf(el).getAttribute('d')).toBeNull();
    expect(fillOf(el).getAttribute('d')).toBeNull();
    expect(Number(dotOf(el).getAttribute('cx'))).toBe(
      LINE_AREA_VIEWBOX_WIDTH / 2
    );
    expect(el.getAttribute('data-status')).toBe('ready');
  });

  it('renders no NaN for an all-zero series, and stays READY', () => {
    const el = mount({
      label: 'Sessions',
      values: [0, 0, 0],
      labels: ['a', 'b', 'c'],
    });
    expect(el.innerHTML).not.toMatch(/NaN|Infinity/);
    // A flat line along the floor is a real answer, and its axis still names
    // every point. Same call `<Bars>` makes; the opposite of `<Donut>`.
    expect(el.getAttribute('data-status')).toBe('ready');
    expect(coords(lineOf(el)).filter((_, i) => i % 2 === 1)).toEqual([
      LINE_AREA_PLOT_HEIGHT,
      LINE_AREA_PLOT_HEIGHT,
      LINE_AREA_PLOT_HEIGHT,
    ]);
  });

  it('takes null as a gap, without a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Rate',
      labels: ['a', 'b', 'c'],
      values: [1, null, 0],
    });
    expect(el.querySelectorAll('tbody tr')[1].textContent).toContain('—');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('breaks the line across a hole rather than drawing through it', () => {
    const el = mount({
      label: 'Sessions',
      values: [1, 2, Number.NaN, 3, 4],
      labels: ['a', 'b', 'c', 'd', 'e'],
    });
    expect(lineOf(el).getAttribute('d')!.match(/M/g)).toHaveLength(2);
    expect(el.innerHTML).not.toMatch(/NaN/);
  });

  it('marks the last reading that EXISTS, not the last index', () => {
    const el = mount({
      label: 'Sessions',
      values: [1, 2, Number.NaN],
      labels: ['a', 'b', 'c'],
    });
    expect(Number(dotOf(el).getAttribute('cx'))).toBe(
      LINE_AREA_VIEWBOX_WIDTH / 2
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Colour                                                             */
/* ------------------------------------------------------------------ */

describe('<LineArea> colour', () => {
  it('paints line, fill and marker from one slot by default', () => {
    const el = mount(BASE);
    for (const node of [lineOf(el), fillOf(el), dotOf(el)]) {
      expect(node.getAttribute('data-color')).toBe('categorical-1');
    }
  });

  it('honours an explicit token', () => {
    const el = mount({ ...BASE, color: 'success' });
    expect(lineOf(el).getAttribute('data-color')).toBe('success');
  });

  it('falls back to the neutral mark colour for a token that is not one', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // @ts-expect-error deliberately invalid token
    const el = mount({ ...BASE, color: 'chartreuse' });
    expect(lineOf(el).hasAttribute('data-color')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  Accessible table                                                   */
/* ------------------------------------------------------------------ */

describe('<LineArea> accessible table', () => {
  it('carries every exact reading, captioned by the label', () => {
    const el = mount(BASE);
    expect(el.querySelector('caption')!.textContent).toBe('Sessions per week');
    expect(rowsOf(el).map(r => r.querySelector('th')!.textContent)).toEqual(
      LABELS
    );
    expect(cellsOf(el)).toEqual(['12', '18', '15', '24', '21']);
  });

  it('reports a hole as an em dash, never as the zero the maths substitutes', () => {
    const el = mount({
      label: 'Sessions',
      values: [1, Number.NaN, 3],
      labels: ['a', 'b', 'c'],
    });
    expect(cellsOf(el)).toEqual(['1', '—', '3']);
  });

  it('states the PLOTTED RANGE in a <tfoot>, not a meaningless total', () => {
    // Adding Monday's queue depth to Tuesday's produces a number that is not a
    // quantity of anything, which is what `<Donut>`'s "Total" row would be here.
    const el = mount(BASE);
    expect(footOf(el)).toEqual(['Plotted range (low to high)', '12 to 24']);
  });

  it('keeps that footer true under an explicit domain', () => {
    // The Bars bug this avoids: a footer derived from geometry that contradicts
    // the props it was given. This describes the DATA, so a domain cannot move
    // it — and a value clamped for drawing is still reported in full.
    const el = mount({ ...BASE, min: 0, max: 20 });
    expect(footOf(el)).toEqual(['Plotted range (low to high)', '12 to 24']);
  });

  it('reads a flat series as one reading, not as a range of nothing', () => {
    const el = mount({ label: 'Sessions', values: [5, 5], labels: ['a', 'b'] });
    expect(footOf(el)[1]).toBe('5');
  });

  it('reads an all-hole series as an em dash', () => {
    const el = mount({
      label: 'Sessions',
      values: [Number.NaN],
      labels: ['a'],
    });
    // …which is the empty state, so the table is hidden — but the row must
    // still be honest for the moment data arrives.
    expect(footOf(el)[1]).toBe('—');
  });

  it('scopes its header cells so the table is navigable', () => {
    const el = mount(BASE);
    expect(
      Array.from(el.querySelectorAll('thead th')).map(th =>
        th.getAttribute('scope')
      )
    ).toEqual(['col', 'col']);
    expect(
      rowsOf(el).every(
        r => r.querySelector('th')!.getAttribute('scope') === 'row'
      )
    ).toBe(true);
  });

  it('is visually hidden, never display:none — that would remove it', () => {
    const el = mount(BASE);
    const table = el.querySelector('table')!;
    // On a wrapping block: a table box ignores `width: 1px` and widens a
    // narrow page by its own width.
    expect(table.parentElement!.tagName).toBe('DIV');
    expect(table.parentElement!.classList.contains('u-sr-only')).toBe(true);
    expect(table.parentElement!.parentElement).toBe(el);
    expect(table.classList.contains('u-sr-only')).toBe(false);
    expect(table.hidden).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/*  Size                                                               */
/* ------------------------------------------------------------------ */

describe('<LineArea> size', () => {
  for (const size of ['sm', 'md', 'lg'] as const) {
    it(`reflects size="${size}" onto data-size`, () => {
      const el = mount({ ...BASE, size });
      expect(el.getAttribute('data-size')).toBe(size);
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

  it('renders a caption at size="sm" and does NOT warn it is inert', () => {
    // `warnInertCaption` assumes `sm` caps at 8rem. This chart clears the cap,
    // because its width is its time axis, so an `sm` chart in a wide column
    // shows its caption perfectly well and the warning would be a lie.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({ ...BASE, size: 'sm', caption: 'sessions' });
    expect(el.querySelector('.ui-line-area-caption')!.textContent).toBe(
      'sessions'
    );
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('hides the caption from assistive technology — the label names the chart', () => {
    const el = mount({ ...BASE, caption: 'sessions' });
    expect(
      el.querySelector('.ui-line-area-caption')!.getAttribute('aria-hidden')
    ).toBe('true');
  });

  it('emits no caption element at all when none was asked for', () => {
    expect(mount(BASE).querySelector('.ui-line-area-caption')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  DEV warnings                                                       */
/* ------------------------------------------------------------------ */

describe('<LineArea> DEV warnings', () => {
  it('does NOT warn when the axis is longer than the readings', () => {
    // More labels than values is a documented shape — the trailing points have
    // not reported yet — and it must not be reported as broken data.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      label: 'Sessions',
      values: [1, 2],
      labels: ['W1', 'W2', 'W3', 'W4'],
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('warns about readings that are not finite numbers', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      label: 'Sessions',
      values: [1, Number.NaN, Number.POSITIVE_INFINITY],
      labels: ['a', 'b', 'c'],
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/index 1, 2/);
    warn.mockRestore();
  });

  it('warns once, not once per signal write', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const values = signal<number[]>([1, Number.NaN]);
    mount({ label: 'Sessions', values: () => values(), labels: ['a', 'b'] });
    values.set([2, Number.NaN]);
    values.set([3, Number.NaN]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('warns when the domain cannot be used as one', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ ...BASE, min: 100, max: 0 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/not a usable domain/);
    warn.mockRestore();
  });

  it('warns when a reading is drawn at the edge of the plot', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ ...BASE, min: 0, max: 20 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/outside min\/max/);
    warn.mockRestore();
  });

  it('warns about an empty accessible name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ ...BASE, label: '   ' });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/label is empty/);
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  States                                                             */
/* ------------------------------------------------------------------ */

describe('<LineArea> states', () => {
  it('is ready with data, with an empty live region present', () => {
    const el = mount(BASE);
    const status = el.querySelector('.ui-chart-status')!;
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
    // On the BODY, never the root: a live region inside an aria-busy subtree
    // has its changes deferred until busy clears, which is the same call that
    // blanks the region.
    expect(el.querySelector('.ui-chart-body')!.getAttribute('aria-busy')).toBe(
      'true'
    );
    expect(el.hasAttribute('aria-busy')).toBe(false);
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'Loading chart…'
    );
  });

  it('reports empty when there is no reading anywhere', () => {
    const el = mount({ label: 'Sessions', values: [], labels: [] });
    expect(el.getAttribute('data-status')).toBe('empty');
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'No data to display'
    );
  });

  it('reports empty when every reading is a hole', () => {
    const el = mount({
      label: 'Sessions',
      values: [Number.NaN, Number.NaN],
      labels: ['a', 'b'],
    });
    expect(el.getAttribute('data-status')).toBe('empty');
  });

  it('reports an error, and the error outranks emptiness', () => {
    const el = mount({
      label: 'Sessions',
      values: [],
      labels: [],
      error: true,
      errorMessage: 'Metrics service unavailable',
    });
    expect(el.getAttribute('data-status')).toBe('error');
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'Metrics service unavailable'
    );
  });

  it('lets loading outrank an error', () => {
    const el = mount({ ...BASE, loading: true, error: true });
    expect(el.getAttribute('data-status')).toBe('loading');
  });

  it('accepts custom state copy', () => {
    const el = mount({
      label: 'Sessions',
      values: [],
      labels: [],
      emptyMessage: 'No sessions recorded yet',
    });
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'No sessions recorded yet'
    );
  });

  it('keeps the same live-region element across a state change', () => {
    // A role="status" that is replaced reads as an insertion, and polite
    // regions routinely do not announce those.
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

describe('<LineArea> reactivity', () => {
  it('redraws the line AND the table together when the data changes', () => {
    const values = signal([1, 2]);
    const el = mount({
      label: 'Sessions',
      values: () => values(),
      labels: ['a', 'b'],
    });
    const before = lineOf(el).getAttribute('d');
    values.set([2, 1]);
    expect(lineOf(el).getAttribute('d')).not.toBe(before);
    expect(cellsOf(el)).toEqual(['2', '1']);
    expect(footOf(el)[1]).toBe('1 to 2');
  });

  it('reuses the path elements rather than rebuilding them', () => {
    // A brand-new node has no previous `d`, so the motion-safe transition on it
    // never fires and a polling chart snaps instead of easing. jsdom runs no
    // transitions, so nothing else in this suite could catch that.
    const values = signal([1, 2]);
    const el = mount({
      label: 'Sessions',
      values: () => values(),
      labels: ['a', 'b'],
    });
    const path = lineOf(el);
    values.set([3, 4]);
    expect(lineOf(el)).toBe(path);
  });

  it('rebuilds the axis when the category count changes', () => {
    const labels = signal(['a', 'b']);
    const el = mount({
      label: 'Sessions',
      values: [1, 2, 3],
      labels: () => labels(),
    });
    expect(axisOf(el)).toHaveLength(3);
    labels.set(['a', 'b', 'c', 'd', 'e']);
    expect(axisOf(el)).toHaveLength(5);
    expect(rowsOf(el)).toHaveLength(5);
  });

  it('treats plain arrays exactly as it treats accessors', () => {
    const a = mount(BASE);
    const b = mount({
      label: 'Sessions per week',
      values: () => VALUES,
      labels: () => LABELS,
    });
    expect(lineOf(b).getAttribute('d')).toBe(lineOf(a).getAttribute('d'));
  });

  it('moves between states when the loading accessor flips', () => {
    const loading = signal(true);
    const el = mount({ ...BASE, loading: () => loading() });
    expect(el.getAttribute('data-status')).toBe('loading');
    loading.set(false);
    expect(el.getAttribute('data-status')).toBe('ready');
    expect(el.querySelector('.ui-chart-body')!.hasAttribute('aria-busy')).toBe(
      false
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Teardown                                                           */
/* ------------------------------------------------------------------ */

describe('<LineArea> axis labels after a reload', () => {
  const DAYS = Array.from({ length: 30 }, (_, i) =>
    new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10)
  );
  let callbacks: Array<() => void>;
  let rowWidth: number;
  let layout: AxisLayout;

  beforeEach(() => {
    callbacks = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          callbacks.push(callback);
        }
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      }
    );
    // jsdom has no layout: text is 70px wide, and nothing inside a hidden
    // ancestor has a box — see the helper.
    layout = installAxisLayout();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    layout.restore();
  });

  it('fits on the reveal when loading clears, with no resize', () => {
    const names = signal(DAYS.map((_, i) => `d${i}`));
    const loading = signal(false);
    const el = mount({
      label: 'Sessions per day',
      values: DAYS.map((_, i) => 10 + (i % 7)),
      labels: () => names(),
      loading: () => loading(),
    });
    Object.defineProperty(el.querySelector('.ui-chart-axis'), 'clientWidth', {
      configurable: true,
      get: () => rowWidth,
    });
    rowWidth = 330;
    callbacks.forEach(callback => callback());

    loading.set(true);
    names.set(DAYS);
    loading.set(false);

    const shown = axisOf(el)
      .map((label, i) => (label.hidden ? -1 : i))
      .filter(i => i >= 0);
    expect(shown).toEqual([0, 15, 29]);
  });
});

describe('<LineArea> destroy()', () => {
  it('leaves no event listener behind', async () => {
    const leaks = await trackListenerLeaks(() => {
      const values = signal([1, 2]);
      const { el, destroy } = LineArea({
        label: 'Leak check',
        values: () => values(),
        labels: ['a', 'b'],
      });
      main.appendChild(el);
      values.set([3, 4]);
      destroy();
    });
    expect(leaks).toEqual([]);
  });

  it('stops every effect — a later signal write must not touch the DOM', () => {
    const values = signal([1, 2]);
    const { el, destroy } = LineArea({
      label: 'Sessions',
      values: () => values(),
      labels: ['a', 'b'],
    });
    main.appendChild(el);
    destroy();
    expect(() => values.set([9, 9])).not.toThrow();
    expect(el.children).toHaveLength(0);
  });

  it('empties the element and is safe to call twice', () => {
    const { el, destroy } = LineArea(BASE);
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

describe('<LineArea> a11y', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`has no axe violations in the ${theme} theme`, async () => {
      document.documentElement.setAttribute('data-theme', theme);
      const unfreeze = freezeMotion();
      try {
        await expectNoA11yViolations(mount({ ...BASE, caption: 'sessions' }));
      } finally {
        unfreeze();
      }
    });
  }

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
        mount({ label: 'Sessions', values: [], labels: [] })
      );
    } finally {
      unfreeze();
    }
  });

  it('has no axe violations for a single reading', async () => {
    const unfreeze = freezeMotion();
    try {
      await expectNoA11yViolations(
        mount({ label: 'Sessions', values: [42], labels: ['W1'] })
      );
    } finally {
      unfreeze();
    }
  });

  it('has no axe violations in the error state', async () => {
    const unfreeze = freezeMotion();
    try {
      await expectNoA11yViolations(
        mount({ label: 'Sessions', values: [], labels: [], error: true })
      );
    } finally {
      unfreeze();
    }
  });
});
