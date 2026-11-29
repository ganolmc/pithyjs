// @vitest-environment happy-dom
// happy-dom is the DOM @pithyjs/ssr renders with.
import { describe, it, expect } from 'vitest';
import { Slider } from '../src/atoms/forms/slider/Slider';

describe('<Slider> under happy-dom', () => {
  it('without a value, renders the middle of the range', () => {
    const { el } = Slider({
      label: 'Opacity',
      min: 0,
      max: 1,
      step: 0.01,
      showValue: true,
      formatValue: v => `${v * 100}%`,
    });
    const input = (el as HTMLElement).querySelector('input')!;
    expect(input.getAttribute('value')).toBe('0.5');
    expect(
      (el as HTMLElement).querySelector('.ui-slider-value')!.textContent
    ).toBe('50%');
    expect(input.getAttribute('aria-valuetext')).toBe('50%');
  });

  // Chromium's sanitized values for the same inputs.
  it.each([
    ['an off-step midpoint', { min: 0, max: 10, step: 4 }, '4'],
    ['a fractional tie', { min: 0.1, max: 0.4, step: 0.1 }, '0.3'],
    ['an off-step value', { max: 10, step: 4, value: 5 }, '4'],
    ['a value past an off-step max', { max: 10, step: 4, value: 99 }, '8'],
    ['a value below min', { min: 3, max: 9, step: 2, value: -4 }, '3'],
    ['max below min', { min: 5, max: 2 }, '5'],
    // Computed bounds: a step just past max is not allowed, nor a near-tie up.
    ['a step just past max', { max: 1 - Number.EPSILON, step: 1 }, '0'],
    [
      'a value past a computed max',
      { max: 0.3 - Number.EPSILON, step: 0.1, value: 1 },
      '0.2',
    ],
    ['a near-tie', { min: -1, max: 0, step: 0.2, value: -1 + 0.7 }, '-0.4'],
    ['a float-noise step', { max: 7, step: 0.3 - 0.25 }, '3.5'],
    // The float midpoint is 0.44999999999999996.
    ['a midpoint tie', { min: 0.2, max: 0.7, step: 0.1 }, '0.5'],
  ])('snaps %s to the step', (_, props, expected) => {
    const { el } = Slider({ label: 'Level', showValue: true, ...props });
    const input = (el as HTMLElement).querySelector('input')!;
    expect(input.getAttribute('value')).toBe(expected);
    expect(
      (el as HTMLElement).querySelector('.ui-slider-value')!.textContent
    ).toBe(expected);
  });
});
