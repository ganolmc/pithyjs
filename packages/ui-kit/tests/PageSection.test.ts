import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { html } from '@pithyjs/core';
import { PageSection, type PageSectionProps } from '../src/layout/PageSection';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderSection(props: PageSectionProps = {}) {
  const {
    spacing = 'lg',
    contained = false,
    fullBleed = false,
    as = 'section',
    id,
  } = props;

  const result = html`
    <PageSection spacing="spacing" contained="contained" fullBleed="fullBleed" as="as" id="id">
      <p class="child">Item A</p>
      <p class="child">Item B</p>
    </PageSection>
  `;

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

/** Get the wrapper element rendered by PageSection */
function getWrapper(container: HTMLElement): HTMLElement {
  const el = container.firstElementChild as HTMLElement | null;
  if (!el) throw new Error('PageSection did not render a wrapper element');
  return el;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<PageSection> Layout Component', () => {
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
    // @codex:example pithy.ui-kit.page-section
    it('renders a <section> with default u-py-lg class', () => {
      const { container } = renderSection();
      const wrapper = getWrapper(container);
      expect(wrapper.tagName).toBe('SECTION');
      expect(wrapper.classList.contains('u-py-lg')).toBe(true);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = renderSection();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Spacing variants
  // ================================================================
  describe('Spacing', () => {
    it('applies u-py-lg by default', () => {
      const { container } = renderSection();
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-py-lg')).toBe(true);
    });

    const sizes = ['0', 'xs', 'sm', 'md', 'lg', 'xl'] as const;
    for (const size of sizes) {
      it(`applies u-py-${size}`, () => {
        const { container } = renderSection({ spacing: size });
        const wrapper = getWrapper(container);
        expect(wrapper.classList.contains(`u-py-${size}`)).toBe(true);
      });
    }
  });

  // ================================================================
  // as prop (semantic element)
  // ================================================================
  describe('as prop', () => {
    it('renders a <section> by default', () => {
      const { container } = renderSection();
      const wrapper = getWrapper(container);
      expect(wrapper.tagName).toBe('SECTION');
    });

    // @codex:example pithy.ui-kit.page-section
    it('renders an <article> when as="article"', () => {
      const result = PageSection({ as: 'article' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      expect(container.firstElementChild!.tagName).toBe('ARTICLE');
      result.destroy();
    });

    const tags = [
      'section',
      'article',
      'aside',
      'header',
      'footer',
      'main',
    ] as const;
    for (const tag of tags) {
      it(`renders a <${tag}> when as="${tag}"`, () => {
        const result = PageSection({ as: tag });
        const container = document.createElement('div');
        container.appendChild(result.el);
        document.body.appendChild(container);
        expect(container.firstElementChild!.tagName).toBe(tag.toUpperCase());
        result.destroy();
      });
    }
  });

  // ================================================================
  // contained prop
  // ================================================================
  describe('contained prop', () => {
    it('does not apply containment styles by default', () => {
      const { container } = renderSection();
      const wrapper = getWrapper(container);
      expect(wrapper.style.maxWidth).toBeFalsy();
      expect(wrapper.style.marginInline).toBeFalsy();
    });

    // @codex:example pithy.ui-kit.page-section
    it('applies max-width, margin-inline, and padding-inline when contained', () => {
      const { container } = renderSection({ contained: true });
      const wrapper = getWrapper(container);
      expect(wrapper.style.maxWidth).toBe('80rem');
      expect(wrapper.style.marginInline).toBe('auto');
      expect(wrapper.style.paddingInline).toBe('var(--space-md)');
    });
  });

  // ================================================================
  // fullBleed prop
  // ================================================================
  describe('fullBleed prop', () => {
    it('does not apply full-bleed styles by default', () => {
      const { container } = renderSection();
      const wrapper = getWrapper(container);
      expect(wrapper.style.width).toBeFalsy();
      expect(wrapper.style.marginInline).toBeFalsy();
    });

    // @codex:example pithy.ui-kit.page-section
    it('applies full-bleed styles with logical properties when fullBleed', () => {
      const { container } = renderSection({ fullBleed: true });
      const wrapper = getWrapper(container);
      expect(wrapper.style.width).toBe('100vw');
      expect(wrapper.style.marginInline).toBe('calc(50% - 50vw)');
    });
  });

  // ================================================================
  // id prop
  // ================================================================
  describe('id prop', () => {
    it('does not set id by default', () => {
      const { container } = renderSection();
      const wrapper = getWrapper(container);
      expect(wrapper.id).toBe('');
    });

    it('sets the element id when provided', () => {
      const { container } = renderSection({ id: 'features' });
      const wrapper = getWrapper(container);
      expect(wrapper.id).toBe('features');
    });
  });

  // ================================================================
  // Content projection
  // ================================================================
  describe('Content projection', () => {
    it('renders children inside the wrapper', () => {
      const { container } = renderSection();
      const children = container.querySelectorAll('.child');
      expect(children.length).toBe(2);
      expect(children[0].textContent?.trim()).toBe('Item A');
      expect(children[1].textContent?.trim()).toBe('Item B');
    });
  });

  // ================================================================
  // DEV validation
  // ================================================================
  describe('DEV validation', () => {
    it('warns and falls back for invalid spacing value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const { container } = renderSection({ spacing: '2xl' as any });
      const wrapper = getWrapper(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<PageSection>] Invalid spacing value: "2xl"')
      );
      // Falls back to "lg"
      expect(wrapper.classList.contains('u-py-lg')).toBe(true);

      warnSpy.mockRestore();
    });

    it('warns and falls back for invalid as value', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const { container } = renderSection({ as: 'div' as any });
      const wrapper = getWrapper(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<PageSection>] Invalid as value: "div"')
      );
      // Falls back to "section"
      expect(wrapper.tagName).toBe('SECTION');

      warnSpy.mockRestore();
    });

    it('warns when contained and fullBleed are both true', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const { container } = renderSection({ contained: true, fullBleed: true });
      const wrapper = getWrapper(container);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          '"contained" and "fullBleed" are mutually exclusive'
        )
      );
      // fullBleed takes precedence — no containment styles
      expect(wrapper.style.width).toBe('100vw');
      expect(wrapper.style.maxWidth).toBe('');

      warnSpy.mockRestore();
    });

    it('does not warn for valid props', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      renderSection({ spacing: 'md', as: 'article' });

      expect(warnSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Edge cases
  // ================================================================
  describe('Edge cases', () => {
    it('renders with no children', () => {
      const result = PageSection({ spacing: 'md' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const wrapper = container.firstElementChild as HTMLElement;
      expect(wrapper.tagName).toBe('SECTION');
      expect(wrapper.classList.contains('u-py-md')).toBe(true);
      result.destroy();
    });

    it('fullBleed takes precedence over contained', () => {
      const result = PageSection({ contained: true, fullBleed: true });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const wrapper = container.firstElementChild as HTMLElement;
      // fullBleed styles applied
      expect(wrapper.style.width).toBe('100vw');
      expect(wrapper.style.marginInline).toBe('calc(50% - 50vw)');
      // contained styles NOT applied
      expect(wrapper.style.maxWidth).toBeFalsy();
      expect(wrapper.style.paddingInline).toBeFalsy();
      result.destroy();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('cleans up DOM on destroy()', () => {
      const { container, destroy } = renderSection();
      expect(getWrapper(container)).toBeDefined();
      destroy();
      expect(container.querySelector('.child')).toBeNull();
    });
  });
});
