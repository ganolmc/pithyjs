import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { html } from '@pithyjs/core';
import {
  SmartContainer,
  type SmartContainerProps,
} from '../src/layout/SmartContainer';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderSmartContainer(props: SmartContainerProps = {}) {
  const {
    recipe = 'auto-grid',
    minItem,
    gap = 'md',
    density = 'normal',
    align,
    justify,
    lanes = 3,
    as,
  } = props;

  const result = html`
    <SmartContainer recipe="recipe" minItem="minItem" gap="gap" density="density" align="align" justify="justify" lanes="lanes" as="as">
      <p class="child">Item A</p>
      <p class="child">Item B</p>
      <p class="child">Item C</p>
    </SmartContainer>
  `;

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

/** Get the outer element (u-container-inline) */
function getOuter(container: HTMLElement): HTMLElement {
  const el = container.firstElementChild as HTMLElement;
  if (!el) throw new Error('SmartContainer did not render an outer element');
  return el;
}

/** Get the inner element (recipe layout) */
function getInner(container: HTMLElement): HTMLElement {
  const outer = getOuter(container);
  const inner = outer.firstElementChild as HTMLElement;
  if (!inner) throw new Error('SmartContainer did not render an inner element');
  return inner;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<SmartContainer> Layout Component', () => {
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
    // @codex:example pithy.ui-kit.smart-container
    it('renders with double-nesting: outer u-container-inline + inner layout', () => {
      const { container } = renderSmartContainer();
      const outer = getOuter(container);
      expect(outer.classList.contains('u-container-inline')).toBe(true);
      const inner = getInner(container);
      expect(inner).toBeDefined();
    });

    it('returns a valid { el, destroy } result', () => {
      const result = renderSmartContainer();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });

    it('renders children inside the inner element', () => {
      const { container } = renderSmartContainer();
      const inner = getInner(container);
      const children = inner.querySelectorAll('.child');
      expect(children.length).toBe(3);
      expect(children[0].textContent?.trim()).toBe('Item A');
      expect(children[1].textContent?.trim()).toBe('Item B');
      expect(children[2].textContent?.trim()).toBe('Item C');
    });

    it('defaults to auto-grid recipe', () => {
      const { container } = renderSmartContainer();
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid')).toBe(true);
      expect(inner.classList.contains('u-grid-auto-fit')).toBe(true);
    });
  });

  // ================================================================
  // Recipe: auto-grid
  // ================================================================
  describe('Recipe: auto-grid', () => {
    // @codex:example pithy.ui-kit.smart-container
    it('applies u-grid and u-grid-auto-fit classes', () => {
      const { container } = renderSmartContainer({ recipe: 'auto-grid' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid')).toBe(true);
      expect(inner.classList.contains('u-grid-auto-fit')).toBe(true);
    });

    it('sets --grid-auto-min CSS variable from minItem', () => {
      const { container } = renderSmartContainer({
        recipe: 'auto-grid',
        minItem: '14rem',
      });
      const inner = getInner(container);
      expect(inner.style.getPropertyValue('--grid-auto-min')).toBe('14rem');
    });

    it('does not set --grid-auto-min when minItem is not provided', () => {
      const { container } = renderSmartContainer({ recipe: 'auto-grid' });
      const inner = getInner(container);
      expect(inner.style.getPropertyValue('--grid-auto-min')).toBe('');
    });

    it('accepts px values for minItem', () => {
      const { container } = renderSmartContainer({
        recipe: 'auto-grid',
        minItem: '250px',
      });
      const inner = getInner(container);
      expect(inner.style.getPropertyValue('--grid-auto-min')).toBe('250px');
    });

    it('includes u-sc-child-span for child controls', () => {
      const { container } = renderSmartContainer({ recipe: 'auto-grid' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-sc-child-span')).toBe(true);
    });
  });

  // ================================================================
  // Recipe: stack-to-row
  // ================================================================
  describe('Recipe: stack-to-row', () => {
    // @codex:example pithy.ui-kit.smart-container
    it('applies u-sc-stack-to-row class', () => {
      const { container } = renderSmartContainer({ recipe: 'stack-to-row' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-sc-stack-to-row')).toBe(true);
    });

    it('does not apply u-grid classes', () => {
      const { container } = renderSmartContainer({ recipe: 'stack-to-row' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid')).toBe(false);
    });

    it('does not include u-sc-child-span (flex recipe)', () => {
      const { container } = renderSmartContainer({ recipe: 'stack-to-row' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-sc-child-span')).toBe(false);
    });
  });

  // ================================================================
  // Recipe: row-wrap
  // ================================================================
  describe('Recipe: row-wrap', () => {
    it('applies u-flex and u-flex-wrap classes', () => {
      const { container } = renderSmartContainer({ recipe: 'row-wrap' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-flex')).toBe(true);
      expect(inner.classList.contains('u-flex-wrap')).toBe(true);
    });

    it('does not apply grid classes', () => {
      const { container } = renderSmartContainer({ recipe: 'row-wrap' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid')).toBe(false);
    });

    it('does not include u-sc-child-span (flex recipe)', () => {
      const { container } = renderSmartContainer({ recipe: 'row-wrap' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-sc-child-span')).toBe(false);
    });
  });

  // ================================================================
  // Recipe: sidebar
  // ================================================================
  describe('Recipe: sidebar', () => {
    it('applies u-sc-sidebar class', () => {
      const { container } = renderSmartContainer({ recipe: 'sidebar' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-sc-sidebar')).toBe(true);
    });

    it('does not apply u-flex or u-grid-auto-fit', () => {
      const { container } = renderSmartContainer({ recipe: 'sidebar' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-flex')).toBe(false);
      expect(inner.classList.contains('u-grid-auto-fit')).toBe(false);
    });

    it('includes u-sc-child-span for child controls', () => {
      const { container } = renderSmartContainer({ recipe: 'sidebar' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-sc-child-span')).toBe(true);
    });
  });

  // ================================================================
  // Recipe: equal-cards
  // ================================================================
  describe('Recipe: equal-cards', () => {
    // @codex:example pithy.ui-kit.smart-container
    it('applies u-grid and u-items-stretch classes', () => {
      const { container } = renderSmartContainer({ recipe: 'equal-cards' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid')).toBe(true);
      expect(inner.classList.contains('u-items-stretch')).toBe(true);
    });

    it('omits u-items-stretch when align is explicitly set', () => {
      const { container } = renderSmartContainer({
        recipe: 'equal-cards',
        align: 'start',
      });
      const inner = getInner(container);
      expect(inner.classList.contains('u-items-stretch')).toBe(false);
      expect(inner.classList.contains('u-items-start')).toBe(true);
    });

    it('defaults to 3 lanes (base-1, sm-2, md-3)', () => {
      const { container } = renderSmartContainer({ recipe: 'equal-cards' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid-cols-1')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-sm-2')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-md-3')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-lg-4')).toBe(false);
    });

    it('applies lanes=2 classes (base-1, sm-2)', () => {
      const { container } = renderSmartContainer({
        recipe: 'equal-cards',
        lanes: 2,
      });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid-cols-1')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-sm-2')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-md-3')).toBe(false);
    });

    it('applies lanes=4 classes (base-1, sm-2, md-3, lg-4)', () => {
      const { container } = renderSmartContainer({
        recipe: 'equal-cards',
        lanes: 4,
      });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid-cols-1')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-sm-2')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-md-3')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-lg-4')).toBe(true);
    });

    it('applies lanes=5 classes (adds xl-5)', () => {
      const { container } = renderSmartContainer({
        recipe: 'equal-cards',
        lanes: 5,
      });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid-cols-xl-5')).toBe(true);
    });

    it('applies lanes=6 classes (lg-5, xl-6 — avoids 4→6 jump)', () => {
      const { container } = renderSmartContainer({
        recipe: 'equal-cards',
        lanes: 6,
      });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid-cols-lg-5')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-xl-6')).toBe(true);
      // Should NOT have lg-4 (that would cause a 4→6 jump at xl)
      expect(inner.classList.contains('u-grid-cols-lg-4')).toBe(false);
    });

    it('clamps lanes below 2 to 2', () => {
      const { container } = renderSmartContainer({
        recipe: 'equal-cards',
        lanes: 1,
      });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid-cols-sm-2')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-md-3')).toBe(false);
    });

    it('clamps lanes above 6 to 6 (uses lg-5, xl-6)', () => {
      const { container } = renderSmartContainer({
        recipe: 'equal-cards',
        lanes: 10,
      });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid-cols-lg-5')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-xl-6')).toBe(true);
    });

    it('includes u-sc-child-span for child controls', () => {
      const { container } = renderSmartContainer({ recipe: 'equal-cards' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-sc-child-span')).toBe(true);
    });
  });

  // ================================================================
  // Gap
  // ================================================================
  describe('Gap', () => {
    it('applies u-gap-md by default', () => {
      const { container } = renderSmartContainer();
      const inner = getInner(container);
      expect(inner.classList.contains('u-gap-md')).toBe(true);
    });

    const gapSizes = ['0', 'xs', 'sm', 'md', 'lg', 'xl'] as const;
    for (const size of gapSizes) {
      it(`applies u-gap-${size}`, () => {
        const { container } = renderSmartContainer({ gap: size });
        const inner = getInner(container);
        expect(inner.classList.contains(`u-gap-${size}`)).toBe(true);
      });
    }
  });

  // ================================================================
  // Density
  // ================================================================
  describe('Density', () => {
    // @codex:example pithy.ui-kit.smart-container
    it('sets --space-density-ratio to 1 for normal density (default)', () => {
      const { container } = renderSmartContainer();
      const outer = getOuter(container);
      expect(outer.style.getPropertyValue('--space-density-ratio')).toBe('1');
    });

    it('sets --space-density-ratio to 0.9 for compact density', () => {
      const { container } = renderSmartContainer({ density: 'compact' });
      const outer = getOuter(container);
      expect(outer.style.getPropertyValue('--space-density-ratio')).toBe('0.9');
    });

    it('sets --space-density-ratio to 1.25 for relaxed density', () => {
      const { container } = renderSmartContainer({ density: 'relaxed' });
      const outer = getOuter(container);
      expect(outer.style.getPropertyValue('--space-density-ratio')).toBe(
        '1.25'
      );
    });
  });

  // ================================================================
  // Align / Justify
  // ================================================================
  describe('Align / Justify', () => {
    it('applies u-items-* when align is set', () => {
      const { container } = renderSmartContainer({ align: 'center' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-items-center')).toBe(true);
    });

    it('applies u-justify-* when justify is set', () => {
      const { container } = renderSmartContainer({ justify: 'between' });
      const inner = getInner(container);
      expect(inner.classList.contains('u-justify-between')).toBe(true);
    });

    it('does not add align/justify classes when not set', () => {
      const { container } = renderSmartContainer();
      const inner = getInner(container);
      const hasAlign = Array.from(inner.classList).some(
        c => c.startsWith('u-items-') && c !== 'u-items-stretch'
      );
      const hasJustify = Array.from(inner.classList).some(c =>
        c.startsWith('u-justify-')
      );
      expect(hasAlign).toBe(false);
      expect(hasJustify).toBe(false);
    });

    it('applies all alignment values', () => {
      const values = ['start', 'center', 'end', 'stretch', 'baseline'] as const;
      for (const val of values) {
        const { container, destroy } = renderSmartContainer({ align: val });
        const inner = getInner(container);
        expect(inner.classList.contains(`u-items-${val}`)).toBe(true);
        destroy();
        document.body.innerHTML = '';
      }
    });

    it('applies all justify values', () => {
      const values = [
        'start',
        'end',
        'center',
        'between',
        'around',
        'evenly',
      ] as const;
      for (const val of values) {
        const { container, destroy } = renderSmartContainer({ justify: val });
        const inner = getInner(container);
        expect(inner.classList.contains(`u-justify-${val}`)).toBe(true);
        destroy();
        document.body.innerHTML = '';
      }
    });
  });

  // ================================================================
  // as prop (custom element)
  // ================================================================
  describe('as prop', () => {
    it('renders a <div> by default', () => {
      const result = SmartContainer();
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      expect(container.firstElementChild!.tagName).toBe('DIV');
      result.destroy();
    });

    it("renders a <section> when as='section'", () => {
      const result = SmartContainer({ as: 'section' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      expect(container.firstElementChild!.tagName).toBe('SECTION');
      result.destroy();
    });

    it("renders a <main> when as='main'", () => {
      const result = SmartContainer({ as: 'main' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      expect(container.firstElementChild!.tagName).toBe('MAIN');
      result.destroy();
    });

    it('preserves u-container-inline on custom element', () => {
      const result = SmartContainer({ as: 'nav' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const el = container.firstElementChild!;
      expect(el.tagName).toBe('NAV');
      expect(el.classList.contains('u-container-inline')).toBe(true);
      result.destroy();
    });
  });

  // ================================================================
  // Child controls (data-span, data-collapse)
  // ================================================================
  describe('Child controls', () => {
    it('includes u-sc-child-collapse on all recipes', () => {
      const recipes = [
        'auto-grid',
        'stack-to-row',
        'row-wrap',
        'sidebar',
        'equal-cards',
      ] as const;
      for (const recipe of recipes) {
        const { container, destroy } = renderSmartContainer({ recipe });
        const inner = getInner(container);
        expect(inner.classList.contains('u-sc-child-collapse')).toBe(true);
        destroy();
        document.body.innerHTML = '';
      }
    });

    it('includes u-sc-child-span only on grid-based recipes', () => {
      const gridRecipes = ['auto-grid', 'sidebar', 'equal-cards'] as const;
      for (const recipe of gridRecipes) {
        const { container, destroy } = renderSmartContainer({ recipe });
        const inner = getInner(container);
        expect(inner.classList.contains('u-sc-child-span')).toBe(true);
        destroy();
        document.body.innerHTML = '';
      }

      const flexRecipes = ['stack-to-row', 'row-wrap'] as const;
      for (const recipe of flexRecipes) {
        const { container, destroy } = renderSmartContainer({ recipe });
        const inner = getInner(container);
        expect(inner.classList.contains('u-sc-child-span')).toBe(false);
        destroy();
        document.body.innerHTML = '';
      }
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('cleans up DOM on destroy()', () => {
      const { container, destroy } = renderSmartContainer();
      expect(getOuter(container)).toBeDefined();
      destroy();
      // Inner and children should be cleaned up
      const outer = container.firstElementChild as HTMLElement;
      expect(outer.children.length).toBe(0);
    });

    it('cleans up inner element children on destroy()', () => {
      const { container, destroy } = renderSmartContainer();
      const inner = getInner(container);
      expect(inner.querySelectorAll('.child').length).toBe(3);
      destroy();
      expect(inner.querySelectorAll('.child').length).toBe(0);
    });
  });

  // ================================================================
  // DEV validation
  // ================================================================
  describe('DEV validation', () => {
    it('warns on invalid recipe value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSmartContainer({ recipe: 'invalid' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          '[<SmartContainer>] Invalid recipe value: "invalid"'
        )
      );
      warnSpy.mockRestore();
    });

    it('falls back to auto-grid for invalid recipe', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderSmartContainer({ recipe: 'bad' as any });
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid')).toBe(true);
      expect(inner.classList.contains('u-grid-auto-fit')).toBe(true);
      vi.restoreAllMocks();
    });

    it('warns on invalid gap value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSmartContainer({ gap: 'huge' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<SmartContainer>] Invalid gap value: "huge"')
      );
      warnSpy.mockRestore();
    });

    it('falls back to md for invalid gap', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderSmartContainer({ gap: 'bad' as any });
      const inner = getInner(container);
      expect(inner.classList.contains('u-gap-md')).toBe(true);
      vi.restoreAllMocks();
    });

    it('warns on invalid density value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSmartContainer({ density: 'extra-compact' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          '[<SmartContainer>] Invalid density value: "extra-compact"'
        )
      );
      warnSpy.mockRestore();
    });

    it('warns on invalid align value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSmartContainer({ align: 'middle' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          '[<SmartContainer>] Invalid align value: "middle"'
        )
      );
      warnSpy.mockRestore();
    });

    it('warns on invalid justify value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSmartContainer({ justify: 'space' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          '[<SmartContainer>] Invalid justify value: "space"'
        )
      );
      warnSpy.mockRestore();
    });

    it('warns when lanes is used with non-equal-cards recipe', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSmartContainer({ recipe: 'auto-grid', lanes: 4 });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('lanes prop is only used')
      );
      warnSpy.mockRestore();
    });

    it('warns when minItem is used with non-auto-grid recipe', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSmartContainer({ recipe: 'sidebar', minItem: '200px' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('minItem prop is only used')
      );
      warnSpy.mockRestore();
    });

    it('warns when minItem has a suspicious CSS value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSmartContainer({ recipe: 'auto-grid', minItem: '1fr' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Suspicious minItem value')
      );
      warnSpy.mockRestore();
    });

    it('does not warn for valid minItem CSS lengths', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSmartContainer({ recipe: 'auto-grid', minItem: '14rem' });
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Combined props
  // ================================================================
  describe('Combined props', () => {
    // @codex:example pithy.ui-kit.smart-container
    it('applies recipe + gap + align + justify together', () => {
      const { container } = renderSmartContainer({
        recipe: 'row-wrap',
        gap: 'lg',
        align: 'center',
        justify: 'between',
      });
      const inner = getInner(container);
      expect(inner.classList.contains('u-flex')).toBe(true);
      expect(inner.classList.contains('u-flex-wrap')).toBe(true);
      expect(inner.classList.contains('u-gap-lg')).toBe(true);
      expect(inner.classList.contains('u-items-center')).toBe(true);
      expect(inner.classList.contains('u-justify-between')).toBe(true);
    });

    it('applies equal-cards with custom lanes + density + gap', () => {
      const { container } = renderSmartContainer({
        recipe: 'equal-cards',
        lanes: 4,
        density: 'compact',
        gap: 'sm',
      });
      const outer = getOuter(container);
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid')).toBe(true);
      expect(inner.classList.contains('u-grid-cols-lg-4')).toBe(true);
      expect(inner.classList.contains('u-gap-sm')).toBe(true);
      expect(outer.style.getPropertyValue('--space-density-ratio')).toBe('0.9');
    });

    it('applies auto-grid with minItem + density + align', () => {
      const { container } = renderSmartContainer({
        recipe: 'auto-grid',
        minItem: '300px',
        density: 'relaxed',
        align: 'start',
      });
      const outer = getOuter(container);
      const inner = getInner(container);
      expect(inner.classList.contains('u-grid-auto-fit')).toBe(true);
      expect(inner.style.getPropertyValue('--grid-auto-min')).toBe('300px');
      expect(outer.style.getPropertyValue('--space-density-ratio')).toBe(
        '1.25'
      );
      expect(inner.classList.contains('u-items-start')).toBe(true);
    });
  });

  // ================================================================
  // Nested SmartContainers
  // ================================================================
  describe('Nested SmartContainers', () => {
    it('inner container can override density independently', () => {
      const outer = SmartContainer({ density: 'compact' });
      const inner = SmartContainer({ density: 'relaxed' });

      const wrapper = document.createElement('div');
      // Place inner inside outer's layout
      const outerEl = outer.el as HTMLElement;
      const outerInner = outerEl.firstElementChild as HTMLElement;
      outerInner.appendChild(inner.el);
      wrapper.appendChild(outerEl);
      document.body.appendChild(wrapper);

      const outerContainer = wrapper.firstElementChild as HTMLElement;
      const innerContainer = outerContainer.querySelector(
        '.u-container-inline .u-container-inline'
      ) as HTMLElement;

      expect(
        outerContainer.style.getPropertyValue('--space-density-ratio')
      ).toBe('0.9');
      expect(innerContainer).not.toBeNull();
      expect(
        innerContainer.style.getPropertyValue('--space-density-ratio')
      ).toBe('1.25');

      inner.destroy();
      outer.destroy();
    });

    it('nested normal density explicitly resets --space-density-ratio to 1', () => {
      const outer = SmartContainer({ density: 'compact' });
      const inner = SmartContainer({ density: 'normal' });

      const wrapper = document.createElement('div');
      const outerEl = outer.el as HTMLElement;
      const outerInner = outerEl.firstElementChild as HTMLElement;
      outerInner.appendChild(inner.el);
      wrapper.appendChild(outerEl);
      document.body.appendChild(wrapper);

      const outerContainer = wrapper.firstElementChild as HTMLElement;
      const innerContainer = outerContainer.querySelector(
        '.u-container-inline .u-container-inline'
      ) as HTMLElement;

      // Outer has compact density
      expect(
        outerContainer.style.getPropertyValue('--space-density-ratio')
      ).toBe('0.9');
      // Inner normal density explicitly resets to 1 (prevents inheriting parent's compact ratio)
      expect(innerContainer).not.toBeNull();
      expect(
        innerContainer.style.getPropertyValue('--space-density-ratio')
      ).toBe('1');

      inner.destroy();
      outer.destroy();
    });

    it('nested containers can use different recipes', () => {
      const outer = SmartContainer({ recipe: 'auto-grid', gap: 'lg' });
      const inner = SmartContainer({
        recipe: 'equal-cards',
        lanes: 4,
        gap: 'sm',
      });

      const wrapper = document.createElement('div');
      const outerEl = outer.el as HTMLElement;
      const outerInner = outerEl.firstElementChild as HTMLElement;
      outerInner.appendChild(inner.el);
      wrapper.appendChild(outerEl);
      document.body.appendChild(wrapper);

      const outerLayout = wrapper.querySelector(
        '.u-grid-auto-fit'
      ) as HTMLElement;
      const innerLayout = wrapper.querySelector(
        '.u-grid-cols-lg-4'
      ) as HTMLElement;

      expect(outerLayout).not.toBeNull();
      expect(outerLayout.classList.contains('u-gap-lg')).toBe(true);
      expect(innerLayout).not.toBeNull();
      expect(innerLayout.classList.contains('u-gap-sm')).toBe(true);

      inner.destroy();
      outer.destroy();
    });
  });

  // ================================================================
  // Default props (no arguments)
  // ================================================================
  describe('Default props', () => {
    it('works with no arguments (all defaults)', () => {
      const result = SmartContainer();
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);

      const outer = container.firstElementChild as HTMLElement;
      expect(outer.classList.contains('u-container-inline')).toBe(true);
      expect(outer.tagName).toBe('DIV');

      const inner = outer.firstElementChild as HTMLElement;
      expect(inner.classList.contains('u-grid')).toBe(true);
      expect(inner.classList.contains('u-grid-auto-fit')).toBe(true);
      expect(inner.classList.contains('u-gap-md')).toBe(true);

      result.destroy();
    });
  });
});
