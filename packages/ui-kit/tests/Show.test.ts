import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '@pithyjs/core';
import { Show } from '../src/structural/Show';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderShow(when: any, opts: { withFallback?: boolean } = {}) {
  const { withFallback = true } = opts;

  let result: { el: HTMLElement | DocumentFragment; destroy: () => void };

  if (withFallback) {
    result = html`
      <Show when="when">
        <p class="content">Visible</p>
        <p class="fallback" slot="fallback">Fallback</p>
      </Show>
    `;
  } else {
    result = html`
      <Show when="when">
        <p class="content">Visible</p>
      </Show>
    `;
  }

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getText(container: HTMLElement, cls: string): string | null {
  return container.querySelector(`.${cls}`)?.textContent?.trim() ?? null;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Show> Structural Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // ================================================================
  // Renders correct branch
  // ================================================================
  describe('Conditional rendering', () => {
    // @codex:example pithy.ui-kit.show
    it('shows content when signal is truthy', () => {
      const when = signal(true);
      const { container } = renderShow(when);
      expect(getText(container, 'content')).toBe('Visible');
      expect(getText(container, 'fallback')).toBeNull();
    });

    it('shows fallback when signal is falsy', () => {
      const when = signal(false);
      const { container } = renderShow(when);
      expect(getText(container, 'content')).toBeNull();
      expect(getText(container, 'fallback')).toBe('Fallback');
    });

    it('shows content for static truthy value', () => {
      const when = true;
      const { container } = renderShow(when);
      expect(getText(container, 'content')).toBe('Visible');
    });

    it('shows fallback for static falsy value', () => {
      const when = false;
      const { container } = renderShow(when);
      expect(getText(container, 'fallback')).toBe('Fallback');
    });

    it('renders without fallback slot', () => {
      const when = signal(true);
      const { container } = renderShow(when, { withFallback: false });
      expect(getText(container, 'content')).toBe('Visible');
    });
  });

  // ================================================================
  // Reactive toggling
  // ================================================================
  describe('Reactive toggling', () => {
    // @codex:example pithy.ui-kit.show
    it('switches from content to fallback', () => {
      const when = signal(true);
      const { container } = renderShow(when);

      expect(getText(container, 'content')).toBe('Visible');

      when.set(false);
      expect(getText(container, 'content')).toBeNull();
      expect(getText(container, 'fallback')).toBe('Fallback');
    });

    it('switches from fallback to content', () => {
      const when = signal(false);
      const { container } = renderShow(when);

      expect(getText(container, 'fallback')).toBe('Fallback');

      when.set(true);
      expect(getText(container, 'content')).toBe('Visible');
      expect(getText(container, 'fallback')).toBeNull();
    });
  });

  // ================================================================
  // Value coercion — the () => !!when path
  // ================================================================
  describe('Value coercion', () => {
    it('treats 0 as falsy', () => {
      const when = 0;
      const { container } = renderShow(when);
      expect(getText(container, 'fallback')).toBe('Fallback');
    });

    it('treats non-zero number as truthy', () => {
      const when = 42;
      const { container } = renderShow(when);
      expect(getText(container, 'content')).toBe('Visible');
    });

    it('treats empty string as falsy', () => {
      const when = '';
      const { container } = renderShow(when);
      expect(getText(container, 'fallback')).toBe('Fallback');
    });

    it('treats non-empty string as truthy', () => {
      const when = 'hello';
      const { container } = renderShow(when);
      expect(getText(container, 'content')).toBe('Visible');
    });
  });

  // ================================================================
  // Nested <Show> inside <Show>
  // ================================================================
  describe('Nested <Show>', () => {
    it('renders only the matching inner branch', () => {
      const outer = signal(true);
      const inner = signal(true);

      const result = html`
        <Show when="outer">
          <div class="panel">
            <Show when="inner">
              <p class="detail">Detail visible</p>
              <p class="inner-fallback" slot="fallback">Detail hidden</p>
            </Show>
          </div>
          <div slot="fallback" class="outer-fallback">Panel hidden</div>
        </Show>
      `;

      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);

      // Outer=ON, Inner=ON → only detail visible
      expect(container.querySelector('.detail')?.textContent?.trim()).toBe(
        'Detail visible'
      );
      expect(container.querySelector('.inner-fallback')).toBeNull();
      expect(container.querySelector('.outer-fallback')).toBeNull();

      // Outer=ON, Inner=OFF → only inner fallback visible
      inner.set(false);
      expect(container.querySelector('.detail')).toBeNull();
      expect(
        container.querySelector('.inner-fallback')?.textContent?.trim()
      ).toBe('Detail hidden');
      expect(container.querySelector('.outer-fallback')).toBeNull();

      // Outer=OFF → only outer fallback visible
      outer.set(false);
      expect(container.querySelector('.detail')).toBeNull();
      expect(container.querySelector('.inner-fallback')).toBeNull();
      expect(
        container.querySelector('.outer-fallback')?.textContent?.trim()
      ).toBe('Panel hidden');

      // Outer=ON again, Inner still OFF → inner fallback
      outer.set(true);
      expect(container.querySelector('.detail')).toBeNull();
      expect(
        container.querySelector('.inner-fallback')?.textContent?.trim()
      ).toBe('Detail hidden');
      expect(container.querySelector('.outer-fallback')).toBeNull();

      result.destroy();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('cleans up DOM on destroy()', () => {
      const when = signal(true);
      const { container, destroy } = renderShow(when);

      expect(getText(container, 'content')).toBe('Visible');
      destroy();
      expect(getText(container, 'content')).toBeNull();
    });

    it('stops reacting after destroy()', () => {
      const when = signal(true);
      const { container, destroy } = renderShow(when);

      destroy();
      when.set(false);

      expect(getText(container, 'content')).toBeNull();
      expect(getText(container, 'fallback')).toBeNull();
    });
  });
});
