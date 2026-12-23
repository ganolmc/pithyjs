/** @codex
{
  "id": "pithy.ui-kit.chart-a11y-table",
  "title": "Chart Accessible Data Table",
  "category": "feature",
  "risk": "high"
}
*/

/**
 * The chart's accessible representation: a real `<table>` of the real numbers.
 *
 * An `aria-label="Confidence breakdown"` says a chart exists and nothing about
 * what it says; a summary is a paraphrase someone will forget to update. Only
 * the same numbers, navigable cell by cell, give a non-sighted reader what a
 * sighted one gets. So the SVG is `aria-hidden` and this table IS the chart —
 * visually hidden with `.u-sr-only`, not `display: none`, which would remove it
 * from the accessibility tree too. Its `<caption>` carries the required `label`
 * prop, which is why that prop is not optional.
 *
 * Every datum appears, including ones the graphic could not draw: the long tail
 * a sighted reader cannot resolve is exactly what a screen reader can.
 *
 * Formatting lives here so a donut's centre label and its table's value column
 * cannot disagree. Neither uses `Intl`: "12,5 %" under one CI locale and
 * "12.5%" under another is a flake and an unreviewable diff.
 */

/** Decimal places kept when formatting a chart number. */
const NUMBER_PRECISION = 2;

/** Decimal places kept when formatting a share. */
const PERCENT_PRECISION = 1;

/** One row of a chart data table: a row header plus its data cells. */
/** @codexApi {"parent":"pithy.ui-kit.chart-a11y-table","name":"ChartTableRow","stability":"stable","signature":"interface ChartTableRow"} */
export interface ChartTableRow {
  /** Rendered as `<th scope="row">` — the thing this row is about. */
  header: string;
  /** Rendered as `<td>`, one per column after the first. */
  cells: readonly string[];
}

/** The full description of a chart's accessible table. */
/** @codexApi {"parent":"pithy.ui-kit.chart-a11y-table","name":"ChartTableSpec","stability":"stable","signature":"interface ChartTableSpec"} */
export interface ChartTableSpec {
  /** `<caption>` text — the chart's accessible name. */
  caption: string;
  /** Column headers, including the one above the row-header column. */
  columns: readonly string[];
  /** Body rows, in the same order as the marks in the graphic. */
  rows: readonly ChartTableRow[];
  /**
   * A summary row rendered as `<tfoot>` — the chart's headline number.
   *
   * Not decoration. A donut draws its total inside the ring and marks that
   * `aria-hidden`, so without this row the first number a sighted reader sees
   * reaches a screen reader nowhere — and an override (`"1.2k"`) is not even
   * derivable by adding the body rows up.
   */
  foot?: ChartTableRow;
}

/** Drop trailing zeros from a fixed-point string: `"40.00"` → `"40"`. */
function trimZeros(fixed: string): string {
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}

/**
 * Format a datum for display, locale-independently.
 *
 * At most {@link NUMBER_PRECISION} decimal places, with trailing zeros
 * dropped, so `40` reads `"40"` and `12.5` reads `"12.5"`. A non-finite value
 * reads `"—"` (an em dash) rather than `"NaN"`: the table is what a screen
 * reader announces, and "NaN" is not a quantity a reader can act on.
 *
 * `decimals` overrides the default for a caller that knows the precision its
 * own numbers carry. An AXIS does: its step is chosen, so two decimal places
 * throw that choice away and print a scale that is wrong on screen. A ceiling
 * of `0.02` labelled three consecutive ticks `"0.01"`, a ceiling of `0.005`
 * labelled its final tick — the one sitting ON the ceiling — `"0.01"`, twice
 * the value it marks, and a ceiling of `0.002` made every one of five ticks
 * read `"0"`. The table keeps the default: two places is its documented
 * contract, and a table row states one reading rather than a scale.
 *
 * @param value - The number to format.
 * @param decimals - Decimal places, clamped to `toFixed`'s 0-100. Defaults to
 *   {@link NUMBER_PRECISION}.
 * @returns A plain-ASCII-safe display string.
 *
 * @example
 * ```typescript
 * formatChartNumber(40);          // '40'
 * formatChartNumber(12.345);      // '12.35'
 * formatChartNumber(0.005);       // '0.01'   — the table's contract
 * formatChartNumber(0.005, 3);    // '0.005'  — an axis that chose that step
 * formatChartNumber(Number.NaN);  // '—'
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-a11y-table","name":"formatChartNumber","stability":"stable","signature":"(value: number) => string"} */
export function formatChartNumber(value: number, decimals?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const places = decimals ?? NUMBER_PRECISION;
  return trimZeros(value.toFixed(Math.min(100, Math.max(0, places))));
}

/**
 * Format a share of the whole as a percentage.
 *
 * @param fraction - A share, normally in `[0, 1]`. A share ABOVE one is
 *   reported as it is (`1.4` reads `"140%"`), because a part that overruns its
 *   stated whole is a fact about the data. A negative share reads `"0%"`; a
 *   non-finite one reads `"—"`. A share greater than zero that ROUNDS to zero
 *   reads `"<0.1%"`: a chart that rounds a segment away must not round it out
 *   of the data too.
 * @returns e.g. `"40%"`, `"12.5%"`, `"<0.1%"`.
 *
 * @example
 * ```typescript
 * formatChartPercent(0.4);      // '40%'
 * formatChartPercent(0.1255);   // '12.6%'
 * formatChartPercent(0.000005); // '<0.1%'
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-a11y-table","name":"formatChartPercent","stability":"stable","signature":"(fraction: number) => string"} */
export function formatChartPercent(fraction: number): string {
  if (typeof fraction !== 'number' || !Number.isFinite(fraction)) return '—';
  // Floored at zero and NOT capped at one. `StackedSegment.fraction` is
  // deliberately unclamped — "a segment that really is 140% of a stated total
  // should say so rather than be rounded into agreement with the drawing" —
  // and capping here defeated that everywhere it mattered: a 140-of-100 segment
  // read "100%" in the accessible table, which is the reading of record, and
  // in the key beside it. The drawing is the approximation; this is not.
  const pct = Math.max(0, fraction) * 100;
  const rounded = trimZeros(pct.toFixed(PERCENT_PRECISION));
  // `pct > 0` and not `fraction > 0`: a negative fraction is clamped to zero
  // and genuinely IS zero here, so it must not claim to be a sliver.
  if (rounded === '0' && pct > 0) return '<0.1%';
  return `${rounded}%`;
}

/**
 * Build the visually-hidden data table that *is* the chart, for a screen reader.
 *
 * @param spec - Caption, column headers and body rows.
 * @returns A `<table class="ui-chart-table u-sr-only">`. Append it through
 *   {@link wrapChartTable}: a table box ignores the hidden style's 1px width,
 *   so on its own a wide one can still widen a narrow page.
 *
 * @example
 * ```typescript
 * const table = createChartTable({
 *   caption: 'Confidence breakdown',
 *   columns: ['Category', 'Value', 'Share'],
 *   rows: [{ header: 'Verified', cells: ['40', '40%'] }],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-a11y-table","name":"createChartTable","stability":"stable","signature":"(spec: ChartTableSpec) => HTMLTableElement"} */
export function createChartTable(spec: ChartTableSpec): HTMLTableElement {
  const table = document.createElement('table');
  // `u-sr-only`, never `hidden` or `display:none` — those remove it from the
  // accessibility tree, which is the one place it needs to exist.
  table.className = 'ui-chart-table u-sr-only';

  const caption = document.createElement('caption');
  caption.textContent = spec.caption;
  table.appendChild(caption);

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const column of spec.columns) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = column;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  table.appendChild(createChartTableBody(spec.rows));
  // After <tbody>: the HTML content model puts <tfoot> last, and a screen
  // reader reads the summary after the categories it summarises.
  if (spec.foot) table.appendChild(createChartTableFoot(spec.foot));
  return table;
}

/**
 * Move a chart table's visual hiding onto a wrapping `<div>`.
 *
 * A table box ignores `width: 1px`, so a `.u-sr-only` table is still as wide
 * as its nowrap rows and widens a narrow page's scroll width. A block wrapper
 * does honour it, and its `overflow: hidden` clips the table inside.
 *
 * @param table - A table from {@link createChartTable}.
 * @returns A `<div class="u-sr-only">` holding the table.
 *
 * @example
 * ```typescript
 * root.appendChild(wrapChartTable(createChartTable(spec)));
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-a11y-table","name":"wrapChartTable","stability":"experimental","signature":"(table: HTMLTableElement) => HTMLDivElement"} */
export function wrapChartTable(table: HTMLTableElement): HTMLDivElement {
  const frame = document.createElement('div');
  frame.className = 'u-sr-only';
  table.classList.remove('u-sr-only');
  frame.appendChild(table);
  return frame;
}

/**
 * Build just the `<tbody>`, so a reactive chart can swap its rows without
 * rebuilding the caption and headers on every signal write.
 *
 * @param rows - Body rows, in mark order.
 * @returns A fresh `<tbody>`.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-a11y-table","name":"createChartTableBody","stability":"stable","signature":"(rows: readonly ChartTableRow[]) => HTMLTableSectionElement"} */
export function createChartTableBody(
  rows: readonly ChartTableRow[]
): HTMLTableSectionElement {
  const tbody = document.createElement('tbody');
  for (const row of rows) tbody.appendChild(buildRow(row));
  return tbody;
}

/**
 * Build the `<tfoot>` carrying the chart's summary row.
 *
 * Separate from the body so a reactive chart can swap either without touching
 * the other, and a `<tfoot>` rather than a last `<tbody>` row so a screen
 * reader announces it as the summary it is instead of as one more category.
 *
 * @param row - The summary row.
 * @returns A fresh `<tfoot>`.
 *
 * @example
 * ```typescript
 * createChartTableFoot({ header: 'Total builds', cells: ['1.2k', '100%'] });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-a11y-table","name":"createChartTableFoot","stability":"stable","signature":"(row: ChartTableRow) => HTMLTableSectionElement"} */
export function createChartTableFoot(
  row: ChartTableRow
): HTMLTableSectionElement {
  const tfoot = document.createElement('tfoot');
  tfoot.appendChild(buildRow(row));
  return tfoot;
}

/** One `<tr>`: a scoped row header plus its data cells. */
function buildRow(row: ChartTableRow): HTMLTableRowElement {
  const tr = document.createElement('tr');
  const th = document.createElement('th');
  th.scope = 'row';
  th.textContent = row.header;
  tr.appendChild(th);
  for (const cell of row.cells) {
    const td = document.createElement('td');
    td.textContent = cell;
    tr.appendChild(td);
  }
  return tr;
}
