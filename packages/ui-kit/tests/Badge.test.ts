// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { Badge, type BadgeProps } from '../src/atoms/content/badge/Badge';
import { BADGE_VARIANTS } from '../src/shared/badge';
import { SEMANTIC_COLORS, CONTROL_SIZES } from '../src/shared/types';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderBadge(props: BadgeProps = {}, text?: string) {
  const {
    color = undefined,
    size = undefined,
    variant = undefined,
    dot = false,
    pulse = false,
    label = undefined,
  } = props;

  const result = text
    ? html`
        <Badge color="color" size="size" variant="variant" dot="dot" pulse="pulse" label="label">
          ${text}
        </Badge>
      `
    : html`
        <Badge color="color" size="size" variant="variant" dot="dot" pulse="pulse" label="label" />
      `;

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getBadgeEl(container: HTMLElement): HTMLElement {
  const el = container.querySelector('span.ui-badge') as HTMLElement | null;
  if (!el)
    throw new Error("Badge did not render a <span class='ui-badge'> element");
  return el;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Badge> Content Component', () => {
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
    // @codex:example pithy.ui-kit.badge
    it('renders a <span> element with ui-badge class', () => {
      const { container } = renderBadge({}, 'Active');
      const el = getBadgeEl(container);
      expect(el.tagName).toBe('SPAN');
      expect(el.classList.contains('ui-badge')).toBe(true);
    });

    it('applies default data attributes (color=primary, size=md, variant=filled)', () => {
      const { container } = renderBadge({}, 'Active');
      const el = getBadgeEl(container);
      expect(el.getAttribute('data-color')).toBe('primary');
      expect(el.getAttribute('data-size')).toBe('md');
      expect(el.getAttribute('data-variant')).toBe('filled');
    });

    it('projects text content', () => {
      const { container } = renderBadge({}, 'Active');
      const el = getBadgeEl(container);
      expect(el.textContent?.trim()).toBe('Active');
    });
  });

  // ================================================================
  // Color variants
  // ================================================================
  describe('Color variants', () => {
    for (const color of SEMANTIC_COLORS) {
      // @codex:example pithy.ui-kit.badge
      it(`applies data-color="${color}"`, () => {
        const { container } = renderBadge({ color }, 'Label');
        const el = getBadgeEl(container);
        expect(el.getAttribute('data-color')).toBe(color);
      });
    }

    it('updates data-color reactively from a signal accessor', () => {
      const color = signal<(typeof SEMANTIC_COLORS)[number]>('success');
      const { el, destroy } = Badge({
        dot: true,
        label: '',
        color: () => color(),
      });
      const badge = el as HTMLElement;
      expect(badge.getAttribute('data-color')).toBe('success');
      color.set('danger');
      expect(badge.getAttribute('data-color')).toBe('danger');
      destroy();
    });
  });

  // ================================================================
  // Size variants
  // ================================================================
  describe('Size variants', () => {
    for (const size of CONTROL_SIZES) {
      // @codex:example pithy.ui-kit.badge
      it(`applies data-size="${size}"`, () => {
        const { container } = renderBadge({ size }, 'Label');
        const el = getBadgeEl(container);
        expect(el.getAttribute('data-size')).toBe(size);
      });
    }
  });

  // ================================================================
  // Display variants
  // ================================================================
  describe('Display variants', () => {
    for (const variant of BADGE_VARIANTS) {
      // @codex:example pithy.ui-kit.badge
      it(`applies data-variant="${variant}"`, () => {
        const { container } = renderBadge({ variant }, 'Label');
        const el = getBadgeEl(container);
        expect(el.getAttribute('data-variant')).toBe(variant);
      });
    }
  });

  // ================================================================
  // Dot mode
  // ================================================================
  describe('Dot mode', () => {
    // @codex:example pithy.ui-kit.badge
    it('adds ui-badge-dot class', () => {
      const { container } = renderBadge({ dot: true, label: 'Unread' });
      const el = getBadgeEl(container);
      expect(el.classList.contains('ui-badge-dot')).toBe(true);
    });

    it("sets role='status' for live-region semantics", () => {
      const { container } = renderBadge({ dot: true, label: 'Unread' });
      const el = getBadgeEl(container);
      expect(el.getAttribute('role')).toBe('status');
    });

    it('sets aria-label from label prop', () => {
      const { container } = renderBadge({
        dot: true,
        label: '3 unread messages',
      });
      const el = getBadgeEl(container);
      expect(el.getAttribute('aria-label')).toBe('3 unread messages');
    });

    it('renders no text content', () => {
      const { container } = renderBadge({ dot: true, label: 'Unread' });
      const el = getBadgeEl(container);
      expect(el.textContent?.trim()).toBe('');
    });

    it('sets aria-hidden when dot has no label', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderBadge({ dot: true });
      const el = getBadgeEl(container);
      expect(el.getAttribute('aria-hidden')).toBe('true');
      expect(el.hasAttribute('role')).toBe(false);
      spy.mockRestore();
    });

    it('treats whitespace-only label as missing (aria-hidden)', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderBadge({ dot: true, label: '   ' });
      const el = getBadgeEl(container);
      expect(el.getAttribute('aria-hidden')).toBe('true');
      expect(el.hasAttribute('role')).toBe(false);
      spy.mockRestore();
    });

    it('ignores children content in dot mode', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderBadge(
        { dot: true, label: 'Unread' },
        'Should be ignored'
      );
      const el = getBadgeEl(container);
      expect(el.textContent?.trim()).toBe('');
      expect(el.childNodes.length).toBe(0);
      spy.mockRestore();
    });
  });

  // ================================================================
  // Pulse animation
  // ================================================================
  describe('Pulse animation', () => {
    it('adds ui-badge-pulse class when pulse is true', () => {
      const { container } = renderBadge({
        dot: true,
        pulse: true,
        label: 'Live',
      });
      const el = getBadgeEl(container);
      expect(el.classList.contains('ui-badge-pulse')).toBe(true);
    });

    it('does not add ui-badge-pulse class by default', () => {
      const { container } = renderBadge({ dot: true, label: 'Offline' });
      const el = getBadgeEl(container);
      expect(el.classList.contains('ui-badge-pulse')).toBe(false);
    });

    it('ignores pulse on non-dot badges', () => {
      const { container } = renderBadge({ pulse: true }, 'Label');
      const el = getBadgeEl(container);
      expect(el.classList.contains('ui-badge-pulse')).toBe(false);
    });
  });

  // ================================================================
  // Accessibility — label prop
  // ================================================================
  describe('Label prop', () => {
    it('sets aria-label on text badge when label is provided', () => {
      const { container } = renderBadge({ label: 'Status: active' }, 'Active');
      const el = getBadgeEl(container);
      expect(el.getAttribute('aria-label')).toBe('Status: active');
    });

    it('does not set aria-label on text badge without label', () => {
      const { container } = renderBadge({}, 'Active');
      const el = getBadgeEl(container);
      expect(el.hasAttribute('aria-label')).toBe(false);
    });

    it('does not set role on text badges (visible text is accessible name)', () => {
      const { container } = renderBadge({}, 'Active');
      const el = getBadgeEl(container);
      expect(el.hasAttribute('role')).toBe(false);
    });

    it('does not set role on text badge even when label is provided', () => {
      const { container } = renderBadge({ label: 'Status: active' }, 'Active');
      const el = getBadgeEl(container);
      expect(el.hasAttribute('role')).toBe(false);
      expect(el.getAttribute('aria-label')).toBe('Status: active');
    });
  });

  // ================================================================
  // Validation (DEV warnings)
  // ================================================================
  describe('Validation', () => {
    it('warns on invalid color and falls back to primary', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderBadge({ color: 'nope' as any }, 'Label');
      const el = getBadgeEl(container);
      expect(el.getAttribute('data-color')).toBe('primary');
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid color')
      );
      spy.mockRestore();
    });

    it('warns on invalid size and falls back to md', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderBadge({ size: 'xl' as any }, 'Label');
      const el = getBadgeEl(container);
      expect(el.getAttribute('data-size')).toBe('md');
      expect(spy).toHaveBeenCalledWith(expect.stringContaining('Invalid size'));
      spy.mockRestore();
    });

    it('warns on invalid variant and falls back to filled', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderBadge({ variant: 'nope' as any }, 'Label');
      const el = getBadgeEl(container);
      expect(el.getAttribute('data-variant')).toBe('filled');
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid variant')
      );
      spy.mockRestore();
    });

    it('warns when dot mode has no label', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderBadge({ dot: true });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('Dot mode needs a label')
      );
      spy.mockRestore();
    });

    it('does not warn for an explicit decorative dot (label="")', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderBadge({ dot: true, label: '' });
      const el = getBadgeEl(container);
      expect(el.getAttribute('aria-hidden')).toBe('true');
      expect(el.hasAttribute('role')).toBe(false);
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    it('warns when pulse is set without dot mode', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderBadge({ pulse: true }, 'Label');
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('pulse has no effect without dot')
      );
      spy.mockRestore();
    });

    it('warns when size is set on a dot badge', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderBadge({ dot: true, size: 'sm', label: 'Status' });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('size has no effect in dot mode')
      );
      spy.mockRestore();
    });
  });

  // ================================================================
  // Destroy contract
  // ================================================================
  describe('Destroy contract', () => {
    it('cleans up DOM on destroy()', () => {
      const { container, destroy } = renderBadge({}, 'Active');
      const el = getBadgeEl(container);
      expect(el.textContent?.trim()).toBe('Active');
      destroy();
      expect(el.childNodes.length).toBe(0);
    });
  });

  // ================================================================
  // Accessibility — axe-core
  // ================================================================
  describe('Accessibility (axe-core)', () => {
    it('text badge passes axe', async () => {
      const { container } = renderBadge({ color: 'success' }, 'Active');
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('outline badge passes axe', async () => {
      const { container } = renderBadge(
        { variant: 'outline', color: 'info' },
        'Beta'
      );
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('subtle badge passes axe', async () => {
      const { container } = renderBadge(
        { variant: 'subtle', color: 'warning' },
        'Pending'
      );
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('dot badge with label passes axe', async () => {
      const { container } = renderBadge({
        dot: true,
        color: 'danger',
        label: '3 unread messages',
      });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('all color variants pass axe', async () => {
      for (const color of SEMANTIC_COLORS) {
        document.body.innerHTML = '';
        const { container } = renderBadge({ color }, 'Label');
        const results = await axe(container);
        expect(results.violations).toEqual([]);
      }
    });

    it('all size variants pass axe', async () => {
      for (const size of CONTROL_SIZES) {
        document.body.innerHTML = '';
        const { container } = renderBadge({ size }, 'Label');
        const results = await axe(container);
        expect(results.violations).toEqual([]);
      }
    });
  });

  describe('Reactive content props', () => {
    it('updates text node when text signal changes', () => {
      const label = signal('New');
      const { el, destroy } = Badge({ text: () => label() });
      const badge = el as HTMLElement;
      document.body.appendChild(badge);

      expect(badge.textContent).toBe('New');
      label.set('Active');
      expect(badge.textContent).toBe('Active');
      destroy();
    });

    it('mounts and unmounts iconStart based on signal', () => {
      const iconName = signal<string | undefined>('star');
      const { el, destroy } = Badge({
        iconStart: () => iconName(),
        text: 'Pro',
      });
      const badge = el as HTMLElement;
      document.body.appendChild(badge);

      expect(badge.querySelectorAll('.ui-icon').length).toBe(1);
      iconName.set(undefined);
      expect(badge.querySelectorAll('.ui-icon').length).toBe(0);
      iconName.set('heart');
      expect(badge.querySelectorAll('.ui-icon').length).toBe(1);
      destroy();
    });
  });
});
