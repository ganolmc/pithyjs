// @vitest-environment jsdom
//
// jsdom rather than the package default (happy-dom) because this file runs
// axe-core, which needs Range/getComputedStyle support happy-dom does not
// fully implement. See tests/helpers/a11y.ts.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { Donut, type DonutSegment } from '../src/atoms/data/donut/Donut';
import {
  circleCircumference,
  DONUT_RADIUS,
} from '../src/atoms/data/chart/geometry';
import { expectNoA11yViolations } from './helpers/a11y';
import { trackListenerLeaks } from './helpers/listener-leaks';

/* ------------------------------------------------------------------ */
/*  Setup                                                              */
/* ------------------------------------------------------------------ */

let main: HTMLElement;
let destroyers: Array<() => void>;

const SEGMENTS: DonutSegment[] = [
  { label: 'Verified', value: 40 },
  { label: 'Likely', value: 35 },
  { label: 'Speculative', value: 25 },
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

function mount(props: Parameters<typeof Donut>[0]): HTMLElement {
  const { el, destroy } = Donut(props);
  destroyers.push(destroy);
  main.appendChild(el);
  return el;
}

const segmentsOf = (el: HTMLElement): SVGCircleElement[] =>
  Array.from(el.querySelectorAll<SVGCircleElement>('.ui-donut-segment'));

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

describe('<Donut> structure', () => {
  it('renders a <figure> carrying both chart classes', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(el.tagName).toBe('FIGURE');
    expect(el.classList.contains('ui-chart')).toBe(true);
    expect(el.classList.contains('ui-donut')).toBe(true);
    expect(el.getAttribute('data-status')).toBe('ready');
  });

  it('hides the SVG from assistive technology — the table is the data', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    const svg = el.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute('aria-hidden')).toBe('true');
    expect(svg!.getAttribute('focusable')).toBe('false');
    expect(
      el.querySelector('.ui-donut-center')!.getAttribute('aria-hidden')
    ).toBe('true');
  });

  it('draws a track plus one arc per rendered segment', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(el.querySelectorAll('.ui-donut-track')).toHaveLength(1);
    expect(segmentsOf(el)).toHaveLength(3);
  });

  it('applies the design geometry to every arc', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    const C = circleCircumference(DONUT_RADIUS);
    const [first] = segmentsOf(el);
    expect(first.getAttribute('cx')).toBe('75');
    expect(first.getAttribute('cy')).toBe('75');
    expect(first.getAttribute('r')).toBe('62');
    expect(first.getAttribute('stroke-width')).toBe('19');
    expect(first.getAttribute('fill')).toBe('none');

    const [len, gap] = first
      .getAttribute('stroke-dasharray')!
      .split(' ')
      .map(Number);
    expect(len).toBeCloseTo(C * 0.4, 2);
    expect(gap).toBeCloseTo(C - C * 0.4, 2);
    // Offset is negative — that is what walks the dash pattern forward.
    expect(Number(first.getAttribute('stroke-dashoffset'))).toBe(0);
    expect(
      Number(segmentsOf(el)[1].getAttribute('stroke-dashoffset'))
    ).toBeCloseTo(-C * 0.4, 2);
  });

  it('rotates the ring so segment one starts at twelve o’clock', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(
      el.querySelector('.ui-donut-rotation')!.getAttribute('transform')
    ).toBe('rotate(-90 75 75)');
  });
});

/* ------------------------------------------------------------------ */
/*  Colour                                                             */
/* ------------------------------------------------------------------ */

describe('<Donut> colour', () => {
  it('assigns categorical slots by series index when no colour is given', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(segmentsOf(el).map(c => c.getAttribute('data-color'))).toEqual([
      'categorical-1',
      'categorical-2',
      'categorical-3',
    ]);
  });

  it('honours an explicit per-segment colour token', () => {
    const el = mount({
      label: 'Confidence mix',
      segments: [
        { label: 'Good', value: 1, color: 'success' },
        { label: 'Bad', value: 1, color: 'danger' },
      ],
    });
    expect(segmentsOf(el).map(c => c.getAttribute('data-color'))).toEqual([
      'success',
      'danger',
    ]);
  });

  it('leaves data-color off past the last categorical slot rather than cycling', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      label: `S${i}`,
      value: 1,
    }));
    const el = mount({ label: 'Seven series', segments: many });
    const colors = segmentsOf(el).map(c => c.getAttribute('data-color'));
    expect(colors.slice(0, 6)).toEqual([
      'categorical-1',
      'categorical-2',
      'categorical-3',
      'categorical-4',
      'categorical-5',
      'categorical-6',
    ]);
    // Series 7 must NOT be repainted as series 1.
    expect(colors[6]).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  Size                                                               */
/* ------------------------------------------------------------------ */
//
// Untested until the narrow-column correction was found to reach only `md`.
// These cannot see the cascade — jsdom has no `@container` — so the specificity
// half of that bug is pinned in chart-container-specificity.test.ts, which
// compiles the real SCSS. What they pin is the attribute those rules hang off:
// drop `data-size` and every size step and every container correction stops
// matching, silently.

describe('<Donut> size', () => {
  for (const size of ['sm', 'md', 'lg'] as const) {
    it(`reflects size="${size}" onto data-size`, () => {
      const el = mount({ label: 'Confidence mix', segments: SEGMENTS, size });
      expect(el.getAttribute('data-size')).toBe(size);
    });
  }

  it('falls back to md and warns for an unknown size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Confidence mix',
      segments: SEGMENTS,
      size: 'huge' as never,
    });
    expect(el.getAttribute('data-size')).toBe('md');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Invalid size'));
    warn.mockRestore();
  });

  it('warns when a caption is set at a size that never shows one', () => {
    // `size="sm" caption="…"` rendered nothing, warned nothing, and said
    // nothing in the spec: the caption drops below 8rem and `sm` caps at 8rem,
    // so it is below the threshold at every width.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      label: 'Confidence mix',
      segments: SEGMENTS,
      size: 'sm',
      caption: 'claims',
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('never renders one')
    );
    warn.mockRestore();
  });

  it('does not warn about a caption at a size that can show one', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      label: 'Confidence mix',
      segments: SEGMENTS,
      size: 'md',
      caption: 'claims',
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('does not warn about an absent caption', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ label: 'Confidence mix', segments: SEGMENTS, size: 'sm' });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('carries data-size even when no size is given', () => {
    // The container corrections select on `[data-size]`; an absent attribute
    // would make them match nothing at all.
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(el.getAttribute('data-size')).toBe('md');
  });
});

/* ------------------------------------------------------------------ */
/*  Colour key                                                         */
/* ------------------------------------------------------------------ */

describe('<Donut> legend', () => {
  it('renders a key by default — colour alone cannot name a category', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(el.getAttribute('data-legend')).toBe('end');
    expect(keyTextOf(el)).toEqual([
      'Verified 40 \u00b7 40%',
      'Likely 35 \u00b7 35%',
      'Speculative 25 \u00b7 25%',
    ]);
  });

  it('keys a category the graphic could not draw', () => {
    // The sub-pixel segment has no arc to point at, which is exactly why a
    // reader cannot account for it without being told it is there.
    const el = mount({
      label: 'Long tail',
      segments: [
        { label: 'Bulk', value: 100_000 },
        { label: 'Speck', value: 1 },
      ],
    });
    expect(segmentsOf(el)).toHaveLength(1);
    expect(keyRowsOf(el)).toHaveLength(2);
    expect(keyTextOf(el)[1]).toContain('Speck');
  });

  it('paints each swatch with the token its own arc uses', () => {
    const el = mount({
      label: 'Explicit colours',
      segments: [
        { label: 'Good', value: 1, color: 'success' },
        { label: 'Bad', value: 1, color: 'danger' },
      ],
    });
    const arcs = segmentsOf(el).map(c => c.getAttribute('data-color'));
    const swatches = keyRowsOf(el).map(row =>
      row.querySelector('.ui-chart-legend-swatch')!.getAttribute('data-color')
    );
    expect(swatches).toEqual(arcs);
    expect(swatches).toEqual(['success', 'danger']);
  });

  it('leaves the swatch neutral past the last categorical slot', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      label: `S${i}`,
      value: 1,
    }));
    const el = mount({ label: 'Seven series', segments: many });
    const swatches = keyRowsOf(el).map(row =>
      row.querySelector('.ui-chart-legend-swatch')!.getAttribute('data-color')
    );
    expect(swatches[5]).toBe('categorical-6');
    // Not 'categorical-1' — the key must never claim a colour the ring did
    // not use.
    expect(swatches[6]).toBeNull();
  });

  it('hides the key from assistive technology — the table is the data', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(
      el.querySelector('.ui-chart-legend')!.getAttribute('aria-hidden')
    ).toBe('true');
    // …and the same numbers are still reachable, once, in the table.
    expect(rowsOf(el)).toHaveLength(3);
  });

  it('renders no key at all for legend="none"', () => {
    const el = mount({
      label: 'Confidence mix',
      segments: SEGMENTS,
      legend: 'none',
    });
    expect(el.hasAttribute('data-legend')).toBe(false);
    expect(el.querySelector('.ui-chart-legend')).toBeNull();
  });

  it('places the key below the ring for legend="bottom"', () => {
    const el = mount({
      label: 'Confidence mix',
      segments: SEGMENTS,
      legend: 'bottom',
    });
    expect(el.getAttribute('data-legend')).toBe('bottom');
    expect(keyRowsOf(el)).toHaveLength(3);
  });

  it('warns and falls back to "end" for an unknown placement', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Confidence mix',
      segments: SEGMENTS,
      legend: 'side' as never,
    });
    expect(el.getAttribute('data-legend')).toBe('end');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Invalid legend')
    );
    warn.mockRestore();
  });

  it('rebuilds the key when the data changes', () => {
    const data = signal<DonutSegment[]>(SEGMENTS);
    const el = mount({ label: 'Live', segments: () => data() });
    data.set([{ label: 'Only', value: 7 }]);
    expect(keyTextOf(el)).toEqual(['Only 7 \u00b7 100%']);
  });
});

/* ------------------------------------------------------------------ */
/*  Hover emphasis                                                     */
/* ------------------------------------------------------------------ */

describe('<Donut> hover emphasis', () => {
  it('pairs a key row with its arc, in both directions', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });

    hover(keyRowsOf(el)[1]);
    expect(emphasisedIndex(el, '.ui-donut-segment')).toBe(1);
    expect(emphasisedIndex(el, '.ui-chart-legend-item')).toBe(1);

    hover(segmentsOf(el)[2]);
    expect(emphasisedIndex(el, '.ui-donut-segment')).toBe(2);
    expect(emphasisedIndex(el, '.ui-chart-legend-item')).toBe(2);
  });

  it('emphasises exactly one mark at a time', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    hover(keyRowsOf(el)[0]);
    hover(keyRowsOf(el)[2]);
    expect(
      el.querySelectorAll('.ui-donut-segment[data-emphasis]')
    ).toHaveLength(1);
    expect(
      el.querySelectorAll('.ui-chart-legend-item[data-emphasis]')
    ).toHaveLength(1);
  });

  it('clears the emphasis when the pointer leaves the chart', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    hover(keyRowsOf(el)[1]);
    el.querySelector('.ui-chart-body')!.dispatchEvent(
      new Event('pointerleave')
    );
    expect(emphasisedIndex(el, '.ui-donut-segment')).toBeNull();
    expect(emphasisedIndex(el, '.ui-chart-legend-item')).toBeNull();
  });

  it('clears the emphasis over the track, which belongs to no segment', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    hover(keyRowsOf(el)[1]);
    hover(el.querySelector('.ui-donut-track')!);
    expect(emphasisedIndex(el, '.ui-donut-segment')).toBeNull();
  });

  it('drops a stale emphasis when the data redraws the arcs', () => {
    const data = signal<DonutSegment[]>(SEGMENTS);
    const el = mount({ label: 'Live', segments: () => data() });
    hover(keyRowsOf(el)[2]);
    expect(emphasisedIndex(el, '.ui-donut-segment')).toBe(2);
    // Segment 2 no longer exists; nothing may still be pointing at it.
    data.set([{ label: 'Only', value: 7 }]);
    expect(emphasisedIndex(el, '.ui-donut-segment')).toBeNull();
    expect(emphasisedIndex(el, '.ui-chart-legend-item')).toBeNull();
  });

  it('re-emphasises the same index after a redraw', () => {
    // The redraw builds fresh arcs and fresh rows, so the remembered index is
    // stale: without clearing it, hovering that index again short-circuits and
    // nothing lights up.
    const data = signal<DonutSegment[]>(SEGMENTS);
    const el = mount({ label: 'Live', segments: () => data() });
    hover(keyRowsOf(el)[1]);
    data.set([
      { label: 'Verified', value: 10 },
      { label: 'Likely', value: 20 },
      { label: 'Speculative', value: 30 },
    ]);
    hover(keyRowsOf(el)[1]);
    expect(emphasisedIndex(el, '.ui-donut-segment')).toBe(1);
    expect(emphasisedIndex(el, '.ui-chart-legend-item')).toBe(1);
  });

  it('does no emphasis bookkeeping when there is no key', () => {
    const el = mount({
      label: 'Confidence mix',
      segments: SEGMENTS,
      legend: 'none',
    });
    hover(segmentsOf(el)[1]);
    expect(emphasisedIndex(el, '.ui-donut-segment')).toBeNull();
  });
});

describe('<Donut> DEV warnings', () => {
  it('warns once per exhausted slot, not once per signal write', () => {
    // Colours resolve inside the effect, once per segment. Unlatched, a live
    // seven-segment donut on a poll logs one line per segment per write and
    // buries every one-shot warning around it.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const data = signal<DonutSegment[]>(
      Array.from({ length: 7 }, (_, i) => ({ label: `S${i}`, value: i + 1 }))
    );
    mount({ label: 'Seven series', segments: () => data() });
    const afterFirst = warn.mock.calls.length;

    for (let i = 0; i < 5; i += 1) {
      data.set(
        Array.from({ length: 7 }, (_, j) => ({ label: `S${j}`, value: j + i }))
      );
    }

    expect(afterFirst).toBe(1);
    expect(warn.mock.calls.length).toBe(1);
    warn.mockRestore();
  });

  it('still reports a slot that only runs out later', () => {
    // Latched per INDEX, not once globally — a seventh segment appearing after
    // the first render is a new fact and must still be reported.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const data = signal<DonutSegment[]>([{ label: 'A', value: 1 }]);
    mount({ label: 'Growing', segments: () => data() });
    expect(warn).not.toHaveBeenCalled();

    data.set(
      Array.from({ length: 7 }, (_, i) => ({ label: `S${i}`, value: 1 }))
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('no categorical slot');
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  Zero and sub-pixel segments                                        */
/* ------------------------------------------------------------------ */

describe('<Donut> degenerate segments', () => {
  it('does not draw a zero-value segment — a linecap dot would be a lie', () => {
    const el = mount({
      label: 'With a zero',
      segments: [
        { label: 'A', value: 5 },
        { label: 'Nothing', value: 0 },
        { label: 'B', value: 5 },
      ],
    });
    expect(segmentsOf(el)).toHaveLength(2);
    // …but the zero is still in the accessible table.
    expect(rowsOf(el)).toHaveLength(3);
    expect(rowsOf(el)[1].textContent).toContain('Nothing');
  });

  it('omits a sub-pixel arc from the graphic and keeps it in the table', () => {
    const el = mount({
      label: 'Long tail',
      segments: [
        { label: 'Bulk', value: 100_000 },
        { label: 'Speck', value: 1 },
      ],
    });
    expect(segmentsOf(el)).toHaveLength(1);
    expect(rowsOf(el)).toHaveLength(2);
    expect(rowsOf(el)[1].textContent).toContain('Speck');
  });

  it('uses butt linecaps so no arc bleeds past its own share', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(segmentsOf(el)[0].getAttribute('stroke-linecap')).toBe('butt');
  });
});

/* ------------------------------------------------------------------ */
/*  Accessible data table                                              */
/* ------------------------------------------------------------------ */

describe('<Donut> accessible table', () => {
  it('carries the same numbers as the graphic', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    const table = el.querySelector('table')!;
    // Hidden on a wrapping block: a table box ignores `width: 1px`.
    expect(table.parentElement!.parentElement).toBe(el);
    expect(table.parentElement!.classList.contains('u-sr-only')).toBe(true);
    expect(table.classList.contains('u-sr-only')).toBe(false);
    expect(table.querySelector('caption')!.textContent).toBe('Confidence mix');
    expect(
      Array.from(table.querySelectorAll('thead th')).map(th => th.textContent)
    ).toEqual(['Category', 'Value', 'Share']);

    const cells = rowsOf(el).map(r =>
      Array.from(r.children).map(c => c.textContent)
    );
    expect(cells).toEqual([
      ['Verified', '40', '40%'],
      ['Likely', '35', '35%'],
      ['Speculative', '25', '25%'],
    ]);
  });

  it('carries the total in a <tfoot>, with the caption as its unit', () => {
    // The centre of the ring is aria-hidden, so this row is the ONLY route by
    // which the chart's headline number reaches a screen reader.
    const el = mount({
      label: 'Build outcomes',
      total: '1.2k',
      caption: 'builds',
      segments: [
        { label: 'Passed', value: 900 },
        { label: 'Flaky', value: 210 },
      ],
    });
    const foot = el.querySelector('tfoot')!;
    const row = foot.querySelector('tr')!;
    expect(row.firstElementChild!.tagName).toBe('TH');
    expect(row.firstElementChild!.getAttribute('scope')).toBe('row');
    expect(Array.from(row.children).map(c => c.textContent)).toEqual([
      'Total builds',
      '1.2k',
      '100%',
    ]);
    // …and it is the same string the graphic draws, so the two cannot disagree.
    expect(el.querySelector('.ui-donut-total')!.textContent).toBe('1.2k');
  });

  it('sums the segments into the total row when no total is given', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    const row = el.querySelector('tfoot tr')!;
    expect(Array.from(row.children).map(c => c.textContent)).toEqual([
      'Total',
      '100',
      '100%',
    ]);
  });

  it('keeps the total row in step with the data', () => {
    const data = signal<DonutSegment[]>(SEGMENTS);
    const el = mount({ label: 'Live', segments: () => data() });
    data.set([{ label: 'Only', value: 7 }]);
    expect(el.querySelector('tfoot td')!.textContent).toBe('7');
  });

  it('reports a present-but-tiny share as <0.1%, never as 0%', () => {
    // A component whose argument is that a chart must not round a segment out
    // of the DATA cannot then report a segment that exists as nothing.
    const el = mount({
      label: 'Long tail',
      segments: [
        { label: 'Bulk', value: 100_000 },
        { label: 'Speck', value: 1 },
      ],
    });
    expect(rowsOf(el)[1].lastElementChild!.textContent).toBe('<0.1%');
  });

  it('names a segment whose label is empty', () => {
    // `??` let '' through, and a blank row header is a category a reader can
    // neither name nor look up.
    const el = mount({
      label: 'Confidence mix',
      segments: [
        { label: '', value: 1 },
        { label: '   ', value: 1 },
      ],
    });
    expect(rowsOf(el).map(r => r.firstElementChild!.textContent)).toEqual([
      'Series 1',
      'Series 2',
    ]);
    expect(
      Array.from(el.querySelectorAll('.ui-chart-legend-name')).map(
        n => n.textContent
      )
    ).toEqual(['Series 1', 'Series 2']);
  });

  it('scopes its header cells so the table is navigable', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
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
/*  Centre label                                                       */
/* ------------------------------------------------------------------ */

describe('<Donut> centre label', () => {
  it('shows the summed total by default', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(el.querySelector('.ui-donut-total')!.textContent).toBe('100');
  });

  it('accepts an explicit total and caption', () => {
    const el = mount({
      label: 'Confidence mix',
      segments: SEGMENTS,
      total: '1.2k',
      caption: 'claims',
    });
    expect(el.querySelector('.ui-donut-total')!.textContent).toBe('1.2k');
    expect(el.querySelector('.ui-donut-caption')!.textContent).toBe('claims');
  });

  it('omits the caption element entirely when no caption is given', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(el.querySelector('.ui-donut-caption')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  States                                                             */
/* ------------------------------------------------------------------ */

describe('<Donut> states', () => {
  it('is ready with data', () => {
    const el = mount({ label: 'Confidence mix', segments: SEGMENTS });
    expect(el.getAttribute('data-status')).toBe('ready');
    expect(el.hasAttribute('aria-busy')).toBe(false);
    // The live region stays in the DOM and is EMPTIED, never hidden: a
    // role="status" element that is display:none is out of the accessibility
    // tree, and un-hiding it with content in the same frame reads as an
    // insertion, which polite live regions routinely do not announce.
    const status = el.querySelector<HTMLElement>('.ui-chart-status')!;
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('');
    expect(status.getAttribute('role')).toBe('status');
    expect(el.querySelector<HTMLElement>('.ui-chart-graphic')!.hidden).toBe(
      false
    );
  });

  it('keeps the same live-region element across a state change', () => {
    const busy = signal(true);
    const el = mount({
      label: 'Confidence mix',
      segments: SEGMENTS,
      loading: () => busy(),
    });
    const before = el.querySelector('.ui-chart-status');
    busy.set(false);
    // Same node, still connected — otherwise the announcement is an insertion
    // rather than a content change.
    expect(el.querySelector('.ui-chart-status')).toBe(before);
    expect(before!.isConnected).toBe(true);
  });

  it('reports loading, hides the graphic, and marks itself busy', () => {
    const el = mount({
      label: 'Confidence mix',
      segments: SEGMENTS,
      loading: true,
    });
    expect(el.getAttribute('data-status')).toBe('loading');
    // On the BODY, not the root: the status region is a child of the root,
    // and a live region inside an aria-busy subtree has its updates deferred
    // until busy clears — which happens in the same call that blanks it, so
    // the announcement an AT ends up processing is "empty".
    const busy = el.querySelector<HTMLElement>('.ui-chart-body')!;
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(el.hasAttribute('aria-busy')).toBe(false);
    expect(busy.contains(el.querySelector('.ui-chart-status'))).toBe(false);
    const status = el.querySelector<HTMLElement>('.ui-chart-status')!;
    expect(status.hidden).toBe(false);
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toBe('Loading chart…');
    expect(el.querySelector<HTMLElement>('.ui-chart-graphic')!.hidden).toBe(
      true
    );
    // The KEY is NOT hidden with it. Hiding it took its height away, and the
    // chart grew by 185px the moment data arrived — measured, and the reason
    // the skeleton is drawn on .ui-chart-body rather than on the figure. The
    // rows keep their boxes and lose their text, which is a stylesheet
    // concern; what this asserts is that nothing here removes them.
    expect(el.querySelector<HTMLElement>('.ui-chart-legend')!.hidden).toBe(
      false
    );
    expect(el.querySelector<HTMLElement>('.ui-chart-body')!.hidden).toBe(false);
    expect(el.querySelector<HTMLElement>('table')!.hidden).toBe(true);
  });

  it('reports empty for an absent segment list', () => {
    const el = mount({ label: 'Confidence mix', segments: [] });
    expect(el.getAttribute('data-status')).toBe('empty');
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'No data to display'
    );
    expect(segmentsOf(el)).toHaveLength(0);
  });

  it('reports empty — not a division by zero — for an all-zero total', () => {
    const el = mount({
      label: 'Confidence mix',
      segments: [
        { label: 'A', value: 0 },
        { label: 'B', value: 0 },
      ],
    });
    expect(el.getAttribute('data-status')).toBe('empty');
    expect(el.querySelector('.ui-donut-total')!.textContent).not.toContain(
      'NaN'
    );
    expect(el.innerHTML).not.toContain('NaN');
    expect(el.innerHTML).not.toContain('Infinity');
  });

  it('reports an error, and the error outranks emptiness', () => {
    const el = mount({
      label: 'Confidence mix',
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
      label: 'Confidence mix',
      segments: SEGMENTS,
      loading: true,
      error: true,
    });
    expect(el.getAttribute('data-status')).toBe('loading');
  });

  it('accepts custom state copy', () => {
    const el = mount({
      label: 'Confidence mix',
      segments: [],
      emptyMessage: 'Nothing indexed yet',
    });
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'Nothing indexed yet'
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Reactivity                                                         */
/* ------------------------------------------------------------------ */

describe('<Donut> reactivity', () => {
  it('redraws when the segment accessor changes', () => {
    const data = signal<DonutSegment[]>([{ label: 'A', value: 1 }]);
    const el = mount({ label: 'Live', segments: () => data() });
    expect(segmentsOf(el)).toHaveLength(1);
    expect(rowsOf(el)).toHaveLength(1);

    data.set([
      { label: 'A', value: 1 },
      { label: 'B', value: 3 },
    ]);
    expect(segmentsOf(el)).toHaveLength(2);
    expect(rowsOf(el)).toHaveLength(2);
    expect(el.querySelector('.ui-donut-total')!.textContent).toBe('4');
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
    expect(el.querySelector('.ui-chart-body')!.hasAttribute('aria-busy')).toBe(
      false
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Teardown                                                           */
/* ------------------------------------------------------------------ */

describe('<Donut> destroy()', () => {
  it('leaves no event listener behind', async () => {
    const leaks = await trackListenerLeaks(() => {
      const data = signal<DonutSegment[]>(SEGMENTS);
      const { el, destroy } = Donut({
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
    const data = signal<DonutSegment[]>([{ label: 'A', value: 1 }]);
    let reads = 0;
    const { el, destroy } = Donut({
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
    expect(el.querySelectorAll('.ui-donut-segment')).toHaveLength(0);
  });

  it('empties the element and is safe to call twice', () => {
    const { el, destroy } = Donut({ label: 'Twice', segments: SEGMENTS });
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

describe('<Donut> a11y', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`has no axe violations in the ${theme} theme`, async () => {
      document.documentElement.setAttribute('data-theme', theme);
      const unfreeze = freezeMotion();
      try {
        const el = mount({
          label: 'Confidence mix',
          segments: SEGMENTS,
          caption: 'claims',
        });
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
        label: 'Confidence mix',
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
      const el = mount({ label: 'Confidence mix', segments: [] });
      await expectNoA11yViolations(el);
    } finally {
      unfreeze();
    }
  });
});
