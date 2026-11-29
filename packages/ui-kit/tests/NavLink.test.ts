import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { NavLink, type NavLinkProps } from '../src/structural/NavLink';
import { setGlobalRouter } from '@pithyjs/router';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/**
 * Create a minimal mock router for testing NavLink directive integration.
 * Only implements the methods that routerLink() actually calls.
 */
function createMockRouter(initialPath = '/') {
  const stateSignal = signal({ path: initialPath } as any);
  return {
    navigate: vi.fn().mockResolvedValue(true),
    state: () => stateSignal,
    _stateSignal: stateSignal,
  };
}

/**
 * Render NavLink by injecting props into the compilation context.
 *
 * In production, the Vite plugin transforms html`` calls to pass local
 * variables as context.  In tests we simulate this via __getComponentContext
 * which html() merges into the compileTemplate context.
 *
 * We must include ALL variables referenced in NavLink's template (including
 * destructured defaults), not just the caller's props.
 */
function renderNavLink(props: NavLinkProps): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
  container: HTMLElement;
} {
  const originalGetContext = (globalThis as any).__getComponentContext;
  const originalLegacyContext = (globalThis as any).__pithyComponentContext;

  // Mirror NavLink's destructuring defaults — the Vite plugin captures the
  // resolved local variables, not the raw props object.
  const linkClass = props.linkClass ?? '';
  const linkClasses = linkClass ? linkClass.split(/\s+/).filter(Boolean) : [];
  const resolvedContext = {
    to: props.to,
    prefetch: props.prefetch ?? 'none',
    activeClass: props.activeClass ?? 'router-link-active',
    exactActive: props.exactActive ?? false,
    replace: props.replace ?? false,
    linkClasses,
  };

  (globalThis as any).__getComponentContext = () => resolvedContext;
  (globalThis as any).__pithyComponentContext = { __slotMap: new Map() };

  try {
    const result = NavLink(props);
    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);
    return { ...result, container };
  } finally {
    (globalThis as any).__getComponentContext = originalGetContext;
    (globalThis as any).__pithyComponentContext = originalLegacyContext;
  }
}

/** Get the <a> element from a rendered NavLink container. */
function getAnchor(container: HTMLElement): HTMLAnchorElement {
  const a = container.querySelector('a');
  if (!a) throw new Error('NavLink did not render an <a> element');
  return a;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<NavLink> Structural Component', () => {
  let mockRouter: ReturnType<typeof createMockRouter>;

  beforeEach(() => {
    document.body.innerHTML = '';
    mockRouter = createMockRouter('/');
    setGlobalRouter(mockRouter as any);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__getComponentContext = undefined;
    (globalThis as any).__pithyComponentContext = undefined;
  });

  // ================================================================
  // Rendering
  // ================================================================
  describe('Rendering', () => {
    // @codex:example pithy.ui-kit.nav-link
    it('should render an <a> element with correct href', () => {
      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);
      expect(anchor.getAttribute('href')).toBe('/about');
    });

    it('should apply the data-router-link marker', () => {
      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);
      expect(anchor.hasAttribute('data-router-link')).toBe(true);
    });

    it('should mark anchor as router-bound', () => {
      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);
      expect(anchor.hasAttribute('data-router-bound')).toBe(true);
    });

    it('should return a valid { el, destroy } result', () => {
      const result = renderNavLink({ to: '/' });
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Bound Attributes → Directive Pipeline
  // ================================================================
  describe('Bound Attributes → Directive Pipeline', () => {
    it('should forward prefetch attribute to the directive binder', () => {
      const { container } = renderNavLink({
        to: '/products',
        prefetch: 'hover',
      });
      const anchor = getAnchor(container);
      expect(anchor.getAttribute('data-prefetch')).toBe('hover');
    });

    it('should forward activeClass attribute to the directive binder', () => {
      const { container } = renderNavLink({
        to: '/about',
        activeClass: 'is-active',
      });
      const anchor = getAnchor(container);
      expect(anchor.getAttribute('active-class')).toBe('is-active');
    });

    it('should set exact-match attribute when exactActive is true', () => {
      const { container } = renderNavLink({ to: '/about', exactActive: true });
      const anchor = getAnchor(container);
      expect(anchor.hasAttribute('exact-match')).toBe(true);
    });

    it('should NOT set exact-match when exactActive is false (default)', () => {
      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);
      expect(anchor.hasAttribute('exact-match')).toBe(false);
    });

    it('should set replace attribute when replace is true', () => {
      const { container } = renderNavLink({ to: '/about', replace: true });
      const anchor = getAnchor(container);
      expect(anchor.hasAttribute('replace')).toBe(true);
    });

    it('should NOT set replace when replace is false (default)', () => {
      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);
      expect(anchor.hasAttribute('replace')).toBe(false);
    });

    it('should remove data-bind-* attributes after processing (no double-bind)', () => {
      const { container } = renderNavLink({ to: '/about', prefetch: 'hover' });
      const anchor = getAnchor(container);
      // bindBoundAttributes should have removed data-bind-* attrs
      const dataBind = Array.from(anchor.attributes).filter(a =>
        a.name.startsWith('data-bind-')
      );
      expect(dataBind).toHaveLength(0);
    });
  });

  // ================================================================
  // Router Integration (click navigation)
  // ================================================================
  describe('Router Integration', () => {
    // @codex:example pithy.ui-kit.nav-link
    it('should call router.navigate on click', () => {
      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);

      anchor.click();

      expect(mockRouter.navigate).toHaveBeenCalledWith(
        '/about',
        expect.objectContaining({ replace: false })
      );
    });

    it('should pass replace: true to router.navigate', () => {
      const { container } = renderNavLink({ to: '/settings', replace: true });
      const anchor = getAnchor(container);

      anchor.click();

      expect(mockRouter.navigate).toHaveBeenCalledWith(
        '/settings',
        expect.objectContaining({ replace: true })
      );
    });

    it('should prevent default on click', () => {
      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);

      let defaultPrevented = false;
      anchor.addEventListener('click', e => {
        defaultPrevented = e.defaultPrevented;
      });

      anchor.click();

      expect(defaultPrevented).toBe(true);
    });
  });

  // ================================================================
  // Active State
  // ================================================================
  describe('Active State', () => {
    it('should apply active class when path matches', () => {
      mockRouter = createMockRouter('/about');
      setGlobalRouter(mockRouter as any);

      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);

      expect(anchor.classList.contains('router-link-active')).toBe(true);
      expect(anchor.getAttribute('aria-current')).toBe('page');
    });

    it('should NOT apply active class when path does not match', () => {
      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);

      expect(anchor.classList.contains('router-link-active')).toBe(false);
      expect(anchor.hasAttribute('aria-current')).toBe(false);
    });

    it('should use custom activeClass name', () => {
      mockRouter = createMockRouter('/about');
      setGlobalRouter(mockRouter as any);

      const { container } = renderNavLink({
        to: '/about',
        activeClass: 'is-active',
      });
      const anchor = getAnchor(container);

      expect(anchor.classList.contains('is-active')).toBe(true);
    });

    it('should match partial paths without exactActive', () => {
      mockRouter = createMockRouter('/about/team');
      setGlobalRouter(mockRouter as any);

      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);

      expect(anchor.classList.contains('router-link-active')).toBe(true);
    });

    it('should NOT match partial paths with exactActive', () => {
      mockRouter = createMockRouter('/about/team');
      setGlobalRouter(mockRouter as any);

      const { container } = renderNavLink({ to: '/about', exactActive: true });
      const anchor = getAnchor(container);

      expect(anchor.classList.contains('router-link-active')).toBe(false);
    });

    it('should update active state reactively on router state change', () => {
      mockRouter = createMockRouter('/');
      setGlobalRouter(mockRouter as any);

      const { container } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);

      expect(anchor.classList.contains('router-link-active')).toBe(false);

      // Simulate navigation
      mockRouter._stateSignal.set({ path: '/about' } as any);

      expect(anchor.classList.contains('router-link-active')).toBe(true);
      expect(anchor.getAttribute('aria-current')).toBe('page');
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('should remove click listener on destroy', () => {
      const { container, destroy } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);

      destroy();

      mockRouter.navigate.mockClear();
      anchor.click();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('should stop reactive state subscription on destroy', () => {
      mockRouter = createMockRouter('/');
      setGlobalRouter(mockRouter as any);

      const { container, destroy } = renderNavLink({ to: '/about' });
      const anchor = getAnchor(container);

      expect(anchor.classList.contains('router-link-active')).toBe(false);

      destroy();

      // After destroy, state changes should NOT update active class
      mockRouter._stateSignal.set({ path: '/about' } as any);
      expect(anchor.classList.contains('router-link-active')).toBe(false);
    });
  });

  // ================================================================
  // linkClass Prop
  // ================================================================
  describe('linkClass Prop', () => {
    it('should apply linkClass to the anchor element', () => {
      const { container } = renderNavLink({
        to: '/about',
        linkClass: 'nav-item',
      });
      const anchor = getAnchor(container);
      expect(anchor.classList.contains('nav-item')).toBe(true);
    });

    it('should apply multiple space-separated classes from linkClass', () => {
      const { container } = renderNavLink({
        to: '/about',
        linkClass: 'nav-item text-bold underline',
      });
      const anchor = getAnchor(container);
      expect(anchor.classList.contains('nav-item')).toBe(true);
      expect(anchor.classList.contains('text-bold')).toBe(true);
      expect(anchor.classList.contains('underline')).toBe(true);
    });

    it('should be additive — linkClass does not replace the active class', () => {
      mockRouter = createMockRouter('/about');
      setGlobalRouter(mockRouter as any);

      const { container } = renderNavLink({
        to: '/about',
        linkClass: 'nav-item',
      });
      const anchor = getAnchor(container);

      expect(anchor.classList.contains('router-link-active')).toBe(true);
      expect(anchor.classList.contains('nav-item')).toBe(true);
    });

    it('should handle empty linkClass without adding classes', () => {
      const { container } = renderNavLink({ to: '/about', linkClass: '' });
      const anchor = getAnchor(container);
      // Only expect no extra classes beyond what the directive pipeline adds
      expect(anchor.className).not.toContain('undefined');
      expect(anchor.className).not.toContain('null');
    });

    it('should handle whitespace-only linkClass without adding classes', () => {
      const { container } = renderNavLink({ to: '/about', linkClass: '   ' });
      const anchor = getAnchor(container);
      expect(anchor.className).not.toContain('undefined');
      expect(anchor.className).not.toContain('null');
    });

    it('should default to no extra classes when linkClass is omitted', () => {
      const { container: withoutClass } = renderNavLink({ to: '/about' });
      const { container: withEmpty } = renderNavLink({
        to: '/about',
        linkClass: '',
      });

      const anchorWithout = getAnchor(withoutClass);
      const anchorWithEmpty = getAnchor(withEmpty);

      expect(anchorWithout.className).toBe(anchorWithEmpty.className);
    });
  });

  // ================================================================
  // Edge Cases
  // ================================================================
  describe('Unsafe to', () => {
    it.each(['javascript:alert(1)', 'java\nscript:alert(1)', '/\\evil.com'])(
      'renders no href and DEV-warns for %j',
      to => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const result = NavLink({ to });
        const container = document.createElement('div');
        container.appendChild(result.el);
        document.body.appendChild(container);
        const anchor = getAnchor(container);
        expect(anchor.hasAttribute('href')).toBe(false);
        anchor.click();
        expect(mockRouter.navigate).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('[<NavLink>] Unsafe to rejected')
        );
        result.destroy();
        warn.mockRestore();
      }
    );

    it.each([undefined, null, 42])(
      'renders no href instead of throwing for to=%j',
      to => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const result = NavLink({ to } as unknown as NavLinkProps);
        const container = document.createElement('div');
        container.appendChild(result.el);
        expect(getAnchor(container).hasAttribute('href')).toBe(false);
        result.destroy();
        warn.mockRestore();
      }
    );

    it('warns that an empty to is empty, not unsafe', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const result = NavLink({ to: '' });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('`to` was empty or whitespace-only')
      );
      result.destroy();
      warn.mockRestore();
    });

    it('warns that a non-string to is not a string', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const result = NavLink({ to: {} } as unknown as NavLinkProps);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('expected a string, got object')
      );
      result.destroy();
      warn.mockRestore();
    });

    it('trims a safe to before binding it', () => {
      const result = NavLink({ to: ' /about\n' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      expect(getAnchor(container).getAttribute('href')).toBe('/about');
      result.destroy();
    });

    it('keeps a safe to', () => {
      const result = NavLink({ to: '/about' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      expect(getAnchor(container).getAttribute('href')).toBe('/about');
      result.destroy();
    });
  });

  describe('Edge Cases', () => {
    it("should handle root path '/' correctly for active state", () => {
      mockRouter = createMockRouter('/');
      setGlobalRouter(mockRouter as any);

      const { container } = renderNavLink({ to: '/' });
      const anchor = getAnchor(container);

      expect(anchor.classList.contains('router-link-active')).toBe(true);
    });

    it("should NOT match '/' as active for all paths", () => {
      mockRouter = createMockRouter('/about');
      setGlobalRouter(mockRouter as any);

      const { container } = renderNavLink({ to: '/' });
      const anchor = getAnchor(container);

      // The '/' special case in routerLink: href === '/' ? state.path === '/' : true
      // When state.path is "/about" and href is "/", state.path === "/" is false
      expect(anchor.classList.contains('router-link-active')).toBe(false);
    });

    it('should render with all default props', () => {
      const { container } = renderNavLink({ to: '/test' });
      const anchor = getAnchor(container);

      expect(anchor.getAttribute('href')).toBe('/test');
      expect(anchor.getAttribute('data-prefetch')).toBe('none');
      expect(anchor.getAttribute('active-class')).toBe('router-link-active');
      expect(anchor.hasAttribute('exact-match')).toBe(false);
      expect(anchor.hasAttribute('replace')).toBe(false);
    });
  });
});
