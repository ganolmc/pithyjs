import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GridItem } from '../src/layout/GridItem';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function mount(result: {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
}) {
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { container, destroy: result.destroy };
}

function getWrapper(container: HTMLElement): HTMLElement {
  const el = container.firstElementChild as HTMLElement;
  if (!el) throw new Error('GridItem did not render a wrapper element');
  return el;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<GridItem> Layout Component', () => {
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
    it('renders a div with no classes by default', () => {
      const { container } = mount(GridItem());
      const wrapper = getWrapper(container);
      expect(wrapper.tagName).toBe('DIV');
      expect(wrapper.classList.length).toBe(0);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = GridItem();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Column span
  // ================================================================
  describe('Column span', () => {
    for (let n = 1; n <= 12; n++) {
      it(`applies u-col-span-${n}`, () => {
        const { container } = mount(GridItem({ span: n }));
        const wrapper = getWrapper(container);
        expect(wrapper.classList.contains(`u-col-span-${n}`)).toBe(true);
      });
    }

    // @codex:example pithy.ui-kit.grid-item
    it("applies u-col-span-full for span='full'", () => {
      const { container } = mount(GridItem({ span: 'full' }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-col-span-full')).toBe(true);
    });

    it('clamps span below 1 to 1', () => {
      const { container } = mount(GridItem({ span: 0 }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-col-span-1')).toBe(true);
    });

    it('clamps span above 12 to 12', () => {
      const { container } = mount(GridItem({ span: 20 }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-col-span-12')).toBe(true);
    });
  });

  // ================================================================
  // Column start / end
  // ================================================================
  describe('Column start / end', () => {
    it('applies u-col-start-* class', () => {
      const { container } = mount(GridItem({ start: 3 }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-col-start-3')).toBe(true);
    });

    it('applies u-col-end-* class', () => {
      const { container } = mount(GridItem({ end: 5 }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-col-end-5')).toBe(true);
    });

    it('clamps start to 1-13', () => {
      const { container: c1 } = mount(GridItem({ start: 0 }));
      expect(getWrapper(c1).classList.contains('u-col-start-1')).toBe(true);
      const { container: c2 } = mount(GridItem({ start: 20 }));
      expect(getWrapper(c2).classList.contains('u-col-start-13')).toBe(true);
    });

    it('clamps end to 1-13', () => {
      const { container: c1 } = mount(GridItem({ end: 0 }));
      expect(getWrapper(c1).classList.contains('u-col-end-1')).toBe(true);
      const { container: c2 } = mount(GridItem({ end: 20 }));
      expect(getWrapper(c2).classList.contains('u-col-end-13')).toBe(true);
    });
  });

  // ================================================================
  // Row span
  // ================================================================
  describe('Row span', () => {
    for (let n = 1; n <= 6; n++) {
      it(`applies u-row-span-${n}`, () => {
        const { container } = mount(GridItem({ rowSpan: n }));
        const wrapper = getWrapper(container);
        expect(wrapper.classList.contains(`u-row-span-${n}`)).toBe(true);
      });
    }

    it('clamps rowSpan below 1 to 1', () => {
      const { container } = mount(GridItem({ rowSpan: 0 }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-row-span-1')).toBe(true);
    });

    it('clamps rowSpan above 6 to 6', () => {
      const { container } = mount(GridItem({ rowSpan: 10 }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-row-span-6')).toBe(true);
    });
  });

  // ================================================================
  // Row start / end
  // ================================================================
  describe('Row start / end', () => {
    it('applies u-row-start-* class', () => {
      const { container } = mount(GridItem({ rowStart: 2 }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-row-start-2')).toBe(true);
    });

    it('applies u-row-end-* class', () => {
      const { container } = mount(GridItem({ rowEnd: 4 }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-row-end-4')).toBe(true);
    });

    it('clamps rowStart to 1-7', () => {
      const { container: c1 } = mount(GridItem({ rowStart: 0 }));
      expect(getWrapper(c1).classList.contains('u-row-start-1')).toBe(true);
      const { container: c2 } = mount(GridItem({ rowStart: 20 }));
      expect(getWrapper(c2).classList.contains('u-row-start-7')).toBe(true);
    });

    it('clamps rowEnd to 1-7', () => {
      const { container: c1 } = mount(GridItem({ rowEnd: 0 }));
      expect(getWrapper(c1).classList.contains('u-row-end-1')).toBe(true);
      const { container: c2 } = mount(GridItem({ rowEnd: 20 }));
      expect(getWrapper(c2).classList.contains('u-row-end-7')).toBe(true);
    });
  });

  // ================================================================
  // Place self
  // ================================================================
  describe('Place self', () => {
    const values = ['auto', 'start', 'end', 'center', 'stretch'] as const;
    for (const v of values) {
      it(`applies u-place-self-${v}`, () => {
        const { container } = mount(GridItem({ placeSelf: v }));
        const wrapper = getWrapper(container);
        expect(wrapper.classList.contains(`u-place-self-${v}`)).toBe(true);
      });
    }
  });

  // ================================================================
  // Combined props
  // ================================================================
  describe('Combined props', () => {
    // @codex:example pithy.ui-kit.grid-item
    it('applies multiple classes together', () => {
      const { container } = mount(
        GridItem({ span: 2, rowSpan: 3, placeSelf: 'center' })
      );
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-col-span-2')).toBe(true);
      expect(wrapper.classList.contains('u-row-span-3')).toBe(true);
      expect(wrapper.classList.contains('u-place-self-center')).toBe(true);
    });
  });

  // ================================================================
  // as prop (custom element)
  // ================================================================
  describe('as prop', () => {
    it('renders a <div> by default', () => {
      const { container } = mount(GridItem());
      expect(getWrapper(container).tagName).toBe('DIV');
    });

    it("renders an <article> when as='article'", () => {
      const { container } = mount(GridItem({ as: 'article' }));
      expect(getWrapper(container).tagName).toBe('ARTICLE');
    });

    // @codex:example pithy.ui-kit.grid-item
    it("renders a <li> when as='li'", () => {
      const { container } = mount(GridItem({ as: 'li' }));
      expect(getWrapper(container).tagName).toBe('LI');
    });

    it('preserves utility classes on custom element', () => {
      const { container } = mount(GridItem({ span: 3, as: 'section' }));
      const el = getWrapper(container);
      expect(el.tagName).toBe('SECTION');
      expect(el.classList.contains('u-col-span-3')).toBe(true);
    });
  });

  // ================================================================
  // Non-finite numeric inputs
  // ================================================================
  describe('Non-finite numeric inputs', () => {
    it('ignores NaN span', () => {
      const { container } = mount(GridItem({ span: NaN }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.length).toBe(0);
    });

    it('ignores Infinity start', () => {
      const { container } = mount(GridItem({ start: Infinity }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.length).toBe(0);
    });

    it('ignores -Infinity end', () => {
      const { container } = mount(GridItem({ end: -Infinity }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.length).toBe(0);
    });

    it('ignores NaN rowSpan', () => {
      const { container } = mount(GridItem({ rowSpan: NaN }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.length).toBe(0);
    });

    it('ignores NaN rowStart and rowEnd', () => {
      const { container } = mount(GridItem({ rowStart: NaN, rowEnd: NaN }));
      const wrapper = getWrapper(container);
      expect(wrapper.classList.length).toBe(0);
    });

    it('applies valid props while ignoring NaN siblings', () => {
      const { container } = mount(
        GridItem({ span: 3, start: NaN, rowSpan: 2, rowEnd: Infinity })
      );
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-col-span-3')).toBe(true);
      expect(wrapper.classList.contains('u-row-span-2')).toBe(true);
      expect(wrapper.classList.length).toBe(2);
    });
  });

  // ================================================================
  // Invalid prop fallbacks
  // ================================================================
  describe('Invalid prop fallbacks', () => {
    it('ignores invalid placeSelf value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = mount(GridItem({ placeSelf: 'left' as any }));
      const wrapper = getWrapper(container);
      const hasPlaceSelf = Array.from(wrapper.classList).some(c =>
        c.startsWith('u-place-self-')
      );
      expect(hasPlaceSelf).toBe(false);
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('cleans up DOM on destroy()', () => {
      const { container, destroy } = mount(GridItem({ span: 2 }));
      expect(getWrapper(container)).toBeDefined();
      destroy();
      expect(container.firstElementChild?.children.length ?? 0).toBe(0);
    });
  });
});
