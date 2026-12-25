/** @codex
{
  "id": "pithy.ui-kit.chart-format",
  "title": "Chart Value Formatting",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * How a chart writes a reading: in the table, the key, the axis and the
 * readout alike, so the four cannot disagree about one number.
 *
 * A unit picks its own scale from the value's magnitude (`1536` bytes reads
 * `"1.5 KiB"`). An axis picks ONE scale from its extent and passes it to every
 * tick, so a column of ticks never mixes `MiB` and `GiB`.
 *
 * Grouping is pinned to `en-US`. A runtime locale would make a prerendered
 * page and its hydrated copy disagree on every number with four digits.
 */

/** Unit vocabulary for {@link ChartFormat}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"CHART_UNITS","stability":"stable","signature":"readonly [\"number\", \"compact\", \"percent\", \"bytes\", \"bytes-si\", \"ms\", \"s\", \"reqps\"]"} */
export const CHART_UNITS = [
  'number',
  'compact',
  'percent',
  'bytes',
  'bytes-si',
  'ms',
  's',
  'reqps',
] as const;

/**
 * One of {@link CHART_UNITS}:
 *
 * - `number` — grouped, up to two decimals: `"12,480.5"`.
 * - `compact` — `"12.5k"`, `"3.4M"`.
 * - `percent` — a value already in `0–100`: `42.5` reads `"42.5%"`.
 * - `bytes` — IEC, base 1024: `"1.5 KiB"`. `bytes-si` is base 1000: `"1.5 kB"`.
 * - `ms` / `s` — a duration in that unit, scaled up to `min`, `h` and `d`.
 * - `reqps` — a rate: `"1.2k req/s"`.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"ChartUnit","stability":"stable","signature":"type ChartUnit = (typeof CHART_UNITS)[number]"} */
export type ChartUnit = (typeof CHART_UNITS)[number];

/** A unit name, or a function that writes the whole string itself. */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"ChartFormat","stability":"stable","signature":"type ChartFormat = ChartUnit | ((value: number) => string)"} */
export type ChartFormat = ChartUnit | ((value: number) => string);

/** The step of a unit's ladder a value is written in. */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"ChartUnitScale","stability":"stable","signature":"interface ChartUnitScale"} */
export interface ChartUnitScale {
  /** Raw value per one displayed unit: `1024` for KiB. */
  readonly divisor: number;
  /** Written after the number, e.g. `" KiB"`, `"%"`, `""`. */
  readonly suffix: string;
  /** `false` on the unit's first step, where the reading is written as given. */
  readonly scaled: boolean;
}

type Ladder = readonly (readonly [divisor: number, suffix: string])[];

const COMPACT: Ladder = [
  [1, ''],
  [1e3, 'k'],
  [1e6, 'M'],
  [1e9, 'B'],
  [1e12, 'T'],
];

const LADDERS: Record<Exclude<ChartUnit, 'number'>, Ladder> = {
  compact: COMPACT,
  percent: [[1, '%']],
  // Literals, not `.map()`: a call at module scope is kept by every bundle
  // that imports ui-kit, chart or not.
  bytes: [
    [1, ' B'],
    [1024, ' KiB'],
    [1024 ** 2, ' MiB'],
    [1024 ** 3, ' GiB'],
    [1024 ** 4, ' TiB'],
    [1024 ** 5, ' PiB'],
  ],
  'bytes-si': [
    [1, ' B'],
    [1e3, ' kB'],
    [1e6, ' MB'],
    [1e9, ' GB'],
    [1e12, ' TB'],
    [1e15, ' PB'],
  ],
  ms: [
    [1, ' ms'],
    [1e3, ' s'],
    [6e4, ' min'],
    [3.6e6, ' h'],
    [8.64e7, ' d'],
  ],
  s: [
    [1, ' s'],
    [60, ' min'],
    [3600, ' h'],
    [86400, ' d'],
  ],
  reqps: [
    [1, ' req/s'],
    [1e3, 'k req/s'],
    [1e6, 'M req/s'],
    [1e9, 'B req/s'],
    [1e12, 'T req/s'],
  ],
};

/**
 * The range a unit's readings stay inside when they are parts of a whole, for
 * `pointSeriesGeometry`'s `limits`; `undefined` for a unit with none.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"chartFormatLimits","stability":"stable","signature":"(format: ChartFormat) => { min: number; max: number } | undefined"} */
export function chartFormatLimits(
  format: ChartFormat
): { min: number; max: number } | undefined {
  return format === 'percent' ? { min: 0, max: 100 } : undefined;
}

const UNSCALED: ChartUnitScale = { divisor: 1, suffix: '', scaled: false };

/** Whether `format` is a unit name this module knows. */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"isChartFormat","stability":"stable","signature":"(format: unknown) => format is ChartFormat"} */
export function isChartFormat(format: unknown): format is ChartFormat {
  return (
    typeof format === 'function' ||
    (CHART_UNITS as readonly unknown[]).includes(format)
  );
}

/**
 * The step of `unit`'s ladder a value of `magnitude` is written in: the
 * largest whose divisor it reaches.
 *
 * @example
 * ```typescript
 * chartUnitScale('bytes', 3 * 1024 ** 3); // { divisor: 1073741824, suffix: ' GiB', scaled: true }
 * chartUnitScale('ms', 450);              // { divisor: 1, suffix: ' ms', scaled: false }
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"chartUnitScale","stability":"stable","signature":"(unit: ChartUnit, magnitude: number) => ChartUnitScale"} */
export function chartUnitScale(
  unit: ChartUnit,
  magnitude: number
): ChartUnitScale {
  if (unit === 'number' || !(unit in LADDERS)) return UNSCALED;
  const ladder = LADDERS[unit as keyof typeof LADDERS];
  const size = Number.isFinite(magnitude) ? Math.abs(magnitude) : 0;
  let step = ladder[0];
  for (const candidate of ladder) if (size >= candidate[0]) step = candidate;
  return { divisor: step[0], suffix: step[1], scaled: step !== ladder[0] };
}

const numberFormats = new Map<number, Intl.NumberFormat>();

function grouped(value: number, decimals: number): string {
  const places = Math.min(100, Math.max(0, Math.floor(decimals)));
  let formatter = numberFormats.get(places);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      maximumFractionDigits: places,
    });
    numberFormats.set(places, formatter);
  }
  const text = formatter.format(value);
  // A negative value that rounds to zero is not negative.
  return /^-0(\.0*)?$/.test(text) ? text.slice(1) : text;
}

/** Decimals for a scaled reading: three significant figures, at most two places. */
function scaledDecimals(scaled: number): number {
  const size = Math.abs(scaled);
  return size >= 100 ? 0 : size >= 10 ? 1 : 2;
}

/** Options for {@link formatChartValue}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"FormatChartValueOptions","stability":"stable","signature":"interface FormatChartValueOptions"} */
export interface FormatChartValueOptions {
  /** Decimal places, overriding the unit's default. An axis passes its step's. */
  decimals?: number;
  /** A scale chosen once for a whole axis, overriding the value's own. */
  scale?: ChartUnitScale;
}

/**
 * Write one reading in `format`.
 *
 * @param value - The raw reading. A non-finite one reads `"—"`.
 * @param format - Unit or function (default `"number"`).
 * @param options - See {@link FormatChartValueOptions}.
 *
 * @example
 * ```typescript
 * formatChartValue(12480.5);            // '12,480.5'
 * formatChartValue(1536, 'bytes');      // '1.5 KiB'
 * formatChartValue(95000, 'ms');        // '1.58 min'
 * formatChartValue(42.5, 'percent');    // '42.5%'
 * formatChartValue(1200, 'compact');    // '1.2k'
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"formatChartValue","stability":"stable","signature":"(value: number, format?: ChartFormat, options?: FormatChartValueOptions) => string"} */
export function formatChartValue(
  value: number,
  format: ChartFormat = 'number',
  options: FormatChartValueOptions = {}
): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  if (typeof format === 'function') {
    const own = format(value);
    return typeof own === 'string' ? own : String(own);
  }
  const unit: ChartUnit = isChartFormat(format) ? format : 'number';
  const own = Number.isFinite(options.decimals) ? options.decimals : undefined;
  const write = (scale: ChartUnitScale) => {
    const scaled = value / scale.divisor;
    const decimals = own ?? (scale.scaled ? scaledDecimals(scaled) : 2);
    return { scaled, decimals };
  };
  let scale = options.scale ?? chartUnitScale(unit, value);
  let { scaled, decimals } = write(scale);
  if (!options.scale) {
    // 1023.999 B rounds to 1,024 B: write it in the step it rounds into.
    const places = 10 ** Math.min(100, Math.max(0, Math.floor(decimals)));
    const rounded =
      (Math.round(Math.abs(scaled) * places) / places) * scale.divisor;
    const up = chartUnitScale(unit, rounded);
    if (up.divisor > scale.divisor) {
      scale = up;
      ({ scaled, decimals } = write(scale));
    }
  }
  return `${grouped(scaled, decimals)}${scale.suffix}`;
}

/**
 * The scale an axis spanning `magnitude` writes every tick in. A function
 * format scales nothing: it is handed raw values.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"chartAxisScale","stability":"stable","signature":"(format: ChartFormat | undefined, magnitude: number) => ChartUnitScale"} */
export function chartAxisScale(
  format: ChartFormat | undefined,
  magnitude: number
): ChartUnitScale {
  if (typeof format === 'function') return UNSCALED;
  return chartUnitScale(isChartFormat(format) ? format : 'number', magnitude);
}

/**
 * A chart's `format` prop, checked once. An unknown unit is DEV-warned and
 * written as `"number"`.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-format","name":"resolveChartFormat","stability":"internal","signature":"(format: unknown, componentName: string) => ChartFormat"} */
export function resolveChartFormat(
  format: unknown,
  componentName: string
): ChartFormat {
  if (format === undefined) return 'number';
  if (isChartFormat(format)) return format;
  if (import.meta.env?.DEV) {
    console.warn(
      `[${componentName}] Invalid format: "${String(format)}". Expected a ` +
        `function or one of: ${CHART_UNITS.join(', ')}. Falling back to "number".`
    );
  }
  return 'number';
}
