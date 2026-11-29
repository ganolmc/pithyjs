import { describe, it, expect } from 'vitest';
import {
  createHelperElement,
  createErrorElement,
  createStateIcon,
  wrapFormControl,
} from '../src/shared/form-elements';

// ---------------------------------------------------------------------------
// createHelperElement
// ---------------------------------------------------------------------------

describe('createHelperElement', () => {
  it('returns a span with ui-form-helper class', () => {
    const el = createHelperElement('test-helper', 'Some hint');
    expect(el).toBeInstanceOf(HTMLSpanElement);
    expect(el!.classList.contains('ui-form-helper')).toBe(true);
  });

  it('sets the id', () => {
    const el = createHelperElement('my-id', 'text');
    expect(el!.id).toBe('my-id');
  });

  it('sets textContent', () => {
    const el = createHelperElement('id', 'Please enter your name');
    expect(el!.textContent).toBe('Please enter your name');
  });

  it('returns undefined when text is null', () => {
    expect(createHelperElement('id', null)).toBeUndefined();
  });

  it('returns undefined when text is undefined', () => {
    expect(createHelperElement('id', undefined)).toBeUndefined();
  });

  it('returns element for empty string (explicit empty helper is valid)', () => {
    const el = createHelperElement('id', '');
    expect(el).toBeInstanceOf(HTMLSpanElement);
    expect(el!.textContent).toBe('');
  });
});

// ---------------------------------------------------------------------------
// createErrorElement
// ---------------------------------------------------------------------------

describe('createErrorElement', () => {
  it('returns a span with ui-form-error class', () => {
    const el = createErrorElement('test-error', 'Bad input');
    expect(el).toBeInstanceOf(HTMLSpanElement);
    expect(el!.classList.contains('ui-form-error')).toBe(true);
  });

  it('sets the id', () => {
    const el = createErrorElement('err-1', 'msg');
    expect(el!.id).toBe('err-1');
  });

  it("sets role='alert' for screen reader announcements", () => {
    const el = createErrorElement('id', 'error');
    expect(el!.getAttribute('role')).toBe('alert');
  });

  it('is hidden by default (applyFormState toggles visibility)', () => {
    const el = createErrorElement('id', 'error');
    expect(el!.hidden).toBe(true);
  });

  it('does not set textContent (applyFormState manages it reactively)', () => {
    const el = createErrorElement('id', 'initial msg');
    expect(el!.textContent).toBe('');
  });

  it('returns undefined when errorMessage is null', () => {
    expect(createErrorElement('id', null)).toBeUndefined();
  });

  it('returns undefined when errorMessage is undefined', () => {
    expect(createErrorElement('id', undefined)).toBeUndefined();
  });

  it('accepts a signal accessor (function) as errorMessage', () => {
    const el = createErrorElement('id', () => 'dynamic error');
    expect(el).toBeInstanceOf(HTMLSpanElement);
    expect(el!.classList.contains('ui-form-error')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// createStateIcon
// ---------------------------------------------------------------------------

describe('createStateIcon', () => {
  it("returns a span with aria-hidden='true'", () => {
    const el = createStateIcon();
    expect(el).toBeInstanceOf(HTMLSpanElement);
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });

  describe('appended mode (with className)', () => {
    it('adds the provided CSS class', () => {
      const el = createStateIcon('ui-input-state-icon');
      expect(el.classList.contains('ui-input-state-icon')).toBe(true);
    });

    it('is hidden by default (shown when state icon is needed)', () => {
      const el = createStateIcon('ui-input-state-icon');
      expect(el.hidden).toBe(true);
    });
  });

  describe('detached mode (no className)', () => {
    it('has no CSS classes', () => {
      const el = createStateIcon();
      expect(el.classList.length).toBe(0);
    });

    it('is not hidden (never appended to DOM anyway)', () => {
      const el = createStateIcon();
      expect(el.hidden).toBe(false);
    });
  });
});

// ---------------------------------------------------------------------------
// wrapFormControl
// ---------------------------------------------------------------------------

describe('wrapFormControl', () => {
  function makeWrapper() {
    const el = document.createElement('label');
    el.classList.add('ui-test-wrapper');
    return el;
  }

  it('returns wrapper as-is when no helper or error', () => {
    const wrapper = makeWrapper();
    const result = wrapFormControl(wrapper, {});
    expect(result.root).toBe(wrapper);
    expect(result.needsContainer).toBe(false);
  });

  it('wraps in a container div when helperEl is present', () => {
    const wrapper = makeWrapper();
    const helper = createHelperElement('h', 'hint')!;
    const result = wrapFormControl(wrapper, { helperEl: helper });

    expect(result.needsContainer).toBe(true);
    expect(result.root.tagName).toBe('DIV');
    expect(result.root.children[0]).toBe(wrapper);
    expect(result.root.children[1]).toBe(helper);
  });

  it('wraps in a container div when errorMsgEl is present', () => {
    const wrapper = makeWrapper();
    const error = createErrorElement('e', 'err')!;
    const result = wrapFormControl(wrapper, { errorMsgEl: error });

    expect(result.needsContainer).toBe(true);
    expect(result.root.children[0]).toBe(wrapper);
    expect(result.root.children[1]).toBe(error);
  });

  it('appends helper before error in DOM order', () => {
    const wrapper = makeWrapper();
    const helper = createHelperElement('h', 'hint')!;
    const error = createErrorElement('e', 'err')!;
    const result = wrapFormControl(wrapper, {
      helperEl: helper,
      errorMsgEl: error,
    });

    expect(result.root.children.length).toBe(3);
    expect(result.root.children[0]).toBe(wrapper);
    expect(result.root.children[1]).toBe(helper);
    expect(result.root.children[2]).toBe(error);
  });

  it('applies containerClass when provided', () => {
    const wrapper = makeWrapper();
    const helper = createHelperElement('h', 'hint')!;
    const result = wrapFormControl(wrapper, {
      helperEl: helper,
      containerClass: 'ui-checkbox-field',
    });

    expect(result.root.classList.contains('ui-checkbox-field')).toBe(true);
  });

  it('creates a plain div when containerClass is omitted', () => {
    const wrapper = makeWrapper();
    const helper = createHelperElement('h', 'hint')!;
    const result = wrapFormControl(wrapper, { helperEl: helper });

    expect(result.root.classList.length).toBe(0);
  });
});
