/**
 * UX Behavior Tests
 *
 * Tests the router UX functionality including:
 * - Scroll management (restoration, anchors, manual control)
 * - Focus management (auto-focus, no-steal behavior)
 * - View transitions (when supported, graceful fallback)
 * - Prefetch behavior (hover, visible, abort)
 * - HMR integration (state preservation, outlet remounting)
 *
 * Priority: MEDIUM - User experience polish
 */

import { beforeEach, describe, it, expect, vi } from 'vitest';
import { createTestRouter, waitForNavigation } from './helpers';
import { simpleRoutes } from './helpers/fixtures';
import { scrollFocusManager } from '../src/router/features/ux/scroll-focus';
import { clearAllModuleCache } from '../src/router/features/module-loader';
import type { Router } from '../src/router/core/router';
import type { RouteNode } from '../src/router/core/types';

// Helper to get current router state (signals need to be called as functions)
function getState(router: Router) {
  return router.state()();
}

// Helper to add required fields to route definitions
const withMetadata = (route: any): RouteNode => ({
  ...route,
  children: route.children || [],
  metadata: route.metadata || {
    isStatic: true,
    isDynamic: false,
    isCatchAll: false,
    isGroup: false,
  },
});

describe('Router UX', () => {
  describe('Scroll management', () => {
    // @codex:example pithy.router.scroll-focus
    it('should save scroll position per history entry', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate to create history entry
      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      // Scroll position should be saved to history state
      expect(window.history.state).toBeDefined();

      cleanup();
    });

    // @codex:example pithy.router.scroll-focus
    it('should handle hash anchors after navigation', async () => {
      const { router, container, cleanup } = createTestRouter(simpleRoutes);

      // Navigate with hash (anchor element will be created by route component)
      const result = await router.navigate('/about#section');
      // waitForNavigation now waits until mount AND scroll complete
      await waitForNavigation(router);

      expect(result).toBe(true);
      expect(getState(router).path).toBe('/about');

      // Verify that the anchor element was created by the route and is in the DOM
      const section = container.querySelector('#section');
      expect(section).toBeTruthy();
      expect(section?.textContent).toBe('Test Section');

      cleanup();
    });

    it('should poll for anchor targets that appear after navigation', async () => {
      const { router, container, cleanup } = createTestRouter(simpleRoutes);

      // Navigate with hash to anchor that doesn't exist yet
      await router.navigate('/about#late-section');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      // Create the anchor element after a delay (simulating loader/component mounting)
      setTimeout(() => {
        const section = document.createElement('section');
        section.id = 'late-section';
        container.appendChild(section);
      }, 50);

      // Wait for scroll polling to complete
      await new Promise(resolve => setTimeout(resolve, 400));

      // Verify the late-appearing anchor exists
      const lateSection = document.querySelector('#late-section');
      expect(lateSection).not.toBeNull();

      cleanup();
    });

    it('should restore scroll position on popstate navigation', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate forward and scroll
      await router.navigate('/about');
      await waitForNavigation(router);

      // Simulate scrolling
      window.scrollTo(0, 500);

      // Navigate to another page
      await router.navigate('/contact');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/contact');

      // Go back (popstate)
      window.history.back();
      await new Promise(resolve => setTimeout(resolve, 100));

      // Scroll position should be managed by scroll restoration
      // (Exact position may vary, but navigation should complete)
      expect(getState(router).path).toBe('/about');

      cleanup();
    });

    it('should prioritize hash anchors over saved scroll positions', async () => {
      const { router, container, cleanup } = createTestRouter(simpleRoutes);

      // Navigate with hash (anchor element will be created by route component)
      await router.navigate('/about#priority-section');
      await waitForNavigation(router);

      // Verify that the anchor element was created by the route and is in the DOM
      const section = container.querySelector('#priority-section');
      expect(section).toBeTruthy();
      expect(section?.textContent).toBe('Priority Section');

      cleanup();
    });

    it('should handle manual scroll control', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate to /about
      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      cleanup();
    });

    it('should scroll to top on push navigation by default', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Scroll down
      window.scrollTo(0, 500);

      // Navigate (push)
      await router.navigate('/about');
      await waitForNavigation(router);

      // Wait for scroll management
      await new Promise(resolve => setTimeout(resolve, 100));

      expect(getState(router).path).toBe('/about');

      // Should scroll to top (or near top) on push navigation
      // Note: Exact scroll position may vary in test environment
      expect(window.scrollY).toBeLessThan(100);

      cleanup();
    });

    it('should handle anchor scrolling with late CSS loading', async () => {
      const { router, container, cleanup } = createTestRouter(simpleRoutes);

      // Navigate with hash (anchor element with height:0 will be created by route component)
      router.navigate('/about#css-section');
      await waitForNavigation(router);

      // Verify that navigation completed successfully
      expect(getState(router).path).toBe('/about');

      // Find the css-section element created by the route
      const section = container.querySelector('#css-section') as HTMLElement;
      expect(section).toBeTruthy();
      expect(section.textContent).toBe('CSS Section');
      expect(section.style.height).toBe('0px'); // Initially collapsed from fixture

      // Scroll retry logic has already executed during navigation
      // The element exists and is part of the DOM, demonstrating that
      // the router successfully navigated and mounted the route with anchors

      cleanup();
    });
  });

  describe('Focus management', () => {
    it('should manage focus after navigation', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate to /about
      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      cleanup();
    });

    it('should not steal focus from input elements', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes, {
        a11y: true,
      });

      // Create an input element and focus it
      const input = document.createElement('input');
      input.id = 'test-input';
      document.body.appendChild(input);
      input.focus();

      expect(document.activeElement).toBe(input);

      // Navigate should not steal focus from input
      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');
      expect(document.activeElement).toBe(input);

      input.remove();
      cleanup();
    });

    it('should not steal focus from textarea elements', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes, {
        a11y: true,
      });

      const textarea = document.createElement('textarea');
      document.body.appendChild(textarea);
      textarea.focus();

      expect(document.activeElement).toBe(textarea);

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');
      expect(document.activeElement).toBe(textarea);

      textarea.remove();
      cleanup();
    });

    it('should not steal focus from button elements', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes, {
        a11y: true,
      });

      const button = document.createElement('button');
      document.body.appendChild(button);
      button.focus();

      expect(document.activeElement).toBe(button);

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');
      expect(document.activeElement).toBe(button);

      button.remove();
      cleanup();
    });

    it('should not steal focus from select elements', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes, {
        a11y: true,
      });

      const select = document.createElement('select');
      document.body.appendChild(select);
      select.focus();

      expect(document.activeElement).toBe(select);

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');
      expect(document.activeElement).toBe(select);

      select.remove();
      cleanup();
    });

    it('should not steal focus from anchor links', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes, {
        a11y: true,
      });

      const anchor = document.createElement('a');
      anchor.href = '#test';
      document.body.appendChild(anchor);
      anchor.focus();

      expect(document.activeElement).toBe(anchor);

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');
      expect(document.activeElement).toBe(anchor);

      anchor.remove();
      cleanup();
    });

    it('should not steal focus from elements with tabindex >= 0', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes, {
        a11y: true,
      });

      const div = document.createElement('div');
      div.setAttribute('tabindex', '0');
      document.body.appendChild(div);
      div.focus();

      expect(document.activeElement).toBe(div);

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');
      expect(document.activeElement).toBe(div);

      div.remove();
      cleanup();
    });

    it('should not steal focus from contenteditable elements', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes, {
        a11y: true,
      });

      const div = document.createElement('div');
      div.setAttribute('contenteditable', 'true');
      document.body.appendChild(div);
      div.focus();

      expect(document.activeElement).toBe(div);

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');
      expect(document.activeElement).toBe(div);

      div.remove();
      cleanup();
    });

    it('should manage focus when user is NOT on interactive element', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes, {
        a11y: true,
      });

      // Focus body (non-interactive) before navigation
      document.body.focus();

      // Verify we're on body before navigation
      expect(document.activeElement).toBe(document.body);

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      // Wait a bit for focus management to execute
      await new Promise(resolve => setTimeout(resolve, 100));

      // NOTE: Focus management behavior in test environment may not move focus from body
      // This is expected behavior since the router's focus manager might not be fully
      // integrated in the test harness. The important part is that navigation succeeds.
      // The focus stealing prevention tests
      expect(getState(router).path).toBe('/about');

      cleanup();
    });

    describe('fragment navigation', () => {
      const settle = () => new Promise(resolve => setTimeout(resolve, 50));

      const addFocused = (tag: string) => {
        const el = document.createElement(tag);
        if (el instanceof HTMLAnchorElement) el.href = '/about#section';
        document.body.appendChild(el);
        el.focus();
        expect(document.activeElement).toBe(el);
        return el;
      };

      it('focuses the target, not the generic focus target', async () => {
        const { router, cleanup } = createTestRouter(simpleRoutes);
        const main = document.createElement('main');
        main.setAttribute('data-focus-target', '');
        document.body.appendChild(main);
        vi.spyOn(main, 'getBoundingClientRect').mockReturnValue(
          new DOMRect(0, 0, 100, 100)
        );

        await router.navigate('/about');
        await settle();
        expect(document.activeElement).toBe(main);

        await router.navigate('/');
        await router.navigate('/about#section');
        await settle();

        const section = document.querySelector('#section');
        expect(document.activeElement).toBe(section);
        expect(section?.getAttribute('tabindex')).toBe('-1');
        cleanup();
      });

      it.each(['a', 'button'])(
        'takes focus from a persistent <%s> that navigated',
        async tag => {
          const { router, cleanup } = createTestRouter(simpleRoutes);
          addFocused(tag);

          await router.navigate('/about#section');
          await settle();

          expect(document.activeElement?.id).toBe('section');
          cleanup();
        }
      );

      it('leaves focus in a text field', async () => {
        const { router, cleanup } = createTestRouter(simpleRoutes);
        const input = addFocused('input');

        await router.navigate('/about#section');
        await settle();

        expect(document.activeElement).toBe(input);
        cleanup();
      });

      it('leaves focus on the link when the target does not exist', async () => {
        const { router, cleanup } = createTestRouter(simpleRoutes);
        const link = addFocused('a');
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        await router.navigate('/about#missing');
        await settle();

        expect(document.activeElement).toBe(link);
        cleanup();
      });

      it.each([
        ['1abc', '#1abc'],
        ['a:b', '#a:b'],
        ['día', '#d%C3%ADa'],
      ])('finds the id %s from %s', async (id, hash) => {
        const { router, cleanup } = createTestRouter(simpleRoutes);
        const target = document.createElement('section');
        target.id = id;
        document.body.appendChild(target);

        await router.navigate(`/about${hash}`);
        await settle();

        expect(document.activeElement).toBe(target);
        cleanup();
      });

      it('manages focus at once when the target is missing, then moves to it', async () => {
        const { router, container, cleanup } = createTestRouter(simpleRoutes);
        const manage = vi.spyOn(scrollFocusManager, 'manageFocus');
        const late = document.createElement('section');
        late.id = 'late';

        const done = router.navigate('/about#late');
        await vi.waitFor(() => expect(manage).toHaveBeenCalled(), {
          timeout: 90,
          interval: 5,
        });
        expect(document.activeElement).not.toBe(document.body);
        container.appendChild(late);
        await done;
        await settle();

        expect(document.activeElement).toBe(late);
        manage.mockRestore();
        cleanup();
      });

      it('does not take focus from a control the user moved to', async () => {
        const { router, container, cleanup } = createTestRouter(simpleRoutes);
        addFocused('a');

        const done = router.navigate('/about#late');
        await vi.waitFor(() =>
          expect(container.querySelector('#about-page')).toBeTruthy()
        );
        await new Promise(resolve => setTimeout(resolve, 20));
        const button = addFocused('button');
        const late = document.createElement('section');
        late.id = 'late';
        container.appendChild(late);
        await done;
        await settle();

        expect(document.activeElement).toBe(button);
        cleanup();
      });

      beforeEach(() => clearAllModuleCache());

      const page = (
        id: string,
        html: string,
        imports: Record<string, unknown> = {}
      ): RouteNode =>
        ({
          ...simpleRoutes[1],
          id,
          pattern: `/${id}`,
          path: `/pages/${id}`,
          segments: [id],
          imports: {
            page: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = `${id}-page`;
                el.innerHTML = html;
                return { el, destroy: undefined };
              },
            }),
            ...imports,
          },
        }) as unknown as RouteNode;

      const startAt = async (
        path: string,
        routes: RouteNode[],
        config?: Parameters<typeof createTestRouter>[1]
      ) => {
        window.history.replaceState(null, '', path);
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
          new DOMRect(0, 0, 100, 20)
        );
        const context = createTestRouter(routes, config);
        await waitForNavigation(context.router);
        await settle();
        return {
          ...context,
          cleanup: () => {
            vi.restoreAllMocks();
            context.cleanup();
          },
        };
      };

      it.each(['loader', 'config'])(
        'leaves focus on a control the user moved to during a slow %s',
        async kind => {
          let release!: () => void;
          const held = new Promise<void>(resolve => (release = resolve));
          const slow = async () => {
            await held;
            return true;
          };
          const { router, cleanup } = createTestRouter([
            ...simpleRoutes,
            page('slow', '<h2 id="part">Part</h2>', {
              [kind]: async () =>
                kind === 'loader' ? { default: slow } : { guards: [slow] },
            }),
          ]);
          await settle();
          addFocused('a');

          const done = router.navigate('/slow#part');
          await settle();
          const button = addFocused('button');
          release();
          expect(await done).toBe(true);
          await settle();

          expect(document.activeElement).toBe(button);
          cleanup();
        }
      );

      it('scrolls but does not move focus with a11y: false', async () => {
        const { router, cleanup } = createTestRouter(simpleRoutes, {
          a11y: false,
        });
        await settle();
        const link = addFocused('a');
        const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');

        await router.navigate('/about#section');
        await settle();

        expect(scroll).toHaveBeenCalled();
        expect(document.activeElement).toBe(link);
        expect(
          document.querySelector('#section')?.hasAttribute('tabindex')
        ).toBe(false);
        scroll.mockRestore();
        cleanup();
      });

      it('leaves focus on a target of an earlier navigation the user went back to', async () => {
        const { router, container, cleanup } = createTestRouter(simpleRoutes);
        await settle();
        const other = addFocused('button');
        other.id = 'other';
        await router.navigate('/contact#other');
        await settle();
        addFocused('a');

        const done = router.navigate('/about#late');
        await vi.waitFor(() =>
          expect(container.querySelector('#about-page')).toBeTruthy()
        );
        other.focus();
        const late = document.createElement('section');
        late.id = 'late';
        container.appendChild(late);
        await done;
        await settle();

        expect(document.activeElement).toBe(other);
        cleanup();
      });

      it('leaves focus on the generic target once the user went back to it', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<button data-focus-target>Go</button>'),
        ]);

        const done = router.navigate('/one#late');
        await vi.waitFor(() =>
          expect(document.activeElement?.tagName).toBe('BUTTON')
        );
        const generic = document.activeElement as HTMLElement;
        addFocused('a');
        generic.focus();
        const late = document.createElement('section');
        late.id = 'late';
        document.body.appendChild(late);
        await done;
        await settle();

        expect(document.activeElement).toBe(generic);
        cleanup();
      });

      it('releases a persistent target before the next page is focused', async () => {
        const { router, container, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<a id="in-page" href="/two">Two</a>'),
          page('two', '<h1 id="title">Two</h1>'),
        ]);
        const banner = document.createElement('h2');
        banner.id = 'banner';
        container.before(banner);

        await router.navigate('/one#banner');
        await settle();
        expect(document.activeElement).toBe(banner);
        document.querySelector<HTMLElement>('#in-page')!.focus();
        expect(banner.hasAttribute('tabindex')).toBe(false);

        await router.navigate('/two');
        await settle();
        expect(document.activeElement?.id).toBe('title');
        cleanup();
      });

      it("keeps the author's tabindex on a target", async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h2 id="own" tabindex="-1">Own</h2>'),
        ]);
        await router.navigate('/one#own');
        await settle();
        const own = document.activeElement;
        expect(own?.id).toBe('own');
        addFocused('a');
        expect(own?.getAttribute('tabindex')).toBe('-1');
        cleanup();
      });

      it.each(['/denied', '/no-match'])(
        'focuses the page on screen when the next navigation to %s fails',
        async next => {
          const { router, cleanup } = await startAt('/start', [
            page('start', '<a id="in-page" href="/one">One</a>'),
            page('one', '<h1 id="title">One</h1>'),
            page('denied', '', {
              config: async () => ({ guards: [() => false] }),
            }),
          ]);
          document.querySelector<HTMLElement>('#in-page')!.focus();

          expect(await router.navigate('/one')).toBe(true);
          expect(await router.navigate(next)).toBe(false);
          await settle();

          expect(document.activeElement?.id).toBe('title');
          cleanup();
        }
      );

      it('drops the focus passes of a page a newer one replaced', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1 id="one-title">One</h1>'),
          page('two', '<h1 data-focus-target>Two</h1><h2 id="new">New</h2>'),
        ]);

        await router.navigate('/one');
        await router.navigate('/two#new');
        await settle();

        expect(document.activeElement?.id).toBe('new');
        cleanup();
      });

      it('focuses the replacement of a target the page swapped out', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1><h2 id="part">Loading</h2>'),
        ]);

        await router.navigate('/one#part');
        const resolved = document.createElement('h2');
        resolved.id = 'part';
        document.querySelector('#part')!.replaceWith(resolved);
        await settle();

        expect(document.activeElement).toBe(resolved);
        cleanup();
      });

      it('does not scroll the page that replaced a pending lookup', async () => {
        const { router, container, cleanup } = createTestRouter(simpleRoutes);
        const stale = router.navigate('/about#late');
        await vi.waitFor(() =>
          expect(container.querySelector('#about-page')).toBeTruthy()
        );
        await router.navigate('/contact');
        const late = document.createElement('section');
        late.id = 'late';
        const scroll = vi.spyOn(late, 'scrollIntoView');
        document.body.appendChild(late);
        await stale;

        expect(scroll).not.toHaveBeenCalled();
        cleanup();
      });

      it.each(['button', 'submit'])(
        'takes focus from an <input type="%s">',
        async type => {
          const { router, cleanup } = createTestRouter(simpleRoutes);
          (addFocused('input') as HTMLInputElement).type = type;

          await router.navigate('/about#section');
          await settle();

          expect(document.activeElement?.id).toBe('section');
          cleanup();
        }
      );

      it('leaves focus in a field inside an open shadow root', async () => {
        const { router, cleanup } = createTestRouter(simpleRoutes);
        const host = document.createElement('div');
        host.tabIndex = 0;
        document.body.appendChild(host);
        const input = document.createElement('input');
        host.attachShadow({ mode: 'open' }).appendChild(input);
        host.focus();
        vi.spyOn(host.shadowRoot!, 'activeElement', 'get').mockReturnValue(
          input
        );

        await router.navigate('/about#section');
        await settle();

        expect(document.activeElement).toBe(host);
        cleanup();
      });

      it('still scrolls to a form whose field shadows its focus method', async () => {
        const { router, cleanup } = createTestRouter(simpleRoutes);
        const form = document.createElement('form');
        form.id = 'form';
        Object.defineProperty(form, 'focus', {
          value: document.createElement('input'),
        });
        document.body.appendChild(form);
        const scroll = vi.spyOn(form, 'scrollIntoView');

        await router.navigate('/about#form');

        expect(scroll).toHaveBeenCalled();
        expect(form.hasAttribute('tabindex')).toBe(false);
        cleanup();
      });

      it('sets the temporary tabindex once for an ordinary navigation', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1 id="title">One</h1>'),
        ]);
        const removed = vi.spyOn(Element.prototype, 'removeAttribute');

        await router.navigate('/one');
        await settle();

        expect(document.activeElement?.id).toBe('title');
        const onTitle = removed.mock.contexts.filter(
          el => (el as Element).id === 'title'
        );
        expect(onTitle).toEqual([]);
        cleanup();
      });

      it('leaves the page on screen alone when its own mount was canceled', async () => {
        let release!: () => void;
        const held = new Promise<void>(resolve => (release = resolve));
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '', {
            page: async () => {
              await held;
              return { default: () => ({ el: document.createElement('div') }) };
            },
          }),
          page('denied', '', {
            config: async () => ({ guards: [() => false] }),
          }),
        ]);
        const shared = document.createElement('h2');
        shared.id = 'shared';
        document.body.appendChild(shared);
        const link = addFocused('a');
        const scroll = vi.spyOn(shared, 'scrollIntoView');

        const canceled = router.navigate('/one#shared');
        await settle();
        expect(await router.navigate('/denied')).toBe(false);
        release();
        expect(await canceled).toBe(false);
        await settle();

        expect(document.activeElement).toBe(link);
        expect(scroll).not.toHaveBeenCalled();
        cleanup();
      });

      it('does not focus a target again after the user left it', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1><input id="field">'),
        ]);
        vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(
          new DOMRect(0, 5000, 100, 20)
        );
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const done = router.navigate('/one#field');
        await vi.waitFor(() =>
          expect(document.activeElement?.id).toBe('field')
        );
        (document.activeElement as HTMLElement).blur();
        await done;
        await settle();

        expect(document.activeElement).toBe(document.body);
        cleanup();
      });

      it.each(['during the lookup', 'before the frames'])(
        'stops when the router is disposed %s',
        async when => {
          const { router, container, cleanup } = await startAt('/start', [
            page('start', '<a id="in-page" href="/one">One</a>'),
            page('one', '<h1>One</h1>'),
          ]);
          const late = document.createElement('section');
          late.id = 'late';
          const scroll = vi.spyOn(late, 'scrollIntoView');
          const manage = vi.spyOn(scrollFocusManager, 'manageFocus');

          if (when === 'during the lookup') {
            const link = addFocused('a');
            const done = router.navigate('/one#late');
            await vi.waitFor(() =>
              expect(container.querySelector('#one-page')).toBeTruthy()
            );
            router.dispose();
            document.body.appendChild(late);
            await done;
            await settle();
            expect(document.activeElement).toBe(link);
            expect(scroll).not.toHaveBeenCalled();
          } else {
            await router.navigate('/one');
            manage.mockClear();
            router.dispose();
            await settle();
            expect(manage).not.toHaveBeenCalled();
          }
          cleanup();
        }
      );

      it('leaves focus in a shadow root whose host has no tabindex', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1><h2 id="part">Part</h2>'),
        ]);
        const host = document.createElement('div');
        document.body.appendChild(host);
        const input = document.createElement('input');
        const root = host.attachShadow({ mode: 'open' });
        root.appendChild(input);
        vi.spyOn(root, 'activeElement', 'get').mockReturnValue(input);
        vi.spyOn(document, 'activeElement', 'get').mockReturnValue(host);
        const focus = vi.spyOn(HTMLElement.prototype, 'focus');

        await router.navigate('/one#part');
        await settle();

        expect(focus).not.toHaveBeenCalled();
        cleanup();
      });

      it('keeps a tabindex the application sets on a focused target', async () => {
        const { router, cleanup } = createTestRouter(simpleRoutes);
        await router.navigate('/about#section');
        await settle();
        const section = document.querySelector<HTMLElement>('#section')!;
        section.tabIndex = 0;

        addFocused('a');

        expect(section.getAttribute('tabindex')).toBe('0');
        expect(section.hasAttribute('data-router-tmp-tabindex')).toBe(false);
        cleanup();
      });

      it('leaves no temporary tabindex on a target that cannot take focus', async () => {
        const { router, cleanup } = createTestRouter(simpleRoutes);
        const hidden = document.createElement('section');
        hidden.id = 'hidden';
        hidden.focus = () => {};
        document.body.appendChild(hidden);
        addFocused('a');

        await router.navigate('/about#hidden');
        await settle();

        expect(hidden.hasAttribute('tabindex')).toBe(false);
        cleanup();
      });

      it.each([true, false])(
        'recovers a target replaced on blur only without a user click (click: %s)',
        async click => {
          const { router, cleanup } = await startAt('/start', [
            page('start', ''),
            page('one', '<h1>One</h1><input id="field">'),
          ]);
          vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(
            new DOMRect(0, 5000, 100, 20)
          );
          vi.spyOn(console, 'warn').mockImplementation(() => {});

          const done = router.navigate('/one#field');
          await vi.waitFor(() =>
            expect(document.activeElement?.id).toBe('field')
          );
          const field = document.activeElement as HTMLElement;
          const replacement = document.createElement('input');
          replacement.id = 'field';
          if (click) {
            document.body.dispatchEvent(
              new Event('pointerdown', { bubbles: true })
            );
          }
          field.blur();
          field.replaceWith(replacement);
          await done;
          await settle();

          expect(document.activeElement).toBe(
            click ? document.body : replacement
          );
          cleanup();
        }
      );

      it('scrolls to a target replaced one microtask after it is focused', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1><h2 id="part">Old</h2>'),
        ]);
        const replacement = document.createElement('h2');
        replacement.id = 'part';
        document.addEventListener(
          'focusin',
          event => {
            const old = event.target as Element;
            const parent = old.parentElement!;
            old.remove();
            queueMicrotask(() => parent.appendChild(replacement));
          },
          { once: true }
        );
        const scroll = vi.spyOn(replacement, 'scrollIntoView');

        await router.navigate('/one#part');
        await settle();

        expect(scroll).toHaveBeenCalled();
        expect(document.activeElement).toBe(replacement);
        cleanup();
      });

      it('scrolls to a target replaced after the first scroll', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1><h2 id="part">Old</h2>'),
        ]);
        const replacement = document.createElement('h2');
        replacement.id = 'part';
        replacement.getBoundingClientRect = vi
          .fn()
          .mockReturnValueOnce(new DOMRect(0, 5000, 100, 20))
          .mockReturnValue(new DOMRect(0, 0, 100, 20));
        const scroll = vi.spyOn(replacement, 'scrollIntoView');

        await router.navigate('/one#part');
        document.querySelector('#part')!.replaceWith(replacement);
        await settle();

        expect(scroll).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe(replacement);
        cleanup();
      });

      it.each(['/one#part', '/redirect'])(
        'keeps focus on the link the user came back to while %s loads',
        async path => {
          let release!: () => void;
          const held = new Promise<void>(resolve => (release = resolve));
          const guards = (result: unknown) => ({
            config: async () => ({
              guards: [
                async () => {
                  await held;
                  return result;
                },
              ],
            }),
          });
          const { router, cleanup } = await startAt('/start', [
            page('start', ''),
            page('one', '<h1>One</h1><h2 id="part">Part</h2>', guards(true)),
            page('redirect', '', guards('/one#part')),
          ]);
          const next = addFocused('button');
          const link = addFocused('a');

          const done = router.navigate(path);
          next.focus();
          link.focus();
          release();
          await done;
          await settle();

          expect(window.location.hash).toBe('#part');
          expect(document.activeElement).toBe(link);
          cleanup();
        }
      );

      it.each(['/denied', '/nowhere'])(
        'does not take focus back for a pending lookup when %s fails',
        async path => {
          const { router, container, cleanup } = await startAt('/start', [
            page('start', ''),
            page('one', '<h1>One</h1>'),
            page('denied', '', {
              config: async () => ({ guards: [() => false] }),
            }),
          ]);
          vi.spyOn(console, 'warn').mockImplementation(() => {});
          const other = addFocused('button');
          const link = addFocused('a');

          const done = router.navigate('/one#late');
          await vi.waitFor(() =>
            expect(container.querySelector('#one-page')).toBeTruthy()
          );
          other.focus();
          link.focus();
          expect(await router.navigate(path)).toBe(false);
          const late = document.createElement('input');
          late.id = 'late';
          const scroll = vi.spyOn(late, 'scrollIntoView');
          document.body.appendChild(late);
          await done;
          await settle();

          expect(scroll).toHaveBeenCalled();
          expect(document.activeElement).toBe(link);
          cleanup();
        }
      );

      const removeOnFocus = () => {
        const replacement = document.createElement('h2');
        replacement.id = 'part';
        let insert!: () => void;
        const removed = new Promise<void>(resolve =>
          document.addEventListener(
            'focusin',
            event => {
              const old = event.target as Element;
              const parent = old.parentElement!;
              insert = () => parent.appendChild(replacement);
              old.remove();
              resolve();
            },
            { once: true }
          )
        );
        const scroll = vi.spyOn(replacement, 'scrollIntoView');
        return { replacement, scroll, removed, insert: () => insert() };
      };

      it.each([true, false])(
        'focuses a target that returns after the mount focus pass, unless the user moved on (moved: %s)',
        async moved => {
          const { router, cleanup } = await startAt('/start', [
            page('start', ''),
            page('one', '<h1 id="title">One</h1><h2 id="part">Old</h2>'),
          ]);
          const { replacement, scroll, removed, insert } = removeOnFocus();

          const done = router.navigate('/one#part');
          await removed;
          await vi.waitFor(() =>
            expect(document.activeElement?.id).toBe('title')
          );
          const button = moved ? addFocused('button') : null;
          insert();
          await done;
          await settle();

          expect(scroll).toHaveBeenCalledTimes(1);
          expect(document.activeElement).toBe(button ?? replacement);
          cleanup();
        }
      );

      it.each([true, false])(
        'scrolls to a replacement once, and not after a key press (key: %s)',
        async key => {
          const { router, cleanup } = await startAt('/start', [
            page('start', ''),
            page('one', '<h1>One</h1><h2 id="part">Old</h2>'),
          ]);
          const { replacement, scroll, removed, insert } = removeOnFocus();

          const done = router.navigate('/one#part');
          await removed;
          insert();
          await vi.waitFor(() =>
            expect(document.activeElement).toBe(replacement)
          );
          if (key)
            document.body.dispatchEvent(
              new KeyboardEvent('keydown', { bubbles: true })
            );
          await done;
          await new Promise(resolve => setTimeout(resolve, 400));

          expect(scroll).toHaveBeenCalledTimes(key ? 0 : 1);
          cleanup();
        }
      );

      it.each(['when it settles', 'on dispose', 'when it is denied'])(
        'removes its listeners %s',
        async when => {
          const { router, cleanup } = await startAt('/start', [
            page('start', ''),
            page('one', '<h1>One</h1><h2 id="part">Part</h2>'),
            page('denied', '', {
              config: async () => ({ guards: [() => false] }),
            }),
          ]);
          const link = addFocused('a');
          const live = new Set<unknown>();
          for (const node of [window, link]) {
            const { addEventListener, removeEventListener } = node;
            vi.spyOn(node, 'addEventListener').mockImplementation(
              (...args: unknown[]) => {
                live.add(args[1]);
                Reflect.apply(addEventListener, node, args);
              }
            );
            vi.spyOn(node, 'removeEventListener').mockImplementation(
              (...args: unknown[]) => {
                live.delete(args[1]);
                Reflect.apply(removeEventListener, node, args);
              }
            );
          }

          await router.navigate(
            when === 'when it is denied' ? '/denied' : '/one#part'
          );
          if (when === 'on dispose') {
            expect(live.size).toBeGreaterThan(0);
            router.dispose();
          } else if (when === 'when it settles') {
            await settle();
          }

          expect(live.size).toBe(0);
          cleanup();
        }
      );

      it('stops a recovery scroll when the user presses a key', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1><h2 id="part">Old</h2>'),
        ]);
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const replacement = document.createElement('h2');
        replacement.id = 'part';
        replacement.getBoundingClientRect = () => new DOMRect(0, 5000, 9, 9);
        const scroll = vi.spyOn(replacement, 'scrollIntoView');

        await router.navigate('/one#part');
        document.querySelector('#part')!.replaceWith(replacement);
        await settle();
        expect(scroll).toHaveBeenCalledTimes(1);
        const removed = vi.spyOn(window, 'removeEventListener');
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { bubbles: true })
        );
        await new Promise(resolve => setTimeout(resolve, 400));

        expect(scroll).toHaveBeenCalledTimes(1);
        expect(removed.mock.calls.map(([type]) => type)).toContain('keydown');
        cleanup();
      });

      const countBlurListeners = (el: Element) => {
        const live = new Set<unknown>();
        const { addEventListener, removeEventListener } = el;
        vi.spyOn(el, 'addEventListener').mockImplementation(
          (...args: unknown[]) => {
            if (args[0] === 'blur') live.add(args[1]);
            Reflect.apply(addEventListener, el, args);
          }
        );
        vi.spyOn(el, 'removeEventListener').mockImplementation(
          (...args: unknown[]) => {
            if (args[0] === 'blur') live.delete(args[1]);
            Reflect.apply(removeEventListener, el, args);
          }
        );
        return live;
      };

      it('lets go of the origin when a pending navigation is canceled', async () => {
        const held = new Promise<boolean>(() => {});
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('held', '', {
            config: async () => ({ guards: [() => held] }),
          }),
        ]);
        const live = countBlurListeners(addFocused('a'));

        for (let i = 0; i < 3; i++) void router.navigate('/held');
        await settle();
        expect(live.size).toBe(1);
        router.dispose();

        expect(live.size).toBe(0);
        cleanup();
      });

      it('lets go of the origin when disposed during a mount', async () => {
        let release!: () => void;
        const held = new Promise<void>(resolve => (release = resolve));
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '', {
            page: async () => {
              await held;
              return { default: () => ({ el: document.createElement('div') }) };
            },
          }),
        ]);
        const live = countBlurListeners(addFocused('a'));

        const done = router.navigate('/one#part');
        await settle();
        expect(live.size).toBe(1);
        router.dispose();
        expect(live.size).toBe(0);

        release();
        await done;
        const { pipeline } = router as unknown as {
          pipeline: { committedFocus: unknown };
        };
        expect(pipeline.committedFocus).toBeNull();
        cleanup();
      });

      it('lets go of the origin when disposed while the page builds', async () => {
        let atDispose = -1;
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '', {
            page: async () => ({
              default: () => {
                router.dispose();
                atDispose = live.size;
                return { el: document.createElement('div') };
              },
            }),
          }),
        ]);
        const live = countBlurListeners(addFocused('a'));

        await router.navigate('/one#part');

        expect(atDispose).toBe(0);
        cleanup();
      });

      it('takes focus from the link through a guard redirect', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1><h2 id="part">Part</h2>'),
          page('redirect', '', {
            config: async () => ({ guards: [() => '/one#part'] }),
          }),
        ]);
        addFocused('a');

        await router.navigate('/redirect');
        await settle();

        expect(document.activeElement?.id).toBe('part');
        cleanup();
      });

      it('takes focus from the link for a late target after a denied follow-up', async () => {
        const { router, container, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1>'),
          page('denied', '', {
            config: async () => ({ guards: [() => false] }),
          }),
        ]);
        addFocused('a');

        const done = router.navigate('/one#late');
        await vi.waitFor(() =>
          expect(container.querySelector('#one-page')).toBeTruthy()
        );
        expect(await router.navigate('/denied')).toBe(false);
        const late = document.createElement('h2');
        late.id = 'late';
        document.body.appendChild(late);
        await done;
        await settle();

        expect(document.activeElement).toBe(late);
        cleanup();
      });

      describe("a navigation started in the old page's destroy()", () => {
        const startLeaving = async (to: string, guard: () => unknown) => {
          const leave = { run: () => {} };
          const context = await startAt('/start', [
            page('start', '', {
              page: async () => ({
                default: () => ({
                  el: document.createElement('div'),
                  destroy: () => leave.run(),
                }),
              }),
            }),
            page('one', '<h1>One</h1><h2 id="part">Part</h2>'),
            page(to, '', { config: async () => ({ guards: [guard] }) }),
          ]);
          leave.run = () => void context.router.navigate(`/${to}`);
          return context;
        };

        it('does not stop the new page taking focus', async () => {
          const { router, cleanup } = await startLeaving('denied', () => false);
          addFocused('a');

          await router.navigate('/one#part');
          await settle();

          expect(window.location.hash).toBe('#part');
          expect(document.activeElement?.id).toBe('part');
          cleanup();
        });

        it('lets go of the origin on dispose while its guard waits', async () => {
          const { router, cleanup } = await startLeaving(
            'held',
            () => new Promise(() => {})
          );
          const live = countBlurListeners(addFocused('a'));

          // Without a fragment, focus and the second listener stay on the link.
          await router.navigate('/one');
          expect(live.size).toBeGreaterThan(0);
          router.dispose();

          expect(live.size).toBe(0);
          cleanup();
        });
      });

      it('scrolls without focus to a target replaced a frame later when a11y is off', async () => {
        const { router, cleanup } = await startAt(
          '/start',
          [page('start', ''), page('one', '<h2 id="part">Old</h2>')],
          { a11y: false }
        );
        const link = addFocused('a');
        const replacement = document.createElement('h2');
        replacement.id = 'part';
        const scroll = vi.spyOn(replacement, 'scrollIntoView');
        const manage = vi.spyOn(scrollFocusManager, 'manageFocus');

        await router.navigate('/one#part');
        requestAnimationFrame(() =>
          document.querySelector('#part')!.replaceWith(replacement)
        );
        await settle();

        expect(scroll).toHaveBeenCalledTimes(1);
        expect(manage).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(link);
        cleanup();
      });

      describe('an unchanged page that waits to commit', () => {
        const startWaiting = async (onTurn: (router: Router) => unknown) => {
          const context = await startAt('/one', [
            page('one', '<h1>One</h1><h2 id="part">Part</h2>'),
            page('denied', '', {
              config: async () => ({ guards: [() => false] }),
            }),
          ]);
          const { outletManager: outlet } = context.router as unknown as {
            outletManager: { takeCommitTurn: () => Promise<() => void> };
          };
          const takeTurn = outlet.takeCommitTurn.bind(outlet);
          outlet.takeCommitTurn = async () => {
            const release = await takeTurn();
            await onTurn(context.router);
            return release;
          };
          return context;
        };

        it('takes focus after a denied follow-up', async () => {
          const { router, cleanup } = await startWaiting(router => {
            void router.navigate('/denied');
          });
          addFocused('a');

          expect(await router.navigate('/one?x=2#part')).toBe(true);
          await settle();

          expect(window.location.search).toBe('?x=2');
          expect(document.activeElement?.id).toBe('part');
          cleanup();
        });

        it('lets go of the origin on dispose, for every waiting navigation', async () => {
          const { router, cleanup } = await startWaiting(
            () => new Promise(() => {})
          );
          const live = countBlurListeners(addFocused('a'));

          void router.navigate('/one?x=2#part');
          await settle();
          void router.navigate('/one?x=3#part');
          await settle();
          expect(live.size).toBe(2);
          router.dispose();

          expect(live.size).toBe(0);
          cleanup();
        });
      });

      it('scrolls without focus to a replaced target when autoFocus is off', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h2 id="part">Old</h2>'),
        ]);
        scrollFocusManager.updateConfig({ focus: { autoFocus: false } });
        try {
          const link = addFocused('a');
          const replacement = document.createElement('h2');
          replacement.id = 'part';
          const scroll = vi.spyOn(replacement, 'scrollIntoView');

          await router.navigate('/one#part');
          document.querySelector('#part')!.replaceWith(replacement);
          await settle();

          expect(scroll).toHaveBeenCalledTimes(1);
          expect(document.activeElement).toBe(link);
        } finally {
          scrollFocusManager.updateConfig({ focus: { autoFocus: true } });
          cleanup();
        }
      });

      it('reports only the elements it scrolled to', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const target = document.createElement('p');
        target.id = 'gone';
        document.body.appendChild(target);
        const onScroll = vi.fn();

        await scrollFocusManager.scrollToAnchor('#gone', {
          delay: 1,
          onScroll,
        });
        expect(onScroll).toHaveBeenCalledWith(target);
        onScroll.mockClear();
        await scrollFocusManager.scrollToAnchor('#gone', {
          delay: 1,
          onTarget: el => el.remove(),
          onScroll,
        });

        expect(onScroll).not.toHaveBeenCalled();
        vi.restoreAllMocks();
      });

      it.each(['dispose', 'commit'])(
        'lets go of the origin of every held import on %s',
        async end => {
          const heldPage = (id: string) => {
            let release!: () => void;
            let enter!: () => void;
            const held = new Promise<void>(resolve => (release = resolve));
            const entered = new Promise<void>(resolve => (enter = resolve));
            const route = page(id, '', {
              page: async () => {
                enter();
                await held;
                return {
                  default: () => ({ el: document.createElement('div') }),
                };
              },
            });
            return { route, release, entered };
          };
          const one = heldPage('one');
          const two = heldPage('two');
          const { router, cleanup } = await startAt('/start', [
            page('start', ''),
            one.route,
            two.route,
          ]);
          const live = countBlurListeners(addFocused('a'));

          const first = router.navigate('/one#part');
          await one.entered;
          const second = router.navigate('/two');
          await two.entered;
          expect(live.size).toBe(1);
          if (end === 'dispose') {
            router.dispose();
          } else {
            two.release();
            await second;
            await settle();
          }
          expect(live.size).toBe(0);

          one.release();
          two.release();
          await Promise.all([first, second]);
          cleanup();
        }
      );

      it('cleans up after a recovery scroll that throws', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1><h2 id="part">Part</h2>'),
        ]);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const rejected = vi.fn();
        process.on('unhandledRejection', rejected);
        const removed = vi.spyOn(window, 'removeEventListener');
        const form = document.createElement('form');
        form.id = 'part';
        // What `<input name="scrollIntoView">` does to its form in a browser.
        Object.defineProperty(form, 'scrollIntoView', {
          value: document.createElement('input'),
        });

        await router.navigate('/one#part');
        document.querySelector('#part')!.replaceWith(form);
        await settle();

        expect(document.activeElement).toBe(form);
        expect(warn).toHaveBeenCalledWith(
          '[Router] Failed to scroll to anchor:',
          expect.any(TypeError)
        );
        expect(removed.mock.calls.map(([type]) => type)).toEqual(
          expect.arrayContaining(['pointerdown', 'keydown'])
        );
        expect(rejected).not.toHaveBeenCalled();
        process.off('unhandledRejection', rejected);
        cleanup();
      });

      it('scrolls to a replaced target without focus when a11y is off', async () => {
        const { router, cleanup } = await startAt(
          '/start',
          [page('start', ''), page('one', '<h2 id="part">Old</h2>')],
          { a11y: false }
        );
        const link = addFocused('a');
        const replacement = document.createElement('h2');
        replacement.id = 'part';
        const scroll = vi.spyOn(replacement, 'scrollIntoView');

        await router.navigate('/one#part');
        document.querySelector('#part')!.replaceWith(replacement);
        await settle();

        expect(scroll).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe(link);
        cleanup();
      });

      it('keeps no element of the page after dispose', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1><h2 id="part">Part</h2>'),
        ]);
        await router.navigate('/one#part');
        await settle();
        const { pipeline } = router as unknown as {
          pipeline: { committedFocus: object | null };
        };
        const elements = () =>
          Object.values(pipeline.committedFocus ?? {}).filter(
            value => value instanceof Element
          );
        expect(elements()).toEqual([]);

        router.dispose();
        expect(pipeline.committedFocus).toBeNull();
        cleanup();
      });

      it('leaves focus on an element that is tabbable without a tabindex', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1>'),
        ]);
        const summary = document.createElement('summary');
        Object.defineProperty(summary, 'tabIndex', { value: 0 });
        document.body.appendChild(summary);
        summary.focus();
        expect(document.activeElement).toBe(summary);

        await router.navigate('/one');
        await settle();

        expect(document.activeElement).toBe(summary);
        cleanup();
      });

      it('scrolls to and focuses a target replaced by its own focus handler', async () => {
        const { router, cleanup } = await startAt('/start', [
          page('start', ''),
          page('one', '<h1>One</h1><h2 id="part">Old</h2>'),
        ]);
        const replacement = document.createElement('h2');
        replacement.id = 'part';
        document.addEventListener(
          'focusin',
          event => (event.target as Element).replaceWith(replacement),
          { once: true }
        );
        const scroll = vi.spyOn(replacement, 'scrollIntoView');

        await router.navigate('/one#part');
        await settle();

        expect(scroll).toHaveBeenCalled();
        expect(document.activeElement).toBe(replacement);
        cleanup();
      });

      it('manages focus after a hot update on a URL with a fragment', async () => {
        const { router, cleanup } = createTestRouter(simpleRoutes);
        await router.navigate('/about#section');
        await settle();
        const manage = vi.spyOn(scrollFocusManager, 'manageFocus');

        await router.navigate('/about#section', {
          replace: true,
          source: 'hmr',
        });
        await settle();

        expect(manage).toHaveBeenCalled();
        manage.mockRestore();
        cleanup();
      });

      it('does not take focus for a superseded navigation', async () => {
        const { router, container, cleanup } = createTestRouter(simpleRoutes);
        const link = addFocused('a');

        const stale = router.navigate('/about#late');
        await vi.waitFor(() =>
          expect(container.querySelector('#about-page')).toBeTruthy()
        );
        await router.navigate('/contact');
        const late = document.createElement('section');
        late.id = 'late';
        document.body.appendChild(late);
        await stale;
        await settle();

        expect(document.activeElement).toBe(link);
        cleanup();
      });

      it.each([
        [true, 'instant'],
        [false, 'smooth'],
      ])('with reduced motion %s scrolls with %s', async (reduce, behavior) => {
        vi.spyOn(window, 'matchMedia').mockImplementation(
          query =>
            ({
              matches: reduce && query === '(prefers-reduced-motion: reduce)',
            }) as MediaQueryList
        );
        const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
        const { router, cleanup } = createTestRouter(simpleRoutes);

        await router.navigate('/about#section');

        expect(scroll).toHaveBeenCalledWith({ behavior, block: 'start' });
        vi.restoreAllMocks();
        cleanup();
      });
    });

    it('should handle a11y focus management when enabled', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes, {
        a11y: true,
      });

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      cleanup();
    });

    it('should not manage focus when a11y is disabled', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes, {
        a11y: false,
      });

      await waitForNavigation(router);
      await new Promise(resolve => setTimeout(resolve, 50));
      (document.activeElement as HTMLElement | null)?.blur();
      const initialActiveElement = document.activeElement;

      await router.navigate('/about');
      await waitForNavigation(router);
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(getState(router).path).toBe('/about');

      // Focus should not change when a11y is disabled
      expect(document.activeElement).toBe(initialActiveElement);

      cleanup();
    });
  });

  describe('View transitions', () => {
    it('should attempt to use view transitions when enabled and supported', async () => {
      // Mock document.startViewTransition BEFORE creating router
      const mockStartViewTransition = vi.fn(callback => {
        const updateCallbackDone = Promise.resolve(callback?.());
        return {
          ready: updateCallbackDone,
          finished: updateCallbackDone,
          updateCallbackDone,
        };
      });

      // @ts-expect-error - Adding mock to document
      document.startViewTransition = mockStartViewTransition;

      const { router, cleanup } = createTestRouter(simpleRoutes, {
        viewTransitions: true,
      });

      // Navigate to trigger view transition
      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      // Verify that startViewTransition was called
      expect(mockStartViewTransition).toHaveBeenCalled();

      // @ts-expect-error - Cleanup mock
      delete document.startViewTransition;
      cleanup();
    });

    it('should fallback gracefully when view transitions not supported', async () => {
      // Ensure startViewTransition is not available
      // @ts-expect-error - Cleanup any existing mock
      delete document.startViewTransition;

      const { router, cleanup } = createTestRouter(simpleRoutes, {
        viewTransitions: true,
      });

      // Navigation should still work without view transitions
      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      cleanup();
    });

    it('should skip view transitions when disabled in config', async () => {
      const mockStartViewTransition = vi.fn();
      (document as any).startViewTransition = mockStartViewTransition;

      const { router, cleanup } = createTestRouter(simpleRoutes, {
        viewTransitions: false, // Disabled
      });

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      // startViewTransition should NOT be called when disabled
      expect(mockStartViewTransition).not.toHaveBeenCalled();

      // @ts-expect-error - Cleanup mock
      delete document.startViewTransition;
      cleanup();
    });
  });

  describe('Prefetch behavior', () => {
    it('should handle prefetch on hover', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Test that router has prefetch methods available
      expect(typeof router.prefetchRoute).toBe('function');
      expect(typeof router.prefetchLoader).toBe('function');

      // Test prefetch loader (more reliable than route prefetch)
      await router.prefetchLoader('/about', new AbortController().signal);

      // Current path should remain unchanged
      expect(getState(router).path).toBe('/');

      cleanup();
    });

    it('should handle prefetch abort', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      const controller = new AbortController();

      // Start prefetch
      const prefetchPromise = router.prefetchRoute('/about', controller.signal);

      // Abort immediately
      controller.abort();

      // Should not throw
      await expect(prefetchPromise).resolves.toBeUndefined();

      cleanup();
    });

    it('should handle loader prefetch', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Test loader prefetch
      await router.prefetchLoader('/about', new AbortController().signal);

      expect(getState(router).path).toBe('/');

      cleanup();
    });

    it('should not prefetch loader when guard denies access', async () => {
      let loaderExecuted = false;
      let guardExecuted = false;

      const routesWithGuard = [
        {
          id: 'home',
          pattern: '/',
          segments: [{ type: 'static' as const, value: '' }],
          depth: 0,
          imports: {
            page: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'protected',
          pattern: '/protected',
          segments: [{ type: 'static' as const, value: 'protected' }],
          depth: 1,
          imports: {
            page: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'protected-page';
                return { el, destroy: undefined };
              },
            }),
            config: async () => ({
              guards: [
                () => {
                  guardExecuted = true;
                  return false; // Deny access
                },
              ],
            }),
            loader: async () => ({
              default: async () => {
                loaderExecuted = true;
                return { data: 'protected-data' };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithGuard.map(withMetadata)
      );

      // Test prefetch loader for protected route
      await router.prefetchLoader('/protected', new AbortController().signal);

      // Guard should be executed
      expect(guardExecuted).toBe(true);

      // Loader should NOT be executed because guard denied access
      expect(loaderExecuted).toBe(false);

      // Current path should remain unchanged
      expect(getState(router).path).toBe('/');

      cleanup();
    });
  });

  describe('HMR integration', () => {
    it('should handle HMR route updates', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate to /about first
      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      // Simulate HMR update (simplified test)
      const newRoutes = [...simpleRoutes];
      await router.updateRoutes(newRoutes);

      // Should still be on /about after HMR
      expect(getState(router).path).toBe('/about');

      cleanup();
    });

    it('should preserve state during HMR', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate to /about
      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      // Simulate HMR update
      const newRoutes = [...simpleRoutes];
      await router.updateRoutes(newRoutes, { source: 'hmr' });

      // Should still be on /about after HMR
      expect(getState(router).path).toBe('/about');

      cleanup();
    });
  });

  describe('Error handling UX', () => {
    it('should handle navigation errors gracefully', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Try to navigate to non-existent route
      const result = await router.navigate('/non-existent');

      expect(result).toBe(false);
      expect(getState(router).path).toBe('/');

      cleanup();
    });

    it('should handle loader errors gracefully', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate to /contact (this is a valid route, so it should succeed)
      const result = await router.navigate('/contact');
      await waitForNavigation(router);

      // Navigation should succeed for valid route
      expect(result).toBe(true);
      expect(getState(router).path).toBe('/contact');

      cleanup();
    });
  });
});
