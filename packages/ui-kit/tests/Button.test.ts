import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { Button, type ButtonProps } from '../src/atoms/actions/button/Button';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderButton(props: ButtonProps = {}, content = true) {
  const {
    variant = 'solid',
    color = 'primary',
    size = 'md',
    disabled = false,
    loading = false,
    type = 'button',
    loadingText = undefined,
    tabIndex = undefined,
    fullWidth = false,
    as = 'button',
    href = undefined,
    onClick = undefined,
    ariaLabel = undefined,
  } = props;

  const result = content
    ? html`
        <Button variant="variant" color="color" size="size" disabled="disabled" loading="loading" type="type" loadingText="loadingText" tabIndex="tabIndex" fullWidth="fullWidth" as="as" href="href" onClick="onClick" ariaLabel="ariaLabel">
          <span class="label">Click me</span>
        </Button>
      `
    : html`
        <Button variant="variant" color="color" size="size" disabled="disabled" loading="loading" type="type" loadingText="loadingText" tabIndex="tabIndex" fullWidth="fullWidth" as="as" href="href" onClick="onClick" ariaLabel="ariaLabel" />
      `;

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

/** Get the <button> or <a> element rendered by Button */
function getButton(
  container: HTMLElement
): HTMLButtonElement & HTMLAnchorElement {
  const el =
    container.querySelector('button') ?? container.querySelector('a.ui-button');
  if (!el) throw new Error('Button did not render a <button> or <a> element');
  return el as HTMLButtonElement & HTMLAnchorElement;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Button> Action Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.button
    it('renders a <button> element', () => {
      const { container } = renderButton();
      const btn = getButton(container);
      expect(btn.tagName).toBe('BUTTON');
    });

    it('applies default classes: ui-button, u-control-md', () => {
      const { container } = renderButton();
      const btn = getButton(container);
      expect(btn.classList.contains('ui-button')).toBe(true);
      expect(btn.classList.contains('u-control-md')).toBe(true);
    });

    it("sets default data-variant='solid', data-color='primary', data-size='md', data-shape='md'", () => {
      const { container } = renderButton();
      const btn = getButton(container);
      expect(btn.getAttribute('data-variant')).toBe('solid');
      expect(btn.getAttribute('data-color')).toBe('primary');
      expect(btn.getAttribute('data-size')).toBe('md');
      expect(btn.getAttribute('data-shape')).toBe('md');
    });

    it("sets default type='button'", () => {
      const { container } = renderButton();
      const btn = getButton(container);
      expect(btn.type).toBe('button');
    });

    it('returns a valid { el, destroy } result', () => {
      const result = renderButton();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Variant prop
  // ================================================================
  describe('Variant', () => {
    const variants = ['solid', 'outline', 'ghost', 'link'] as const;

    for (const variant of variants) {
      it(`sets data-variant="${variant}"`, () => {
        const { container } = renderButton({ variant });
        const btn = getButton(container);
        expect(btn.getAttribute('data-variant')).toBe(variant);
      });
    }
  });

  // ================================================================
  // Size prop
  // ================================================================
  describe('Size', () => {
    const sizes = ['sm', 'md', 'lg'] as const;

    for (const size of sizes) {
      it(`sets data-size="${size}" and u-control-${size} class`, () => {
        const { container } = renderButton({ size });
        const btn = getButton(container);
        expect(btn.getAttribute('data-size')).toBe(size);
        expect(btn.classList.contains(`u-control-${size}`)).toBe(true);
      });
    }

    it('does not carry control classes from other sizes', () => {
      const { container } = renderButton({ size: 'sm' });
      const btn = getButton(container);
      expect(btn.classList.contains('u-control-sm')).toBe(true);
      expect(btn.classList.contains('u-control-md')).toBe(false);
      expect(btn.classList.contains('u-control-lg')).toBe(false);
    });
  });

  // ================================================================
  // Type prop
  // ================================================================
  describe('Type', () => {
    const types = ['button', 'submit', 'reset'] as const;

    for (const type of types) {
      it(`sets type="${type}"`, () => {
        const { container } = renderButton({ type });
        const btn = getButton(container);
        expect(btn.type).toBe(type);
      });
    }

    it("switches type to 'button' when disabled to prevent implicit form submission", () => {
      const { container } = renderButton({ type: 'submit', disabled: true });
      const btn = getButton(container);
      expect(btn.type).toBe('button');
    });

    it('restores original type when disabled signal becomes false', () => {
      const isDisabled = signal(true);
      const { container } = renderButton({
        type: 'submit',
        disabled: () => isDisabled(),
      });
      const btn = getButton(container);
      expect(btn.type).toBe('button');
      isDisabled.set(false);
      expect(btn.type).toBe('submit');
    });

    it("switches type to 'button' when loading to prevent implicit form submission", () => {
      const { container } = renderButton({ type: 'submit', loading: true });
      const btn = getButton(container);
      expect(btn.type).toBe('button');
    });
  });

  // ================================================================
  // Disabled prop
  // ================================================================
  describe('Disabled', () => {
    it('sets aria-disabled when true (not el.disabled — keeps button focusable)', () => {
      const { container } = renderButton({ disabled: true });
      const btn = getButton(container);
      expect(btn.getAttribute('aria-disabled')).toBe('true');
      expect(btn.disabled).toBe(false); // stays focusable for screen readers
    });

    it('does not set aria-disabled when false', () => {
      const { container } = renderButton({ disabled: false });
      const btn = getButton(container);
      expect(btn.hasAttribute('aria-disabled')).toBe(false);
    });

    it('blocks onClick when disabled', () => {
      const handler = vi.fn();
      const { container } = renderButton({ onClick: handler, disabled: true });
      const btn = getButton(container);
      btn.click();
      expect(handler).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // Loading prop
  // ================================================================
  describe('Loading', () => {
    it('adds ui-button-loading class when true', () => {
      const { container } = renderButton({ loading: true });
      const btn = getButton(container);
      expect(btn.classList.contains('ui-button-loading')).toBe(true);
    });

    it('sets aria-disabled when loading', () => {
      const { container } = renderButton({ loading: true });
      const btn = getButton(container);
      expect(btn.getAttribute('aria-disabled')).toBe('true');
    });

    it('sets aria-busy when loading', () => {
      const { container } = renderButton({ loading: true });
      const btn = getButton(container);
      expect(btn.getAttribute('aria-busy')).toBe('true');
    });

    it('does not add loading class or aria-busy when false', () => {
      const { container } = renderButton({ loading: false });
      const btn = getButton(container);
      expect(btn.classList.contains('ui-button-loading')).toBe(false);
      expect(btn.hasAttribute('aria-busy')).toBe(false);
    });
  });

  // ================================================================
  // Color prop
  // ================================================================
  describe('Color', () => {
    const colors = [
      'primary',
      'secondary',
      'tertiary',
      'success',
      'info',
      'warning',
      'danger',
    ] as const;

    // @codex:example pithy.ui-kit.button
    for (const color of colors) {
      it(`sets data-color="${color}"`, () => {
        const { container } = renderButton({ color });
        const btn = getButton(container);
        expect(btn.getAttribute('data-color')).toBe(color);
      });
    }

    it("defaults to 'primary' when no color is provided", () => {
      const { container } = renderButton();
      const btn = getButton(container);
      expect(btn.getAttribute('data-color')).toBe('primary');
    });
  });

  // ================================================================
  // onClick prop
  // ================================================================
  describe('onClick', () => {
    // @codex:example pithy.ui-kit.button
    it('calls the handler when clicked', () => {
      const handler = vi.fn();
      const { container } = renderButton({ onClick: handler });
      const btn = getButton(container);
      btn.click();
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('passes the MouseEvent to the handler', () => {
      const handler = vi.fn();
      const { container } = renderButton({ onClick: handler });
      const btn = getButton(container);
      btn.click();
      expect(handler.mock.calls[0][0]).toBeInstanceOf(MouseEvent);
    });

    it('does not throw when onClick is not provided', () => {
      const { container } = renderButton();
      const btn = getButton(container);
      expect(() => btn.click()).not.toThrow();
    });
  });

  // ================================================================
  // Reactive disabled (signal accessor)
  // ================================================================
  describe('Reactive disabled', () => {
    it('updates aria-disabled when signal changes', () => {
      const isDisabled = signal(false);
      const { container } = renderButton({ disabled: () => isDisabled() });
      const btn = getButton(container);

      expect(btn.hasAttribute('aria-disabled')).toBe(false);

      isDisabled.set(true);

      expect(btn.getAttribute('aria-disabled')).toBe('true');
    });

    it('reverts aria-disabled when signal changes back', () => {
      const isDisabled = signal(true);
      const { container } = renderButton({ disabled: () => isDisabled() });
      const btn = getButton(container);

      expect(btn.getAttribute('aria-disabled')).toBe('true');

      isDisabled.set(false);

      expect(btn.hasAttribute('aria-disabled')).toBe(false);
    });
  });

  // ================================================================
  // Reactive loading (signal accessor)
  // ================================================================
  describe('Reactive loading', () => {
    // @codex:example pithy.ui-kit.button
    it('updates loading state when signal changes', () => {
      const isLoading = signal(false);
      const { container } = renderButton({ loading: () => isLoading() });
      const btn = getButton(container);

      expect(btn.classList.contains('ui-button-loading')).toBe(false);
      expect(btn.hasAttribute('aria-busy')).toBe(false);

      isLoading.set(true);

      expect(btn.classList.contains('ui-button-loading')).toBe(true);
      expect(btn.getAttribute('aria-busy')).toBe('true');
      expect(btn.getAttribute('aria-disabled')).toBe('true');
    });

    it('reverts loading state when signal changes back', () => {
      const isLoading = signal(true);
      const { container } = renderButton({ loading: () => isLoading() });
      const btn = getButton(container);

      expect(btn.classList.contains('ui-button-loading')).toBe(true);

      isLoading.set(false);

      expect(btn.classList.contains('ui-button-loading')).toBe(false);
      expect(btn.hasAttribute('aria-busy')).toBe(false);
    });
  });

  // ================================================================
  // Reactive text / iconStart / iconEnd
  // ================================================================
  describe('Reactive content props', () => {
    it('updates text node when text signal changes', () => {
      const label = signal('Save');
      const { el, destroy } = Button({ text: () => label() });
      const btn = el as HTMLButtonElement;
      document.body.appendChild(btn);

      expect(btn.textContent).toBe('Save');

      label.set('Submit');
      expect(btn.textContent).toBe('Submit');

      destroy();
    });

    it('supports text signal that starts empty and becomes non-empty', () => {
      const label = signal<string | undefined>(undefined);
      const { el, destroy } = Button({ text: () => label() });
      const btn = el as HTMLButtonElement;
      document.body.appendChild(btn);

      expect(btn.textContent).toBe('');

      label.set('Now visible');
      expect(btn.textContent).toBe('Now visible');

      destroy();
    });

    it('mounts and unmounts iconStart based on signal', () => {
      const iconName = signal<string | undefined>('star');
      const { el, destroy } = Button({
        iconStart: () => iconName(),
        text: 'Label',
      });
      const btn = el as HTMLButtonElement;
      document.body.appendChild(btn);

      expect(btn.querySelectorAll('.ui-icon').length).toBe(1);

      iconName.set(undefined);
      expect(btn.querySelectorAll('.ui-icon').length).toBe(0);

      iconName.set('heart');
      expect(btn.querySelectorAll('.ui-icon').length).toBe(1);

      destroy();
    });

    it('places iconStart before the text node', () => {
      const { el, destroy } = Button({ iconStart: 'star', text: 'Label' });
      const btn = el as HTMLButtonElement;
      document.body.appendChild(btn);

      const icon = btn.querySelector('.ui-icon')!;
      const textNode = Array.from(btn.childNodes).find(
        n => n.nodeType === Node.TEXT_NODE
      );
      expect(textNode).toBeTruthy();
      expect(
        icon.compareDocumentPosition(textNode as Node) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();

      destroy();
    });

    it('places iconEnd after the text node', () => {
      const { el, destroy } = Button({ iconEnd: 'arrow-right', text: 'Label' });
      const btn = el as HTMLButtonElement;
      document.body.appendChild(btn);

      const icon = btn.querySelector('.ui-icon')!;
      const textNode = Array.from(btn.childNodes).find(
        n => n.nodeType === Node.TEXT_NODE
      );
      expect(textNode).toBeTruthy();
      expect(
        icon.compareDocumentPosition(textNode as Node) &
          Node.DOCUMENT_POSITION_PRECEDING
      ).toBeTruthy();

      destroy();
    });

    it('destroy cleans up reactive text / icon effects', () => {
      const label = signal('Save');
      const iconName = signal<string | undefined>('star');
      const { el, destroy } = Button({
        text: () => label(),
        iconStart: () => iconName(),
      });
      const btn = el as HTMLButtonElement;
      document.body.appendChild(btn);

      destroy();

      label.set('Should not crash');
      iconName.set('trash');
      expect(btn.textContent).toBe('');
    });
  });

  // ================================================================
  // Content projection
  // ================================================================
  describe('Content projection', () => {
    it('renders children inside the button', () => {
      const { container } = renderButton();
      const label = container.querySelector('.label');
      expect(label).toBeTruthy();
      expect(label!.textContent?.trim()).toBe('Click me');
    });
  });

  // ================================================================
  // loadingText prop
  // ================================================================
  describe('loadingText', () => {
    it('renders a visually-hidden live region with default loading text', () => {
      const { container } = renderButton({ loading: true });
      const btn = getButton(container);
      const srSpan = btn.querySelector(".ui-button-live[role='status']");
      expect(srSpan).toBeTruthy();
      expect(srSpan!.textContent).toBe('Loading\u2026');
    });

    it('uses custom loadingText when provided', () => {
      const { container } = renderButton({
        loading: true,
        loadingText: 'Saving...',
      });
      const btn = getButton(container);
      const srSpan = btn.querySelector(".ui-button-live[role='status']");
      expect(srSpan!.textContent).toBe('Saving...');
    });

    it('clears live region text when not loading', () => {
      const { container } = renderButton({ loading: false });
      const btn = getButton(container);
      const srSpan = btn.querySelector(".ui-button-live[role='status']");
      expect(srSpan).toBeTruthy();
      expect(srSpan!.textContent).toBe('');
    });

    it('updates live region reactively', () => {
      const isLoading = signal(false);
      const { container } = renderButton({ loading: () => isLoading() });
      const btn = getButton(container);
      const srSpan = btn.querySelector(".ui-button-live[role='status']");

      expect(srSpan!.textContent).toBe('');

      isLoading.set(true);
      expect(srSpan!.textContent).toBe('Loading\u2026');

      isLoading.set(false);
      expect(srSpan!.textContent).toBe('');
    });
  });

  // ================================================================
  // tabIndex prop
  // ================================================================
  describe('tabIndex', () => {
    it('does not override native tabIndex by default', () => {
      const { container } = renderButton();
      const btn = getButton(container);
      expect(btn.tabIndex).toBe(0); // native <button> default
    });

    it('sets tabIndex when provided', () => {
      const { container } = renderButton({ tabIndex: -1 });
      const btn = getButton(container);
      expect(btn.tabIndex).toBe(-1);
    });
  });

  // ================================================================
  // ariaLabel prop
  // ================================================================
  describe('ariaLabel', () => {
    it('sets aria-label when ariaLabel prop is provided', () => {
      const { container } = renderButton({ ariaLabel: 'Toggle dark mode' });
      const btn = getButton(container);
      expect(btn.getAttribute('aria-label')).toBe('Toggle dark mode');
    });

    it('does not set aria-label when ariaLabel is undefined (default)', () => {
      const { container } = renderButton();
      const btn = getButton(container);
      expect(btn.hasAttribute('aria-label')).toBe(false);
    });

    it('sets aria-label on anchor variant', () => {
      const result = html`<Button as="'a'" ariaLabel="'Open menu'">☰</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;
      expect(anchor.getAttribute('aria-label')).toBe('Open menu');
    });

    it('trims whitespace from ariaLabel', () => {
      const { container } = renderButton({ ariaLabel: '  Toggle dark mode  ' });
      const btn = getButton(container);
      expect(btn.getAttribute('aria-label')).toBe('Toggle dark mode');
    });

    it('does not set aria-label when ariaLabel is empty string', () => {
      const { container } = renderButton({ ariaLabel: '' });
      const btn = getButton(container);
      expect(btn.hasAttribute('aria-label')).toBe(false);
    });

    it('does not set aria-label when ariaLabel is whitespace-only', () => {
      const { container } = renderButton({ ariaLabel: '   ' });
      const btn = getButton(container);
      expect(btn.hasAttribute('aria-label')).toBe(false);
    });

    it('warns in DEV when ariaLabel is empty', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderButton({ ariaLabel: '' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          '[<Button>] ariaLabel was provided but is empty'
        )
      );
      warnSpy.mockRestore();
    });

    it('updates aria-label reactively when ariaLabel is a signal accessor', () => {
      const label = signal('Move child 1 up');
      const { container } = renderButton({ ariaLabel: () => label() });
      const btn = getButton(container);
      expect(btn.getAttribute('aria-label')).toBe('Move child 1 up');
      label.set('Move child 2 up');
      expect(btn.getAttribute('aria-label')).toBe('Move child 2 up');
      label.set('');
      expect(btn.hasAttribute('aria-label')).toBe(false);
    });
  });

  // ================================================================
  // Click guard during loading
  // ================================================================
  describe('Click guard during loading', () => {
    it('does not fire onClick when loading is true', () => {
      const handler = vi.fn();
      const { container } = renderButton({ onClick: handler, loading: true });
      const btn = getButton(container);
      btn.click();
      expect(handler).not.toHaveBeenCalled();
    });

    it('does not fire onClick when loading signal becomes true', () => {
      const handler = vi.fn();
      const isLoading = signal(false);
      const { container } = renderButton({
        onClick: handler,
        loading: () => isLoading(),
      });
      const btn = getButton(container);

      btn.click();
      expect(handler).toHaveBeenCalledTimes(1);

      isLoading.set(true);
      btn.click();
      expect(handler).toHaveBeenCalledTimes(1); // still 1, not 2
    });
  });

  // ================================================================
  // DEV validation
  // ================================================================
  describe('DEV validation', () => {
    it('warns and falls back for invalid variant', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const { container } = renderButton({ variant: 'primary' as any });
      const btn = getButton(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Button>] Invalid variant: "primary"')
      );
      expect(btn.getAttribute('data-variant')).toBe('solid');

      warnSpy.mockRestore();
    });

    it('warns and falls back for invalid size', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const { container } = renderButton({ size: 'xl' as any });
      const btn = getButton(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Button>] Invalid size: "xl"')
      );
      expect(btn.getAttribute('data-size')).toBe('md');
      expect(btn.classList.contains('u-control-md')).toBe(true);

      warnSpy.mockRestore();
    });

    it('warns and falls back for invalid type', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const { container } = renderButton({ type: 'dialog' as any });
      const btn = getButton(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Button>] Invalid type: "dialog"')
      );
      expect(btn.type).toBe('button');

      warnSpy.mockRestore();
    });

    it('warns and falls back for invalid color', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const { container } = renderButton({ color: 'neon' as any });
      const btn = getButton(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Button>] Invalid color: "neon"')
      );
      expect(btn.getAttribute('data-color')).toBe('primary');

      warnSpy.mockRestore();
    });

    it('does not warn for valid props', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      renderButton({
        variant: 'outline',
        color: 'danger',
        size: 'lg',
        type: 'submit',
      });

      expect(warnSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Native action prevention
  // ================================================================
  describe('Native action prevention', () => {
    it('calls preventDefault on click when disabled (no onClick)', () => {
      const { container } = renderButton({ disabled: true });
      const btn = getButton(container);
      const event = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
      });
      const pdSpy = vi.spyOn(event, 'preventDefault');
      btn.dispatchEvent(event);
      expect(pdSpy).toHaveBeenCalled();
    });

    it('calls preventDefault on click when loading (no onClick)', () => {
      const { container } = renderButton({ loading: true });
      const btn = getButton(container);
      const event = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
      });
      const pdSpy = vi.spyOn(event, 'preventDefault');
      btn.dispatchEvent(event);
      expect(pdSpy).toHaveBeenCalled();
    });

    it('calls preventDefault on click when disabled with onClick', () => {
      const handler = vi.fn();
      const { container } = renderButton({ disabled: true, onClick: handler });
      const btn = getButton(container);
      const event = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
      });
      const pdSpy = vi.spyOn(event, 'preventDefault');
      btn.dispatchEvent(event);
      expect(pdSpy).toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
    });

    it('stops propagation when disabled (click does not bubble to parents)', () => {
      const parentHandler = vi.fn();
      const { container } = renderButton({ disabled: true });
      container.addEventListener('click', parentHandler);
      const btn = getButton(container);
      btn.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true })
      );
      expect(parentHandler).not.toHaveBeenCalled();
    });

    it('stops propagation when loading (click does not bubble to parents)', () => {
      const parentHandler = vi.fn();
      const { container } = renderButton({ loading: true });
      container.addEventListener('click', parentHandler);
      const btn = getButton(container);
      btn.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true })
      );
      expect(parentHandler).not.toHaveBeenCalled();
    });

    it('does NOT call preventDefault when enabled and idle', () => {
      const handler = vi.fn();
      const { container } = renderButton({ onClick: handler });
      const btn = getButton(container);
      const event = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
      });
      const pdSpy = vi.spyOn(event, 'preventDefault');
      btn.dispatchEvent(event);
      expect(pdSpy).not.toHaveBeenCalled();
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  // ================================================================
  // Combined disabled + loading
  // ================================================================
  describe('Combined disabled + loading', () => {
    it('sets both aria-disabled and aria-busy', () => {
      const { container } = renderButton({ disabled: true, loading: true });
      const btn = getButton(container);
      expect(btn.getAttribute('aria-disabled')).toBe('true');
      expect(btn.getAttribute('aria-busy')).toBe('true');
      expect(btn.classList.contains('ui-button-loading')).toBe(true);
    });

    it('blocks onClick when both disabled and loading', () => {
      const handler = vi.fn();
      const { container } = renderButton({
        disabled: true,
        loading: true,
        onClick: handler,
      });
      const btn = getButton(container);
      btn.click();
      expect(handler).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // fullWidth prop
  // ================================================================
  describe('fullWidth', () => {
    it('sets data-full-width attribute when true', () => {
      const { container } = renderButton({ fullWidth: true });
      const btn = getButton(container);
      expect(btn.hasAttribute('data-full-width')).toBe(true);
    });

    it('does not set data-full-width when false (default)', () => {
      const { container } = renderButton();
      const btn = getButton(container);
      expect(btn.hasAttribute('data-full-width')).toBe(false);
    });
  });

  // ================================================================
  // as prop
  // ================================================================
  describe('as prop', () => {
    it('renders a <button> by default', () => {
      const { container } = renderButton();
      const btn = container.querySelector('button');
      expect(btn).toBeTruthy();
      expect(btn!.hasAttribute('role')).toBe(false);
    });

    it('renders an <a> when href is set and as is not', () => {
      const { el, destroy } = Button({ href: '#contact', text: 'Visit us' });
      const anchor = el as HTMLElement;
      expect(anchor.tagName).toBe('A');
      expect(anchor.getAttribute('href')).toBe('#contact');
      expect(anchor.hasAttribute('role')).toBe(false);
      destroy();
    });

    it.each([[''], ['   ']])('stays a <button> for a blank href %j', href => {
      const { el, destroy } = Button({ href, text: 'Go' });
      expect((el as HTMLElement).tagName).toBe('BUTTON');
      destroy();
    });

    it.each([
      ['a submit button', { type: 'submit' as const }],
      ['a reset button', { type: 'reset' as const }],
      ['a disabled button', { disabled: true }],
      ['a loading button', { loading: true }],
    ])('stays a <button> for %s with href set', (_, props) => {
      const { el, destroy } = Button({
        href: '/thanks',
        text: 'Send',
        ...props,
      });
      expect((el as HTMLElement).tagName).toBe('BUTTON');
      destroy();
    });

    it('keeps an explicit as="button" when href is set', () => {
      const { el, destroy } = Button({
        as: 'button',
        href: '/menu',
        text: 'Go',
      });
      expect((el as HTMLElement).tagName).toBe('BUTTON');
      expect((el as HTMLElement).hasAttribute('href')).toBe(false);
      destroy();
    });

    it('renders an <a> with href as a styled link (no role="button")', () => {
      const result = html`<Button as="'a'" href="'https://example.com'">Link Button</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a');
      expect(anchor).toBeTruthy();
      expect(anchor!.hasAttribute('role')).toBe(false);
      expect(anchor!.getAttribute('href')).toBe('https://example.com');
      expect(anchor!.classList.contains('ui-button')).toBe(true);
    });

    it('renders an <a> without href with role="button"', () => {
      const result = html`<Button as="'a'">Action</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a');
      expect(anchor).toBeTruthy();
      expect(anchor!.getAttribute('role')).toBe('button');
    });

    it.each([
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'java\nscript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '/\\evil.com',
      '/\n/evil.com',
    ])('renders an inert <a> and DEV-warns for unsafe href %j', href => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const onClick = vi.fn();
      const { el, destroy } = Button({ as: 'a', href, onClick, text: 'Go' });
      const anchor = el as HTMLAnchorElement;
      expect(anchor.tagName).toBe('A');
      expect(anchor.hasAttribute('href')).toBe(false);
      expect(anchor.hasAttribute('role')).toBe(false);
      expect(anchor.hasAttribute('tabindex')).toBe(false);
      anchor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      anchor.click();
      expect(onClick).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Button>] Unsafe href rejected')
      );
      destroy();
      warnSpy.mockRestore();
    });

    it.each([[['/x']], [123], [{}]])(
      'renders an inert <a> for non-string href %j',
      href => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { el, destroy } = Button({
          as: 'a',
          href: href as unknown as string,
          text: 'Go',
        });
        expect((el as HTMLElement).hasAttribute('href')).toBe(false);
        expect((el as HTMLElement).hasAttribute('role')).toBe(false);
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('expected a string')
        );
        destroy();
        warn.mockRestore();
      }
    );

    it('blocks an @click on the component tag when href is rejected', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const handler = vi.fn();
      const result = html`<Button as="'a'" href="'javascript:alert(1)'" @click="handler">Go</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      container.querySelector('a')!.click();
      expect(handler).not.toHaveBeenCalled();
      result.destroy();
      warn.mockRestore();
    });

    it('blocks an @click.capture when href is rejected or the button is disabled', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const inert = vi.fn();
      const off = vi.fn();
      const result = html`<div><Button as="'a'" href="'javascript:alert(1)'" @click.capture="inert">Go</Button><Button disabled="true" @click.capture="off">Off</Button></div>`;
      document.body.appendChild(result.el);
      const [a, b] = document.body.querySelectorAll<HTMLElement>('.ui-button');
      a.click();
      b.click();
      expect(inert).not.toHaveBeenCalled();
      expect(off).not.toHaveBeenCalled();
      result.destroy();
      warn.mockRestore();
    });

    it.each(['', '  '])(
      'treats href %j as absent: a keyboard-operable role="button" anchor',
      href => {
        const onClick = vi.fn();
        const { el, destroy } = Button({ as: 'a', href, onClick, text: 'Go' });
        const anchor = el as HTMLAnchorElement;
        expect(anchor.hasAttribute('href')).toBe(false);
        expect(anchor.getAttribute('role')).toBe('button');
        expect(anchor.tabIndex).toBe(0);
        anchor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
        expect(onClick).toHaveBeenCalledTimes(1);
        destroy();
      }
    );

    it('does not make an inert anchor a tab stop when tabIndex is passed', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { el, destroy } = Button({
        as: 'a',
        href: 'javascript:alert(1)',
        tabIndex: 0,
        text: 'Go',
      });
      expect((el as HTMLElement).hasAttribute('tabindex')).toBe(false);
      destroy();
      warn.mockRestore();
    });

    it('trims a safe href before assigning it', () => {
      const { el, destroy } = Button({ as: 'a', href: ' \t#top ' });
      expect((el as HTMLElement).getAttribute('href')).toBe('#top');
      destroy();
    });

    it('assigns a safe href exactly as given', () => {
      const { el, destroy } = Button({ as: 'a', href: '//cdn.example.com/x' });
      expect((el as HTMLElement).getAttribute('href')).toBe(
        '//cdn.example.com/x'
      );
      destroy();
    });

    it('does not set type attribute on <a>', () => {
      const result = html`<Button as="'a'">Anchor</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a');
      expect(anchor).toBeTruthy();
      expect(anchor!.hasAttribute('type')).toBe(false);
    });

    it('triggers click on Space keyup for <a> (matches native button behaviour)', () => {
      const handler = vi.fn();
      const result = html`<Button as="'a'" onClick="handler">Anchor</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;
      anchor.dispatchEvent(
        new KeyboardEvent('keyup', { key: ' ', bubbles: true })
      );
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('prevents page scroll on Space keydown for <a> (including repeats)', () => {
      const result = html`<Button as="'a'">Anchor</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;

      const first = new KeyboardEvent('keydown', {
        key: ' ',
        bubbles: true,
        cancelable: true,
      });
      const firstSpy = vi.spyOn(first, 'preventDefault');
      anchor.dispatchEvent(first);
      expect(firstSpy).toHaveBeenCalled();

      const repeat = new KeyboardEvent('keydown', {
        key: ' ',
        bubbles: true,
        cancelable: true,
        repeat: true,
      });
      const repeatSpy = vi.spyOn(repeat, 'preventDefault');
      anchor.dispatchEvent(repeat);
      expect(repeatSpy).toHaveBeenCalled();
    });

    it('does not fire multiple clicks on repeated Enter keydown for <a>', () => {
      const handler = vi.fn();
      const result = html`<Button as="'a'" onClick="handler">Anchor</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;
      anchor.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
      anchor.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          repeat: true,
        })
      );
      anchor.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          repeat: true,
        })
      );
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it("does not fire onClick on Space when disabled (as='a')", () => {
      const handler = vi.fn();
      const result = html`<Button as="'a'" onClick="handler" disabled="true">Link</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;
      anchor.dispatchEvent(
        new KeyboardEvent('keyup', { key: ' ', bubbles: true })
      );
      expect(handler).not.toHaveBeenCalled();
    });

    it("does not fire onClick on Space when loading (as='a')", () => {
      const handler = vi.fn();
      const result = html`<Button as="'a'" onClick="handler" loading="true">Link</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;
      anchor.dispatchEvent(
        new KeyboardEvent('keyup', { key: ' ', bubbles: true })
      );
      expect(handler).not.toHaveBeenCalled();
    });

    it('triggers click on Enter keydown for href-less <a> (matches button keyboard contract)', () => {
      const handler = vi.fn();
      const result = html`<Button as="'a'" onClick="handler">No href</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;
      anchor.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('does not add keyboard handlers for <a> with href (native link behaviour)', () => {
      const handler = vi.fn();
      const result = html`<Button as="'a'" href="'/page'" onClick="handler">Link</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;
      // href anchors keep native link semantics — no button keyboard emulation.
      // Enter/Space handled by browser, not by our handlers.
      anchor.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
      anchor.dispatchEvent(
        new KeyboardEvent('keyup', { key: ' ', bubbles: true })
      );
      expect(handler).not.toHaveBeenCalled();
    });

    it("is keyboard-focusable when as='a' without href", () => {
      const result = html`<Button as="'a'">No href</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;
      expect(anchor.tabIndex).toBe(0);
    });

    it("does not override tabIndex when as='a' with href", () => {
      const result = html`<Button as="'a'" href="'/page'">With href</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;
      // Anchors with href are natively focusable; tabIndex should not be forced
      expect(anchor.getAttribute('tabindex')).toBeNull();
    });

    it("respects explicit tabIndex when as='a' without href", () => {
      const result = html`<Button as="'a'" tabIndex="-1">Hidden</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const anchor = container.querySelector('a')!;
      expect(anchor.tabIndex).toBe(-1);
    });

    it('warns and falls back for invalid as value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const result = html`<Button as="'span'">Bad</Button>`;
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Button>] Invalid as: "span"')
      );
      // Falls back to <button>
      expect(container.querySelector('button')).toBeTruthy();

      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('cleans up DOM on destroy()', () => {
      const { container, destroy } = renderButton();
      expect(getButton(container)).toBeDefined();
      destroy();
      const btn = container.querySelector('button');
      // Button element may still exist but children should be cleared
      if (btn) {
        expect(btn.querySelector('.label')).toBeNull();
      }
    });

    it('does not update DOM after destroy()', () => {
      const isLoading = signal(false);
      const { container, destroy } = renderButton({
        loading: () => isLoading(),
      });
      const btn = getButton(container);
      destroy();
      isLoading.set(true);
      expect(btn.classList.contains('ui-button-loading')).toBe(false);
    });

    it('double-destroy is safe', () => {
      const { destroy } = renderButton();
      destroy();
      expect(() => destroy()).not.toThrow();
    });
  });
});
