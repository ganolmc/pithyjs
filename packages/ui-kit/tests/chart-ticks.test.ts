import { describe, it, expect } from 'vitest';
import { niceTicks } from '../src/atoms/data/chart/ticks';
import { formatChartNumber } from '../src/atoms/data/chart/a11y-table';

/**
 * The property that matters is READABILITY, which is not directly assertable,
 * so these pin the two things that produce it: the step is a power of ten times
 * 1, 2 or 5, and every label is the number it claims to be.
 */
describe('niceTicks', () => {
  const values = (min: number, max: number, target?: number): number[] =>
    niceTicks(
      min,
      max,
      target === undefined ? {} : { targetCount: target }
    ).map(t => t.value);

  it('lands on numbers a reader can interpolate between', () => {
    expect(values(0, 100)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(values(0, 37)).toEqual([0, 10, 20, 30, 40]);
    expect(values(0, 7)).toEqual([0, 2, 4, 6, 8]);
  });

  it('does not round the step up too eagerly', () => {
    // Picking "the first multiplier at least as large as the normalised step"
    // turned a 2.5 into a 5, so four intervals across 0-100 came back as two —
    // a step of 50 where 20 was available and nearer what was asked for.
    // Heckbert's thresholds are midpoints in log space, not floors.
    expect(values(0, 100, 4)).toHaveLength(6);
    expect(values(0, 100, 2)).toEqual([0, 50, 100]);
  });

  it('labels a fractional step exactly', () => {
    // `first + i * step` with a step of 0.1 produces 0.30000000000000004, and
    // an axis labelled 0.30000000000000004 has stopped doing its one job.
    // Counting rather than accumulating is necessary and not sufficient.
    expect(values(0, 0.37)).toEqual([0, 0.1, 0.2, 0.3, 0.4]);
    for (const tick of values(0, 0.37)) {
      expect(String(tick).length).toBeLessThanOrEqual(3);
    }
  });

  it('snaps the bounds outward so the ends are nice too', () => {
    const ticks = niceTicks(0, 37);
    expect(ticks[0].value).toBe(0);
    expect(ticks[ticks.length - 1].value).toBe(40);
    expect(ticks[0].fraction).toBe(0);
    expect(ticks[ticks.length - 1].fraction).toBe(1);
  });

  it('spaces the fractions evenly', () => {
    const ticks = niceTicks(0, 100);
    const gaps = ticks.slice(1).map((t, i) => t.fraction - ticks[i].fraction);
    for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0], 12);
  });

  it('returns nothing for a range that is not a range', () => {
    // An axis of ONE mark states a position and implies a scale that does not
    // exist — worse than saying nothing, since the table carries the values.
    expect(values(0, 0)).toEqual([]);
    expect(values(5, 5)).toEqual([]);
    expect(values(10, 5)).toEqual([]);
    expect(values(0, Number.NaN)).toEqual([]);
    expect(values(0, Number.POSITIVE_INFINITY)).toEqual([]);
    expect(values(Number.NEGATIVE_INFINITY, 0)).toEqual([]);
  });

  it('is finite for every input it accepts', () => {
    let seed = 20260913;
    const rnd = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let run = 0; run < 5000; run += 1) {
      const max = rnd() * 10 ** Math.floor(rnd() * 12 - 4);
      const ticks = niceTicks(0, max, {
        targetCount: 1 + Math.floor(rnd() * 8),
      });
      for (const tick of ticks) {
        expect(Number.isFinite(tick.value)).toBe(true);
        expect(tick.fraction).toBeGreaterThanOrEqual(0);
        expect(tick.fraction).toBeLessThanOrEqual(1);
      }
      // The axis must reach the data, or a bar can run past its own last tick.
      if (ticks.length > 0) {
        expect(ticks[ticks.length - 1].value).toBeGreaterThanOrEqual(max);
      }
    }
  });
});

describe("niceTicks bound: 'clamp'", () => {
  it('never returns a tick outside the requested range', () => {
    // The whole reason the mode exists. A caller whose upper bound is fixed —
    // a bar track ends at its ceiling — cannot plot an extended scale: 0-520
    // extends to 600, and drawing 0-600 across a track that means 0-520 puts
    // "600" under a bar worth 520 and "300" under one worth 260.
    const ticks = niceTicks(0, 520, { bound: 'clamp' });
    expect(ticks.map(t => t.value)).toEqual([0, 100, 200, 300, 400, 500]);
  });

  it('measures the fraction against the caller range, not the tick range', () => {
    const ticks = niceTicks(0, 520, { bound: 'clamp' });
    // 500 of 520, not 500 of 500.
    expect(ticks.at(-1)!.fraction).toBeCloseTo(500 / 520, 12);
    expect(ticks[2]!.fraction).toBeCloseTo(200 / 520, 12);
  });

  it('agrees with the default when the step divides the range exactly', () => {
    // The mode is only visible on a ragged bound; it must not perturb the
    // ordinary case, which is every chart with a round explicit max.
    for (const max of [1, 100, 1000, 0.5]) {
      expect(niceTicks(0, max, { bound: 'clamp' })).toEqual(niceTicks(0, max));
    }
  });

  it('keeps a bound that sits exactly on a step', () => {
    // `0.3 / 0.1` is `2.9999999999999996`, so snapping INWARD can round a bound
    // off its own step. Without a tolerance a ceiling of 0.3 lost its own mark
    // and the axis stopped at 0.2 — a whole step short of where the data ends,
    // on a chart whose ceiling is a round number the reader can see.
    expect(niceTicks(0, 0.3, { bound: 'clamp' }).map(t => t.value)).toEqual([
      0, 0.1, 0.2, 0.3,
    ]);
  });

  it('never returns a tick below the lower bound either', () => {
    // The mirror of the upper bound, and the reason the lower one snaps UP
    // under clamp where the default snaps down. Snapping down here would put a
    // mark at 0 on a scale that starts at 7 — a negative fraction, drawn off
    // the start of the track.
    const ticks = niceTicks(7, 100, { bound: 'clamp' });
    expect(ticks[0]!.value).toBe(20);
    expect(ticks.every(t => t.value >= 7)).toBe(true);
    expect(ticks.every(t => t.fraction >= 0)).toBe(true);
    // The default is free to extend past it, and does.
    expect(niceTicks(7, 100)[0]!.value).toBe(0);
  });

  it('stays inside [0, 1] for every input it accepts', () => {
    let seed = 20260913;
    const rnd = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let run = 0; run < 5000; run += 1) {
      const max = rnd() * 10 ** Math.floor(rnd() * 12 - 4);
      const ticks = niceTicks(0, max, {
        targetCount: 1 + Math.floor(rnd() * 8),
        bound: 'clamp',
      });
      for (const tick of ticks) {
        expect(Number.isFinite(tick.value)).toBe(true);
        expect(tick.fraction).toBeGreaterThanOrEqual(0);
        expect(tick.fraction).toBeLessThanOrEqual(1);
        // The inverse of the default's guarantee: no mark past the bound.
        expect(tick.value).toBeLessThanOrEqual(max);
      }
    }
  });
});

describe('niceTicks survives the ranges a chart can actually hand it', () => {
  it("does not throw at a ceiling below toFixed's precision limit", () => {
    // `decimals` fed `toFixed`, which accepts 0-100 and THROWS past it. Reached
    // from `<Bars>` inside a reactive effect, so the throw takes the chart down
    // rather than degrading.
    expect(() => niceTicks(0, 1e-120, { bound: 'clamp' })).not.toThrow();
    expect(() => niceTicks(0, 1e-120)).not.toThrow();
    for (const tick of niceTicks(0, 1e-120)) {
      expect(Number.isFinite(tick.value)).toBe(true);
      expect(tick.fraction).toBeGreaterThanOrEqual(0);
      expect(tick.fraction).toBeLessThanOrEqual(1);
    }
  });
});

describe('niceTicks never enumerates an unbounded range', () => {
  it('returns none when snapping outward overflows a finite bound', () => {
    expect(niceTicks(0, 1.7e308)).toEqual([]);
  });
});

describe('a tick carries the precision its own step needs', () => {
  it('reports enough decimals to tell its ticks apart', () => {
    // `formatChartNumber`'s default of two places threw the chosen step away
    // and printed a scale that was wrong ON SCREEN: a ceiling of 0.02 labelled
    // three consecutive ticks "0.01", a ceiling of 0.005 labelled the tick
    // sitting ON the ceiling "0.01" — twice its value — and a ceiling of 0.002
    // made every one of five ticks read "0".
    for (const max of [0.02, 0.01, 0.005, 0.002, 0.37, 100, 1200000]) {
      const ticks = niceTicks(0, max, { bound: 'clamp' });
      const labels = ticks.map(t => t.value.toFixed(t.decimals));
      expect(
        new Set(labels).size,
        `max=${max} labels its ticks ${labels.join(', ')}`
      ).toBe(labels.length);
    }
  });

  it('states the same precision on every tick of one axis', () => {
    const ticks = niceTicks(0, 0.02, { bound: 'clamp' });
    expect(new Set(ticks.map(t => t.decimals)).size).toBe(1);
  });

  it('asks for no more places than an integer scale needs', () => {
    for (const t of niceTicks(0, 100)) expect(t.decimals).toBe(0);
  });
});

describe('formatChartNumber honours a caller precision', () => {
  it('keeps the table default when none is given', () => {
    expect(formatChartNumber(0.005)).toBe('0.01');
    expect(formatChartNumber(12.345)).toBe('12.35');
  });

  it('uses the places a caller asks for', () => {
    // An AXIS knows its own step, and two places print a scale that is wrong on
    // screen — three ticks labelled "0.01", a ceiling tick claiming twice its
    // value. The table keeps two: that is its documented contract, and a table
    // row states one reading rather than a scale.
    expect(formatChartNumber(0.005, 3)).toBe('0.005');
    expect(formatChartNumber(0.0005, 4)).toBe('0.0005');
    expect(formatChartNumber(40, 3)).toBe('40');
  });

  it('clamps to what toFixed accepts, rather than throwing', () => {
    expect(() => formatChartNumber(1, 500)).not.toThrow();
    expect(() => formatChartNumber(1, -3)).not.toThrow();
  });

  it('still reports a non-finite value as an em dash', () => {
    expect(formatChartNumber(Number.NaN, 4)).toBe('—');
  });
});
