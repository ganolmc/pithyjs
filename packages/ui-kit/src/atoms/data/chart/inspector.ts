/** @codex
{
  "id": "pithy.ui-kit.chart-inspector",
  "title": "Chart Value Readout",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * The readings at one axis position, on demand: a guide line through the plot
 * and a card naming each series' value there.
 *
 * Every input reaches it. A mouse hovers; a finger taps or drags, and the card
 * stays until a tap elsewhere; a keyboard tabs to the plot and steps with the
 * arrow keys. That is what lets it carry information a hover-only hint may
 * not (WCAG 1.4.13): Escape dismisses it, and it stays while the pointer is
 * over the plot.
 *
 * The focus target is a `role="slider"` layer over the plot, outside the
 * `aria-hidden` drawing. Its value text is the readout, so a screen reader
 * hears each position as it moves. The data table stays the full record.
 */

import type { ChartColor } from './colors';
import { LINE_GRID_STROKE_WIDTH } from './geometry';
import { setSvgAttrs, svgElement } from './svg';

/** One line of the card. */
/** @codexApi {"parent":"pithy.ui-kit.chart-inspector","name":"ChartInspectRow","stability":"stable","signature":"interface ChartInspectRow"} */
export interface ChartInspectRow {
  /** Series name. Omit on a one-series chart. */
  label?: string;
  /** The formatted reading, or `"—"` for none. */
  value: string;
  /** The series' token, for the swatch. */
  color?: ChartColor | null;
}

/** What the card says about one position. */
/** @codexApi {"parent":"pithy.ui-kit.chart-inspector","name":"ChartInspection","stability":"stable","signature":"interface ChartInspection"} */
export interface ChartInspection {
  /** The category name. */
  title: string;
  rows: readonly ChartInspectRow[];
}

/** What {@link createChartInspector} needs from its chart. */
/** @codexApi {"parent":"pithy.ui-kit.chart-inspector","name":"ChartInspectorOptions","stability":"stable","signature":"interface ChartInspectorOptions"} */
export interface ChartInspectorOptions {
  /** The plot's `<svg>`: the pointer surface, and where the guide is drawn. */
  svg: SVGSVGElement;
  /** Drawn before this child, so every mark paints over the guide. */
  guideBefore: Element | null;
  /** The viewBox size, in user units. */
  width: number;
  height: number;
  /** The chart's accessible name, for the slider. */
  label: string;
  /** Called when the position changes, or with `null` when the card closes. */
  onIndex?: (index: number | null) => void;
}

/** The handle {@link createChartInspector} returns. */
/** @codexApi {"parent":"pithy.ui-kit.chart-inspector","name":"ChartInspector","stability":"stable","signature":"interface ChartInspector"} */
export interface ChartInspector {
  /** The layer to place over the plot, in the same grid cell as the `<svg>`. */
  el: HTMLDivElement;
  /**
   * Hand over the latest data. Call after every render.
   *
   * @param count - Axis positions. `0`, or `enabled: false`, closes the card
   *   and takes the slider out of the tab order.
   * @param describe - The card for a position.
   */
  update(
    count: number,
    describe: (index: number) => ChartInspection,
    enabled: boolean
  ): void;
  /** The position shown, or `null` while closed. */
  readonly index: number | null;
  /** Remove every listener. */
  destroy(): void;
}

const KEY_STEP: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
};

/** Create the readout. See the module note for what reaches it. */
/** @codexApi {"parent":"pithy.ui-kit.chart-inspector","name":"createChartInspector","stability":"stable","signature":"(options: ChartInspectorOptions) => ChartInspector"} */
export function createChartInspector({
  svg,
  guideBefore,
  width,
  height,
  label,
  onIndex,
}: ChartInspectorOptions): ChartInspector {
  const el = document.createElement('div');
  el.className = 'ui-chart-inspect';

  const card = document.createElement('div');
  card.className = 'ui-chart-inspect-card';
  card.setAttribute('aria-hidden', 'true');
  card.hidden = true;
  el.appendChild(card);

  const guide = svgElement('line', {
    y1: 0,
    y2: height,
    'stroke-width': LINE_GRID_STROKE_WIDTH,
  });
  guide.setAttribute('class', 'ui-chart-inspect-guide');
  guide.setAttribute('visibility', 'hidden');
  svg.insertBefore(guide, guideBefore);
  // A finger dragging across the plot inspects; one moving up or down scrolls.
  svg.style.touchAction = 'pan-y pinch-zoom';

  let count = 0;
  let enabled = false;
  let describe: (index: number) => ChartInspection = () => ({
    title: '',
    rows: [],
  });
  let index: number | null = null;
  let last = 0;
  let pinned = false;

  const xAt = (at: number): number =>
    count > 1 ? (at / (count - 1)) * width : width / 2;

  const place = (at: number): void => {
    const span = el.clientWidth;
    const x = (xAt(at) / width) * span;
    // The card's width plus roughly its `--space-sm` offset from the guide.
    const room = card.offsetWidth + 8;
    let side = x <= span / 2 ? 'end' : 'start';
    if (side === 'end' && x + room > span && x - room >= 0) side = 'start';
    if (side === 'start' && x - room < 0 && x + room <= span) side = 'end';
    if (span > 0 && x + room > span && x - room < 0) {
      side = 'fit';
      el.style.setProperty(
        '--_inspect-x',
        `${Math.max(0, Math.min(span - card.offsetWidth, x - card.offsetWidth / 2))}px`
      );
    } else {
      el.style.setProperty('--_inspect-x', `${x}px`);
    }
    card.dataset.side = side;
  };

  const render = (at: number): void => {
    const { title, rows } = describe(at);
    const heading = document.createElement('div');
    heading.className = 'ui-chart-inspect-title';
    heading.textContent = title;
    const lines = rows.map(row => {
      const line = document.createElement('div');
      line.className = 'ui-chart-inspect-row';
      if (row.color !== undefined) {
        const swatch = document.createElement('span');
        swatch.className = 'ui-chart-inspect-swatch';
        if (row.color) swatch.dataset.color = row.color;
        line.appendChild(swatch);
      }
      if (row.label !== undefined) {
        const name = document.createElement('span');
        name.className = 'ui-chart-inspect-name';
        name.textContent = row.label;
        line.appendChild(name);
      }
      const value = document.createElement('span');
      value.className = 'ui-chart-inspect-value';
      value.textContent = row.value;
      line.appendChild(value);
      return line;
    });
    card.replaceChildren(heading, ...lines);

    const text = rows
      .map(row =>
        row.label === undefined ? row.value : `${row.label} ${row.value}`
      )
      .join(', ');
    el.setAttribute('aria-valuenow', String(at + 1));
    el.setAttribute('aria-valuetext', text ? `${title}: ${text}` : title);
  };

  const onEscape = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') hide();
  };

  // Any tap closes a pinned card; one on the plot reopens it where it lands.
  // A mouse press on the plot leaves its hover card.
  const onOutside = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') hide();
    else if (!(event.target instanceof Node && svg.contains(event.target)))
      hide();
  };

  const listen = (on: boolean): void => {
    const method = on ? 'addEventListener' : 'removeEventListener';
    document[method]('keydown', onEscape as EventListener);
    document[method]('pointerdown', onOutside as EventListener, true);
  };

  const show = (at: number): void => {
    if (!enabled || count === 0) return;
    const next = Math.max(0, Math.min(count - 1, at));
    if (index === null) listen(true);
    index = next;
    last = next;
    render(next);
    card.hidden = false;
    setSvgAttrs(guide, { x1: xAt(next), x2: xAt(next), visibility: null });
    place(next);
    el.dataset.active = '';
    // Modal yields Escape while this marker is open inside it.
    el.dataset.inModal = '';
    onIndex?.(next);
  };

  function hide(): void {
    if (index === null) return;
    index = null;
    pinned = false;
    listen(false);
    card.hidden = true;
    guide.setAttribute('visibility', 'hidden');
    delete el.dataset.active;
    delete el.dataset.inModal;
    onIndex?.(null);
  }

  const nearest = (event: PointerEvent): number => {
    const box = svg.getBoundingClientRect();
    const share = box.width > 0 ? (event.clientX - box.left) / box.width : 0;
    return count > 1 ? Math.round(share * (count - 1)) : 0;
  };

  const onMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' && !pinned) return;
    show(nearest(event));
  };
  const onDown = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') return;
    pinned = true;
    show(nearest(event));
  };
  // The browser took the touch for a scroll.
  const onCancel = (): void => {
    if (pinned) hide();
  };
  const onLeave = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch' && document.activeElement !== el) hide();
  };

  const onKey = (event: KeyboardEvent): void => {
    // Closes the card, not a dialog the chart sits in.
    if (event.key === 'Escape' && index !== null) {
      event.stopPropagation();
      hide();
      return;
    }
    if (count === 0) return;
    const page = Math.max(1, Math.ceil(count / 10));
    let to: number | null = null;
    if (event.key in KEY_STEP) to = (index ?? last) + KEY_STEP[event.key];
    else if (event.key === 'PageUp') to = (index ?? last) + page;
    else if (event.key === 'PageDown') to = (index ?? last) - page;
    else if (event.key === 'Home') to = 0;
    else if (event.key === 'End') to = count - 1;
    if (to === null) return;
    event.preventDefault();
    show(to);
  };

  const onFocus = (): void => show(index ?? last);
  const onBlur = (): void => hide();

  svg.addEventListener('pointermove', onMove);
  svg.addEventListener('pointerdown', onDown);
  svg.addEventListener('pointerleave', onLeave);
  svg.addEventListener('pointercancel', onCancel);
  el.addEventListener('keydown', onKey);
  el.addEventListener('focus', onFocus);
  el.addEventListener('blur', onBlur);

  // The card's offset is in px, so a resized plot needs it placed again.
  const resize =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          if (index !== null) place(index);
        });
  resize?.observe(el);

  const update = (
    nextCount: number,
    nextDescribe: (at: number) => ChartInspection,
    nextEnabled: boolean
  ): void => {
    count = Math.max(0, Math.floor(nextCount));
    describe = nextDescribe;
    enabled = nextEnabled && count > 0;
    last = Math.min(last, Math.max(0, count - 1));

    if (enabled) {
      el.setAttribute('role', 'slider');
      el.tabIndex = 0;
      el.setAttribute('aria-label', label);
      el.setAttribute('aria-orientation', 'horizontal');
      el.setAttribute('aria-valuemin', '1');
      el.setAttribute('aria-valuemax', String(count));
      if (index === null) render(last);
    } else {
      hide();
      el.removeAttribute('tabindex');
      for (const name of [
        'role',
        'aria-label',
        'aria-orientation',
        'aria-valuemin',
        'aria-valuemax',
        'aria-valuenow',
        'aria-valuetext',
      ]) {
        el.removeAttribute(name);
      }
    }
    if (index !== null) show(index);
  };

  return {
    el,
    update,
    get index() {
      return index;
    },
    destroy: () => {
      hide();
      resize?.disconnect();
      svg.removeEventListener('pointermove', onMove);
      svg.removeEventListener('pointerdown', onDown);
      svg.removeEventListener('pointerleave', onLeave);
      svg.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('keydown', onKey);
      el.removeEventListener('focus', onFocus);
      el.removeEventListener('blur', onBlur);
    },
  };
}
