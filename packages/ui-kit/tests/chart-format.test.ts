// @vitest-environment jsdom

import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  CHART_UNITS,
  chartAxisScale,
  chartUnitScale,
  formatChartValue,
  resolveChartFormat,
} from '../src/atoms/data/chart/format';
import { seriesRange } from '../src/atoms/data/chart/axis';
import { Bars } from '../src/atoms/data/bars/Bars';
import { Donut } from '../src/atoms/data/donut/Donut';
import { Gauge } from '../src/atoms/data/gauge/Gauge';
import { Line } from '../src/atoms/data/line/Line';
import { LineArea } from '../src/atoms/data/line-area/LineArea';
import { StackedBar } from '../src/atoms/data/stacked-bar/StackedBar';

describe('formatChartValue', () => {
  it('groups thousands and keeps two decimals by default', () => {
    expect(formatChartValue(12480.5)).toBe('12,480.5');
    expect(formatChartValue(1234567)).toBe('1,234,567');
    expect(formatChartValue(0.005)).toBe('0.01');
    expect(formatChartValue(40)).toBe('40');
  });

  it('writes a non-finite reading as a dash', () => {
    expect(formatChartValue(Number.NaN, 'bytes')).toBe('—');
    expect(formatChartValue(Number.POSITIVE_INFINITY)).toBe('—');
  });

  it('never writes a negative zero', () => {
    expect(formatChartValue(-0)).toBe('0');
    expect(formatChartValue(-0.001)).toBe('0');
  });

  it('scales bytes by 1024 and by 1000', () => {
    expect(formatChartValue(512, 'bytes')).toBe('512 B');
    expect(formatChartValue(1536, 'bytes')).toBe('1.5 KiB');
    expect(formatChartValue(3 * 1024 ** 3, 'bytes')).toBe('3 GiB');
    expect(formatChartValue(1500, 'bytes-si')).toBe('1.5 kB');
    expect(formatChartValue(2.5e12, 'bytes-si')).toBe('2.5 TB');
  });

  it('scales durations up the ladder', () => {
    expect(formatChartValue(850, 'ms')).toBe('850 ms');
    expect(formatChartValue(1250, 'ms')).toBe('1.25 s');
    expect(formatChartValue(95000, 'ms')).toBe('1.58 min');
    expect(formatChartValue(7200, 's')).toBe('2 h');
    expect(formatChartValue(45, 's')).toBe('45 s');
  });

  it('writes percent, compact and rates', () => {
    expect(formatChartValue(42.5, 'percent')).toBe('42.5%');
    expect(formatChartValue(1200, 'compact')).toBe('1.2k');
    expect(formatChartValue(3_400_000, 'compact')).toBe('3.4M');
    expect(formatChartValue(999, 'compact')).toBe('999');
    expect(formatChartValue(1250, 'reqps')).toBe('1.25k req/s');
    expect(formatChartValue(12, 'reqps')).toBe('12 req/s');
  });

  it('keeps three significant figures once scaled', () => {
    expect(formatChartValue(123_456, 'compact')).toBe('123k');
    expect(formatChartValue(12_345, 'compact')).toBe('12.3k');
    expect(formatChartValue(-1536, 'bytes')).toBe('-1.5 KiB');
  });

  it('writes a value in the step it rounds into', () => {
    expect(formatChartValue(1023.999, 'bytes')).toBe('1 KiB');
    expect(formatChartValue(1023.9 * 1024, 'bytes')).toBe('1 MiB');
    expect(formatChartValue(59.999, 's')).toBe('1 min');
    expect(formatChartValue(999.999, 'compact')).toBe('1k');
    expect(formatChartValue(999_950, 'compact')).toBe('1M');
    expect(formatChartValue(-999_950, 'compact')).toBe('-1M');
  });

  it('takes the default for non-finite decimals', () => {
    expect(formatChartValue(1.234, 'number', { decimals: Number.NaN })).toBe(
      '1.23'
    );
  });

  it('honours an axis scale and its decimals over the value’s own', () => {
    const scale = chartUnitScale('bytes', 2 * 1024 ** 3);
    expect(
      formatChartValue(512 * 1024 ** 2, 'bytes', { scale, decimals: 1 })
    ).toBe('0.5 GiB');
    expect(formatChartValue(0, 'bytes', { scale, decimals: 1 })).toBe('0 GiB');
  });

  it('hands a function the raw value', () => {
    const fn = vi.fn((v: number) => `${v} widgets`);
    expect(formatChartValue(3, fn)).toBe('3 widgets');
    expect(chartAxisScale(fn, 1e9)).toEqual({
      divisor: 1,
      suffix: '',
      scaled: false,
    });
  });
});

describe('resolveChartFormat', () => {
  afterEach(() => vi.restoreAllMocks());

  it('accepts every unit and a function', () => {
    for (const unit of CHART_UNITS)
      expect(resolveChartFormat(unit, '<X>')).toBe(unit);
    const fn = (v: number): string => String(v);
    expect(resolveChartFormat(fn, '<X>')).toBe(fn);
    expect(resolveChartFormat(undefined, '<X>')).toBe('number');
  });

  it('warns about an unknown unit and falls back to number', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(resolveChartFormat('kilobytes', '<Bars>')).toBe('number');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[<Bars>] Invalid format: "kilobytes"')
    );
  });
});

describe('seriesRange', () => {
  it('writes both ends in the format', () => {
    expect(seriesRange(1024, 4096, 'bytes')).toBe('1 KiB to 4 KiB');
    expect(seriesRange(5, 5, 'percent')).toBe('5%');
    expect(seriesRange(null, null, 'bytes')).toBe('—');
  });
});

describe('every chart writes its readings in `format`', () => {
  const cells = (el: HTMLElement): string[] =>
    [...el.querySelectorAll('tbody td')].map(td => td.textContent ?? '');

  it('<Bars>: table, row value and axis', () => {
    const { el, destroy } = Bars({
      label: 'Disk',
      format: 'bytes',
      bars: [
        { label: 'a', value: 2 * 1024 ** 3 },
        { label: 'b', value: 512 * 1024 ** 2 },
      ],
    });
    expect(cells(el)).toEqual(['2 GiB', '512 MiB']);
    expect(el.querySelector('.ui-bars-value')?.textContent).toBe('2 GiB');
    const ticks = [...el.querySelectorAll('.ui-bars-axis-tick')].map(
      t => t.textContent
    );
    // One scale across the axis: never "512 MiB" beside "1 GiB".
    expect(ticks).toEqual(['0 GiB', '0.5 GiB', '1 GiB', '1.5 GiB', '2 GiB']);
    destroy();
  });

  it('<Donut>: table and key', () => {
    const { el, destroy } = Donut({
      label: 'Latency share',
      format: 'ms',
      segments: [
        { label: 'db', value: 1500 },
        { label: 'cache', value: 500 },
      ],
    });
    expect(cells(el)[0]).toBe('1.5 s');
    expect(el.querySelector('.ui-chart-legend-value')?.textContent).toBe(
      '1.5 s'
    );
    destroy();
  });

  it('<StackedBar>: table', () => {
    const { el, destroy } = StackedBar({
      label: 'Requests',
      format: 'compact',
      segments: [
        { label: 'ok', value: 12_000 },
        { label: 'err', value: 300 },
      ],
    });
    expect(cells(el)[0]).toBe('12k');
    destroy();
  });

  it('<Gauge>: table', () => {
    const { el, destroy } = Gauge({
      label: 'CPU',
      format: 'percent',
      value: 42,
      min: 0,
      max: 100,
    });
    expect(cells(el).slice(0, 3)).toEqual(['42%', '0%', '100%']);
    destroy();
  });

  it('<Line> and <LineArea>: table and range footer', () => {
    const line = Line({
      label: 'p95',
      format: 'ms',
      labels: ['Mon', 'Tue'],
      series: [{ name: 'eu', values: [900, 1200] }],
    });
    expect(cells(line.el)).toEqual(['900 ms', '1.2 s']);
    expect(line.el.querySelector('tfoot td')?.textContent).toBe(
      '900 ms to 1.2 s'
    );
    line.destroy();

    const area = LineArea({
      label: 'Rate',
      format: 'reqps',
      labels: ['a'],
      values: [2500],
    });
    expect(cells(area.el)).toEqual(['2.5k req/s']);
    area.destroy();
  });
});
