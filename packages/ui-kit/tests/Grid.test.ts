import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { html } from '@pithyjs/core';
import { Grid, type GridProps } from '../src/layout/Grid';
import { GridItem } from '../src/layout/GridItem';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderGrid(props: GridProps = {}) {
  const {
    columns = 1,
    rows,
    gap = 'md',
    rowGap,
    colGap,
    align,
    justify,
    minColumnWidth,
    as,
  } = props;

  const result = html`
    <Grid columns="columns" rows="rows" gap="gap" rowGap="rowGap" colGap="colGap" align="align" justify="justify" minColumnWidth="minColumnWidth" as="as">
      <p class="child">Cell A</p>
      <p class="child">Cell B</p>
      <p class="child">Cell C</p>
    </Grid>
  `;

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

/** Get the first element rendered by Grid */
function getWrapper(container: HTMLElement): HTMLElement {
  const el = container.firstElementChild as HTMLElement;
  if (!el) throw new Error('Grid did not render a wrapper element');
  return el;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Grid> Layout Component', () => {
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
    // @codex:example pithy.ui-kit.grid
    it('renders a div with default utility classes', () => {
      const { container } = renderGrid();
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-grid')).toBe(true);
      expect(wrapper.classList.contains('u-grid-cols-1')).toBe(true);
      expect(wrapper.classList.contains('u-gap-md')).toBe(true);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = renderGrid();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });

    it('does not include u-grid-rows-* by default', () => {
      const { container } = renderGrid();
      const wrapper = getWrapper(container);
      const hasRowClass = Array.from(wrapper.classList).some(c =>
        c.startsWith('u-grid-rows-')
      );
      expect(hasRowClass).toBe(false);
    });
  });

  // ================================================================
  // Column counts
  // ================================================================
  describe('Column counts', () => {
    it('applies u-grid-cols-1 for single column', () => {
      const { container } = renderGrid({ columns: 1 });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-grid-cols-1')).toBe(true);
      expect(wrapper.style.gridTemplateColumns).toBe('');
    });

    for (let n = 2; n <= 12; n++) {
      it(`uses fluid inline gridTemplateColumns for columns=${n}`, () => {
        const { container } = renderGrid({ columns: n });
        const wrapper = getWrapper(container);
        // Fluid columns ≥2 use inline style, not utility class
        expect(wrapper.classList.contains(`u-grid-cols-${n}`)).toBe(false);
        expect(wrapper.classList.contains('u-grid')).toBe(true);
        expect(wrapper.style.gridTemplateColumns).toContain('auto-fit');
        expect(wrapper.style.gridTemplateColumns).toContain('minmax');
      });
    }

    it('clamps columns below 1 to 1', () => {
      const { container } = renderGrid({ columns: 0 });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-grid-cols-1')).toBe(true);
    });

    it('clamps columns above 12 to 12 (fluid)', () => {
      const { container } = renderGrid({ columns: 20 });
      const wrapper = getWrapper(container);
      // Clamped to 12, which is ≥2 so uses fluid formula
      expect(wrapper.classList.contains('u-grid-cols-12')).toBe(false);
      expect(wrapper.style.gridTemplateColumns).toContain('auto-fit');
      // Formula uses (12-1) = 11 gap slots
      expect(wrapper.style.gridTemplateColumns).toContain('11');
    });
  });

  // ================================================================
  // Rows
  // ================================================================
  describe('Rows', () => {
    for (let n = 1; n <= 6; n++) {
      it(`applies u-grid-rows-${n}`, () => {
        const { container } = renderGrid({ rows: n });
        const wrapper = getWrapper(container);
        expect(wrapper.classList.contains(`u-grid-rows-${n}`)).toBe(true);
      });
    }

    it('clamps rows below 1 to 1', () => {
      const { container } = renderGrid({ rows: 0 });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-grid-rows-1')).toBe(true);
    });

    it('clamps rows above 6 to 6', () => {
      const { container } = renderGrid({ rows: 10 });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-grid-rows-6')).toBe(true);
    });
  });

  // ================================================================
  // Gap
  // ================================================================
  describe('Gap', () => {
    it('applies u-gap-md by default', () => {
      const { container } = renderGrid();
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-gap-md')).toBe(true);
    });

    const gapSizes = ['0', 'xs', 'sm', 'md', 'lg', 'xl'] as const;
    for (const size of gapSizes) {
      it(`applies u-gap-${size}`, () => {
        const { container } = renderGrid({ gap: size });
        const wrapper = getWrapper(container);
        expect(wrapper.classList.contains(`u-gap-${size}`)).toBe(true);
      });
    }
  });

  // ================================================================
  // Row/Col gap overrides
  // ================================================================
  describe('Row/Col gap overrides', () => {
    it('applies u-row-gap-* and u-col-gap-* when both are set', () => {
      const { container } = renderGrid({ rowGap: 'sm', colGap: 'lg' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-row-gap-sm')).toBe(true);
      expect(wrapper.classList.contains('u-col-gap-lg')).toBe(true);
      expect(wrapper.classList.contains('u-gap-md')).toBe(false);
    });

    it('applies u-row-gap-* with u-col-gap falling back to gap', () => {
      const { container } = renderGrid({ gap: 'xl', rowGap: 'xs' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-row-gap-xs')).toBe(true);
      expect(wrapper.classList.contains('u-col-gap-xl')).toBe(true);
    });

    it('applies u-col-gap-* with u-row-gap falling back to gap', () => {
      const { container } = renderGrid({ gap: 'lg', colGap: '0' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-row-gap-lg')).toBe(true);
      expect(wrapper.classList.contains('u-col-gap-0')).toBe(true);
    });
  });

  // ================================================================
  // Align / Justify
  // ================================================================
  describe('Align / Justify', () => {
    it('applies u-items-* when align is set', () => {
      const { container } = renderGrid({ align: 'center' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-items-center')).toBe(true);
    });

    it('applies u-justify-* when justify is set', () => {
      const { container } = renderGrid({ justify: 'between' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-justify-between')).toBe(true);
    });

    it('does not add align/justify classes when not set', () => {
      const { container } = renderGrid();
      const wrapper = getWrapper(container);
      const hasAlign = Array.from(wrapper.classList).some(c =>
        c.startsWith('u-items-')
      );
      const hasJustify = Array.from(wrapper.classList).some(c =>
        c.startsWith('u-justify-')
      );
      expect(hasAlign).toBe(false);
      expect(hasJustify).toBe(false);
    });
  });

  // ================================================================
  // Responsive (container-query columns)
  // ================================================================
  describe('Responsive', () => {
    // @codex:example pithy.ui-kit.grid
    it('wraps grid in a u-container-inline wrapper for responsive columns', () => {
      const { container } = renderGrid({ columns: { base: 1, sm: 2, lg: 3 } });
      const outer = getWrapper(container);
      expect(outer.classList.contains('u-container-inline')).toBe(true);
      const inner = outer.querySelector('.u-grid');
      expect(inner).not.toBeNull();
    });

    it('applies base column class on the inner grid', () => {
      const { container } = renderGrid({ columns: { base: 1, sm: 2, lg: 3 } });
      const inner = container.querySelector('.u-grid');
      expect(inner!.classList.contains('u-grid-cols-1')).toBe(true);
    });

    it('applies responsive breakpoint classes', () => {
      const { container } = renderGrid({
        columns: { base: 1, sm: 2, md: 3, lg: 4, xl: 6 },
      });
      const inner = container.querySelector('.u-grid');
      expect(inner!.classList.contains('u-grid-cols-sm-2')).toBe(true);
      expect(inner!.classList.contains('u-grid-cols-md-3')).toBe(true);
      expect(inner!.classList.contains('u-grid-cols-lg-4')).toBe(true);
      expect(inner!.classList.contains('u-grid-cols-xl-6')).toBe(true);
    });

    it('defaults base to 1 when omitted', () => {
      const { container } = renderGrid({ columns: { sm: 2 } });
      const inner = container.querySelector('.u-grid');
      expect(inner!.classList.contains('u-grid-cols-1')).toBe(true);
      expect(inner!.classList.contains('u-grid-cols-sm-2')).toBe(true);
    });

    it('clamps responsive column values to 1-12', () => {
      const { container } = renderGrid({ columns: { base: 0, sm: 20 } });
      const inner = container.querySelector('.u-grid');
      expect(inner!.classList.contains('u-grid-cols-1')).toBe(true);
      expect(inner!.classList.contains('u-grid-cols-sm-12')).toBe(true);
    });

    it('does not add container wrapper for simple number columns', () => {
      const { container } = renderGrid({ columns: 3 });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-container-inline')).toBe(false);
    });

    it('applies as prop to the inner grid element, not the container wrapper', () => {
      const result = Grid({ columns: { base: 1, sm: 2 }, as: 'ul' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const outer = container.firstElementChild!;
      expect(outer.tagName).toBe('DIV');
      expect(outer.classList.contains('u-container-inline')).toBe(true);
      const inner = outer.querySelector('.u-grid')!;
      expect(inner.tagName).toBe('UL');
      result.destroy();
    });
  });

  // ================================================================
  // Auto-fit / Auto-fill
  // ================================================================
  describe('Auto-fit / Auto-fill', () => {
    // @codex:example pithy.ui-kit.grid
    it('applies u-grid-auto-fit class', () => {
      const { container } = renderGrid({ columns: 'auto-fit' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-grid')).toBe(true);
      expect(wrapper.classList.contains('u-grid-auto-fit')).toBe(true);
    });

    it('applies u-grid-auto-fill class', () => {
      const { container } = renderGrid({ columns: 'auto-fill' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-grid')).toBe(true);
      expect(wrapper.classList.contains('u-grid-auto-fill')).toBe(true);
    });

    // @codex:example pithy.ui-kit.grid
    it('sets --grid-auto-min CSS variable from minColumnWidth', () => {
      const { container } = renderGrid({
        columns: 'auto-fit',
        minColumnWidth: '250px',
      });
      const wrapper = getWrapper(container);
      expect(wrapper.style.getPropertyValue('--grid-auto-min')).toBe('250px');
    });

    it('does not set --grid-auto-min when minColumnWidth is not provided', () => {
      const { container } = renderGrid({ columns: 'auto-fit' });
      const wrapper = getWrapper(container);
      expect(wrapper.getAttribute('style')).toBeFalsy();
    });
  });

  // ================================================================
  // Fluid grid formula (columns >= 2)
  // ================================================================
  describe('Fluid grid formula', () => {
    it('uses design system gap CSS variable in the formula', () => {
      const { container } = renderGrid({ columns: 3, gap: 'lg' });
      const wrapper = getWrapper(container);
      // gap="lg" maps to var(--space-lg) in SPACING_CSS_VAR
      expect(wrapper.style.gridTemplateColumns).toContain('var(--space-lg)');
    });

    it('uses colGap instead of gap when colGap is specified', () => {
      const { container } = renderGrid({ columns: 3, gap: 'md', colGap: 'xl' });
      const wrapper = getWrapper(container);
      // colGap overrides gap for the fluid formula
      expect(wrapper.style.gridTemplateColumns).toContain('var(--space-xl)');
    });

    it('uses default GRID_FLUID_MIN_COLUMN_WIDTH as floor', () => {
      const { container } = renderGrid({ columns: 4 });
      const wrapper = getWrapper(container);
      // Default floor is 9.375rem from design system
      expect(wrapper.style.gridTemplateColumns).toContain('9.375rem');
    });

    it('uses custom minColumnWidth as floor when provided', () => {
      const { container } = renderGrid({ columns: 4, minColumnWidth: '200px' });
      const wrapper = getWrapper(container);
      expect(wrapper.style.gridTemplateColumns).toContain('200px');
      expect(wrapper.style.gridTemplateColumns).not.toContain('9.375rem');
    });

    it('includes correct gap count in formula (N-1 gaps for N columns)', () => {
      const { container } = renderGrid({ columns: 5 });
      const wrapper = getWrapper(container);
      // 5 columns = 4 gaps → formula should contain "4 *"
      expect(wrapper.style.gridTemplateColumns).toContain('4 *');
    });

    it('includes column divisor in formula', () => {
      const { container } = renderGrid({ columns: 3 });
      const wrapper = getWrapper(container);
      // Formula divides by column count: "/ 3"
      expect(wrapper.style.gridTemplateColumns).toContain('/ 3');
    });

    it('uses gap=0 correctly in fluid formula', () => {
      const { container } = renderGrid({ columns: 2, gap: '0' });
      const wrapper = getWrapper(container);
      // gap="0" maps to "0px" in SPACING_CSS_VAR
      expect(wrapper.style.gridTemplateColumns).toContain('0px');
    });

    it('uses fixed columns (not fluid) when rows is set', () => {
      const { container } = renderGrid({ columns: 4, rows: 3 });
      const wrapper = getWrapper(container);
      // rows present → fixed columns for explicit placement
      expect(wrapper.classList.contains('u-grid-cols-4')).toBe(true);
      expect(wrapper.classList.contains('u-grid-rows-3')).toBe(true);
      expect(wrapper.style.gridTemplateColumns).toBe('');
    });

    it('still uses fluid formula for columns >= 2 without rows', () => {
      const { container } = renderGrid({ columns: 4 });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-grid-cols-4')).toBe(false);
      expect(wrapper.style.gridTemplateColumns).toContain('auto-fit');
    });
  });

  // ================================================================
  // as prop (custom element)
  // ================================================================
  describe('as prop', () => {
    it('renders a <div> by default', () => {
      const result = Grid();
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      expect(container.firstElementChild!.tagName).toBe('DIV');
      result.destroy();
    });

    it("renders a <nav> when as='nav'", () => {
      const result = Grid({ as: 'nav' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      expect(container.firstElementChild!.tagName).toBe('NAV');
      result.destroy();
    });

    it("renders a <section> when as='section'", () => {
      const result = Grid({ as: 'section' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      expect(container.firstElementChild!.tagName).toBe('SECTION');
      result.destroy();
    });

    it('preserves utility classes on custom element', () => {
      const result = Grid({ columns: 2, gap: 'lg', as: 'main' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const el = container.firstElementChild! as HTMLElement;
      expect(el.tagName).toBe('MAIN');
      expect(el.classList.contains('u-grid')).toBe(true);
      expect(el.classList.contains('u-gap-lg')).toBe(true);
      // columns=2 uses fluid inline style, not utility class
      expect(el.style.gridTemplateColumns).toContain('auto-fit');
      result.destroy();
    });
  });

  // ================================================================
  // Content projection
  // ================================================================
  describe('Content projection', () => {
    it('renders children inside the wrapper', () => {
      const { container } = renderGrid();
      const children = container.querySelectorAll('.child');
      expect(children.length).toBe(3);
      expect(children[0].textContent?.trim()).toBe('Cell A');
      expect(children[1].textContent?.trim()).toBe('Cell B');
      expect(children[2].textContent?.trim()).toBe('Cell C');
    });
  });

  // ================================================================
  // Invalid prop fallbacks
  // ================================================================
  describe('Invalid prop fallbacks', () => {
    it("falls back to 'md' gap for invalid gap value", () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderGrid({ gap: '2xl' as any });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-gap-md')).toBe(true);
      warnSpy.mockRestore();
    });

    it('ignores invalid align value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderGrid({ align: 'top' as any });
      const wrapper = getWrapper(container);
      const hasAlign = Array.from(wrapper.classList).some(c =>
        c.startsWith('u-items-')
      );
      expect(hasAlign).toBe(false);
      warnSpy.mockRestore();
    });

    it('ignores invalid justify value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderGrid({ justify: 'left' as any });
      const wrapper = getWrapper(container);
      const hasJustify = Array.from(wrapper.classList).some(c =>
        c.startsWith('u-justify-')
      );
      expect(hasJustify).toBe(false);
      warnSpy.mockRestore();
    });

    it('ignores invalid rowGap value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderGrid({ rowGap: 'huge' as any });
      const wrapper = getWrapper(container);
      const hasRowGap = Array.from(wrapper.classList).some(c =>
        c.startsWith('u-row-gap-')
      );
      expect(hasRowGap).toBe(false);
      // Still applies default gap
      expect(wrapper.classList.contains('u-gap-md')).toBe(true);
      warnSpy.mockRestore();
    });

    it('ignores invalid colGap value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderGrid({ colGap: 'huge' as any });
      const wrapper = getWrapper(container);
      const hasColGap = Array.from(wrapper.classList).some(c =>
        c.startsWith('u-col-gap-')
      );
      expect(hasColGap).toBe(false);
      expect(wrapper.classList.contains('u-gap-md')).toBe(true);
      warnSpy.mockRestore();
    });

    it("warns for suspicious minColumnWidth value like 'fr'", () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderGrid({ columns: 'auto-fit', minColumnWidth: '1fr' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Suspicious minColumnWidth value: "1fr"')
      );
      warnSpy.mockRestore();
    });

    it('does not warn for valid minColumnWidth values', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderGrid({ columns: 'auto-fit', minColumnWidth: '250px' });
      renderGrid({ columns: 'auto-fit', minColumnWidth: '15rem' });
      renderGrid({ columns: 'auto-fit', minColumnWidth: '50%' });
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Non-finite numeric inputs
  // ================================================================
  describe('Non-finite numeric inputs', () => {
    it('falls back to 1 column for NaN columns', () => {
      const { container } = renderGrid({ columns: NaN });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-grid-cols-1')).toBe(true);
    });

    it('falls back to 1 column for Infinity columns', () => {
      const { container } = renderGrid({ columns: Infinity });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-grid-cols-1')).toBe(true);
    });

    it('ignores NaN rows', () => {
      const { container } = renderGrid({ rows: NaN });
      const wrapper = getWrapper(container);
      const hasRowClass = Array.from(wrapper.classList).some(c =>
        c.startsWith('u-grid-rows-')
      );
      expect(hasRowClass).toBe(false);
    });

    it('clamps NaN base in responsive columns to 1', () => {
      const { container } = renderGrid({ columns: { base: NaN, sm: 2 } });
      const inner = container.querySelector('.u-grid');
      expect(inner!.classList.contains('u-grid-cols-1')).toBe(true);
      expect(inner!.classList.contains('u-grid-cols-sm-2')).toBe(true);
    });
  });

  // ================================================================
  // Placement detection (GridItem fallback to fixed columns)
  // ================================================================
  describe('Placement detection', () => {
    it('falls back to fixed columns when children have placement classes', () => {
      const result = html`
        <Grid columns="3">
          <GridItem span="2"><p>A</p></GridItem>
          <GridItem start="3"><p>B</p></GridItem>
        </Grid>
      `;

      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);

      const wrapper = container.querySelector('.u-grid') as HTMLElement;
      expect(wrapper).not.toBeNull();
      // Should use fixed columns, not fluid auto-fit
      expect(wrapper!.classList.contains('u-grid-cols-3')).toBe(true);
      expect(wrapper!.style.gridTemplateColumns).toBe('');

      result.destroy();
    });

    it('uses fluid mode when children have no placement classes', () => {
      const result = html`
        <Grid columns="3">
          <GridItem><p>A</p></GridItem>
          <GridItem><p>B</p></GridItem>
        </Grid>
      `;

      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);

      const wrapper = container.querySelector('.u-grid') as HTMLElement;
      expect(wrapper).not.toBeNull();
      // No placement → fluid formula
      expect(wrapper!.classList.contains('u-grid-cols-3')).toBe(false);
      expect(wrapper!.style.gridTemplateColumns).toContain('auto-fit');

      result.destroy();
    });

    it('detects row placement classes too', () => {
      const result = html`
        <Grid columns="4" rows="2">
          <GridItem rowSpan="2"><p>A</p></GridItem>
          <GridItem><p>B</p></GridItem>
        </Grid>
      `;

      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);

      const wrapper = container.querySelector('.u-grid') as HTMLElement;
      expect(wrapper).not.toBeNull();
      // rows is set → already fixed, but placement also detected
      expect(wrapper!.classList.contains('u-grid-cols-4')).toBe(true);
      expect(wrapper!.style.gridTemplateColumns).toBe('');

      result.destroy();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('cleans up DOM on destroy()', () => {
      const { container, destroy } = renderGrid();
      expect(getWrapper(container)).toBeDefined();
      destroy();
      expect(container.querySelector('.child')).toBeNull();
    });
  });
});
