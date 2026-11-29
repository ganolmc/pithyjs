import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { html } from '@pithyjs/core';
import { Stack, type StackProps } from '../src/layout/Stack';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderStack(props: StackProps = {}) {
  const {
    direction = 'vertical',
    gap = 'md',
    align = 'stretch',
    wrap = false,
    reverse = false,
    minChildWidth = undefined,
  } = props;

  const result = html`
    <Stack direction="direction" gap="gap" align="align" wrap="wrap" reverse="reverse" minChildWidth="minChildWidth">
      <p class="child">Item A</p>
      <p class="child">Item B</p>
    </Stack>
  `;

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

/** Get the wrapper element rendered by Stack */
function getWrapper(container: HTMLElement): HTMLElement {
  const el = container.firstElementChild as HTMLElement | null;
  if (!el) throw new Error('Stack did not render a wrapper element');
  return el;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Stack> Layout Component', () => {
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
    // @codex:example pithy.ui-kit.stack
    it('renders a div with default utility classes', () => {
      const { container } = renderStack();
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-flex')).toBe(true);
      expect(wrapper.classList.contains('u-vstack')).toBe(true);
      expect(wrapper.classList.contains('u-gap-md')).toBe(true);
      expect(wrapper.classList.contains('u-items-stretch')).toBe(true);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = renderStack();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // as prop (custom element)
  // ================================================================
  describe('as prop', () => {
    it('renders a <div> by default', () => {
      const { container } = renderStack();
      const wrapper = container.firstElementChild!;
      expect(wrapper.tagName).toBe('DIV');
    });

    it("renders a <nav> when as='nav'", () => {
      const result = Stack({ as: 'nav' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      expect(container.firstElementChild!.tagName).toBe('NAV');
      result.destroy();
    });

    it("renders a <section> when as='section'", () => {
      const result = Stack({ as: 'section' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      expect(container.firstElementChild!.tagName).toBe('SECTION');
      result.destroy();
    });
  });

  // ================================================================
  // Direction
  // ================================================================
  describe('Direction', () => {
    it('applies u-vstack for vertical (default)', () => {
      const { container } = renderStack({ direction: 'vertical' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-vstack')).toBe(true);
      expect(wrapper.classList.contains('u-hstack')).toBe(false);
    });

    // @codex:example pithy.ui-kit.stack
    it('applies u-hstack for horizontal', () => {
      const { container } = renderStack({ direction: 'horizontal' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-hstack')).toBe(true);
      expect(wrapper.classList.contains('u-vstack')).toBe(false);
    });
  });

  // ================================================================
  // Reverse
  // ================================================================
  describe('Reverse', () => {
    it('applies u-flex and u-flex-col-reverse for vertical + reverse', () => {
      const { container } = renderStack({
        direction: 'vertical',
        reverse: true,
      });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-flex')).toBe(true);
      expect(wrapper.classList.contains('u-flex-col-reverse')).toBe(true);
      expect(wrapper.classList.contains('u-vstack')).toBe(false);
    });

    it('applies u-flex and u-flex-row-reverse for horizontal + reverse', () => {
      const { container } = renderStack({
        direction: 'horizontal',
        reverse: true,
      });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-flex')).toBe(true);
      expect(wrapper.classList.contains('u-flex-row-reverse')).toBe(true);
      expect(wrapper.classList.contains('u-hstack')).toBe(false);
    });
  });

  // ================================================================
  // Gap
  // ================================================================
  describe('Gap', () => {
    it('applies u-gap-md by default', () => {
      const { container } = renderStack();
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-gap-md')).toBe(true);
    });

    const gapSizes = ['0', 'xs', 'sm', 'md', 'lg', 'xl'] as const;
    for (const size of gapSizes) {
      it(`applies u-gap-${size}`, () => {
        const { container } = renderStack({ gap: size });
        const wrapper = getWrapper(container);
        expect(wrapper.classList.contains(`u-gap-${size}`)).toBe(true);
      });
    }
  });

  // ================================================================
  // Alignment
  // ================================================================
  describe('Alignment', () => {
    it('applies u-items-stretch by default', () => {
      const { container } = renderStack();
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-items-stretch')).toBe(true);
    });

    const alignments = [
      'start',
      'center',
      'end',
      'stretch',
      'baseline',
    ] as const;
    for (const alignment of alignments) {
      it(`applies u-items-${alignment}`, () => {
        const { container } = renderStack({ align: alignment });
        const wrapper = getWrapper(container);
        expect(wrapper.classList.contains(`u-items-${alignment}`)).toBe(true);
      });
    }
  });

  // ================================================================
  // Wrap
  // ================================================================
  describe('Wrap', () => {
    it('does not add u-flex-wrap by default', () => {
      const { container } = renderStack();
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-flex-wrap')).toBe(false);
    });

    it('adds u-flex-wrap when wrap is true', () => {
      const { container } = renderStack({ wrap: true });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-flex-wrap')).toBe(true);
    });
  });

  // ================================================================
  // Content projection
  // ================================================================
  describe('Content projection', () => {
    it('renders children inside the wrapper', () => {
      const { container } = renderStack();
      const children = container.querySelectorAll('.child');
      expect(children.length).toBe(2);
      expect(children[0].textContent?.trim()).toBe('Item A');
      expect(children[1].textContent?.trim()).toBe('Item B');
    });
  });

  // ================================================================
  // Nested Stack
  // ================================================================
  describe('Nested Stack', () => {
    it('renders a nested <Stack> inside an outer <Stack>', () => {
      const result = html`
        <Stack direction="'vertical'" gap="'lg'">
          <Stack direction="'horizontal'" gap="'sm'">
            <span class="inner-child">A</span>
            <span class="inner-child">B</span>
          </Stack>
        </Stack>
      `;

      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);

      // Outer Stack wrapper
      const outer = container.querySelector('div.u-vstack');
      expect(outer).not.toBeNull();
      expect(outer!.classList.contains('u-gap-lg')).toBe(true);

      // Inner Stack wrapper — nested inside the outer
      const inner = outer!.querySelector('div.u-hstack');
      expect(inner).not.toBeNull();
      expect(inner!.classList.contains('u-gap-sm')).toBe(true);

      // Children of inner Stack are present
      const children = inner!.querySelectorAll('.inner-child');
      expect(children.length).toBe(2);
      expect(children[0].textContent).toBe('A');
      expect(children[1].textContent).toBe('B');

      result.destroy();
    });

    it('inner Stack gets its own utility classes independent of outer', () => {
      const result = html`
        <Stack direction="'horizontal'" gap="'xl'" align="'center'" wrap="true">
          <Stack direction="'vertical'" gap="'0'" align="'end'">
            <p>nested</p>
          </Stack>
        </Stack>
      `;

      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);

      const outer = container.querySelector('div.u-hstack');
      expect(outer).not.toBeNull();
      expect(outer!.classList.contains('u-gap-xl')).toBe(true);
      expect(outer!.classList.contains('u-items-center')).toBe(true);
      expect(outer!.classList.contains('u-flex-wrap')).toBe(true);

      const inner = outer!.querySelector('div.u-vstack');
      expect(inner).not.toBeNull();
      expect(inner!.classList.contains('u-gap-0')).toBe(true);
      expect(inner!.classList.contains('u-items-end')).toBe(true);
      expect(inner!.classList.contains('u-flex-wrap')).toBe(false);

      result.destroy();
    });
  });

  // ================================================================
  // DEV validation
  // ================================================================
  describe('DEV validation', () => {
    it('warns and falls back for invalid gap value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const { container } = renderStack({ gap: '2xl' as any });
      const wrapper = getWrapper(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Stack>] Invalid gap value: "2xl"')
      );
      // Falls back to "md"
      expect(wrapper.classList.contains('u-gap-md')).toBe(true);

      warnSpy.mockRestore();
    });

    it('warns and falls back for invalid align value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const { container } = renderStack({ align: 'top' as any });
      const wrapper = getWrapper(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Stack>] Invalid align value: "top"')
      );
      // Falls back to "stretch"
      expect(wrapper.classList.contains('u-items-stretch')).toBe(true);

      warnSpy.mockRestore();
    });

    it('warns and falls back for invalid direction value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const { container } = renderStack({ direction: 'diagonal' as any });
      const wrapper = getWrapper(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Stack>] Invalid direction value: "diagonal"')
      );
      // Falls back to "vertical"
      expect(wrapper.classList.contains('u-vstack')).toBe(true);
      expect(wrapper.classList.contains('u-hstack')).toBe(false);

      warnSpy.mockRestore();
    });

    it('does not warn for valid props', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      renderStack({ gap: 'lg', align: 'center' });

      expect(warnSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Fluid responsive (minChildWidth)
  // ================================================================
  describe('Fluid responsive (minChildWidth)', () => {
    it('enables flex-wrap when minChildWidth is set on horizontal stack', () => {
      const { container } = renderStack({
        direction: 'horizontal',
        minChildWidth: '200px',
      });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-flex-wrap')).toBe(true);
    });

    it('adds unique data-stack-fluid-* attribute and scoped style', () => {
      const { container } = renderStack({
        direction: 'horizontal',
        minChildWidth: '200px',
      });
      const wrapper = getWrapper(container);
      const attrs = Array.from(wrapper.attributes).map(a => a.name);
      const fluidAttr = attrs.find(a => a.startsWith('data-stack-fluid-'));
      expect(fluidAttr).toBeDefined();
      const styleEl = wrapper.querySelector('style');
      expect(styleEl).not.toBeNull();
      expect(styleEl!.textContent).toContain('flex: 1 0 200px');
      expect(styleEl!.textContent).toContain('min-inline-size: 200px');
    });

    it('generates unique scope per instance', () => {
      const { container: c1 } = renderStack({
        direction: 'horizontal',
        minChildWidth: '200px',
      });
      const { container: c2 } = renderStack({
        direction: 'horizontal',
        minChildWidth: '100px',
      });
      const w1 = getWrapper(c1);
      const w2 = getWrapper(c2);
      const attr1 = Array.from(w1.attributes)
        .map(a => a.name)
        .find(a => a.startsWith('data-stack-fluid-'));
      const attr2 = Array.from(w2.attributes)
        .map(a => a.name)
        .find(a => a.startsWith('data-stack-fluid-'));
      expect(attr1).toBeDefined();
      expect(attr2).toBeDefined();
      expect(attr1).not.toBe(attr2);
    });

    it('does not apply fluid behavior on vertical stacks', () => {
      const { container } = renderStack({
        direction: 'vertical',
        minChildWidth: '200px',
      });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-flex-wrap')).toBe(false);
      const attrs = Array.from(wrapper.attributes).map(a => a.name);
      expect(attrs.some(a => a.startsWith('data-stack-fluid-'))).toBe(false);
      expect(wrapper.querySelector('style')).toBeNull();
    });

    it('sanitizes invalid minChildWidth to 0px', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderStack({
        direction: 'horizontal',
        minChildWidth: 'evil; } body { display: none } .x {',
      });
      const wrapper = getWrapper(container);
      const styleEl = wrapper.querySelector('style');
      expect(styleEl).not.toBeNull();
      expect(styleEl!.textContent).toContain('flex: 1 0 0px');
      expect(styleEl!.textContent).not.toContain('evil');
      warnSpy.mockRestore();
    });

    it('enables wrap even when wrap prop is false', () => {
      const { container } = renderStack({
        direction: 'horizontal',
        wrap: false,
        minChildWidth: '200px',
      });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-flex-wrap')).toBe(true);
    });

    it('works with custom gap', () => {
      const { container } = renderStack({
        direction: 'horizontal',
        gap: 'xl',
        minChildWidth: '100px',
      });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-gap-xl')).toBe(true);
      expect(wrapper.classList.contains('u-flex-wrap')).toBe(true);
      const styleEl = wrapper.querySelector('style');
      expect(styleEl!.textContent).toContain('100px');
    });

    it('preserves horizontal direction class with minChildWidth', () => {
      const { container } = renderStack({
        direction: 'horizontal',
        minChildWidth: '200px',
      });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-hstack')).toBe(true);
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('cleans up DOM on destroy()', () => {
      const { container, destroy } = renderStack();
      expect(getWrapper(container)).toBeDefined();
      destroy();
      expect(container.querySelector('.child')).toBeNull();
    });
  });
});
