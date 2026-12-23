// @vitest-environment jsdom
//
// jsdom rather than the package default (happy-dom) because this file runs
// axe-core. See tests/helpers/a11y.ts.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { Gauge } from '../src/atoms/data/gauge/Gauge';
import {
  semicircleLength,
  semicirclePath,
  GAUGE_RADIUS,
  GAUGE_CENTER_X,
  GAUGE_CENTER_Y,
} from '../src/atoms/data/chart/geometry';
import { expectNoA11yViolations } from './helpers/a11y';
import { trackListenerLeaks } from './helpers/listener-leaks';

/* ------------------------------------------------------------------ */
/*  Setup                                                              */
/* ------------------------------------------------------------------ */

let main: HTMLElement;
let destroyers: Array<() => void>;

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

function mount(props: Parameters<typeof Gauge>[0]): HTMLElement {
  const { el, destroy } = Gauge(props);
  destroyers.push(destroy);
  main.appendChild(el);
  return el;
}

const valuePath = (el: HTMLElement): SVGPathElement | null =>
  el.querySelector<SVGPathElement>('.ui-gauge-value');

const rowsOf = (el: HTMLElement): HTMLTableRowElement[] =>
  Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr'));

/* ------------------------------------------------------------------ */
/*  Structure                                                          */
/* ------------------------------------------------------------------ */

describe('<Gauge> structure', () => {
  it('renders a <figure> carrying both chart classes', () => {
    const el = mount({ label: 'Confidence', value: 55 });
    expect(el.tagName).toBe('FIGURE');
    expect(el.classList.contains('ui-chart')).toBe(true);
    expect(el.classList.contains('ui-gauge')).toBe(true);
    expect(el.getAttribute('data-status')).toBe('ready');
  });

  it('hides the SVG from assistive technology', () => {
    const el = mount({ label: 'Confidence', value: 55 });
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('viewBox')).toBe('0 0 120 76');
  });

  it('draws the track under the value arc, both on the same half circle', () => {
    const el = mount({ label: 'Confidence', value: 55 });
    const d = semicirclePath(GAUGE_CENTER_X, GAUGE_CENTER_Y, GAUGE_RADIUS);
    const track = el.querySelector<SVGPathElement>('.ui-gauge-track')!;
    expect(track.getAttribute('d')).toBe(d);
    expect(valuePath(el)!.getAttribute('d')).toBe(d);
    // Track first in document order, so the value paints over it.
    expect(track.nextElementSibling).toBe(valuePath(el));
  });

  it('dashes the value arc against πr — the HALF circumference', () => {
    const el = mount({ label: 'Confidence', value: 25 });
    const half = semicircleLength(GAUGE_RADIUS);
    const [len, gap] = valuePath(el)!
      .getAttribute('stroke-dasharray')!
      .split(' ')
      .map(Number);
    expect(len).toBeCloseTo(half * 0.25, 3);
    expect(gap).toBeCloseTo(half, 3);
  });

  it('uses round linecaps on the value arc', () => {
    const el = mount({ label: 'Confidence', value: 55 });
    expect(valuePath(el)!.getAttribute('stroke-linecap')).toBe('round');
  });

  it('shows the rounded percentage in the centre', () => {
    expect(
      mount({ label: 'Confidence', value: 55.4 }).querySelector(
        '.ui-gauge-percent'
      )!.textContent
    ).toBe('55%');
  });

  it('renders an optional caption under the percentage', () => {
    const el = mount({ label: 'Confidence', value: 55, caption: 'verified' });
    expect(el.querySelector('.ui-gauge-caption')!.textContent).toBe('verified');
  });
});

/* ------------------------------------------------------------------ */
/*  Colour                                                             */
/* ------------------------------------------------------------------ */

describe('<Gauge> colour', () => {
  it('defaults to the primary token', () => {
    expect(
      mount({ label: 'Confidence', value: 55 })
        .querySelector('.ui-gauge-value')!
        .getAttribute('data-color')
    ).toBe('primary');
  });

  it('takes its colour from the prop — never from a threshold', () => {
    // Threshold→colour is application policy. The component must not guess.
    const low = mount({ label: 'Low', value: 5, color: 'success' });
    const high = mount({ label: 'High', value: 99, color: 'danger' });
    expect(valuePath(low)!.getAttribute('data-color')).toBe('success');
    expect(valuePath(high)!.getAttribute('data-color')).toBe('danger');
  });

  it('accepts a categorical slot as well as a semantic colour', () => {
    const el = mount({ label: 'Series', value: 40, color: 'categorical-4' });
    expect(valuePath(el)!.getAttribute('data-color')).toBe('categorical-4');
  });

  it('recolours as the reading crosses a threshold', () => {
    // "Threshold→colour is application policy, decided at the call site" is
    // load-bearing for this component, and the documented way to act on it is
    // a live expression. Resolved once at construction it was documented as
    // live and was not: the arc kept its first colour for ever while the value
    // swept past every threshold.
    const score = signal(40);
    const tone = (n: number) =>
      n > 80
        ? ('success' as const)
        : n > 50
          ? ('warning' as const)
          : ('danger' as const);
    const el = mount({
      label: 'Confidence',
      value: () => score(),
      color: () => tone(score()),
    });
    expect(valuePath(el)!.getAttribute('data-color')).toBe('danger');
    score.set(65);
    expect(valuePath(el)!.getAttribute('data-color')).toBe('warning');
    score.set(92);
    expect(valuePath(el)!.getAttribute('data-color')).toBe('success');
  });

  it('drops data-color rather than mislabelling when the token is unknown', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Confidence',
      value: 55,
      color: 'chartreuse' as never,
    });
    expect(valuePath(el)!.hasAttribute('data-color')).toBe(false);
    warn.mockRestore();
  });

  it('warns once for a bad token, not once per signal write', () => {
    // The colour moved inside the effect so it could be reactive, and arrived
    // without the latch <Donut> had already been given. A 1 Hz poll with a
    // typo'd token then printed a warning a second.
    //
    // The test above could never catch it: a STATIC `value` runs the effect
    // once, so a per-write warning is invisible, and it spies on console.warn
    // only to silence it — it never counts.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const v = signal(10);
    mount({ label: 'Confidence', value: () => v(), color: 'nope' as never });
    expect(warn).toHaveBeenCalledTimes(1);

    for (let i = 1; i <= 5; i += 1) v.set(10 + i);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('still reports a second, different bad token', () => {
    // Latched by VALUE, not once globally: a new bad token is a new fact.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const tone = signal('nope');
    mount({
      label: 'Confidence',
      value: 55,
      color: (() => tone()) as never,
    });
    expect(warn).toHaveBeenCalledTimes(1);
    tone.set('also-nope');
    expect(warn).toHaveBeenCalledTimes(2);
    tone.set('nope');
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

describe('<Gauge> snapshot reads', () => {
  it('describes the arc it actually drew, even for an impure accessor', () => {
    // `value`, `min` and `max` were read twice — once for the geometry, once
    // for the table. Any accessor that is not a pure signal read then made the
    // drawn arc and the row describing it disagree, in the one place this
    // component's accessibility argument says they must not.
    let calls = 0;
    const el = mount({
      label: 'Ticking',
      // Returns something different on every call, like `elapsedMs() % 100`.
      value: () => (calls += 10),
    });
    const rows = rowsOf(el);
    const reported = Number(rows[0].lastElementChild!.textContent);
    const min = Number(rows[1].lastElementChild!.textContent);
    const max = Number(rows[2].lastElementChild!.textContent);
    const share = rows[3].lastElementChild!.textContent;

    // One read fed everything: the table's own numbers are self-consistent…
    expect(share).toBe(
      `${Math.round(((reported - min) / (max - min)) * 1000) / 10}%`
    );
    // …and the arc was drawn from that same snapshot.
    const dash = valuePath(el)!.getAttribute('stroke-dasharray')!;
    const drawn = Number(dash.split(' ')[0]);
    const track = Number(dash.split(' ')[1]);
    expect(drawn / track).toBeCloseTo((reported - min) / (max - min), 10);
  });
});

/* ------------------------------------------------------------------ */
/*  Domain                                                             */
/* ------------------------------------------------------------------ */

describe('<Gauge> size', () => {
  for (const size of ['sm', 'md', 'lg'] as const) {
    it(`reflects size="${size}" onto data-size`, () => {
      const el = mount({ label: 'Confidence', value: 55, size });
      expect(el.getAttribute('data-size')).toBe(size);
    });
  }

  it('falls back to md and warns for an unknown size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({
      label: 'Confidence',
      value: 55,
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
      label: 'Confidence',
      value: 55,
      size: 'sm',
      caption: 'verified',
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('never renders one')
    );
    warn.mockRestore();
  });

  it('does not warn about a caption at a size that can show one', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      label: 'Confidence',
      value: 55,
      size: 'md',
      caption: 'verified',
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('does not warn about an absent caption', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ label: 'Confidence', value: 55, size: 'sm' });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('carries data-size even when no size is given', () => {
    // The container corrections in gauge.scss select on `[data-size]`; an
    // absent attribute would make them match nothing at all.
    const el = mount({ label: 'Confidence', value: 55 });
    expect(el.getAttribute('data-size')).toBe('md');
  });
});

describe('<Gauge> sub-percent readings', () => {
  it('draws nothing while the label reads 0%', () => {
    // `stroke-linecap: round` paints a capsule one stroke-width longer than
    // its dash, so a 0.578-unit arc (value 0.4 of 100) rendered as a ~9-unit
    // blob beside a label reading "0%". A graphic contradicting its own label
    // inside one component is worse than one that omits an unshowable reading.
    const el = mount({ label: 'Confidence', value: 0.4 });
    expect(el.querySelector('.ui-gauge-percent')!.textContent).toBe('0%');
    expect(valuePath(el)).toBeNull();
  });

  it('draws again as soon as the label reads 1%', () => {
    const el = mount({ label: 'Confidence', value: 0.6 });
    expect(el.querySelector('.ui-gauge-percent')!.textContent).toBe('1%');
    expect(valuePath(el)).not.toBeNull();
  });

  it('keeps the exact value in the table either way', () => {
    const el = mount({ label: 'Confidence', value: 0.4 });
    expect(rowsOf(el)[0].textContent).toContain('0.4');
  });

  it('removes a drawn arc when the reading falls back below 1%', () => {
    const v = signal(50);
    const el = mount({ label: 'Confidence', value: () => v() });
    expect(valuePath(el)).not.toBeNull();
    v.set(0.4);
    expect(valuePath(el)).toBeNull();
  });
});

describe('<Gauge> domain', () => {
  it('maps a custom min/max onto the arc', () => {
    const el = mount({ label: 'Latency', value: 150, min: 100, max: 200 });
    expect(el.querySelector('.ui-gauge-percent')!.textContent).toBe('50%');
  });

  it('clamps an out-of-domain value rather than overdrawing', () => {
    const el = mount({ label: 'Confidence', value: 400 });
    const half = semicircleLength(GAUGE_RADIUS);
    const [len] = valuePath(el)!
      .getAttribute('stroke-dasharray')!
      .split(' ')
      .map(Number);
    expect(len).toBeCloseTo(half, 3);
    expect(el.querySelector('.ui-gauge-percent')!.textContent).toBe('100%');
  });

  it('never draws a zero-length arc — a round cap would leave a dot', () => {
    const el = mount({ label: 'Confidence', value: 0 });
    expect(valuePath(el)).toBeNull();
    expect(el.querySelector('.ui-gauge-track')).not.toBeNull();
    expect(el.querySelector('.ui-gauge-percent')!.textContent).toBe('0%');
  });

  it('produces no NaN or Infinity from a degenerate domain', () => {
    const el = mount({ label: 'Broken', value: 5, min: 10, max: 10 });
    expect(el.innerHTML).not.toContain('NaN');
    expect(el.innerHTML).not.toContain('Infinity');
    expect(el.getAttribute('data-status')).toBe('error');
  });

  it('treats a NaN value as an error, not as zero data', () => {
    const el = mount({ label: 'Broken', value: Number.NaN });
    expect(el.getAttribute('data-status')).toBe('error');
    expect(el.innerHTML).not.toContain('NaN%');
  });
});

/* ------------------------------------------------------------------ */
/*  Accessible data table                                              */
/* ------------------------------------------------------------------ */

describe('<Gauge> accessible table', () => {
  it('publishes the value and its domain', () => {
    const el = mount({ label: 'Confidence', value: 55 });
    const table = el.querySelector('table')!;
    // Hidden on a wrapping block: a table box ignores `width: 1px`.
    expect(table.parentElement!.parentElement).toBe(el);
    expect(table.parentElement!.classList.contains('u-sr-only')).toBe(true);
    expect(table.classList.contains('u-sr-only')).toBe(false);
    expect(table.querySelector('caption')!.textContent).toBe('Confidence');
    expect(
      Array.from(table.querySelectorAll('thead th')).map(th => th.textContent)
    ).toEqual(['Measure', 'Value']);
    expect(
      rowsOf(el).map(r => Array.from(r.children).map(c => c.textContent))
    ).toEqual([
      ['Confidence', '55'],
      ['Minimum', '0'],
      ['Maximum', '100'],
      ['Share of range', '55%'],
    ]);
  });

  it('reflects a custom domain in the table', () => {
    const el = mount({ label: 'Latency', value: 150, min: 100, max: 200 });
    expect(
      rowsOf(el).map(r => Array.from(r.children).map(c => c.textContent))
    ).toEqual([
      ['Latency', '150'],
      ['Minimum', '100'],
      ['Maximum', '200'],
      ['Share of range', '50%'],
    ]);
  });
});

/* ------------------------------------------------------------------ */
/*  States                                                             */
/* ------------------------------------------------------------------ */

describe('<Gauge> states', () => {
  it('reports loading and marks itself busy', () => {
    const el = mount({ label: 'Confidence', value: 55, loading: true });
    expect(el.getAttribute('data-status')).toBe('loading');
    // On the BODY, not the root: the status region is a child of the root,
    // and a live region inside an aria-busy subtree has its updates deferred
    // until busy clears — which happens in the same call that blanks it, so
    // the announcement an AT ends up processing is "empty".
    const busy = el.querySelector<HTMLElement>('.ui-chart-body')!;
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(el.hasAttribute('aria-busy')).toBe(false);
    expect(busy.contains(el.querySelector('.ui-chart-status'))).toBe(false);
    expect(el.querySelector<HTMLElement>('.ui-chart-graphic')!.hidden).toBe(
      true
    );
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'Loading chart…'
    );
  });

  it('reports an error with the supplied message', () => {
    const el = mount({
      label: 'Confidence',
      value: 55,
      error: true,
      errorMessage: 'Scoring service unavailable',
    });
    expect(el.getAttribute('data-status')).toBe('error');
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'Scoring service unavailable'
    );
  });

  it('reports empty when explicitly told there is no reading', () => {
    const el = mount({ label: 'Confidence', value: 55, empty: true });
    expect(el.getAttribute('data-status')).toBe('empty');
    expect(el.querySelector('.ui-chart-status')!.textContent).toBe(
      'No data to display'
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Reactivity                                                         */
/* ------------------------------------------------------------------ */

describe('<Gauge> reactivity', () => {
  it('redraws when the value accessor changes', () => {
    const v = signal(10);
    const el = mount({ label: 'Live', value: () => v() });
    expect(el.querySelector('.ui-gauge-percent')!.textContent).toBe('10%');
    v.set(90);
    expect(el.querySelector('.ui-gauge-percent')!.textContent).toBe('90%');
    const half = semicircleLength(GAUGE_RADIUS);
    const [len] = valuePath(el)!
      .getAttribute('stroke-dasharray')!
      .split(' ')
      .map(Number);
    expect(len).toBeCloseTo(half * 0.9, 3);
  });

  it('adds the value arc back when the value leaves zero', () => {
    const v = signal(0);
    const el = mount({ label: 'Live', value: () => v() });
    expect(valuePath(el)).toBeNull();
    v.set(30);
    expect(valuePath(el)).not.toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  Teardown                                                           */
/* ------------------------------------------------------------------ */

describe('<Gauge> destroy()', () => {
  it('leaves no event listener behind', async () => {
    const leaks = await trackListenerLeaks(() => {
      const v = signal(10);
      const { el, destroy } = Gauge({ label: 'Leak check', value: () => v() });
      main.appendChild(el);
      v.set(80);
      destroy();
    });
    expect(leaks).toEqual([]);
  });

  it('stops every effect', () => {
    const v = signal(10);
    let reads = 0;
    const { el, destroy } = Gauge({
      label: 'Leak check',
      value: () => {
        reads += 1;
        return v();
      },
    });
    main.appendChild(el);
    const readsAfterMount = reads;
    expect(readsAfterMount).toBeGreaterThan(0);
    destroy();
    v.set(80);
    expect(reads).toBe(readsAfterMount);
  });

  it('empties the element and is safe to call twice', () => {
    const { el, destroy } = Gauge({ label: 'Twice', value: 50 });
    main.appendChild(el);
    destroy();
    expect(el.childElementCount).toBe(0);
    expect(() => destroy()).not.toThrow();
  });
});

/* ------------------------------------------------------------------ */
/*  Accessibility                                                      */
/* ------------------------------------------------------------------ */

function freezeMotion(): () => void {
  const style = document.createElement('style');
  style.textContent =
    '*,*::before,*::after{transition:none!important;animation:none!important}';
  document.head.appendChild(style);
  return () => style.remove();
}

describe('<Gauge> a11y', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`has no axe violations in the ${theme} theme`, async () => {
      document.documentElement.setAttribute('data-theme', theme);
      const unfreeze = freezeMotion();
      try {
        const el = mount({
          label: 'Confidence',
          value: 55,
          caption: 'verified',
        });
        await expectNoA11yViolations(el);
      } finally {
        unfreeze();
      }
    });
  }

  it('has no axe violations in the error state', async () => {
    const unfreeze = freezeMotion();
    try {
      const el = mount({
        label: 'Confidence',
        value: 55,
        error: true,
        errorMessage: 'Scoring service unavailable',
      });
      await expectNoA11yViolations(el);
    } finally {
      unfreeze();
    }
  });
});
