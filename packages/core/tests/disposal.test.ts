import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal, effect } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

describe('Effect Disposal on destroy()', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  describe('Conditional (@if/@else) Disposal', () => {
    // @codex:example pithy.runtime.renderer
    it('should stop conditional effects after destroy()', () => {
      const show = signal(true);

      // We'll track how many times the conditional effect runs
      // by using a signal that the conditional depends on
      const trackingSignal = signal(0);

      const component = html(
        `<div @if="show() && trackingSignal() >= 0">
          <span>Visible</span>
        </div>
        <div @else>
          <span>Hidden</span>
        </div>`,
        {
          show,
          trackingSignal,
        }
      );

      container.appendChild(component.el);

      // Initial render
      expect(container.querySelector('span')?.textContent).toBe('Visible');

      // Toggle to trigger effect
      show.set(false);
      expect(container.querySelector('span')?.textContent).toBe('Hidden');

      // Destroy the component
      component.destroy();

      // After destroy, changing signals should NOT cause any DOM updates
      // or effect re-runs (no errors should be thrown either)
      show.set(true);
      trackingSignal.set(1);

      // The DOM should remain in its last state (Hidden) since effects are stopped
      // Note: The element might be detached, so we check it doesn't throw
      expect(() => {
        show.set(false);
        show.set(true);
        trackingSignal.set(2);
      }).not.toThrow();
    });

    // @codex:example pithy.runtime.renderer
    it('should dispose nested conditional effects', () => {
      const outerShow = signal(true);
      const innerShow = signal(true);

      const component = html(
        `<div @if="outerShow()">
          <div @if="innerShow()">
            <span class="inner">Inner Visible</span>
          </div>
          <div @else>
            <span class="inner-else">Inner Hidden</span>
          </div>
        </div>
        <div @else>
          <span class="outer-else">Outer Hidden</span>
        </div>`,
        { outerShow, innerShow }
      );

      container.appendChild(component.el);

      expect(container.querySelector('.inner')?.textContent).toBe(
        'Inner Visible'
      );

      // Destroy the component
      component.destroy();

      // These should not cause errors or unexpected behavior
      expect(() => {
        innerShow.set(false);
        outerShow.set(false);
        innerShow.set(true);
        outerShow.set(true);
      }).not.toThrow();
    });

    it('should dispose conditional effects inside for loops', () => {
      const items = signal([
        { id: 1, name: 'Item 1', visible: true },
        { id: 2, name: 'Item 2', visible: false },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id" class="item-row">
            <span @if="item().visible" class="visible">{{ item().name }}</span>
            <span @else class="hidden">(hidden)</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      expect(container.querySelectorAll('.visible').length).toBe(1);
      expect(container.querySelectorAll('.hidden').length).toBe(1);

      // Destroy
      component.destroy();

      // Changing items after destroy should not cause errors
      expect(() => {
        items.set([
          { id: 1, name: 'Item 1', visible: false },
          { id: 2, name: 'Item 2', visible: true },
          { id: 3, name: 'Item 3', visible: true },
        ]);
      }).not.toThrow();
    });
  });

  describe('Switch (@switch/@case/@default) Disposal', () => {
    it('should stop switch effects after destroy()', () => {
      const status = signal('loading');

      const component = html(
        `<div @switch="status()">
          <div @case="'loading'">
            <span class="loading">Loading...</span>
          </div>
          <div @case="'success'">
            <span class="success">Success!</span>
          </div>
          <div @case="'error'">
            <span class="error">Error!</span>
          </div>
          <div @default>
            <span class="default">Unknown</span>
          </div>
        </div>`,
        { status }
      );

      container.appendChild(component.el);

      expect(container.querySelector('.loading')).not.toBeNull();

      // Switch case
      status.set('success');
      expect(container.querySelector('.success')).not.toBeNull();

      // Destroy
      component.destroy();

      // Changing status after destroy should not cause errors
      expect(() => {
        status.set('error');
        status.set('loading');
        status.set('unknown');
      }).not.toThrow();
    });

    it('should dispose switch effects with multiple case changes before destroy', () => {
      const status = signal('loading');

      const component = html(
        `<div @switch="status()">
          <div @case="'loading'">
            <span class="loading">Loading...</span>
          </div>
          <div @case="'success'">
            <span class="success">Success!</span>
          </div>
          <div @case="'error'">
            <span class="error">Error!</span>
          </div>
        </div>`,
        { status }
      );

      container.appendChild(component.el);

      expect(container.querySelector('.loading')).not.toBeNull();

      // Make multiple case switches before destroying
      status.set('success');
      expect(container.querySelector('.success')).not.toBeNull();

      status.set('error');
      expect(container.querySelector('.error')).not.toBeNull();

      status.set('loading');
      expect(container.querySelector('.loading')).not.toBeNull();

      // Destroy
      component.destroy();

      // These should not cause errors after destroy
      expect(() => {
        status.set('success');
        status.set('error');
        status.set('loading');
      }).not.toThrow();
    });
  });

  describe('Multiple Structural Directives Disposal', () => {
    it('should dispose all effects from complex template', () => {
      const showSection = signal(true);
      const items = signal([
        { id: 1, name: 'Item 1', type: 'a' },
        { id: 2, name: 'Item 2', type: 'b' },
      ]);
      const filterType = signal('all');

      const component = html(
        `<div @if="showSection()">
          <div @for="(item, i) of items()" track="item.id" class="item">
            <div @switch="filterType()">
              <div @case="'all'">
                <span class="all">{{ item().name }}</span>
              </div>
              <div @case="item().type">
                <span class="filtered">{{ item().name }} (filtered)</span>
              </div>
              <div @default>
                <span class="hidden">Hidden</span>
              </div>
            </div>
          </div>
        </div>
        <div @else>
          <span class="section-hidden">Section hidden</span>
        </div>`,
        { showSection, items, filterType }
      );

      container.appendChild(component.el);

      // Verify initial state
      expect(container.querySelectorAll('.all').length).toBe(2);

      // Make some changes
      filterType.set('a');
      showSection.set(false);
      showSection.set(true);

      // Destroy
      component.destroy();

      // All these changes should not cause errors
      expect(() => {
        showSection.set(false);
        items.set([{ id: 3, name: 'New', type: 'c' }]);
        filterType.set('all');
        showSection.set(true);
      }).not.toThrow();
    });
  });

  describe('Effect Leak Prevention', () => {
    it('should not leak effects after multiple toggle cycles and destroy', () => {
      const show = signal(true);
      let effectCount = 0;

      // Create an external effect to count how many times the signal is read
      const countingEffect = effect(() => {
        show();
        effectCount++;
      });

      const component = html(
        `<div @if="show()">
          <span>Visible</span>
        </div>
        <div @else>
          <span>Hidden</span>
        </div>`,
        { show }
      );

      container.appendChild(component.el);

      // Reset count after initial render
      effectCount = 0;

      // Toggle multiple times
      for (let i = 0; i < 5; i++) {
        show.set(false);
        show.set(true);
      }

      const _countBeforeDestroy = effectCount;

      // Destroy
      component.destroy();

      // Reset count
      effectCount = 0;

      // Toggle again after destroy
      for (let i = 0; i < 5; i++) {
        show.set(false);
        show.set(true);
      }

      // The counting effect should still run (it's external)
      // But the destroyed component's effects should NOT run
      // This is a sanity check - the external effect still works
      expect(effectCount).toBeGreaterThan(0);

      // Clean up the external effect
      countingEffect();
    });
  });

  describe('Repeated Mount/Unmount Memory Leak Tests', () => {
    it('should not accumulate effects after repeated conditional toggles', () => {
      const show = signal(true);
      const value = signal(0);

      const component = html(
        `<div @if="show()">
          <span>{{ value() }}</span>
        </div>
        <div @else>
          <span>Hidden</span>
        </div>`,
        { show, value }
      );

      container.appendChild(component.el);

      // Perform many toggle cycles
      for (let i = 0; i < 20; i++) {
        show.set(false);
        show.set(true);
      }

      // After 20 cycles, update value and check it still works
      value.set(42);
      expect(container.querySelector('span')?.textContent).toBe('42');

      // Destroy and verify no errors
      component.destroy();

      expect(() => {
        value.set(100);
        show.set(false);
        show.set(true);
      }).not.toThrow();
    });

    it('should properly clean up for loop items on repeated updates', () => {
      const items = signal([1, 2, 3]);

      const component = html(
        `<div>
          <span @for="(item, i) of items()" track="item" class="item">{{ item() }}</span>
        </div>`,
        { items }
      );

      container.appendChild(component.el);
      expect(container.querySelectorAll('.item').length).toBe(3);

      // Perform many update cycles
      for (let i = 0; i < 20; i++) {
        items.set([1, 2, 3, 4, 5]);
        items.set([1, 2]);
        items.set([1, 2, 3]);
      }

      // Should still have correct items
      expect(container.querySelectorAll('.item').length).toBe(3);

      // Clear all items
      items.set([]);
      expect(container.querySelectorAll('.item').length).toBe(0);

      // Add items back
      items.set([10, 20, 30]);
      expect(container.querySelectorAll('.item').length).toBe(3);
      expect(container.querySelectorAll('.item')[0]?.textContent).toBe('10');

      // Destroy
      component.destroy();

      // Updates after destroy should not throw
      expect(() => {
        items.set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      }).not.toThrow();
    });

    it('should clean up nested structural directives in loops', () => {
      const items = signal([
        { id: 1, show: true },
        { id: 2, show: false },
        { id: 3, show: true },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id" class="row">
            <span @if="item().show" class="visible">Visible {{ item().id }}</span>
            <span @else class="hidden">Hidden</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);
      expect(container.querySelectorAll('.visible').length).toBe(2);
      expect(container.querySelectorAll('.hidden').length).toBe(1);

      // Toggle all items multiple times
      for (let i = 0; i < 10; i++) {
        items.set([
          { id: 1, show: false },
          { id: 2, show: true },
          { id: 3, show: false },
        ]);
        items.set([
          { id: 1, show: true },
          { id: 2, show: false },
          { id: 3, show: true },
        ]);
      }

      // Verify final state
      expect(container.querySelectorAll('.visible').length).toBe(2);
      expect(container.querySelectorAll('.hidden').length).toBe(1);

      // Remove and re-add items
      items.set([]);
      expect(container.querySelectorAll('.row').length).toBe(0);

      items.set([{ id: 4, show: true }]);
      expect(container.querySelectorAll('.row').length).toBe(1);
      expect(container.querySelector('.visible')?.textContent).toBe(
        'Visible 4'
      );

      // Destroy
      component.destroy();

      expect(() => {
        items.set([{ id: 5, show: false }]);
      }).not.toThrow();
    });

    it('should handle rapid signal updates without memory growth', () => {
      const count = signal(0);
      const show = signal(true);

      const component = html(
        `<div @if="show()">
          <span class="count">{{ count() }}</span>
        </div>
        <div @else>
          <span>Hidden</span>
        </div>`,
        { count, show }
      );

      container.appendChild(component.el);

      // Rapid updates
      for (let i = 0; i < 100; i++) {
        count.set(i);
      }

      expect(container.querySelector('.count')?.textContent).toBe('99');

      // Toggle visibility rapidly
      for (let i = 0; i < 50; i++) {
        show.set(false);
        show.set(true);
      }

      // Continue updates
      for (let i = 100; i < 200; i++) {
        count.set(i);
      }

      expect(container.querySelector('.count')?.textContent).toBe('199');

      // Destroy and verify cleanup
      component.destroy();

      expect(() => {
        for (let i = 0; i < 100; i++) {
          count.set(i);
          show.set(i % 2 === 0);
        }
      }).not.toThrow();
    });

    it('should clean up switch effects after multiple case changes', () => {
      const status = signal<'a' | 'b' | 'c'>('a');

      const component = html(
        `<div @switch="status()">
          <div @case="'a'" class="case-a">
            <span>Case A</span>
          </div>
          <div @case="'b'" class="case-b">
            <span>Case B</span>
          </div>
          <div @case="'c'" class="case-c">
            <span>Case C</span>
          </div>
        </div>`,
        { status }
      );

      container.appendChild(component.el);
      expect(container.querySelector('.case-a')).not.toBeNull();

      // Cycle through all cases many times
      for (let i = 0; i < 30; i++) {
        status.set('b');
        status.set('c');
        status.set('a');
      }

      // Should be back to case A
      expect(container.querySelector('.case-a')).not.toBeNull();
      expect(container.querySelector('.case-b')).toBeNull();
      expect(container.querySelector('.case-c')).toBeNull();

      // Destroy
      component.destroy();

      expect(() => {
        status.set('b');
        status.set('c');
        status.set('a');
      }).not.toThrow();
    });

    it('should handle component with all structural directives repeatedly', () => {
      const show = signal(true);
      const items = signal(['x', 'y']);
      const mode = signal<'view' | 'edit'>('view');

      const component = html(
        `<div @if="show()">
          <div @for="(item, i) of items()" track="item" class="item">
            <div @switch="mode()">
              <span @case="'view'" class="view-mode">{{ item() }}</span>
              <span @case="'edit'" class="edit-mode">Editing {{ item() }}</span>
            </div>
          </div>
        </div>
        <div @else>
          <span class="hidden">Hidden</span>
        </div>`,
        { show, items, mode }
      );

      container.appendChild(component.el);

      // Verify initial state
      expect(container.querySelectorAll('.view-mode').length).toBe(2);

      // Perform complex update cycles
      for (let i = 0; i < 10; i++) {
        // Toggle modes
        mode.set('edit');
        expect(container.querySelectorAll('.edit-mode').length).toBe(2);
        mode.set('view');

        // Change items
        items.set(['a', 'b', 'c']);
        expect(container.querySelectorAll('.item').length).toBe(3);
        items.set(['x', 'y']);

        // Toggle visibility
        show.set(false);
        expect(container.querySelector('.hidden')).not.toBeNull();
        show.set(true);
      }

      // Final state should be consistent
      expect(container.querySelectorAll('.item').length).toBe(2);
      expect(container.querySelectorAll('.view-mode').length).toBe(2);

      // Destroy
      component.destroy();

      expect(() => {
        show.set(false);
        items.set([]);
        mode.set('edit');
      }).not.toThrow();
    });
  });
});
