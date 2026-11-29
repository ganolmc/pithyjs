import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

/**
 * Tests for nested conditionals inside switch cases.
 *
 * These tests verify that conditionals (@if/@else) inside switch cases
 * properly react to signal changes.
 */
describe('Switch with nested conditionals', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  describe('Simple switch case with conditional', () => {
    // @codex:example pithy.directive.switch
    it('should render initial conditional state inside switch case', () => {
      const status = signal('active');
      const showDetails = signal(true);

      const component = html(
        `<div @switch="status()">
          <div @case="'active'">
            <div @if="showDetails()">
              <span class="details">Details shown</span>
            </div>
            <div @else>
              <span class="no-details">Details hidden</span>
            </div>
          </div>
          <div @case="'inactive'">
            <span class="inactive">Inactive</span>
          </div>
        </div>`,
        { status, showDetails }
      );

      container.appendChild(component.el);

      // Initial render works
      expect(container.querySelector('.details')).not.toBeNull();
      expect(container.querySelector('.details')?.textContent).toBe(
        'Details shown'
      );
    });

    // @codex:example pithy.directive.switch
    it('should toggle conditional inside switch case when signal changes', () => {
      const status = signal('active');
      const showDetails = signal(true);

      const component = html(
        `<div @switch="status()">
          <div @case="'active'">
            <div @if="showDetails()">
              <span class="details">Details shown</span>
            </div>
            <div @else>
              <span class="no-details">Details hidden</span>
            </div>
          </div>
          <div @case="'inactive'">
            <span class="inactive">Inactive</span>
          </div>
        </div>`,
        { status, showDetails }
      );

      container.appendChild(component.el);

      console.log('=== BEFORE SET ===');
      console.log('HTML:', container.innerHTML);
      console.log('.details:', container.querySelector('.details'));

      // Initial state
      expect(container.querySelector('.details')).not.toBeNull();

      // Toggle the conditional
      showDetails.set(false);

      // After toggle, .no-details should be visible
      expect(container.querySelector('.no-details')).not.toBeNull();
      expect(container.querySelector('.details')).toBeNull();
    });
  });

  describe('For loop with switch containing conditional', () => {
    it('should render initial state of conditional inside switch inside for loop', () => {
      const items = signal([
        { id: 1, type: 'a', expanded: true },
        { id: 2, type: 'b', expanded: false },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id" class="item">
            <div @switch="item().type">
              <div @case="'a'">
                <span class="type-a">Type A</span>
                <div @if="item().expanded">
                  <span class="expanded">Expanded content</span>
                </div>
                <div @else>
                  <span class="collapsed">Collapsed</span>
                </div>
              </div>
              <div @case="'b'">
                <span class="type-b">Type B</span>
              </div>
            </div>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      // Initial render
      expect(container.querySelectorAll('.item').length).toBe(2);
      expect(container.querySelector('.type-a')).not.toBeNull();
      expect(container.querySelector('.type-b')).not.toBeNull();
    });

    // @codex:example pithy.directive.switch
    it('should toggle conditional inside switch inside for loop', () => {
      const items = signal([{ id: 1, type: 'a', expanded: true }]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id" class="item">
            <div @switch="item().type">
              <div @case="'a'">
                <span class="type-a">Type A</span>
                <div @if="item().expanded">
                  <span class="expanded">Expanded content</span>
                </div>
                <div @else>
                  <span class="collapsed">Collapsed</span>
                </div>
              </div>
            </div>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      // Initial state
      expect(container.querySelector('.expanded')).not.toBeNull();

      // Toggle expanded to false
      items.set([{ id: 1, type: 'a', expanded: false }]);

      // After toggle, collapsed should be visible
      expect(container.querySelector('.collapsed')).not.toBeNull();
      expect(container.querySelector('.expanded')).toBeNull();
    });
  });

  describe('Alternative: Using conditionals instead of switch', () => {
    it('should work with conditionals instead of switch', () => {
      const status = signal('active');
      const showDetails = signal(true);

      // Alternative approach: Use @if/@else-if instead of @switch/@case
      const component = html(
        `<div>
          <div @if="status() === 'active'">
            <div @if="showDetails()">
              <span class="details">Details shown</span>
            </div>
            <div @else>
              <span class="no-details">Details hidden</span>
            </div>
          </div>
          <div @else-if="status() === 'inactive'">
            <span class="inactive">Inactive</span>
          </div>
        </div>`,
        { status, showDetails }
      );

      container.appendChild(component.el);

      // Initial state
      expect(container.querySelector('.details')).not.toBeNull();

      // This also works and is an alternative to using @switch/@case
      showDetails.set(false);
      expect(container.querySelector('.no-details')).not.toBeNull();
      expect(container.querySelector('.details')).toBeNull();

      // Switch status
      status.set('inactive');
      expect(container.querySelector('.inactive')).not.toBeNull();
    });
  });
});
