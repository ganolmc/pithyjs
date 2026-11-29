import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

describe('For Loops inside Conditionals', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  // ========== Basic Rendering ==========

  // @codex:example pithy.directive.if
  it('should render a for loop inside an @if directive', () => {
    const show = signal(true);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
      { id: 3, name: 'Item 3' },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Should render all 3 items
    const renderedItems = container.querySelectorAll('span[data-pid]');
    expect(renderedItems.length).toBe(3);
    expect(renderedItems[0].textContent).toBe('Item 1');
    expect(renderedItems[1].textContent).toBe('Item 2');
    expect(renderedItems[2].textContent).toBe('Item 3');
  });

  // @codex:example pithy.directive.if
  it('should not render loop when conditional is false', () => {
    const show = signal(false);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Should not render any items
    const renderedItems = container.querySelectorAll('span[data-pid]');
    expect(renderedItems.length).toBe(0);
  });

  // ========== Dynamic Operations ==========

  it('should add items dynamically to loop inside conditional', () => {
    const show = signal(true);
    const items = signal([{ id: 1, name: 'Item 1' }]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Initially 1 item
    expect(container.querySelectorAll('span[data-pid]').length).toBe(1);

    // Add items
    items.set([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
      { id: 3, name: 'Item 3' },
    ]);

    // Should have 3 items now
    const renderedItems = container.querySelectorAll('span[data-pid]');
    expect(renderedItems.length).toBe(3);
    expect(renderedItems[2].textContent).toBe('Item 3');
  });

  it('should remove items dynamically from loop inside conditional', () => {
    const show = signal(true);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
      { id: 3, name: 'Item 3' },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Initially 3 items
    expect(container.querySelectorAll('span[data-pid]').length).toBe(3);

    // Remove middle item
    items.set([
      { id: 1, name: 'Item 1' },
      { id: 3, name: 'Item 3' },
    ]);

    // Should have 2 items now
    const renderedItems = container.querySelectorAll('span[data-pid]');
    expect(renderedItems.length).toBe(2);
    expect(renderedItems[0].textContent).toBe('Item 1');
    expect(renderedItems[1].textContent).toBe('Item 3');
  });

  it('should update existing items in loop inside conditional', () => {
    const show = signal(true);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Update item names
    items.set([
      { id: 1, name: 'Updated 1' },
      { id: 2, name: 'Updated 2' },
    ]);

    const renderedItems = container.querySelectorAll('span[data-pid]');
    expect(renderedItems[0].textContent).toBe('Updated 1');
    expect(renderedItems[1].textContent).toBe('Updated 2');
  });

  // ========== Toggle Conditional ==========

  // @codex:example pithy.directive.if
  it('should mount and unmount loop when conditional toggles', () => {
    const show = signal(true);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Initially visible
    expect(container.querySelectorAll('span[data-pid]').length).toBe(2);

    // Hide
    show.set(false);
    expect(container.querySelectorAll('span[data-pid]').length).toBe(0);

    // Show again
    show.set(true);
    expect(container.querySelectorAll('span[data-pid]').length).toBe(2);
    expect(container.querySelectorAll('span[data-pid]')[0].textContent).toBe(
      'Item 1'
    );
  });

  it('should preserve item state when conditional toggles back', () => {
    const show = signal(true);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Update items while visible
    items.set([
      { id: 1, name: 'Updated 1' },
      { id: 2, name: 'Updated 2' },
      { id: 3, name: 'Item 3' },
    ]);

    expect(container.querySelectorAll('span[data-pid]').length).toBe(3);

    // Hide
    show.set(false);

    // Show again - should reflect current signal state
    show.set(true);
    const renderedItems = container.querySelectorAll('span[data-pid]');
    expect(renderedItems.length).toBe(3);
    expect(renderedItems[0].textContent).toBe('Updated 1');
    expect(renderedItems[2].textContent).toBe('Item 3');
  });

  // ========== No Double-Binding ==========

  it('should not render duplicate items (no double-binding)', () => {
    const show = signal(true);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Should render exactly 2 items, not 4 (double-bound)
    const renderedItems = container.querySelectorAll('span[data-pid]');
    expect(renderedItems.length).toBe(2);
    expect(renderedItems[0].textContent).toBe('Item 1');
    expect(renderedItems[1].textContent).toBe('Item 2');
  });

  it('should not create duplicate loop managers', () => {
    const show = signal(true);
    const items = signal([{ id: 1, name: 'Item 1' }]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Add an item
    items.set([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
    ]);

    // Should have exactly 2 items (not 4 if double-bound)
    expect(container.querySelectorAll('span[data-pid]').length).toBe(2);

    // Remove an item
    items.set([{ id: 2, name: 'Item 2' }]);

    // Should have exactly 1 item
    expect(container.querySelectorAll('span[data-pid]').length).toBe(1);
    expect(container.querySelector('span')?.textContent).toBe('Item 2');
  });

  // ========== Index Variable ==========

  it('should correctly update index variable when items change', () => {
    const show = signal(true);
    const items = signal([
      { id: 1, name: 'A' },
      { id: 2, name: 'B' },
      { id: 3, name: 'C' },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ i() }}: {{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Check initial indices
    const initial = container.querySelectorAll('span[data-pid]');
    expect(initial[0].textContent).toBe('0: A');
    expect(initial[1].textContent).toBe('1: B');
    expect(initial[2].textContent).toBe('2: C');

    // Remove first item
    items.set([
      { id: 2, name: 'B' },
      { id: 3, name: 'C' },
    ]);

    // Indices should update
    const updated = container.querySelectorAll('span[data-pid]');
    expect(updated[0].textContent).toBe('0: B');
    expect(updated[1].textContent).toBe('1: C');
  });

  // ========== Nested Conditionals ==========

  it('should handle nested loops inside multiple conditional levels', () => {
    const showOuter = signal(true);
    const showInner = signal(true);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
    ]);

    const component = html(
      `<div @if="showOuter()">
        <div @if="showInner()">
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>
      </div>`,
      { showOuter, showInner, items }
    );

    container.appendChild(component.el);

    // Both conditionals true
    expect(container.querySelectorAll('span[data-pid]').length).toBe(2);

    // Hide inner
    showInner.set(false);
    expect(container.querySelectorAll('span[data-pid]').length).toBe(0);

    // Show inner again
    showInner.set(true);
    expect(container.querySelectorAll('span[data-pid]').length).toBe(2);

    // Hide outer
    showOuter.set(false);
    expect(container.querySelectorAll('span[data-pid]').length).toBe(0);

    // Show outer
    showOuter.set(true);
    expect(container.querySelectorAll('span[data-pid]').length).toBe(2);
  });

  // ========== Multiple Loops in Same Conditional ==========

  it('should handle multiple loops in the same conditional', () => {
    const show = signal(true);
    const list1 = signal([
      { id: 1, name: 'A' },
      { id: 2, name: 'B' },
    ]);
    const list2 = signal([
      { id: 3, name: 'X' },
      { id: 4, name: 'Y' },
    ]);

    const component = html(
      `<div @if="show()">
        <div class="list1">
          <div @for="(item, i) of list1()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>
        <div class="list2">
          <div @for="(item, i) of list2()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>
      </div>`,
      { show, list1, list2 }
    );

    container.appendChild(component.el);

    // Both lists should render
    const list1Items = container.querySelectorAll('.list1 span');
    const list2Items = container.querySelectorAll('.list2 span');

    expect(list1Items.length).toBe(2);
    expect(list2Items.length).toBe(2);
    expect(list1Items[0].textContent).toBe('A');
    expect(list2Items[0].textContent).toBe('X');
  });

  // ========== Rapid Toggling ==========

  it('should handle rapid conditional toggling without errors', () => {
    const show = signal(true);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
      { id: 3, name: 'Item 3' },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Rapid toggle 10 times
    for (let i = 0; i < 10; i++) {
      show.set(false);
      show.set(true);
    }

    // Should still work correctly after rapid toggling
    const spans = container.querySelectorAll('span[data-pid]');
    expect(spans.length).toBe(3);
    expect(spans[0].textContent).toBe('Item 1');
    expect(spans[1].textContent).toBe('Item 2');
    expect(spans[2].textContent).toBe('Item 3');
  });

  it('should handle toggle true -> false -> true correctly', () => {
    const show = signal(true);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // First render
    expect(container.querySelectorAll('span[data-pid]').length).toBe(2);

    // Toggle false
    show.set(false);
    expect(container.querySelectorAll('span[data-pid]').length).toBe(0);

    // Toggle true again - this was the bug scenario
    show.set(true);
    const spans = container.querySelectorAll('span[data-pid]');
    expect(spans.length).toBe(2);
    expect(spans[0].textContent).toBe('Item 1');
    expect(spans[1].textContent).toBe('Item 2');
  });

  it('should handle multiple toggle cycles with item changes', () => {
    const show = signal(true);
    const items = signal([{ id: 1, name: 'Item 1' }]);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="item.id">
          <span>{{ item().name }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    // Cycle 1
    show.set(false);
    items.set([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
    ]);
    show.set(true);
    expect(container.querySelectorAll('span[data-pid]').length).toBe(2);

    // Cycle 2
    show.set(false);
    items.set([
      { id: 1, name: 'Updated 1' },
      { id: 2, name: 'Updated 2' },
      { id: 3, name: 'Item 3' },
    ]);
    show.set(true);
    const spans = container.querySelectorAll('span[data-pid]');
    expect(spans.length).toBe(3);
    expect(spans[0].textContent).toBe('Updated 1');
    expect(spans[2].textContent).toBe('Item 3');

    // Cycle 3
    show.set(false);
    items.set([]);
    show.set(true);
    expect(container.querySelectorAll('span[data-pid]').length).toBe(0);
  });

  // ========== @if/@else with Loops ==========

  // @codex:example pithy.directive.if
  it('should switch between @if and @else branches correctly', () => {
    const showList = signal(true);
    const items = signal([
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
    ]);

    const component = html(
      `<div @if="showList()">
        <div @for="(item, i) of items()" track="item.id">
          <span class="list-item">{{ item().name }}</span>
        </div>
      </div>
      <div @else>
        <span class="no-items">No items to display</span>
      </div>`,
      { showList, items }
    );

    container.appendChild(component.el);

    // Initial: show list
    expect(container.querySelectorAll('.list-item').length).toBe(2);
    expect(container.querySelectorAll('.no-items').length).toBe(0);

    // Switch to else branch
    showList.set(false);
    expect(container.querySelectorAll('.list-item').length).toBe(0);
    expect(container.querySelectorAll('.no-items').length).toBe(1);

    // Switch back to if branch
    showList.set(true);
    expect(container.querySelectorAll('.list-item').length).toBe(2);
    expect(container.querySelectorAll('.no-items').length).toBe(0);
  });

  // ========== Nested Loops Inside Conditional ==========

  it('should handle 3-level nested loops inside conditional', () => {
    const show = signal(true);
    interface Task {
      id: number;
      name: string;
      subtasks: { id: number; name: string }[];
    }
    interface Category {
      id: number;
      name: string;
      tasks: Task[];
    }

    const categories = signal<Category[]>([
      {
        id: 1,
        name: 'Category A',
        tasks: [
          { id: 1, name: 'Task 1', subtasks: [{ id: 1, name: 'Subtask 1' }] },
        ],
      },
    ]);

    const component = html(
      `<div @if="show()">
        <div @for="(cat, i) of categories()" track="cat.id" class="category">
          <div @for="(task, j) of cat().tasks" track="task.id" class="task">
            <div @for="(subtask, k) of task().subtasks" track="subtask.id" class="subtask">
              <span>{{ subtask().name }}</span>
            </div>
          </div>
        </div>
      </div>`,
      { show, categories }
    );

    container.appendChild(component.el);

    // Initially visible
    expect(container.querySelectorAll('.subtask span').length).toBe(1);

    // Hide
    show.set(false);
    expect(container.querySelectorAll('.subtask span').length).toBe(0);

    // Show again
    show.set(true);
    expect(container.querySelectorAll('.subtask span').length).toBe(1);
    expect(container.querySelector('.subtask span')?.textContent).toBe(
      'Subtask 1'
    );
  });

  // ========== Conditional Wrapping Nested Loops ==========

  it('should toggle conditional wrapping nested loops', () => {
    const showSection = signal(true);
    const categories = signal([
      { id: 1, name: 'Cat A', items: ['A1', 'A2'] },
      { id: 2, name: 'Cat B', items: ['B1'] },
    ]);

    const component = html(
      `<div @if="showSection()">
        <div @for="(cat, i) of categories()" track="cat.id" class="category">
          <h3>{{ cat().name }}</h3>
          <div @for="(item, j) of cat().items" track="j" class="item">
            <span>{{ item() }}</span>
          </div>
        </div>
      </div>
      <div @else>
        <p class="collapsed">Section collapsed</p>
      </div>`,
      { showSection, categories }
    );

    container.appendChild(component.el);

    // Initial: visible
    expect(container.querySelectorAll('.category').length).toBe(2);
    expect(container.querySelectorAll('.item span').length).toBe(3);

    // Hide section
    showSection.set(false);
    expect(container.querySelectorAll('.category').length).toBe(0);
    expect(container.querySelectorAll('.collapsed').length).toBe(1);

    // Show section again
    showSection.set(true);
    expect(container.querySelectorAll('.category').length).toBe(2);
    expect(container.querySelectorAll('.item span').length).toBe(3);
    expect(container.querySelectorAll('.collapsed').length).toBe(0);
  });

  // ========== Helper Signals Inside Conditional ==========

  it('should provide correct helper signals inside conditional', () => {
    const show = signal(true);
    const items = signal(['A', 'B', 'C']);

    const component = html(
      `<div @if="show()">
        <div @for="(item, i) of items()" track="i">
          <span>{{ i() }}: {{ item() }} {{ first() ? 'F' : '' }} {{ last() ? 'L' : '' }}</span>
        </div>
      </div>`,
      { show, items }
    );

    container.appendChild(component.el);

    const spans = container.querySelectorAll('span[data-pid]');
    expect(spans[0].textContent?.trim().replace(/\s+/g, ' ')).toBe('0: A F');
    expect(spans[1].textContent?.trim().replace(/\s+/g, ' ')).toBe('1: B');
    expect(spans[2].textContent?.trim().replace(/\s+/g, ' ')).toBe('2: C L');

    // Toggle off and on
    show.set(false);
    show.set(true);

    const newSpans = container.querySelectorAll('span[data-pid]');
    expect(newSpans[0].textContent?.trim().replace(/\s+/g, ' ')).toBe('0: A F');
    expect(newSpans[2].textContent?.trim().replace(/\s+/g, ' ')).toBe('2: C L');
  });
});
