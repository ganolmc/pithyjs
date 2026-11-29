/** @codex
{
  "id": "pithy.ui-kit.chart-state",
  "title": "Chart Loading / Empty / Error State",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * The four states a chart can be in, and how each one is applied to the DOM.
 *
 * Modelled on `shared/form-state.ts`: a pure resolver, a pure applier, no
 * component-specific knowledge, so no two charts can drift on what "loading"
 * looks like.
 *
 * The design assumed data always exists. It never does — an API is in flight,
 * an account has no history, a scoring service is down — and without explicit
 * states each renders as the same empty box, indistinguishable from a broken
 * component.
 *
 * Precedence is `loading` → `error` → `empty` → `ready`. Loading first because
 * a refresh over stale data is still a refresh, and reporting a previous
 * failure during a retry is confusing. Error over empty because a fetch that
 * threw usually leaves an empty array behind it, so deciding the other way
 * round would hide every error behind an innocuous "No data to display".
 */

/** The states a chart can be in, in precedence order. */
/** @codexApi {"parent":"pithy.ui-kit.chart-state","name":"CHART_STATUSES","stability":"stable","signature":"readonly [\"loading\", \"error\", \"empty\", \"ready\"]"} */
export const CHART_STATUSES = ['loading', 'error', 'empty', 'ready'] as const;

/** One of {@link CHART_STATUSES}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-state","name":"ChartStatus","stability":"stable","signature":"type ChartStatus = \"loading\" | \"error\" | \"empty\" | \"ready\""} */
export type ChartStatus = (typeof CHART_STATUSES)[number];

/** The copy shown in each non-ready state. */
/** @codexApi {"parent":"pithy.ui-kit.chart-state","name":"ChartStateMessages","stability":"stable","signature":"interface ChartStateMessages"} */
export interface ChartStateMessages {
  /** Shown while loading. */
  loading: string;
  /** Shown when there is nothing to plot. */
  empty: string;
  /** Shown when the data could not be produced. */
  error: string;
}

/**
 * Default state copy.
 *
 * Plain, specific and not apologetic. Overridable per instance, because a
 * dashboard usually knows something more useful than "no data" — "No claims
 * indexed yet", say.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-state","name":"DEFAULT_CHART_MESSAGES","stability":"stable","signature":"Readonly<ChartStateMessages>"} */
export const DEFAULT_CHART_MESSAGES: Readonly<ChartStateMessages> =
  Object.freeze({
    loading: 'Loading chart…',
    empty: 'No data to display',
    error: 'Chart data unavailable',
  });

/** What {@link resolveChartStatus} asks about the chart, each call. */
/** @codexApi {"parent":"pithy.ui-kit.chart-state","name":"ChartStateReaders","stability":"stable","signature":"interface ChartStateReaders"} */
export interface ChartStateReaders {
  /** Is data in flight? */
  isLoading: () => boolean;
  /** Did producing the data fail? Includes geometry that made no sense. */
  isError: () => boolean;
  /** Is there nothing to plot — no series, or a total of zero? */
  isEmpty: () => boolean;
}

/**
 * Decide which state a chart is in.
 *
 * Every reader is called on every resolve, so all of them are tracked when
 * this runs inside an `effect()` — short-circuiting on `isLoading()` would
 * make the effect stop re-running when only the error flag changes.
 *
 * @param readers - The three questions, answered fresh.
 * @returns The winning status. See the module docblock for the precedence.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-state","name":"resolveChartStatus","stability":"stable","signature":"(readers: ChartStateReaders) => ChartStatus"} */
export function resolveChartStatus(readers: ChartStateReaders): ChartStatus {
  const loading = readers.isLoading();
  const error = readers.isError();
  const empty = readers.isEmpty();
  if (loading) return 'loading';
  if (error) return 'error';
  if (empty) return 'empty';
  return 'ready';
}

/** The elements {@link applyChartState} switches between. */
/** @codexApi {"parent":"pithy.ui-kit.chart-state","name":"ChartStateElements","stability":"stable","signature":"interface ChartStateElements"} */
export interface ChartStateElements {
  /** The chart root — takes `data-status`. */
  root: HTMLElement;
  /**
   * The subtree `aria-busy` is applied to while loading.
   *
   * Must NOT contain {@link status}. `aria-busy` defers changes inside its
   * subtree, so a live region nested in it is held until busy clears — and busy
   * clears in the same call that blanks the region, leaving the net change an
   * AT processes as "empty". A reader was told nothing while four charts loaded
   * and nothing when they resolved.
   */
  busy: HTMLElement;
  /**
   * The drawing's wrapper — hidden whenever the chart is not ready, with a
   * skeleton taking its slot.
   *
   * Deliberately NOT the whole `.ui-chart-body`: a legend hidden with the
   * drawing takes its height with it and the chart resizes when data arrives.
   * The key keeps its box and loses its text, which `_chart-base.scss` handles.
   */
  graphic: HTMLElement;
  /** The visually-hidden data table — hidden alongside the graphic. */
  table: HTMLElement;
  /** The live region that carries the state message. */
  status: HTMLElement;
}

/**
 * Apply a resolved status to the DOM.
 *
 * The graphic AND the data table are hidden together in every non-ready state.
 * Hiding only the graphic would leave a screen reader reading stale or absent
 * numbers while the visible chart says "Loading" — the two representations must
 * never disagree about whether there is data. `hidden` rather than a class,
 * because it is honoured by the accessibility tree as well as by CSS.
 *
 * `aria-busy` goes on `busy`, NOT on `root`: a live region nested inside an
 * `aria-busy` subtree has its changes deferred until busy clears, and busy
 * clears here in the same call that blanks the region — so an AT processing the
 * deferred batch sees only the empty end state and announces nothing at all.
 *
 * The status region is never hidden, only emptied. A `role="status"` element
 * that is `display: none` is not in the accessibility tree, so un-hiding and
 * filling it in one frame reads as an INSERTION, which polite live regions
 * routinely do not announce. Left present and empty, every state change is a
 * content change to a region the screen reader is already watching.
 *
 * @param els - The chart's parts.
 * @param status - The status to apply.
 * @param messages - Copy for the non-ready states.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-state","name":"applyChartState","stability":"stable","signature":"(els: ChartStateElements, status: ChartStatus, messages: ChartStateMessages) => void"} */
export function applyChartState(
  els: ChartStateElements,
  status: ChartStatus,
  messages: ChartStateMessages
): void {
  const { root, graphic, busy, table, status: statusEl } = els;
  const ready = status === 'ready';

  root.setAttribute('data-status', status);
  // On the busy subtree, never on the root: the status region is a child of the
  // root, and a live region inside an `aria-busy` subtree has its changes
  // deferred until busy clears — which happens here, one line before the region
  // is blanked. See ChartStateElements.busy.
  if (status === 'loading') busy.setAttribute('aria-busy', 'true');
  else busy.removeAttribute('aria-busy');

  graphic.hidden = !ready;
  table.hidden = !ready;

  statusEl.setAttribute('data-status', status);
  statusEl.textContent = ready ? '' : messages[status];
}

/**
 * Create the chart's state live region.
 *
 * `role="status"` (implicitly polite) rather than `role="alert"` even for the
 * error case: a chart that failed to load is information, not an interruption.
 * It is present from the first render and stays — see {@link applyChartState}
 * for why it is emptied rather than hidden.
 *
 * One case this does NOT cover: a chart mounted already in a non-ready state.
 * The first effect run is synchronous with construction, so the region carries
 * its message before the chart is in the document, and a live region arriving
 * WITH content reads as an insertion, which polite regions routinely do not
 * announce. Deferring the first write by a microtask does not help — region and
 * text would still land inside one task. Every state change after mount is a
 * real content change and does announce.
 *
 * @returns An empty `<p class="ui-chart-status" role="status">`.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-state","name":"createChartStatusRegion","stability":"stable","signature":"() => HTMLParagraphElement"} */
export function createChartStatusRegion(): HTMLParagraphElement {
  const el = document.createElement('p');
  el.className = 'ui-chart-status';
  el.setAttribute('role', 'status');
  return el;
}
