// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import {
  IconGroup,
  type IconGroupItem,
} from '../src/atoms/actions/icon-group/IconGroup';

type Viewport = 'desktop' | 'tablet' | 'mobile';

const VIEWPORT_ITEMS: ReadonlyArray<IconGroupItem<Viewport>> = [
  { value: 'desktop', icon: 'desktop', ariaLabel: 'Desktop viewport' },
  { value: 'tablet', icon: 'tablet', ariaLabel: 'Tablet viewport' },
  { value: 'mobile', icon: 'mobile', ariaLabel: 'Mobile viewport' },
];

function render(props: {
  value: Viewport | (() => Viewport);
  onChange?: (v: Viewport) => void;
  ariaLabel?: string;
  items?: ReadonlyArray<IconGroupItem<Viewport>>;
  disabled?: boolean | (() => boolean);
}) {
  const result = IconGroup<Viewport>({
    items: props.items ?? VIEWPORT_ITEMS,
    value: props.value,
    onChange: props.onChange ?? (() => {}),
    ariaLabel: props.ariaLabel ?? 'Viewport size',
    disabled: props.disabled,
  });
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getButtons(root: HTMLElement): HTMLButtonElement[] {
  return Array.from(
    root.querySelectorAll<HTMLButtonElement>('.ui-icon-group-option')
  );
}

describe('<IconGroup> Action Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    it("renders a role='radiogroup' container with aria-label", () => {
      const { el } = render({ value: 'desktop', ariaLabel: 'Viewport size' });
      expect(el.classList.contains('ui-icon-group')).toBe(true);
      expect(el.getAttribute('role')).toBe('radiogroup');
      expect(el.getAttribute('aria-label')).toBe('Viewport size');
    });

    it("renders one role='radio' button per item", () => {
      const { el } = render({ value: 'desktop' });
      const buttons = getButtons(el);
      expect(buttons.length).toBe(3);
      buttons.forEach(btn => {
        expect(btn.getAttribute('role')).toBe('radio');
      });
    });

    it('sets aria-label on each option from the item ariaLabel', () => {
      const { el } = render({ value: 'desktop' });
      const buttons = getButtons(el);
      expect(buttons[0].getAttribute('aria-label')).toBe('Desktop viewport');
      expect(buttons[1].getAttribute('aria-label')).toBe('Tablet viewport');
      expect(buttons[2].getAttribute('aria-label')).toBe('Mobile viewport');
    });

    it('renders an Icon inside each option', () => {
      const { el } = render({ value: 'desktop' });
      const buttons = getButtons(el);
      buttons.forEach(btn => {
        expect(btn.querySelector('.ui-icon')).not.toBeNull();
      });
    });
  });

  // ================================================================
  // Active state
  // ================================================================
  describe('Active state', () => {
    it('marks the matching item as active', () => {
      const { el } = render({ value: 'tablet' });
      const [desktop, tablet, mobile] = getButtons(el);
      expect(desktop.dataset.active).toBe('false');
      expect(tablet.dataset.active).toBe('true');
      expect(mobile.dataset.active).toBe('false');
      expect(tablet.getAttribute('aria-checked')).toBe('true');
    });

    it('reactive value updates active item without remount', () => {
      const v = signal<Viewport>('desktop');
      const { el } = render({ value: () => v() });
      let [desktop, tablet] = getButtons(el);
      expect(desktop.dataset.active).toBe('true');
      v.set('tablet');
      [desktop, tablet] = getButtons(el);
      expect(desktop.dataset.active).toBe('false');
      expect(tablet.dataset.active).toBe('true');
    });

    it('applies roving tabindex (active=0, others=-1)', () => {
      const { el } = render({ value: 'mobile' });
      const [desktop, tablet, mobile] = getButtons(el);
      expect(desktop.tabIndex).toBe(-1);
      expect(tablet.tabIndex).toBe(-1);
      expect(mobile.tabIndex).toBe(0);
    });
  });

  // ================================================================
  // Click activation
  // ================================================================
  describe('Click activation', () => {
    it('calls onChange with the clicked value', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'desktop', onChange });
      const [, tablet] = getButtons(el);
      tablet.click();
      expect(onChange).toHaveBeenCalledWith('tablet');
    });
  });

  // ================================================================
  // Keyboard navigation
  // ================================================================
  describe('Keyboard navigation', () => {
    function keydown(btn: HTMLButtonElement, key: string) {
      btn.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }

    it('ArrowRight cycles through options', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'desktop', onChange });
      const [desktop, tablet] = getButtons(el);
      desktop.focus();
      keydown(desktop, 'ArrowRight');
      expect(document.activeElement).toBe(tablet);
      expect(onChange).toHaveBeenLastCalledWith('tablet');
    });

    it('ArrowLeft wraps from first to last', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'desktop', onChange });
      const [desktop, , mobile] = getButtons(el);
      desktop.focus();
      keydown(desktop, 'ArrowLeft');
      expect(document.activeElement).toBe(mobile);
      expect(onChange).toHaveBeenLastCalledWith('mobile');
    });

    it('End jumps to last option', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'desktop', onChange });
      const [desktop, , mobile] = getButtons(el);
      desktop.focus();
      keydown(desktop, 'End');
      expect(document.activeElement).toBe(mobile);
      expect(onChange).toHaveBeenLastCalledWith('mobile');
    });

    it('activates before moving focus, so an onChange side effect cannot strand focus on the old option', () => {
      const thief = document.createElement('button');
      document.body.appendChild(thief);
      const onChange = vi.fn(() => thief.focus());
      const { el } = render({ value: 'desktop', onChange });
      const [desktop, tablet] = getButtons(el);
      desktop.focus();
      keydown(desktop, 'ArrowRight');
      expect(onChange).toHaveBeenLastCalledWith('tablet');
      expect(document.activeElement).toBe(tablet);
      thief.remove();
    });
  });

  // ================================================================
  // Validation (DEV warnings)
  // ================================================================
  describe('Validation', () => {
    it('warns when ariaLabel is missing', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render({ value: 'desktop', ariaLabel: '' });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('`ariaLabel` is required')
      );
      spy.mockRestore();
    });

    it('warns when an item is missing ariaLabel', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render({
        value: 'desktop',
        items: [
          { value: 'desktop', icon: 'desktop', ariaLabel: '' },
          { value: 'tablet', icon: 'tablet', ariaLabel: 'Tablet' },
        ] as ReadonlyArray<IconGroupItem<Viewport>>,
      });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('missing ariaLabel')
      );
      spy.mockRestore();
    });

    it('warns on fewer than 2 items', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render({
        value: 'desktop',
        items: [
          { value: 'desktop', icon: 'desktop', ariaLabel: 'Desktop' },
        ] as ReadonlyArray<IconGroupItem<Viewport>>,
      });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('at least two items')
      );
      spy.mockRestore();
    });
  });

  // ================================================================
  // Destroy contract
  // ================================================================
  describe('Destroy contract', () => {
    it('removes children on destroy', () => {
      const { el, destroy } = render({ value: 'desktop' });
      expect(el.children.length).toBe(3);
      destroy();
      expect(el.children.length).toBe(0);
    });
  });

  // ================================================================
  // Accessibility — axe-core
  // ================================================================
  describe('Accessibility (axe-core)', () => {
    it('passes axe', async () => {
      const { container } = render({ value: 'desktop' });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });
  });

  // ================================================================
  // Disabled
  // ================================================================
  describe('Disabled', () => {
    it('reflects disabled on the group and every option', () => {
      const { el } = render({ value: 'desktop', disabled: true });
      expect(el.getAttribute('aria-disabled')).toBe('true');
      expect(el.dataset.disabled).toBe('true');
      for (const btn of getButtons(el)) expect(btn.disabled).toBe(true);
    });

    it('does not fire onChange on click when disabled', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'desktop', onChange, disabled: true });
      getButtons(el)[1].dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      expect(onChange).not.toHaveBeenCalled();
    });

    it('does not fire onChange on Arrow-key navigation when disabled', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'desktop', onChange, disabled: true });
      getButtons(el)[0].dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      );
      expect(onChange).not.toHaveBeenCalled();
    });

    it('toggles disabled reactively (aria/data-disabled presence + button.disabled)', () => {
      const disabled = signal(false);
      const { el } = render({ value: 'desktop', disabled: () => disabled() });
      // Enabled: presence-style markers are absent (not "false").
      expect(el.hasAttribute('aria-disabled')).toBe(false);
      expect(el.dataset.disabled).toBeUndefined();
      for (const btn of getButtons(el)) expect(btn.disabled).toBe(false);
      disabled.set(true);
      expect(el.getAttribute('aria-disabled')).toBe('true');
      expect(el.dataset.disabled).toBe('true');
      for (const btn of getButtons(el)) expect(btn.disabled).toBe(true);
    });

    it('still fires onChange when not disabled', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'desktop', onChange, disabled: false });
      getButtons(el)[1].dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      expect(onChange).toHaveBeenCalledWith('tablet');
    });
  });

  describe('Stray focus redirection', () => {
    it('redirects a non-gesture focus (restoration/automation) to the checked option', () => {
      const { el } = render({ value: () => 'mobile' as Viewport });
      const [desktop, , mobile] = getButtons(el);
      desktop.focus();
      expect(document.activeElement).toBe(mobile);
    });

    it('leaves focus alone when it follows a user gesture', () => {
      const { el } = render({ value: () => 'mobile' as Viewport });
      const [desktop] = getButtons(el);
      desktop.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      desktop.focus();
      expect(document.activeElement).toBe(desktop);
    });
  });
});
