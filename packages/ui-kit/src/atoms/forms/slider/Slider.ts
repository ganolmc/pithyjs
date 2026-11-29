/** @codex
{
  "id": "pithy.ui-kit.slider",
  "title": "<Slider> Form Atom",
  "category": "feature"
}
*/

import {
  CONTROL_SIZES,
  SEMANTIC_COLORS,
  type FormControlBaseProps,
  type SemanticColor,
} from '../../../shared/types';
import { effect, signal, untrack } from '@pithyjs/signals';
import { nextUid } from '../../../shared/common';
import {
  bindReactive,
  hasReactive,
  readReactive,
  type Reactive,
} from '../../../shared/clickable';
import {
  createHelperElement,
  createErrorElement,
  createStateIcon,
  wrapFormControl,
} from '../../../shared/form-elements';
import {
  createFormStateTracker,
  applyFormState,
  cleanupFormState,
} from '../../../shared/form-state';

/** @codexApi {"parent":"pithy.ui-kit.slider","name":"SliderProps","stability":"stable","signature":"interface SliderProps extends Omit<FormControlBaseProps, 'readonly' | 'required' | 'loading'>"} */
/**
 * Props for {@link Slider}. `readonly`, `required` and `loading` are left out
 * of the base props: a native range input supports none of them, and
 * `aria-required` is not allowed on the slider role.
 */
export interface SliderProps
  extends Omit<FormControlBaseProps, 'readonly' | 'required' | 'loading'> {
  /** Current value — static number or signal accessor for a controlled slider */
  value?: Reactive<number>;
  /** Lowest value (default: 0) */
  min?: number;
  /** Highest value (default: 100) */
  max?: number;
  /** Step between values (default: 1) */
  step?: number;
  /** Input name attribute for form submission */
  name?: string;
  /** Semantic color of the filled track and thumb (default: "primary") */
  color?: SemanticColor;
  /** Render the label as a visible `<label for>` instead of `aria-label` (default: false) */
  showLabel?: boolean;
  /** Render a value readout after the track (default: false) */
  showValue?: boolean;
  /** Formats the readout and `aria-valuetext` (default: the plain number, no valuetext). Signals it reads are tracked. */
  formatValue?: (value: number) => string;
  /** Fires on every move with the current value, and after a form reset that changes it (with a 'reset' Event) */
  onInput?: (value: number, e: Event) => void;
  /** Fires when the user commits a value (pointer release, key press), and after a form reset that changes it */
  onChange?: (value: number, e: Event) => void;
}

/** Chromium serializes a range value to 15 significant digits. */
const serialize = (n: number): number => Number(n.toPrecision(15));

/** A finite number as the exact decimal its string spells: digits × 10^exp. */
function toDecimal(n: number): [bigint, number] {
  const [mantissa, exp = '0'] = String(n).split('e');
  const [int, frac = ''] = mantissa.split('.');
  return [BigInt(int + frac), Number(exp) - frac.length];
}

/**
 * Range slider atom built on a native `<input type="range">`, so keyboard
 * (arrows, Page Up/Down, Home/End) and the slider role come from the browser.
 *
 * Renders `<div class="ui-slider">` holding an optional visible label, the
 * range input and an optional value readout. The filled part of the track is
 * driven by the `--_slider-fill` percentage. Error/success, helper and error
 * text are wired the same way as the other form atoms.
 *
 * @example
 * ```html
 * <Slider label="'Volume'" />
 * <Slider label="'Hue'" min="0" max="360" value="hue" onInput="setHue" showValue="true" />
 * ```
 *
 * @returns `{ el, destroy }` — `destroy()` stops every effect and listener.
 */
/** @codexApi {"parent":"pithy.ui-kit.slider","name":"Slider","stability":"stable","signature":"(props: SliderProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Slider({
  id: externalId,
  label,
  value,
  min: rawMin = 0,
  max: rawMax = 100,
  step: rawStep = 1,
  name,
  size: rawSize = 'md',
  color: rawColor = 'primary',
  disabled = false,
  error = false,
  errorMessage,
  helperText,
  success = false,
  showLabel = false,
  showValue = false,
  formatValue,
  onInput,
  onChange,
}: SliderProps): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  // A non-finite bound falls back to its default, so the fill matches the thumb.
  const min = Number.isFinite(rawMin) ? rawMin : 0;
  const max = Number.isFinite(rawMax) ? rawMax : 100;
  const step = Number.isFinite(rawStep) ? rawStep : 1;
  const validSize = (CONTROL_SIZES as readonly string[]).includes(rawSize);
  const validColor = (SEMANTIC_COLORS as readonly string[]).includes(rawColor);

  if (import.meta.env?.DEV) {
    if (!validSize) {
      console.warn(
        `[<Slider>] Invalid size: "${rawSize}". Expected one of: ${CONTROL_SIZES.join(', ')}. Falling back to "md".`
      );
    }
    if (!validColor) {
      console.warn(
        `[<Slider>] Invalid color: "${rawColor}". Expected one of: ${SEMANTIC_COLORS.join(', ')}. Falling back to "primary".`
      );
    }
    if (min >= max) {
      console.warn(
        `[<Slider>] min (${min}) must be less than max (${max}). The slider has no range.`
      );
    }
    if (step <= 0) {
      console.warn(
        `[<Slider>] step must be positive, got ${step}. The browser falls back to a step of 1.`
      );
    }
    if (!label) {
      console.warn(
        `[<Slider>] Empty label — all sliders require an accessible name. Pass a non-empty label string.`
      );
    }
  }

  const size = validSize ? rawSize : 'md';
  const color = validColor ? rawColor : 'primary';

  const wrapper = document.createElement('div');
  wrapper.classList.add('ui-slider');
  wrapper.setAttribute('data-size', size);
  wrapper.setAttribute('data-color', color);

  const sliderId = externalId ?? nextUid('ui-slider');
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  // The range's value sanitization, done here because happy-dom (SSR) skips
  // it: NaN takes the default, then clamp and snap to the step, ties upward.
  // Exact decimals: float error would round a near-tie the wrong way or
  // admit a step just past max.
  const sanitize = (v: number): number => {
    if (max < min) return serialize(min);
    const finite = Number.isFinite(v);
    const ds = [min, max, step > 0 ? step : 1, finite ? v : min].map(toDecimal);
    // One digit more, so the midpoint halves exactly.
    const e = Math.min(...ds.map(([, x]) => x)) - 1;
    const [lo, hi, s, raw] = ds.map(([d, x]) => d * 10n ** BigInt(x - e));
    const mid = lo + (hi - lo) / 2n;
    const x = finite ? (raw < lo ? lo : raw > hi ? hi : raw) : mid;
    let k = (x - lo) / s;
    if (2n * ((x - lo) % s) >= s) k++;
    if (lo + k * s > hi) k--;
    return serialize(Number(`${lo + k * s}e${e}`));
  };
  if (value == null) input.defaultValue = String(sanitize(NaN));
  // Not valueAsNumber: happy-dom's clamps to max even when max < min.
  const read = () => sanitize(parseFloat(input.value));
  input.classList.add('ui-slider-input');
  input.id = sliderId;
  if (name != null) input.name = name;

  if (showLabel) {
    const labelEl = document.createElement('label');
    labelEl.classList.add('ui-slider-label');
    labelEl.htmlFor = sliderId;
    labelEl.textContent = label;
    wrapper.appendChild(labelEl);
  } else {
    input.setAttribute('aria-label', label);
  }
  wrapper.appendChild(input);

  // aria-hidden: the input already exposes its value (and aria-valuetext);
  // a live <output> would announce every drag step a second time.
  let readoutEl: HTMLSpanElement | undefined;
  if (showValue) {
    readoutEl = document.createElement('span');
    readoutEl.classList.add('ui-slider-value');
    readoutEl.setAttribute('aria-hidden', 'true');
    wrapper.appendChild(readoutEl);
  }

  const stateIconEl = createStateIcon();
  const helperId = `${sliderId}-helper`;
  const helperEl = createHelperElement(helperId, helperText);
  const errorMsgId = `${sliderId}-error`;
  const errorMsgEl = createErrorElement(errorMsgId, errorMessage);

  // The displayed value. Tracked, so formatValue's signals follow it.
  const current = signal(read());
  const syncDisplay = () => {
    const v = current();
    const span = max - min;
    const pct = span > 0 ? ((v - min) / span) * 100 : 0;
    wrapper.style.setProperty('--_slider-fill', `${pct}%`);
    const text = formatValue ? formatValue(v) : String(v);
    if (readoutEl) readoutEl.textContent = text;
    if (formatValue) input.setAttribute('aria-valuetext', text);
  };

  // form.reset() fires no input event, and its reset event can't be caught
  // across roots. A form's reset also empties every <output> it owns, in any
  // root, so a hidden one reports it to an observer once the reset is done.
  const resetProbe = document.createElement('output');
  resetProbe.hidden = true;
  resetProbe.value = '1';
  wrapper.appendChild(resetProbe);
  // A changed value is passed to the callbacks with a 'reset' Event, so a
  // controlled owner follows. lastApplied keeps the accessor's last value:
  // an unrelated re-run must not write it back over the reset.
  const resetObserver = new MutationObserver(() => {
    if (resetProbe.value) return;
    resetProbe.value = '1';
    const v = read();
    if (Object.is(v, untrack(current))) return;
    current.set(v);
    const e = new Event('reset');
    onInput?.(v, e);
    onChange?.(v, e);
  });
  resetObserver.observe(resetProbe, { childList: true });

  const inputHandler = (e: Event) => {
    current.set(read());
    onInput?.(input.valueAsNumber, e);
  };
  const changeHandler = (e: Event) => {
    onChange?.(input.valueAsNumber, e);
  };
  input.addEventListener('input', inputHandler);
  input.addEventListener('change', changeHandler);

  // DOM ← accessor only when the accessor's value changes, so a drag is
  // never reset by an unrelated re-run. The first value is the reset value.
  let applied = false;
  let lastApplied: number | undefined;
  const applyValue = () => {
    if (value == null) return;
    const raw: unknown = readReactive(value);
    // A numeric string (form state from a URL) parses as the browser would.
    const v =
      typeof raw === 'number'
        ? raw
        : raw != null && String(raw).trim() !== ''
          ? Number(raw)
          : NaN;
    // Object.is: a NaN accessor would otherwise never equal itself.
    if (applied && Object.is(v, lastApplied)) return;
    if (applied) input.value = String(sanitize(v));
    else input.defaultValue = String(sanitize(v));
    applied = true;
    lastApplied = v;
    current.set(read());
  };
  const stopValue = bindReactive(hasReactive(value), applyValue);
  const stopDisplay = effect(syncDisplay);

  const formTracker = createFormStateTracker();
  const applyState = () => {
    const isDisabled = !!readReactive(disabled);
    input.disabled = isDisabled;
    wrapper.toggleAttribute('data-disabled', isDisabled);

    applyFormState(
      { wrapper, control: input, stateIconEl, helperEl, errorMsgEl },
      {
        readError: () => readReactive(error),
        readErrorMessage: () =>
          errorMessage == null ? undefined : readReactive(errorMessage),
        readSuccess: () => readReactive(success),
      },
      { helperId, errorMsgId },
      { shakeClass: 'ui-slider-shake', iconPrefix: 'ui-slider-state-icon' },
      formTracker
    );
    formTracker.firstRun = false;
  };
  const stopState = bindReactive(
    hasReactive(disabled, error, errorMessage, success),
    applyState
  );

  const { root, needsContainer } = wrapFormControl(wrapper, {
    helperEl,
    errorMsgEl,
    containerClass: 'ui-slider-field',
  });

  return {
    el: root,
    destroy: () => {
      resetObserver.disconnect();
      stopValue();
      stopDisplay();
      stopState();
      input.removeEventListener('input', inputHandler);
      input.removeEventListener('change', changeHandler);
      cleanupFormState(wrapper, stateIconEl, formTracker);
      wrapper.replaceChildren();
      if (needsContainer) root.replaceChildren();
    },
  };
}
