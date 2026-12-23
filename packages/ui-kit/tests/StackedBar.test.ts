// @vitest-environment jsdom
//
// jsdom rather than the package default (happy-dom) because this file runs
// axe-core, which needs Range/getComputedStyle support happy-dom does not
// fully implement. See tests/helpers/a11y.ts.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import {
  StackedBar,
  type StackedBarSegment,
} from '../src/atoms/data/stacked-bar/StackedBar';
import { MIN_VISIBLE_BAR_PERCENT } from '../src/atoms/data/chart/geometry';
import { expectNoA11yViolations } from './helpers/a11y';
import { trackListenerLeaks } from './helpers/listener-leaks';

/* ------------------------------------------------------------------ */
/*  Setup                                                              */
/* ------------------------------------------------------------------ */

let main: HTMLElement;
let destroyers: Array<() => void>;

const SEGMENTS: StackedBarSegment[] = [
  { label: 'Engineering', value: 50 },
  { label: 'Marketing', value: 30 },
  { label: 'Operations', value: 20 },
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

function mount(props: Parameters<typeof StackedBar>[0]): HTMLElement {
  const { el, destroy } = StackedBar(props);
  destroyers.push(destroy);
  main.appendChild(el);
  return el;
}

const partsOf = (el: HTMLElement): HTMLElement[] =>
  Array.from(el.querySelectorAll<HTMLElement>('.ui-stacked-bar-segment'));

const widthsOf = (el: HTMLElement): string[] =>
  partsOf(el).map(p => p.style.getPropertyValue('--_stack-part'));

const rowsOf = (el: HTMLElement): HTMLTableRowElement[] =>
  Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr'));

const keyRowsOf = (el: HTMLElement): HTMLElement[] =>
  Array.from(el.querySelectorAll<HTMLElement>('.ui-chart-legend-item'));

const keyTextOf = (el: HTMLElement): string[] =>
  keyRowsOf(el).map(
    row =>
      // The quantity and the share are separate fields so each gets its own
      // grid column; joined here only to keep these assertions readable.
      `${row.querySelector('.ui-chart-legend-name')!.textContent} ` +
      `${row.querySelector('.ui-chart-legend-value')!.textContent} · ` +
      `${row.querySelector('.ui-chart-legend-share')!.textContent}`
  );

/** Fire a bubbling pointer entry at `target`, as a real hover would. */
const hover = (target: Element): void => {
  target.dispatchEvent(new Event('pointerover', { bubbles: true }));
};

const emphasisedIndex = (el: HTMLElement, selector: string): number | null => {
  const hit = el.querySelector(`${selector}[data-emphasis]`);
  return hit === null ? null : Number(hit.getAttribute('data-index'));
};

/* ------------------------------------------------------------------ */
/*  Structure                                                          */
/* ------------------------------------------------------------------ */

describe('<StackedBar> structure', () => {
  it('renders a <figure> carrying both chart classes', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    expect(el.tagName).toBe('FIGURE');
    expect(el.classList.contains('ui-chart')).toBe(true);
    expect(el.classList.contains('ui-stacked-bar')).toBe(true);
    expect(el.getAttribute('data-status')).toBe('ready');
  });

  it('hides the drawing from assistive technology — the table is the data', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    expect(
      el.querySelector('.ui-chart-graphic')!.getAttribute('aria-hidden')
    ).toBe('true');
  });

  it('draws one track holding one segment per datum, in order', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    expect(el.querySelectorAll('.ui-stacked-bar-track')).toHaveLength(1);
    expect(partsOf(el)).toHaveLength(3);
    expect(partsOf(el).map(p => p.getAttribute('data-index'))).toEqual([
      '0',
      '1',
      '2',
    ]);
  });

  it('draws no SVG at all — a stacked bar is a flex row of boxes', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    expect(el.querySelector('svg')).toBeNull();
  });

  it('carries no title attribute on a segment — a tooltip is not reachable', () => {
    // The design source put title="…" on each part. Hover has no keyboard and
    // no touch equivalent, and title is not reliably announced; the key and the
    // table carry the mapping instead.
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    for (const part of partsOf(el))
      expect(part.hasAttribute('title')).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/*  Proportions                                                        */
/* ------------------------------------------------------------------ */

describe('<StackedBar> proportions', () => {
  it('divides the bar by each segment’s share of the sum', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    expect(widthsOf(el)).toEqual(['50%', '30%', '20%']);
  });

  it('leaves the shortfall as unfilled track under an explicit total', () => {
    // Meaningful, not a bug: "70 of a budget of 100" is the statement.
    const el = mount({
      label: 'Budget',
      segments: [
        { label: 'Spent', value: 40 },
        { label: 'Committed', value: 30 },
      ],
      total: 100,
    });
    expect(widthsOf(el)).toEqual(['40%', '30%']);
  });

  it('reads the total from an accessor', () => {
    const cap = signal(100);
    const el = mount({
      label: 'Budget',
      segments: [{ label: 'Spent', value: 50 }],
      total: () => cap(),
    });
    expect(widthsOf(el)[0]).toBe('50%');
    cap.set(50);
    expect(widthsOf(el)[0]).toBe('100%');
  });

  it('fills the bar exactly when the parts overrun the stated total', () => {
    const el = mount({
      label: 'Budget',
      segments: [
        { label: 'A', value: 80 },
        { label: 'B', value: 60 },
      ],
      total: 100,
    });
    const drawn = widthsOf(el).map(w => Number.parseFloat(w));
    expect(drawn.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 3);
    // Relative sizes survive the rescale.
    expect(drawn[0]).toBeGreaterThan(drawn[1]);
    // …and the values are still exact.
    expect(rowsOf(el).map(r => Array.from(r.children)[1].textContent)).toEqual([
      '80',
      '60',
    ]);
  });

  it('floors a real-but-tiny segment and makes the largest one pay', () => {
    const el = mount({
      label: 'Long tail',
      segments: [
        { label: 'Bulk', value: 100_000 },
        { label: 'Speck', value: 1 },
      ],
    });
    const drawn = widthsOf(el).map(w => Number.parseFloat(w));
    expect(drawn[1]).toBe(MIN_VISIBLE_BAR_PERCENT);
    // The parts still fit the track — a floored segment that was not paid for
    // would push the last one off the end.
    expect(drawn.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
    // …and the table is exact where the drawing is not.
    expect(rowsOf(el)[1].textContent).toContain('<0.1%');
  });

  it('draws nothing at all for a genuine zero', () => {
    const el = mount({
      label: 'With a zero',
      segments: [
        { label: 'Some', value: 5 },
        { label: 'None', value: 0 },
      ],
    });
    expect(widthsOf(el)[1]).toBe('0%');
    // Still a row in the table — it is a category, it just has nothing.
    expect(rowsOf(el)).toHaveLength(2);
  });

  it('renders no NaN for an all-zero stack', () => {
    const el = mount({
      label: 'Nothing yet',
      segments: [
        { label: 'A', value: 0 },
        { label: 'B', value: 0 },
      ],
    });
    expect(el.innerHTML).not.toContain('NaN');
    expect(el.innerHTML).not.toContain('Infinity');
  });
});

/* ------------------------------------------------------------------ */
/*  Colour key                                                         */
/* ------------------------------------------------------------------ */

describe('<StackedBar> legend', () => {
  it('renders a key by default — colour alone cannot name a segment', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    expect(el.getAttribute('data-legend')).toBe('bottom');
    expect(keyTextOf(el)).toEqual([
      'Engineering 50 · 50%',
      'Marketing 30 · 30%',
      'Operations 20 · 20%',
    ]);
  });

  it('paints each swatch with the token its own segment uses', () => {
    const el = mount({
      label: 'Outcomes',
      segments: [
        { label: 'Passed', value: 9, color: 'success' },
        { label: 'Failed', value: 1, color: 'danger' },
      ],
    });
    const parts = partsOf(el).map(p => p.getAttribute('data-color'));
    const swatches = keyRowsOf(el).map(row =>
      row.querySelector('.ui-chart-legend-swatch')!.getAttribute('data-color')
    );
    expect(swatches).toEqual(parts);
    expect(swatches).toEqual(['success', 'danger']);
  });

  it('assigns categorical slots by index and never cycles past the sixth', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      label: `S${i}`,
      value: i + 1,
    }));
    const el = mount({ label: 'Seven parts', segments: many });
    const colors = partsOf(el).map(p => p.getAttribute('data-color'));
    expect(colors[0]).toBe('categorical-1');
    expect(colors[5]).toBe('categorical-6');
    expect(colors[6]).toBeNull();
  });

  it('hides the key from assistive technology — the table is the data', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    expect(
      el.querySelector('.ui-chart-legend')!.getAttribute('aria-hidden')
    ).toBe('true');
    expect(rowsOf(el)).toHaveLength(3);
  });

  it('renders no key at all for legend="none"', () => {
    const el = mount({
      label: 'Budget by department',
      segments: SEGMENTS,
      legend: 'none',
    });
    expect(el.hasAttribute('data-legend')).toBe(false);
    expect(el.querySelector('.ui-chart-legend')).toBeNull();
  });

  it('warns and falls back to "bottom" for an unknown placement', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Budget by department',
      segments: SEGMENTS,
      legend: 'side' as never,
    });
    expect(el.getAttribute('data-legend')).toBe('bottom');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Invalid legend')
    );
    warn.mockRestore();
  });

  it('rebuilds the key when the data changes', () => {
    const data = signal<StackedBarSegment[]>(SEGMENTS);
    const el = mount({ label: 'Live', segments: () => data() });
    data.set([{ label: 'Only', value: 7 }]);
    expect(keyTextOf(el)).toEqual(['Only 7 · 100%']);
  });
});

/* ------------------------------------------------------------------ */
/*  Hover emphasis                                                     */
/* ------------------------------------------------------------------ */

describe('<StackedBar> hover emphasis', () => {
  it('pairs a key row with its segment, in both directions', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    hover(keyRowsOf(el)[1]);
    expect(emphasisedIndex(el, '.ui-stacked-bar-segment')).toBe(1);
    expect(emphasisedIndex(el, '.ui-chart-legend-item')).toBe(1);

    hover(partsOf(el)[2]);
    expect(emphasisedIndex(el, '.ui-stacked-bar-segment')).toBe(2);
    expect(emphasisedIndex(el, '.ui-chart-legend-item')).toBe(2);
  });

  it('emphasises exactly one mark at a time', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    hover(keyRowsOf(el)[0]);
    hover(keyRowsOf(el)[2]);
    expect(
      el.querySelectorAll('.ui-stacked-bar-segment[data-emphasis]')
    ).toHaveLength(1);
  });

  it('drops a stale emphasis when the data redraws the segments', () => {
    const data = signal<StackedBarSegment[]>(SEGMENTS);
    const el = mount({ label: 'Live', segments: () => data() });
    hover(keyRowsOf(el)[2]);
    expect(emphasisedIndex(el, '.ui-stacked-bar-segment')).toBe(2);
    data.set([{ label: 'Only', value: 7 }]);
    expect(emphasisedIndex(el, '.ui-stacked-bar-segment')).toBeNull();
    expect(emphasisedIndex(el, '.ui-chart-legend-item')).toBeNull();
  });

  it('re-emphasises the same index after a redraw', () => {
    const data = signal<StackedBarSegment[]>(SEGMENTS);
    const el = mount({ label: 'Live', segments: () => data() });
    hover(keyRowsOf(el)[1]);
    data.set([
      { label: 'Engineering', value: 10 },
      { label: 'Marketing', value: 20 },
      { label: 'Operations', value: 30 },
    ]);
    hover(keyRowsOf(el)[1]);
    expect(emphasisedIndex(el, '.ui-stacked-bar-segment')).toBe(1);
  });

  it('does no emphasis bookkeeping when there is no key', () => {
    const el = mount({
      label: 'Budget by department',
      segments: SEGMENTS,
      legend: 'none',
    });
    hover(partsOf(el)[1]);
    expect(emphasisedIndex(el, '.ui-stacked-bar-segment')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  Accessible data table                                              */
/* ------------------------------------------------------------------ */

describe('<StackedBar> accessible table', () => {
  it('carries the same numbers as the graphic', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    const table = el.querySelector('table')!;
    // Hidden on a wrapping block: a table box ignores `width: 1px`.
    expect(table.parentElement!.parentElement).toBe(el);
    expect(table.parentElement!.classList.contains('u-sr-only')).toBe(true);
    expect(table.classList.contains('u-sr-only')).toBe(false);
    expect(table.querySelector('caption')!.textContent).toBe(
      'Budget by department'
    );
    expect(
      Array.from(table.querySelectorAll('thead th')).map(th => th.textContent)
    ).toEqual(['Category', 'Value', 'Share']);
    expect(
      rowsOf(el).map(r => Array.from(r.children).map(c => c.textContent))
    ).toEqual([
      ['Engineering', '50', '50%'],
      ['Marketing', '30', '30%'],
      ['Operations', '20', '20%'],
    ]);
  });

  it('carries the whole in a <tfoot>', () => {
    const el = mount({
      label: 'Budget',
      segments: [
        { label: 'Spent', value: 40 },
        { label: 'Committed', value: 30 },
      ],
      total: 100,
    });
    const row = el.querySelector('tfoot tr')!;
    expect(row.firstElementChild!.tagName).toBe('TH');
    expect(row.firstElementChild!.getAttribute('scope')).toBe('row');
    expect(Array.from(row.children).map(c => c.textContent)).toEqual([
      'Total',
      '100',
      '100%',
    ]);
    // The body rows sum to 70 of that 100 — the shortfall a reader can see.
  });

  it('sums the segments into the total row when no total is given', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    expect(el.querySelector('tfoot td')!.textContent).toBe('100');
  });

  it('names a segment whose label is empty', () => {
    const el = mount({
      label: 'Budget by department',
      segments: [
        { label: '', value: 1 },
        { label: '   ', value: 1 },
      ],
    });
    expect(rowsOf(el).map(r => r.firstElementChild!.textContent)).toEqual([
      'Series 1',
      'Series 2',
    ]);
  });

  it('scopes its header cells so the table is navigable', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    for (const th of Array.from(el.querySelectorAll('thead th'))) {
      expect(th.getAttribute('scope')).toBe('col');
    }
    for (const row of rowsOf(el)) {
      expect(row.firstElementChild!.getAttribute('scope')).toBe('row');
    }
  });
});

/* ------------------------------------------------------------------ */
/*  Size                                                               */
/* ------------------------------------------------------------------ */

describe('<StackedBar> size', () => {
  for (const size of ['sm', 'md', 'lg'] as const) {
    it(`reflects size="${size}" onto data-size`, () => {
      const el = mount({
        label: 'Budget by department',
        segments: SEGMENTS,
        size,
      });
      expect(el.getAttribute('data-size')).toBe(size);
    });
  }

  it('falls back to md and warns for an unknown size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Budget by department',
      segments: SEGMENTS,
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

describe('<StackedBar> DEV warnings', () => {
  it('warns about values that are not finite numbers >= 0', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      label: 'Bad data',
      segments: [
        { label: 'Fine', value: 10 },
        { label: 'Negative', value: -5 },
      ],
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('index 1'));
    warn.mockRestore();
  });

  it('warns when the parts overrun the stated total', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      label: 'Budget',
      segments: [
        { label: 'A', value: 80 },
        { label: 'B', value: 60 },
      ],
      total: 100,
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('exceed'));
    warn.mockRestore();
  });

  it('warns when an explicit total cannot be used as one', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ label: 'Budget', segments: SEGMENTS, total: -1 });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('total'));
    warn.mockRestore();
  });

  it('does not warn for ordinary data', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ label: 'Budget by department', segments: SEGMENTS });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  States                                                             */
/* ------------------------------------------------------------------ */

describe('<StackedBar> states', () => {
  it('is ready with data, with an empty live region present', () => {
    const el = mount({ label: 'Budget by department', segments: SEGMENTS });
    const status = el.querySelector<HTMLElement>('.ui-chart-status')!;
    expect(el.getAttribute('data-status')).toBe('ready');
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('');
    expect(status.getAttribute('role')).toBe('status');
  });

  it('reports loading, hides the drawing and table, and marks the body busy', () => {
    const el = mount({
      label: 'Budget by department',
      segments: SEGMENTS,
      loading: true,
    });
    expect(el.getAttribute('data-status')).toBe('loading');
    const busy = el.querySelector<HTMLElement>('.ui-chart-body')!;
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(el.hasAttribute('aria-busy')).toBe(false);
    expect(busy.contains(el.querySelector('.ui-chart-status'))).toBe(false);
    expect(el.querySelector<HTMLElement>('.ui-chart-graphic')!.hidden).toBe(
      true
    );
    expect(el.querySelector<HTMLElement>('table')!.hidden).toBe(true);
    // The key keeps its box and loses its text — hiding it would resize the
    // chart the moment data arrived.
    expect(el.querySelector<HTMLElement>('.ui-chart-legend')!.hidden).toBe(
      false
    );
  });

  it('reports empty for no segments', () => {
    const el = mount({ label: 'Budget by department', segments: [] });
    expect(el.getAttribute('data-status')).toBe('empty');
  });

  it('reports empty for an all-zero stack rather than dividing by zero', () => {
    const el = mount({
      label: 'Budget by department',
      segments: [
        { label: 'A', value: 0 },
        { label: 'B', value: 0 },
      ],
    });
    expect(el.getAttribute('data-status')).toBe('empty');
  });

  it('reports an error, and the error outranks emptiness', () => {
    const el = mount({
      label: 'Budget by department',
      segments: [],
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
      label: 'Budget by department',
      segments: SEGMENTS,
      loading: true,
      error: true,
    });
    expect(el.getAttribute('data-status')).toBe('loading');
  });
});

/* ------------------------------------------------------------------ */
/*  Reactivity                                                         */
/* ------------------------------------------------------------------ */

describe('<StackedBar> reactivity', () => {
  it('redraws the bar AND the table together when the data changes', () => {
    const data = signal<StackedBarSegment[]>([{ label: 'A', value: 1 }]);
    const el = mount({ label: 'Live', segments: () => data() });
    expect(partsOf(el)).toHaveLength(1);
    expect(rowsOf(el)).toHaveLength(1);

    data.set([
      { label: 'A', value: 1 },
      { label: 'B', value: 3 },
    ]);
    expect(widthsOf(el)).toEqual(['25%', '75%']);
    expect(
      rowsOf(el).map(r => Array.from(r.children).map(c => c.textContent))
    ).toEqual([
      ['A', '1', '25%'],
      ['B', '3', '75%'],
    ]);
    expect(el.querySelector('tfoot td')!.textContent).toBe('4');
  });

  it('reuses the segment elements when only the values change', () => {
    // See the matching note in Bars.test.ts: node identity is what makes the
    // stylesheet's width transition possible, and jsdom cannot observe the
    // transition itself.
    const data = signal<StackedBarSegment[]>([
      { label: 'A', value: 1 },
      { label: 'B', value: 3 },
    ]);
    const el = mount({ label: 'Live', segments: () => data() });
    const before = partsOf(el);
    data.set([
      { label: 'A', value: 3 },
      { label: 'B', value: 1 },
    ]);
    const after = partsOf(el);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(widthsOf(el)).toEqual(['75%', '25%']);
  });

  it('clears a colour a reused segment no longer has', () => {
    // Segment seven is the only case that exercises the removal: for one to six
    // an absent colour still resolves to a palette slot, which OVERWRITES the
    // attribute and hides the bug. Past the last slot the resolution is null,
    // so a stale 'danger' would survive on screen. See the twin in Bars.test.ts.
    const withColor = (
      color?: StackedBarSegment['color']
    ): StackedBarSegment[] =>
      Array.from({ length: 7 }, (_, i) => ({
        label: `S${i}`,
        value: i + 1,
        ...(i === 6 && color ? { color } : {}),
      }));
    const data = signal<StackedBarSegment[]>(withColor('danger'));
    const el = mount({ label: 'Live', segments: () => data() });
    expect(partsOf(el)[6].getAttribute('data-color')).toBe('danger');
    const before = partsOf(el)[6];
    data.set(withColor(undefined));
    expect(partsOf(el)[6]).toBe(before);
    expect(partsOf(el)[6].hasAttribute('data-color')).toBe(false);
  });

  it('clears the emphasis on a reused segment, so the pairing cannot half-survive', () => {
    // The key rows are rebuilt wholesale on every render, so a reused segment
    // that kept `data-emphasis` would be lit with no key row lit beside it.
    const data = signal<StackedBarSegment[]>(SEGMENTS);
    const el = mount({ label: 'Live', segments: () => data() });
    hover(keyRowsOf(el)[1]);
    expect(emphasisedIndex(el, '.ui-stacked-bar-segment')).toBe(1);
    // Same COUNT, so the segments are reused rather than rebuilt.
    const before = partsOf(el)[1];
    data.set([
      { label: 'Engineering', value: 10 },
      { label: 'Marketing', value: 20 },
      { label: 'Operations', value: 30 },
    ]);
    expect(partsOf(el)[1]).toBe(before);
    expect(emphasisedIndex(el, '.ui-stacked-bar-segment')).toBeNull();
    expect(emphasisedIndex(el, '.ui-chart-legend-item')).toBeNull();
  });

  it('treats a plain array exactly as it treats an accessor', () => {
    const live = mount({ label: 'Live', segments: () => SEGMENTS });
    const still = mount({ label: 'Still', segments: SEGMENTS });
    expect(widthsOf(live)).toEqual(widthsOf(still));
    expect(keyTextOf(live)).toEqual(keyTextOf(still));
  });

  it('moves between states when the loading accessor flips', () => {
    const busy = signal(true);
    const el = mount({
      label: 'Live',
      segments: SEGMENTS,
      loading: () => busy(),
    });
    expect(el.getAttribute('data-status')).toBe('loading');
    busy.set(false);
    expect(el.getAttribute('data-status')).toBe('ready');
  });
});

/* ------------------------------------------------------------------ */
/*  Teardown                                                           */
/* ------------------------------------------------------------------ */

describe('<StackedBar> destroy()', () => {
  it('leaves no event listener behind', async () => {
    const leaks = await trackListenerLeaks(() => {
      const data = signal<StackedBarSegment[]>(SEGMENTS);
      const { el, destroy } = StackedBar({
        label: 'Leak check',
        segments: () => data(),
      });
      main.appendChild(el);
      data.set([{ label: 'A', value: 1 }]);
      destroy();
    });
    expect(leaks).toEqual([]);
  });

  it('stops every effect — a later signal write must not touch the DOM', () => {
    const data = signal<StackedBarSegment[]>([{ label: 'A', value: 1 }]);
    let reads = 0;
    const { el, destroy } = StackedBar({
      label: 'Leak check',
      segments: () => {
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
    expect(el.querySelectorAll('.ui-stacked-bar-segment')).toHaveLength(0);
  });

  it('empties the element and is safe to call twice', () => {
    const { el, destroy } = StackedBar({ label: 'Twice', segments: SEGMENTS });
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

describe('<StackedBar> a11y', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`has no axe violations in the ${theme} theme`, async () => {
      document.documentElement.setAttribute('data-theme', theme);
      const unfreeze = freezeMotion();
      try {
        const el = mount({ label: 'Budget by department', segments: SEGMENTS });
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
        label: 'Budget by department',
        segments: SEGMENTS,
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
      const el = mount({ label: 'Budget by department', segments: [] });
      await expectNoA11yViolations(el);
    } finally {
      unfreeze();
    }
  });

  it('has no axe violations in the error state', async () => {
    const unfreeze = freezeMotion();
    try {
      const el = mount({
        label: 'Budget by department',
        segments: [],
        error: true,
      });
      await expectNoA11yViolations(el);
    } finally {
      unfreeze();
    }
  });
});
