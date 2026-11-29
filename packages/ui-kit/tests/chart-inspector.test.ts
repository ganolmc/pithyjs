// @vitest-environment jsdom

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { Line, type LineSeries } from '../src/atoms/data/line/Line';
import { LineArea } from '../src/atoms/data/line-area/LineArea';
import { Modal } from '../src/organisms/feedback/Modal';
import { Popover } from '../src/organisms/feedback/Popover';
import { expectNoA11yViolations } from './helpers/a11y';
import { trackListenerLeaks } from './helpers/listener-leaks';

let main: HTMLElement;
let destroyers: Array<() => void>;

const LABELS = ['Mon', 'Tue', 'Wed', 'Thu'];
const SERIES: LineSeries[] = [
  { name: 'eu-west', values: [120, 118, 131, 126] },
  { name: 'us-east', values: [96, 101, 99, 143] },
];
const BASE = { label: 'Latency by region', series: SERIES, labels: LABELS };

beforeEach(() => {
  document.body.innerHTML = '';
  destroyers = [];
  main = document.createElement('main');
  document.body.appendChild(main);
});

afterEach(() => {
  destroyers.forEach(d => d());
  document.body.innerHTML = '';
});

function mountLine(
  props: Partial<Parameters<typeof Line>[0]> = {}
): HTMLElement {
  const { el, destroy } = Line({ ...BASE, ...props });
  destroyers.push(destroy);
  main.appendChild(el);
  // jsdom lays nothing out: give the plot a 400px box at x = 100.
  el.querySelector('svg')!.getBoundingClientRect = () =>
    ({ left: 100, width: 400, top: 0, height: 100 }) as DOMRect;
  return el;
}

const slider = (el: HTMLElement): HTMLElement =>
  el.querySelector<HTMLElement>('.ui-chart-inspect')!;
const card = (el: HTMLElement): HTMLElement =>
  el.querySelector<HTMLElement>('.ui-chart-inspect-card')!;
const guide = (el: HTMLElement): SVGElement =>
  el.querySelector<SVGElement>('.ui-chart-inspect-guide')!;
const key = (target: Element, name: string): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
};
const pointer = (
  target: EventTarget,
  type: string,
  clientX: number,
  pointerType = 'mouse'
): void => {
  const event = new MouseEvent(type, { clientX, bubbles: true });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  target.dispatchEvent(event);
};
const rows = (el: HTMLElement): string[] =>
  [...card(el).querySelectorAll('.ui-chart-inspect-row')].map(
    r => r.textContent ?? ''
  );

describe('readout: keyboard', () => {
  it('is a slider named by the chart, outside the hidden drawing', () => {
    const el = mountLine();
    const s = slider(el);
    expect(s.getAttribute('role')).toBe('slider');
    expect(s.tabIndex).toBe(0);
    expect(s.getAttribute('aria-label')).toBe('Latency by region');
    expect([
      s.getAttribute('aria-valuemin'),
      s.getAttribute('aria-valuemax'),
    ]).toEqual(['1', '4']);
    expect(s.closest('[aria-hidden="true"]')).toBeNull();
    // Ready to announce before the first key press.
    expect(s.getAttribute('aria-valuetext')).toBe(
      'Mon: eu-west 120, us-east 96'
    );
    expect(card(el).hidden).toBe(true);
  });

  it('opens on focus and steps with the arrow keys, Home and End', () => {
    const el = mountLine();
    const s = slider(el);
    s.focus();
    expect(card(el).hidden).toBe(false);
    expect(s.getAttribute('aria-valuenow')).toBe('1');

    expect(key(s, 'ArrowRight').defaultPrevented).toBe(true);
    expect(s.getAttribute('aria-valuetext')).toBe(
      'Tue: eu-west 118, us-east 101'
    );
    key(s, 'End');
    expect(s.getAttribute('aria-valuenow')).toBe('4');
    key(s, 'ArrowRight');
    expect(s.getAttribute('aria-valuenow')).toBe('4');
    key(s, 'Home');
    key(s, 'ArrowLeft');
    expect(s.getAttribute('aria-valuenow')).toBe('1');
    expect(key(s, 'a').defaultPrevented).toBe(false);
  });

  it('draws the guide and grows the dots at that point', () => {
    const el = mountLine();
    slider(el).focus();
    key(slider(el), 'ArrowRight');
    expect(guide(el).getAttribute('visibility')).toBeNull();
    expect(Number(guide(el).getAttribute('x1'))).toBe(180);
    const marked = [...el.querySelectorAll('.ui-line-dot')].map(d =>
      d.hasAttribute('data-inspect')
    );
    expect(marked).toEqual([
      false,
      true,
      false,
      false,
      false,
      true,
      false,
      false,
    ]);
  });

  it('Escape closes the card and goes no further', () => {
    const el = mountLine();
    let reached = false;
    main.addEventListener('keydown', () => (reached = true));
    slider(el).focus();
    key(slider(el), 'Escape');
    expect(card(el).hidden).toBe(true);
    expect(guide(el).getAttribute('visibility')).toBe('hidden');
    expect(reached).toBe(false);
    // A second Escape is not the card's to swallow.
    key(slider(el), 'Escape');
    expect(reached).toBe(true);
  });

  it('closes on blur', () => {
    const el = mountLine();
    slider(el).focus();
    slider(el).blur();
    expect(card(el).hidden).toBe(true);
  });
});

describe('readout: inside a Modal', () => {
  it('the first Escape closes the card, the next one the dialog', async () => {
    const onClose = vi.fn();
    let chart: HTMLElement | null = null;
    const modal = Modal({
      open: true,
      onClose,
      title: 'Latency',
      content: () => {
        const handle = Line(BASE);
        chart = handle.el;
        return handle;
      },
    });
    destroyers.push(modal.destroy);
    await Promise.resolve();
    slider(chart!).focus();
    expect(card(chart!).hidden).toBe(false);
    key(slider(chart!), 'Escape');
    expect(card(chart!).hidden).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    key(slider(chart!), 'Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a pointer-open card takes Escape while focus is elsewhere', async () => {
    const onClose = vi.fn();
    const other = document.createElement('button');
    let chart: HTMLElement | null = null;
    const modal = Modal({
      open: true,
      onClose,
      title: 'Latency',
      content: () => {
        const handle = Line(BASE);
        chart = handle.el;
        const box = document.createElement('div');
        box.append(other, handle.el);
        return { el: box, destroy: handle.destroy };
      },
    });
    destroyers.push(modal.destroy);
    await Promise.resolve();
    chart!.querySelector('svg')!.getBoundingClientRect = () =>
      ({ left: 100, width: 400, top: 0, height: 100 }) as DOMRect;
    other.focus();
    pointer(chart!.querySelector('svg')!, 'pointermove', 348);
    expect(card(chart!).hidden).toBe(false);
    key(other, 'Escape');
    expect(card(chart!).hidden).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    key(other, 'Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('readout: inside a Popover', () => {
  const openPopover = async (onClose: () => void): Promise<HTMLElement> => {
    let chart: HTMLElement | null = null;
    const anchor = document.createElement('button');
    main.appendChild(anchor);
    const popover = Popover({
      open: signal(true),
      anchorRef: () => anchor,
      onClose,
      content: () => {
        const handle = Line(BASE);
        chart = handle.el;
        return handle;
      },
    });
    destroyers.push(popover.destroy);
    await Promise.resolve();
    chart!.querySelector('svg')!.getBoundingClientRect = () =>
      ({ left: 100, width: 400, top: 0, height: 100 }) as DOMRect;
    return chart!;
  };

  it('the first Escape closes a focused card, the next one the popover', async () => {
    const onClose = vi.fn();
    const chart = await openPopover(onClose);
    slider(chart).focus();
    expect(card(chart).hidden).toBe(false);
    key(slider(chart), 'Escape');
    expect(card(chart).hidden).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    key(slider(chart), 'Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a hover card takes Escape too', async () => {
    const onClose = vi.fn();
    const chart = await openPopover(onClose);
    pointer(chart.querySelector('svg')!, 'pointermove', 348);
    key(document.body, 'Escape');
    expect(card(chart).hidden).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('readout: pointer', () => {
  it('a mouse over the plot reads the nearest point and leaving closes it', () => {
    const el = mountLine();
    const svg = el.querySelector('svg')!;
    // 100 + 0.62 × 400: nearer Wed (2/3) than Tue (1/3).
    pointer(svg, 'pointermove', 348);
    expect(card(el).hidden).toBe(false);
    expect(slider(el).getAttribute('aria-valuenow')).toBe('3');
    pointer(svg, 'pointerleave', 600);
    expect(card(el).hidden).toBe(true);
  });

  it('Escape dismisses a hover card', () => {
    const el = mountLine();
    pointer(el.querySelector('svg')!, 'pointermove', 100);
    key(document.body, 'Escape');
    expect(card(el).hidden).toBe(true);
  });

  it('a touch pins the card until a tap elsewhere', () => {
    const el = mountLine();
    const svg = el.querySelector('svg')!;
    pointer(svg, 'pointermove', 300, 'touch');
    expect(card(el).hidden).toBe(true);

    pointer(svg, 'pointerdown', 500, 'touch');
    expect(slider(el).getAttribute('aria-valuenow')).toBe('4');
    pointer(svg, 'pointermove', 100, 'touch');
    expect(slider(el).getAttribute('aria-valuenow')).toBe('1');
    pointer(svg, 'pointerleave', 900, 'touch');
    expect(card(el).hidden).toBe(false);

    pointer(svg, 'pointerdown', 300, 'touch');
    expect(card(el).hidden).toBe(false);
    expect(slider(el).getAttribute('aria-valuenow')).toBe('3');
    pointer(document.body, 'pointerdown', 10, 'touch');
    expect(card(el).hidden).toBe(true);
  });

  it('a mouse press on the plot keeps the hover card; one outside closes it', () => {
    const el = mountLine();
    const svg = el.querySelector('svg')!;
    pointer(svg, 'pointermove', 348);
    pointer(svg, 'pointerdown', 348);
    expect(card(el).hidden).toBe(false);
    pointer(document.body, 'pointerdown', 10);
    expect(card(el).hidden).toBe(true);
  });

  it('a touch the browser takes for a scroll closes the pinned card', () => {
    const el = mountLine();
    const svg = el.querySelector('svg')!;
    pointer(svg, 'pointerdown', 300, 'touch');
    expect(card(el).hidden).toBe(false);
    pointer(svg, 'pointercancel', 300, 'touch');
    expect(card(el).hidden).toBe(true);
  });

  it('lets a vertical swipe scroll the page and a pinch zoom it', () => {
    const el = mountLine();
    expect(el.querySelector('svg')!.style.touchAction).toBe('pan-y pinch-zoom');
  });

  it('places an open card again when the plot resizes', () => {
    const observers: Array<() => void> = [];
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(private callback: () => void) {}
      observe(): void {
        observers.push(this.callback);
      }
      unobserve(): void {}
      disconnect(): void {}
    } as unknown as typeof ResizeObserver;
    try {
      const el = mountLine();
      let width = 600;
      Object.defineProperty(slider(el), 'clientWidth', { get: () => width });
      slider(el).focus();
      key(slider(el), 'End');
      expect(slider(el).style.getPropertyValue('--_inspect-x')).toBe('600px');
      width = 300;
      observers.forEach(callback => callback());
      expect(slider(el).style.getPropertyValue('--_inspect-x')).toBe('300px');
    } finally {
      globalThis.ResizeObserver = original;
    }
  });
});

describe('readout: content', () => {
  it('writes values in the chart’s format, and a hole as a dash', () => {
    const el = mountLine({
      format: 'ms',
      series: [{ name: 'p95', values: [900, Number.NaN, 1500, 1200] }],
    });
    slider(el).focus();
    expect(rows(el)).toEqual(['p95900 ms']);
    key(slider(el), 'ArrowRight');
    expect(rows(el)).toEqual(['p95—']);
    expect(slider(el).getAttribute('aria-valuetext')).toBe('Tue: p95 —');
  });

  it('leaves out a series the reader has hidden', () => {
    const el = mountLine();
    el.querySelector<HTMLButtonElement>('.ui-chart-legend button')!.click();
    slider(el).focus();
    expect(rows(el)).toEqual(['us-east96']);
  });

  it('follows the data while open, and a shorter axis clamps it', () => {
    const data = signal<LineSeries[]>(SERIES);
    const labels = signal(LABELS);
    const el = mountLine({ series: () => data(), labels: () => labels() });
    slider(el).focus();
    key(slider(el), 'End');
    data.set([{ name: 'eu-west', values: [1, 2, 3, 4] }]);
    expect(slider(el).getAttribute('aria-valuetext')).toBe('Thu: eu-west 4');
    labels.set(['Mon', 'Tue']);
    data.set([{ name: 'eu-west', values: [1, 2] }]);
    expect(slider(el).getAttribute('aria-valuemax')).toBe('2');
    expect(slider(el).getAttribute('aria-valuenow')).toBe('2');
    expect(card(el).hidden).toBe(false);
  });

  it('is out of the tab order while the chart is not ready', () => {
    const loading = signal(true);
    const el = mountLine({ loading: () => loading() });
    expect(slider(el).hasAttribute('tabindex')).toBe(false);
    expect(slider(el).hasAttribute('role')).toBe(false);
    loading.set(false);
    expect(slider(el).getAttribute('role')).toBe('slider');
    slider(el).focus();
    loading.set(true);
    expect(slider(el).hasAttribute('role')).toBe(false);
    expect(slider(el).hasAttribute('tabindex')).toBe(false);
    expect(card(el).hidden).toBe(true);
  });

  it('inspect=false builds no readout', () => {
    const el = mountLine({ inspect: false });
    expect(el.querySelector('.ui-chart-inspect')).toBeNull();
    expect(el.querySelector('.ui-chart-inspect-guide')).toBeNull();
  });

  it('has no axe violations with the card open', async () => {
    const el = mountLine();
    slider(el).focus();
    await expectNoA11yViolations(el);
  });
});

describe('readout: <LineArea>', () => {
  const mountArea = (values: number[]): HTMLElement => {
    const { el, destroy } = LineArea({
      label: 'Sessions',
      values,
      labels: ['a', 'b', 'c'],
    });
    destroyers.push(destroy);
    main.appendChild(el);
    return el;
  };

  it('reads one value, with no series name', () => {
    const el = mountArea([12, 18, 15]);
    slider(el).focus();
    key(slider(el), 'ArrowRight');
    expect(slider(el).getAttribute('aria-valuetext')).toBe('b: 18');
    expect(card(el).querySelector('.ui-chart-inspect-name')).toBeNull();
  });

  it('moves its own marker to the point, and none onto a hole', () => {
    const el = mountArea([12, Number.NaN, 15]);
    const dot = el.querySelector('.ui-line-area-inspect-dot')!;
    expect(dot.hasAttribute('r')).toBe(false);
    slider(el).focus();
    expect(dot.getAttribute('cx')).toBe('0');
    key(slider(el), 'ArrowRight');
    expect(dot.hasAttribute('r')).toBe(false);
    key(slider(el), 'Escape');
    expect(dot.hasAttribute('r')).toBe(false);
    // The terminus marker is untouched.
    expect(el.querySelectorAll('.ui-line-area-dot')).toHaveLength(1);
  });
});

describe('readout: teardown', () => {
  it('leaves no listener behind, even destroyed while open', async () => {
    const leaks = await trackListenerLeaks(() => {
      const { el, destroy } = Line(BASE);
      main.appendChild(el);
      el.querySelector<HTMLElement>('.ui-chart-inspect')!.focus();
      destroy();
    });
    expect(leaks).toEqual([]);
  });
});
