import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { Icon, type IconProps } from '../src/atoms/content/icon/Icon';
import { ICON_SIZE_LEVELS } from '@pithyjs/design-system/iconography';
import { TEXT_COLORS } from '../src/shared/text';
import { registerIconSprite, clearIconRegistry } from '../src/icons/registry';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderIcon(props: IconProps = { label: 'test' }, content = true) {
  const {
    name = undefined,
    size = 'md',
    color = undefined,
    decorative = false,
    label = undefined,
  } = props;

  const result = content
    ? html`
        <Icon name="name" size="size" color="color" decorative="decorative" label="label">
          <svg viewBox="0 0 24 24"><path d="M12 2L2 22h20z"/></svg>
        </Icon>
      `
    : html`
        <Icon name="name" size="size" color="color" decorative="decorative" label="label" />
      `;

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

/** Get the root span rendered by Icon */
function getIconEl(container: HTMLElement): HTMLElement {
  const el = container.querySelector('span.ui-icon') as HTMLElement | null;
  if (!el)
    throw new Error("Icon did not render a <span class='ui-icon'> element");
  return el;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Icon> Content Component', () => {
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
    // @codex:example pithy.ui-kit.icon
    it('renders a <span> element with ui-icon class', () => {
      const { container } = renderIcon({ label: 'Test' });
      const el = getIconEl(container);
      expect(el.tagName).toBe('SPAN');
      expect(el.classList.contains('ui-icon')).toBe(true);
    });

    it('applies default size class u-icon-md', () => {
      const { container } = renderIcon({ label: 'Test' });
      const el = getIconEl(container);
      expect(el.classList.contains('u-icon-md')).toBe(true);
    });

    it('projects children (SVG content)', () => {
      const { container } = renderIcon({ label: 'Test' });
      const el = getIconEl(container);
      expect(el.querySelector('svg')).not.toBeNull();
    });
  });

  // ================================================================
  // Size variants
  // ================================================================
  describe('Size variants', () => {
    for (const size of ICON_SIZE_LEVELS) {
      // @codex:example pithy.ui-kit.icon
      it(`applies u-icon-${size} for size="${size}"`, () => {
        const { container } = renderIcon({ label: 'Test', size });
        const el = getIconEl(container);
        expect(el.classList.contains(`u-icon-${size}`)).toBe(true);
      });
    }
  });

  // ================================================================
  // Color variants
  // ================================================================
  describe('Color variants', () => {
    it('does not set data-color when color is undefined', () => {
      const { container } = renderIcon({ label: 'Test' });
      const el = getIconEl(container);
      expect(el.hasAttribute('data-color')).toBe(false);
    });

    for (const color of TEXT_COLORS) {
      it(`sets data-color="${color}"`, () => {
        const { container } = renderIcon({ label: 'Test', color });
        const el = getIconEl(container);
        expect(el.getAttribute('data-color')).toBe(color);
      });
    }
  });

  // ================================================================
  // Name attribute
  // ================================================================
  describe('Name attribute', () => {
    it('sets data-icon when name is provided', () => {
      const { container } = renderIcon({ label: 'Search', name: 'search' });
      const el = getIconEl(container);
      expect(el.getAttribute('data-icon')).toBe('search');
    });

    it('does not set data-icon when name is undefined', () => {
      const { container } = renderIcon({ label: 'Test' });
      const el = getIconEl(container);
      expect(el.hasAttribute('data-icon')).toBe(false);
    });

    it('trims whitespace from name', () => {
      const { container } = renderIcon({ label: 'Test', name: '  search  ' });
      const el = getIconEl(container);
      expect(el.getAttribute('data-icon')).toBe('search');
    });

    it('does not set data-icon when name is whitespace-only', () => {
      const { container } = renderIcon({ label: 'Test', name: '   ' });
      const el = getIconEl(container);
      expect(el.hasAttribute('data-icon')).toBe(false);
    });
  });

  // ================================================================
  // Accessibility — semantic icons
  // ================================================================
  describe('Semantic icons (decorative=false)', () => {
    // @codex:example pithy.ui-kit.icon
    it('sets role="img"', () => {
      const { container } = renderIcon({ label: 'Close' });
      const el = getIconEl(container);
      expect(el.getAttribute('role')).toBe('img');
    });

    it('sets aria-label from label prop', () => {
      const { container } = renderIcon({ label: 'Close dialog' });
      const el = getIconEl(container);
      expect(el.getAttribute('aria-label')).toBe('Close dialog');
    });

    it('does not set aria-hidden', () => {
      const { container } = renderIcon({ label: 'Close' });
      const el = getIconEl(container);
      expect(el.hasAttribute('aria-hidden')).toBe(false);
    });
  });

  // ================================================================
  // Accessibility — decorative icons
  // ================================================================
  describe('Decorative icons (decorative=true)', () => {
    // @codex:example pithy.ui-kit.icon
    it('sets aria-hidden="true"', () => {
      const { container } = renderIcon({ decorative: true });
      const el = getIconEl(container);
      expect(el.getAttribute('aria-hidden')).toBe('true');
    });

    it('sets role="none"', () => {
      const { container } = renderIcon({ decorative: true });
      const el = getIconEl(container);
      expect(el.getAttribute('role')).toBe('none');
    });

    it('does not set aria-label', () => {
      const { container } = renderIcon({ decorative: true });
      const el = getIconEl(container);
      expect(el.hasAttribute('aria-label')).toBe(false);
    });
  });

  // ================================================================
  // Content projection
  // ================================================================
  describe('Content projection', () => {
    it('renders without children', () => {
      const { container } = renderIcon({ label: 'Empty' }, false);
      const el = getIconEl(container);
      expect(el).toBeTruthy();
      expect(el.querySelector('svg')).toBeNull();
    });
  });

  // ================================================================
  // DEV validation
  // ================================================================
  describe('DEV validation', () => {
    let warnSpy: ReturnType<typeof vi.spyOn>;
    let originalEnv: unknown;

    beforeEach(() => {
      originalEnv = (import.meta as any).env;
      (import.meta as any).env = { DEV: true };
      warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      warnSpy.mockRestore();
      (import.meta as any).env = originalEnv;
    });

    it('warns on invalid size and falls back to md', () => {
      const { container } = renderIcon({ label: 'Test', size: 'huge' as any });
      const el = getIconEl(container);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid size: "huge"')
      );
      expect(el.classList.contains('u-icon-md')).toBe(true);
    });

    it('warns on invalid color and ignores', () => {
      renderIcon({ label: 'Test', color: 'rainbow' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid color: "rainbow"')
      );
    });

    it('warns when semantic icon has no label', () => {
      const { container } = renderIcon({ label: '' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('requires a label')
      );
      // Should NOT set role="img" without aria-label (broken ARIA state)
      const el = getIconEl(container);
      expect(el.hasAttribute('role')).toBe(false);
      expect(el.hasAttribute('aria-label')).toBe(false);
    });

    it('warns when semantic icon has whitespace-only label', () => {
      const { container } = renderIcon({ label: '   ' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('requires a label')
      );
      // Should NOT set role="img" without aria-label (broken ARIA state)
      const el = getIconEl(container);
      expect(el.hasAttribute('role')).toBe(false);
      expect(el.hasAttribute('aria-label')).toBe(false);
    });

    it('warns when decorative icon has a label', () => {
      renderIcon({ decorative: true, label: 'Unnecessary' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Decorative icon has a label')
      );
    });

    it('does not warn for valid semantic icon', () => {
      renderIcon({ label: 'Valid', size: 'lg', color: 'primary' });
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('does not warn for valid decorative icon', () => {
      renderIcon({ decorative: true, size: 'sm' });
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('removes children on destroy', () => {
      const { container, destroy } = renderIcon({ label: 'Test' });
      const el = getIconEl(container);
      expect(el.querySelector('svg')).not.toBeNull();
      destroy();
      expect(el.children.length).toBe(0);
    });
  });

  // ================================================================
  // Reactive name (sprite-driven)
  // ================================================================
  describe('Reactive name', () => {
    beforeEach(() => {
      clearIconRegistry();
      registerIconSprite('/sprite.svg', ['sun', 'moon']);
    });

    afterEach(() => {
      clearIconRegistry();
    });

    it('mounts the initial sprite svg from a getter', () => {
      const name = signal('sun');
      const { el, destroy } = Icon({
        name: () => name(),
        decorative: true,
      });
      const root = el as HTMLElement;
      const useEl = root.querySelector('use');
      expect(useEl?.getAttribute('href')).toBe('/sprite.svg#sun');
      expect(root.getAttribute('data-icon')).toBe('sun');
      destroy();
    });

    it('swaps the sprite svg when the signal changes', () => {
      const name = signal('sun');
      const { el, destroy } = Icon({
        name: () => name(),
        decorative: true,
      });
      const root = el as HTMLElement;

      name.set('moon');
      const useEl = root.querySelector('use');
      expect(useEl?.getAttribute('href')).toBe('/sprite.svg#moon');
      expect(root.getAttribute('data-icon')).toBe('moon');
      destroy();
    });

    it('does not rebuild the svg when the signal fires with the same name', () => {
      const name = signal('sun');
      const { el, destroy } = Icon({
        name: () => name(),
        decorative: true,
      });
      const root = el as HTMLElement;
      const initialSvg = root.querySelector('svg');
      expect(initialSvg).not.toBeNull();

      name.set('sun');
      expect(root.querySelector('svg')).toBe(initialSvg);
      destroy();
    });

    it('disposes the effect on destroy — later signal updates do not touch the dom', () => {
      const name = signal('sun');
      const { el, destroy } = Icon({
        name: () => name(),
        decorative: true,
      });
      const root = el as HTMLElement;
      destroy();
      expect(root.children.length).toBe(0);

      // After destroy, signal updates should not re-mount any svg.
      name.set('moon');
      expect(root.children.length).toBe(0);
    });
  });
});
