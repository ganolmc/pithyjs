// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { Slider, type SliderProps } from '../src/atoms/forms/slider/Slider';
import { FormField } from '../src/atoms/forms/form-field/FormField';
import { Form } from '../src/organisms/forms/Form';
import { expectNoA11yViolations } from './helpers/a11y';
import { trackListenerLeaks } from './helpers/listener-leaks';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sass from 'sass';

function renderSlider(props: Partial<SliderProps> & { label: string }) {
  const result = Slider(props as SliderProps);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

const wrapperOf = (c: HTMLElement) =>
  c.querySelector<HTMLElement>('.ui-slider')!;
const inputOf = (c: HTMLElement) =>
  c.querySelector<HTMLInputElement>('input.ui-slider-input')!;
const readoutOf = (c: HTMLElement) =>
  c.querySelector<HTMLElement>('.ui-slider-value');

/** What a user drag does: move the DOM value, then fire the native events. */
function drag(input: HTMLInputElement, to: number, commit = false) {
  input.value = String(to);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  if (commit) input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('<Slider> Form Atom', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  describe('rendering', () => {
    // @codex:example pithy.ui-kit.slider
    it('renders a native range input named by aria-label', () => {
      const { container } = renderSlider({ label: 'Volume', value: 30 });
      const input = inputOf(container);
      expect(input.type).toBe('range');
      expect(input.getAttribute('aria-label')).toBe('Volume');
      expect(input.min).toBe('0');
      expect(input.max).toBe('100');
      expect(input.step).toBe('1');
      expect(input.valueAsNumber).toBe(30);
      expect(container.querySelector('label')).toBeNull();
    });

    it('applies min, max, step and name', () => {
      const { container } = renderSlider({
        label: 'Hue',
        min: 0,
        max: 360,
        step: 5,
        value: 250,
        name: 'hue',
      });
      const input = inputOf(container);
      expect(input.min).toBe('0');
      expect(input.max).toBe('360');
      expect(input.step).toBe('5');
      expect(input.name).toBe('hue');
      expect(input.valueAsNumber).toBe(250);
    });

    it('without a value, starts at the middle of a custom range', () => {
      const cases: Array<[number, number, number, number]> = [
        [0, 1, 0.01, 0.5],
        [0, 360, 1, 180],
        [20, 220, 1, 120],
      ];
      for (const [min, max, step, mid] of cases) {
        const { container } = renderSlider({ label: 'X', min, max, step });
        expect(inputOf(container).valueAsNumber, `${min}..${max}`).toBe(mid);
      }
    });

    it('auto-generates distinct ids and honours an explicit id', () => {
      const a = renderSlider({ label: 'A' });
      const b = renderSlider({ label: 'B' });
      expect(inputOf(a.container).id).toMatch(/^ui-slider-\d+$/);
      expect(inputOf(a.container).id).not.toBe(inputOf(b.container).id);
      const c = renderSlider({ label: 'C', id: 'my-slider' });
      expect(inputOf(c.container).id).toBe('my-slider');
    });

    it('sets data-size and data-color, defaulting to md / primary', () => {
      const { container } = renderSlider({ label: 'X' });
      const w = wrapperOf(container);
      expect(w.getAttribute('data-size')).toBe('md');
      expect(w.getAttribute('data-color')).toBe('primary');
      // A u-control-* class would override padding and gap with !important.
      expect([...w.classList].some(c => c.startsWith('u-control'))).toBe(false);

      const lg = renderSlider({ label: 'Y', size: 'lg', color: 'danger' });
      expect(wrapperOf(lg.container).getAttribute('data-size')).toBe('lg');
      expect(wrapperOf(lg.container).getAttribute('data-color')).toBe('danger');
    });

    it('falls back and warns on an invalid size or color', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderSlider({
        label: 'X',
        size: 'xl' as never,
        color: 'neon' as never,
      });
      const w = wrapperOf(container);
      expect(w.getAttribute('data-size')).toBe('md');
      expect(w.getAttribute('data-color')).toBe('primary');
      const msgs = warn.mock.calls.map(c => String(c[0]));
      expect(msgs.some(m => m.includes('Invalid size: "xl"'))).toBe(true);
      expect(msgs.some(m => m.includes('Invalid color: "neon"'))).toBe(true);
    });

    it('warns on an empty label', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSlider({ label: '' });
      expect(warn.mock.calls.some(c => String(c[0]).includes('label'))).toBe(
        true
      );
    });

    it('warns when min >= max or step <= 0', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSlider({ label: 'X', min: 10, max: 10 });
      renderSlider({ label: 'Y', step: 0 });
      const msgs = warn.mock.calls.map(c => String(c[0]));
      expect(msgs.some(m => m.includes('min (10) must be less than max'))).toBe(
        true
      );
      expect(msgs.some(m => m.includes('step must be positive'))).toBe(true);
    });

    it('a non-finite min, max or step falls back to its default', () => {
      const { container } = renderSlider({
        label: 'X',
        min: NaN,
        max: Infinity,
        step: NaN,
        value: 50,
      });
      const input = inputOf(container);
      expect([input.min, input.max, input.step]).toEqual(['0', '100', '1']);
      expect(input.valueAsNumber).toBe(50);
      expect(
        wrapperOf(container).style.getPropertyValue('--_slider-fill')
      ).toBe('50%');
    });

    it('showLabel renders a visible <label for> instead of aria-label', () => {
      const { container } = renderSlider({
        label: 'Lightness',
        showLabel: true,
      });
      const input = inputOf(container);
      const label = container.querySelector('label.ui-slider-label')!;
      expect(label.textContent).toBe('Lightness');
      expect(label.getAttribute('for')).toBe(input.id);
      expect(input.hasAttribute('aria-label')).toBe(false);
    });
  });

  describe('fill and readout', () => {
    it('sets --_slider-fill as the percentage of the range', () => {
      const { container } = renderSlider({
        label: 'X',
        min: 20,
        max: 220,
        value: 70,
      });
      expect(
        wrapperOf(container).style.getPropertyValue('--_slider-fill')
      ).toBe('25%');
    });

    it('a zero-width range does not divide by zero', () => {
      const { container } = renderSlider({
        label: 'X',
        min: 5,
        max: 5,
        value: 5,
      });
      expect(
        wrapperOf(container).style.getPropertyValue('--_slider-fill')
      ).toBe('0%');
    });

    it('renders no readout unless showValue is set', () => {
      const { container } = renderSlider({ label: 'X', value: 4 });
      expect(readoutOf(container)).toBeNull();
    });

    it('showValue renders an aria-hidden readout of the value', () => {
      const { container } = renderSlider({
        label: 'X',
        value: 48,
        showValue: true,
      });
      const out = readoutOf(container)!;
      expect(out.textContent).toBe('48');
      expect(out.getAttribute('aria-hidden')).toBe('true');
    });

    it('formatValue drives the readout and aria-valuetext', () => {
      const { container } = renderSlider({
        label: 'Chroma',
        min: 20,
        max: 220,
        step: 5,
        value: 160,
        showValue: true,
        formatValue: v => (v / 1000).toFixed(3),
      });
      expect(readoutOf(container)!.textContent).toBe('0.160');
      expect(inputOf(container).getAttribute('aria-valuetext')).toBe('0.160');
    });

    it('tracks signals formatValue reads, even with a static value', () => {
      const unit = signal('%');
      const { container } = renderSlider({
        label: 'X',
        value: 40,
        showValue: true,
        formatValue: v => `${v}${unit()}`,
      });
      drag(inputOf(container), 70);
      unit.set(' pct');
      expect(readoutOf(container)!.textContent).toBe('70 pct');
      expect(inputOf(container).getAttribute('aria-valuetext')).toBe('70 pct');
      expect(inputOf(container).valueAsNumber).toBe(70);
    });

    it('omits aria-valuetext without formatValue', () => {
      const { container } = renderSlider({ label: 'X', value: 3 });
      expect(inputOf(container).hasAttribute('aria-valuetext')).toBe(false);
    });

    it('a drag updates the fill, readout and aria-valuetext', () => {
      const { container } = renderSlider({
        label: 'X',
        value: 10,
        showValue: true,
        formatValue: v => `${v}%`,
      });
      drag(inputOf(container), 60);
      expect(readoutOf(container)!.textContent).toBe('60%');
      expect(inputOf(container).getAttribute('aria-valuetext')).toBe('60%');
      expect(
        wrapperOf(container).style.getPropertyValue('--_slider-fill')
      ).toBe('60%');
    });
  });

  describe('events', () => {
    it('onInput fires a number on every move, onChange on commit', () => {
      const onInput = vi.fn();
      const onChange = vi.fn();
      const { container } = renderSlider({ label: 'X', onInput, onChange });
      const input = inputOf(container);
      drag(input, 12);
      drag(input, 13, true);
      expect(onInput.mock.calls.map(c => c[0])).toEqual([12, 13]);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls[0][0]).toBe(13);
      expect(typeof onChange.mock.calls[0][0]).toBe('number');
      expect(onChange.mock.calls[0][1]).toBeInstanceOf(Event);
    });
  });

  describe('reactive value', () => {
    it('reads a numeric string as its number', () => {
      // Form state can hold '20' from a URL or query string.
      const { container } = renderSlider({
        label: 'Volume',
        value: (() => '20') as unknown as () => number,
        showValue: true,
      });
      expect(inputOf(container).valueAsNumber).toBe(20);
      expect(readoutOf(container)!.textContent).toBe('20');
    });

    it('follows the accessor', () => {
      const v = signal(10);
      const { container } = renderSlider({
        label: 'X',
        value: v,
        showValue: true,
      });
      v.set(42);
      expect(inputOf(container).valueAsNumber).toBe(42);
      expect(readoutOf(container)!.textContent).toBe('42');
      expect(
        wrapperOf(container).style.getPropertyValue('--_slider-fill')
      ).toBe('42%');
    });

    it('a drag survives a re-run that leaves the accessor value unchanged', () => {
      const theme = signal({ hue: 10, chroma: 1 });
      const { container } = renderSlider({
        label: 'X',
        value: () => theme().hue,
      });
      drag(inputOf(container), 70);
      theme.set({ hue: 10, chroma: 2 });
      expect(inputOf(container).valueAsNumber).toBe(70);
      theme.set({ hue: 20, chroma: 2 });
      expect(inputOf(container).valueAsNumber).toBe(20);
    });

    it('after a drag, formatValue tracks the signals it reads for the new value', () => {
      const low = signal('low');
      const high = signal('high');
      const { container } = renderSlider({
        label: 'X',
        value: 10,
        showValue: true,
        formatValue: v => `${v} ${v < 50 ? low() : high()}`,
      });
      drag(inputOf(container), 60);
      expect(readoutOf(container)!.textContent).toBe('60 high');
      high.set('HIGH');
      expect(readoutOf(container)!.textContent).toBe('60 HIGH');
      expect(inputOf(container).getAttribute('aria-valuetext')).toBe('60 HIGH');
    });

    it('a drag survives a change to another reactive prop', () => {
      const v = signal(10);
      const dis = signal(false);
      const { container } = renderSlider({
        label: 'X',
        value: v,
        disabled: dis,
      });
      drag(inputOf(container), 70);
      dis.set(true);
      dis.set(false);
      expect(inputOf(container).valueAsNumber).toBe(70);
    });

    it('a NaN accessor does not overwrite a drag on an unrelated re-run', () => {
      const v = signal(NaN);
      const unit = signal('%');
      const { container } = renderSlider({
        label: 'X',
        value: v,
        formatValue: n => `${n}${unit()}`,
      });
      drag(inputOf(container), 80);
      unit.set(' pct');
      expect(inputOf(container).valueAsNumber).toBe(80);
    });

    it('re-applies the accessor value after a drag when it changes back', () => {
      const v = signal(10);
      const { container } = renderSlider({ label: 'X', value: v });
      v.set(30);
      drag(inputOf(container), 80);
      v.set(10);
      expect(inputOf(container).valueAsNumber).toBe(10);
    });
  });

  describe('state', () => {
    it('disabled sets the native attribute and data-disabled, reactively', () => {
      const dis = signal(true);
      const { container } = renderSlider({ label: 'X', disabled: dis });
      expect(inputOf(container).disabled).toBe(true);
      expect(wrapperOf(container).hasAttribute('data-disabled')).toBe(true);
      dis.set(false);
      expect(inputOf(container).disabled).toBe(false);
      expect(wrapperOf(container).hasAttribute('data-disabled')).toBe(false);
    });

    it('helperText is wired through aria-describedby', () => {
      const { container } = renderSlider({
        label: 'X',
        helperText: 'Drag to adjust',
      });
      const helper = container.querySelector('.ui-form-helper')!;
      expect(helper.textContent).toBe('Drag to adjust');
      expect(inputOf(container).getAttribute('aria-describedby')).toBe(
        helper.id
      );
      expect(container.firstElementChild!.classList).toContain(
        'ui-slider-field'
      );
    });

    it('error shows the message, sets aria-invalid and data-error', () => {
      const err = signal(false);
      const { container } = renderSlider({
        label: 'X',
        error: err,
        errorMessage: 'Too low',
      });
      const input = inputOf(container);
      expect(input.hasAttribute('aria-invalid')).toBe(false);
      err.set(true);
      const msg = container.querySelector('.ui-form-error')!;
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(wrapperOf(container).hasAttribute('data-error')).toBe(true);
      expect(msg.textContent).toBe('Too low');
      expect(input.getAttribute('aria-describedby')).toBe(msg.id);
    });
  });

  describe('composition', () => {
    it('inside FormField, the field label names the input', () => {
      const slider = Slider({ label: 'Opacity', value: 50 });
      const projected = document.createDocumentFragment();
      projected.appendChild(slider.el);
      (globalThis as any).__pithyProjectedChildren = projected;
      const field = FormField({ label: 'Opacity' });
      document.body.appendChild(field.el);
      const input = document.querySelector<HTMLInputElement>(
        'input.ui-slider-input'
      )!;
      const label = document.querySelector<HTMLLabelElement>(
        `label[for="${input.id}"]`
      );
      expect(label?.textContent).toContain('Opacity');
      expect(input.hasAttribute('aria-label')).toBe(false);
      field.destroy();
      slider.destroy();
    });

    it('inside Form, a submitted value stays a number', async () => {
      const onSubmit = vi.fn();
      const form = Form({
        onSubmit,
        initialValues: { volume: 20 },
        validationRules: {
          volume: [
            {
              type: 'custom',
              message: 'Not a number',
              validator: v => (typeof v === 'number' ? null : 'Not a number'),
            },
          ],
        },
      });
      const slider = Slider({
        label: 'Volume',
        name: 'volume',
        value: () => form.state.values().volume as number,
        onInput: v => form.state.setValue('volume', v),
      });
      form.el.appendChild(slider.el);
      document.body.appendChild(form.el);
      drag(inputOf(form.el), 80);
      form.el.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true })
      );
      await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit).toHaveBeenCalledWith({ volume: 80 });
      slider.destroy();
      form.destroy();
    });

    it('form reset restores the initial value and its display', async () => {
      const form = document.createElement('form');
      const { container } = renderSlider({
        label: 'Volume',
        name: 'volume',
        value: 20,
        showValue: true,
        formatValue: v => `${v}%`,
      });
      form.appendChild(container);
      document.body.appendChild(form);
      const input = inputOf(container);
      drag(input, 80);
      expect(readoutOf(container)!.textContent).toBe('80%');
      form.reset();
      await new Promise(r => setTimeout(r));
      expect(input.valueAsNumber).toBe(20);
      expect(readoutOf(container)!.textContent).toBe('20%');
      expect(input.getAttribute('aria-valuetext')).toBe('20%');
      expect(
        wrapperOf(container).style.getPropertyValue('--_slider-fill')
      ).toBe('20%');
    });

    it.each([
      ['inside a shadow root', true],
      ['in a detached form', false],
    ])('form reset re-syncs the display %s', async (_, inShadow) => {
      const form = document.createElement('form');
      if (inShadow) {
        const host = document.createElement('div');
        document.body.appendChild(host);
        host.attachShadow({ mode: 'open' }).appendChild(form);
      }
      const slider = Slider({
        label: 'Volume',
        value: 20,
        showValue: true,
        formatValue: v => `${v}%`,
      });
      form.appendChild(slider.el);
      drag(inputOf(form), 80);
      form.reset();
      await new Promise(r => setTimeout(r));
      expect(inputOf(form).valueAsNumber).toBe(20);
      expect(readoutOf(form)!.textContent).toBe('20%');
      slider.destroy();
    });

    it('re-syncs on reset of a form it moved into after a drag', async () => {
      const [a, b] = [0, 1].map(() =>
        document.body.appendChild(document.createElement('form'))
      );
      const slider = Slider({
        label: 'Volume',
        value: 20,
        showValue: true,
        formatValue: v => `${v}%`,
      });
      a.appendChild(slider.el);
      drag(inputOf(a), 80);
      b.appendChild(slider.el);
      b.reset();
      await new Promise(r => setTimeout(r));
      expect(inputOf(b).valueAsNumber).toBe(20);
      expect(readoutOf(b)!.textContent).toBe('20%');
      slider.destroy();
    });

    // Where the slider is first made dirty, then the form it lands in.
    const shadowForm = () => {
      const host = document.body.appendChild(document.createElement('div'));
      return host
        .attachShadow({ mode: 'open' })
        .appendChild(document.createElement('form'));
    };
    const docForm = () =>
      document.body.appendChild(document.createElement('form'));
    const detachedForm = () => document.createElement('form');
    it.each([
      ['document → shadow root', docForm, shadowForm],
      ['document → detached form', docForm, detachedForm],
      ['shadow root → another shadow root', shadowForm, shadowForm],
      ['detached form → shadow root', detachedForm, shadowForm],
      ['unattached → shadow root', null, shadowForm],
      ['unattached → detached form', null, detachedForm],
    ])(
      're-syncs on reset after moving %s',
      async (_, from: (() => HTMLFormElement) | null, to) => {
        const value = signal(20);
        const slider = Slider({
          label: 'Volume',
          value,
          showValue: true,
          formatValue: v => `${v}%`,
        });
        if (from) from().appendChild(slider.el);
        value.set(80);
        const form = to();
        form.appendChild(slider.el);
        form.reset();
        await new Promise(r => setTimeout(r));
        expect(inputOf(form).valueAsNumber).toBe(20);
        expect(readoutOf(form)!.textContent).toBe('20%');
        expect(inputOf(form).getAttribute('aria-valuetext')).toBe('20%');
        slider.destroy();
      }
    );

    it('re-syncs on every reset, not just the first', async () => {
      const form = shadowForm();
      const slider = Slider({ label: 'Volume', value: 20, showValue: true });
      form.appendChild(slider.el);
      for (const to of [80, 60]) {
        drag(inputOf(form), to);
        form.reset();
        await new Promise(r => setTimeout(r));
        expect(readoutOf(form)!.textContent).toBe('20');
      }
      slider.destroy();
    });

    it('a reset tells a controlled owner the new value', async () => {
      const hue = signal(20);
      const onInput = vi.fn((v: number) => hue.set(v));
      const onChange = vi.fn();
      const form = docForm();
      const slider = Slider({ label: 'Hue', value: hue, onInput, onChange });
      form.appendChild(slider.el);
      drag(inputOf(form), 80, true);
      expect(hue()).toBe(80);
      onInput.mockClear();
      onChange.mockClear();
      form.reset();
      await new Promise(r => setTimeout(r));
      expect(hue()).toBe(20);
      const reset = expect.objectContaining({ type: 'reset' });
      expect(onInput).toHaveBeenCalledWith(20, reset);
      expect(onChange).toHaveBeenCalledWith(20, reset);
      // The owner's 80 → 20 round-trip leaves the DOM alone; a later 80 applies.
      hue.set(80);
      expect(inputOf(form).valueAsNumber).toBe(80);
      slider.destroy();
    });

    it('an unrelated re-run does not undo a reset', async () => {
      const hue = signal(20);
      const other = signal(0);
      const form = docForm();
      const slider = Slider({
        label: 'Hue',
        value: () => (other(), hue()),
        showValue: true,
      });
      form.appendChild(slider.el);
      hue.set(80);
      form.reset();
      await new Promise(r => setTimeout(r));
      other.set(1);
      expect(inputOf(form).valueAsNumber).toBe(20);
      expect(readoutOf(form)!.textContent).toBe('20');
      slider.destroy();
    });

    it('a reset that changes nothing calls no callback', async () => {
      const onInput = vi.fn();
      const form = docForm();
      const slider = Slider({ label: 'Hue', value: 20, onInput });
      form.appendChild(slider.el);
      form.reset();
      await new Promise(r => setTimeout(r));
      expect(onInput).not.toHaveBeenCalled();
      slider.destroy();
    });

    it('keeps the display when the reset is cancelled', async () => {
      const form = docForm();
      form.addEventListener('reset', e => e.preventDefault());
      const slider = Slider({ label: 'Volume', value: 20, showValue: true });
      form.appendChild(slider.el);
      drag(inputOf(form), 80);
      form.reset();
      await new Promise(r => setTimeout(r));
      expect(inputOf(form).valueAsNumber).toBe(80);
      expect(readoutOf(form)!.textContent).toBe('80');
      slider.destroy();
    });

    it('hides its reset probe from users and form data', () => {
      const form = docForm();
      const slider = Slider({ label: 'Volume', name: 'volume', value: 20 });
      form.appendChild(slider.el);
      const probe = form.querySelector('output')!;
      expect(probe.hidden).toBe(true);
      expect(probe.name).toBe('');
      expect([...new FormData(form).keys()]).toEqual(['volume']);
      // It is a listed element: one more entry in form.elements.
      expect([...form.elements].map(el => el.tagName)).toEqual([
        'INPUT',
        'OUTPUT',
      ]);
      slider.destroy();
    });

    it('re-syncs on reset when the value changed before attachment', async () => {
      const value = signal(20);
      const slider = Slider({
        label: 'Volume',
        value,
        showValue: true,
        formatValue: v => `${v}%`,
      });
      value.set(80);
      const form = document.body.appendChild(document.createElement('form'));
      form.appendChild(slider.el);
      form.reset();
      await new Promise(r => setTimeout(r));
      expect(inputOf(form).valueAsNumber).toBe(20);
      expect(readoutOf(form)!.textContent).toBe('20%');
      slider.destroy();
    });
  });

  describe('destroy()', () => {
    it.each([
      ['in the document', true],
      ['detached', false],
    ])('leaves no event listener behind %s', async (_, attach) => {
      const leaks = await trackListenerLeaks(() => {
        const v = signal(5);
        const { el, destroy } = Slider({
          label: 'Leak',
          value: v,
          showValue: true,
          helperText: 'h',
          errorMessage: 'e',
          error: () => false,
          onInput: () => {},
          onChange: () => {},
        });
        if (attach) document.body.appendChild(el);
        v.set(6);
        destroy();
      });
      expect(leaks).toEqual([]);
    });

    it('stops every effect and listener', () => {
      const v = signal(5);
      const onInput = vi.fn();
      const { container, destroy } = renderSlider({
        label: 'X',
        value: v,
        onInput,
      });
      const input = inputOf(container);
      destroy();
      v.set(90);
      expect(input.valueAsNumber).toBe(5);
      drag(input, 40);
      expect(onInput).not.toHaveBeenCalled();
    });
  });

  describe('a11y', () => {
    it('has no axe violations (default, showLabel+showValue, error)', async () => {
      const a = Slider({ label: 'Volume', value: 30 });
      const b = Slider({
        label: 'Hue',
        value: 250,
        max: 360,
        showLabel: true,
        showValue: true,
        formatValue: v => `${v}°`,
      });
      const c = Slider({
        label: 'Level',
        error: true,
        errorMessage: 'Out of range',
        helperText: 'Pick a level',
      });
      const host = document.createElement('div');
      host.append(a.el, b.el, c.el);
      document.body.appendChild(host);
      await expectNoA11yViolations(host);
    });
  });
});

describe('slider.scss', () => {
  const importer: sass.FileImporter<'sync'> = {
    findFileUrl(url) {
      if (!url.startsWith('@pithyjs/design-system/')) return null;
      const sub = url.slice('@pithyjs/design-system'.length);
      return new URL(
        pathToFileURL(
          path.resolve(__dirname, '../../design-system/src' + sub)
        ).href
      );
    },
  };
  const css = sass.compile(
    path.resolve(__dirname, '../src/atoms/forms/slider/slider.scss'),
    { style: 'compressed', importers: [importer] }
  ).css;

  /** [media, selector, declarations] for every rule, one @media level deep. */
  const parse = (src: string, media = '') =>
    [...src.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({
      media,
      sel: sel.trim(),
      // Compressed output keeps the space after a custom property's colon.
      decls: body.split(';').map(d => d.trim().replace(/^([^:]+):\s*/, '$1:')),
    }));
  const rules = [
    ...css.matchAll(
      /@media([^{]+)\{((?:[^{}]*\{[^{}]*\})*)\}|[^{}@]+\{[^{}]*\}/g
    ),
  ].flatMap(([whole, media, inner]) =>
    media ? parse(inner, media.replace(/\s+/g, '')) : parse(whole)
  );
  const decls = (sel: string, media = '') =>
    rules
      .filter(r => r.sel === sel && r.media.includes(media))
      .flatMap(r => r.decls);

  it('fills the WebKit track up to --_slider-fill, flipped in RTL', () => {
    const ltr = decls('.ui-slider-input::-webkit-slider-runnable-track');
    expect(ltr.join(';')).toMatch(
      /background:linear-gradient\(to right, var\(--_slider-color\) var\(--_slider-fill\)/
    );
    const rtl = decls(
      '.ui-slider-input:dir(rtl)::-webkit-slider-runnable-track'
    );
    expect(rtl.join(';')).toMatch(/linear-gradient\(to left,/);
  });

  it('keeps the focus ring on the thumb under hover and press, in both engines', () => {
    expect(decls('.ui-slider-input:focus-visible').join(';')).toMatch(
      /--_slider-ring:0 0 0 var\(--focus-ring-offset\)/
    );
    for (const thumb of ['::-webkit-slider-thumb', '::-moz-range-thumb']) {
      // The base thumb rule is the only one setting box-shadow, so no
      // hover/active rule can outrank it and drop the ring.
      const shadowRules = rules.filter(
        r =>
          !r.media.includes('forced-colors') &&
          r.sel.split(',').some(s => s.endsWith(thumb)) &&
          r.decls.some(d => d.startsWith('box-shadow'))
      );
      expect(
        shadowRules.map(r => r.sel),
        thumb
      ).toEqual([`.ui-slider-input${thumb}`]);
      expect(shadowRules[0].decls.join(';'), thumb).toMatch(
        /box-shadow:var\(--_slider-ring\),var\(--_slider-halo\)/
      );
    }
    for (const state of [':hover', ':active']) {
      const r = rules.filter(r => r.sel.includes(state));
      expect(r.length, state).toBeGreaterThan(0);
      expect(r.flatMap(x => x.decls).join(';'), state).not.toMatch(
        /--_slider-ring|box-shadow/
      );
    }
  });

  it('follows the slider color in the focus ring', () => {
    expect(decls('.ui-slider')).toContain('--ring-color:var(--_slider-color)');
  });

  it('declares each semantic color, and error/success after every color', () => {
    expect(decls('.ui-slider[data-color=danger]')).toContain(
      '--_slider-color:var(--color-danger)'
    );
    const order = rules.map(r => r.sel);
    const lastColor = order.reduce(
      (last, s, i) => (s.startsWith('.ui-slider[data-color=') ? i : last),
      -1
    );
    expect(lastColor).toBeGreaterThan(-1);
    for (const state of [
      '.ui-slider[data-error]',
      '.ui-slider[data-success]',
    ]) {
      expect(order.indexOf(state), state).toBeGreaterThan(lastColor);
    }
  });

  it('dims the label and readout when disabled directly or by a fieldset', () => {
    const sels = rules
      .filter(r => r.decls.includes('opacity:var(--state-disabled-opacity)'))
      .map(r => r.sel)
      .join(',');
    expect(sels).toContain('.ui-slider[data-disabled] .ui-slider-value');
    expect(sels).toContain(
      '.ui-slider:has(.ui-slider-input:disabled) .ui-slider-value'
    );
  });

  it('only transitions under prefers-reduced-motion: no-preference', () => {
    for (const r of rules.filter(r =>
      r.decls.some(d => d.startsWith('transition'))
    )) {
      expect(r.media, r.sel).toContain('prefers-reduced-motion:no-preference');
    }
    expect(rules.some(r => r.decls.some(d => d.startsWith('transition')))).toBe(
      true
    );
  });

  it('reverts to native rendering in forced-colors mode', () => {
    expect(decls('.ui-slider-input', 'forced-colors')).toContain(
      'appearance:auto'
    );
  });

  it('outlines the focused input in forced-colors mode', () => {
    expect(
      decls('.ui-slider-input:focus-visible', 'forced-colors').join(';')
    ).toMatch(/outline:var\(--focus-ring-width\) solid Highlight/);
  });
});
