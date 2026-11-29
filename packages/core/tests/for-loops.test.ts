import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

describe('For Loops (@for)', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  describe('DOM Structure Investigation', () => {
    it('should investigate exact DOM structure for @for loops', () => {
      const items = signal([
        { id: 1, name: 'Item 1' },
        { id: 2, name: 'Item 2' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id" class="category">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      console.log('\n===== INVESTIGATING DOM STRUCTURE =====');
      console.log('Full HTML:', container.innerHTML);
      console.log('\n----- All .category Elements -----');

      const categoryDivs = container.querySelectorAll('.category');
      categoryDivs.forEach((div, idx) => {
        console.log(`\n[${idx}]:`);
        console.log(
          '  hasAttribute(data-loop-generated):',
          div.hasAttribute('data-loop-generated')
        );
        console.log('  hasAttribute(@for):', div.hasAttribute('@for'));
        console.log('  textContent:', div.textContent?.trim());
        console.log('  childNodes.length:', div.childNodes.length);
        console.log('  outerHTML:', div.outerHTML.substring(0, 100) + '...');
      });

      console.log(`\nTotal .category elements found: ${categoryDivs.length}`);
      console.log(`Expected: 2`);
      console.log(
        `Has template element in DOM: ${categoryDivs.length > 2 ? 'YES - THIS IS THE BUG' : 'NO'}`
      );

      // Count loop-generated elements only
      const loopGenerated = container.querySelectorAll(
        '.category[data-loop-generated="true"]'
      );
      console.log(
        `\nLoop-generated .category elements: ${loopGenerated.length}`
      );

      // Verify the fix
      expect(categoryDivs.length).toBe(2);
      expect(loopGenerated.length).toBe(2);
    });

    it('should investigate sibling loops in same container', () => {
      const listA = signal(['A1', 'A2']);
      const listB = signal(['B1', 'B2']);

      const component = html(
        `<ul>
          <li @for="(a, i) of listA()" track="i" class="a-item">{{ a() }}</li>
          <li @for="(b, i) of listB()" track="i" class="b-item">{{ b() }}</li>
        </ul>`,
        { listA, listB }
      );

      container.appendChild(component.el);

      console.log('\n===== SIBLING LOOPS INVESTIGATION =====');
      console.log('Full HTML:', container.innerHTML);

      console.log('\n----- Comments in UL -----');
      const ul = container.querySelector('ul');
      const walker = document.createTreeWalker(ul!, NodeFilter.SHOW_COMMENT);
      let comment;
      let commentCount = 0;
      while ((comment = walker.nextNode())) {
        commentCount++;
        console.log(`Comment ${commentCount}:`, comment.textContent);
        console.log('  parentNode:', comment.parentNode?.nodeName);
        console.log('  __nodeId:', (comment as any).__nodeId);
      }

      console.log('\n----- All LI Elements -----');
      const allItems = container.querySelectorAll('li');
      allItems.forEach((li, idx) => {
        console.log(
          `[${idx}] class="${li.className}" text="${li.textContent?.trim()}" data-loop-generated="${li.getAttribute('data-loop-generated')}"`
        );
      });

      const aItems = container.querySelectorAll('.a-item');
      const bItems = container.querySelectorAll('.b-item');

      console.log(`\nTotal items: ${allItems.length} (expected 4)`);
      console.log(`A items: ${aItems.length} (expected 2)`);
      console.log(`B items: ${bItems.length} (expected 2)`);

      // This is what's failing
      expect(allItems.length).toBe(4);
      expect(aItems.length).toBe(2);
      expect(bItems.length).toBe(2);
    });
  });

  describe('Basic Rendering', () => {
    // @codex:example pithy.directive.for
    it('should render a simple for loop', () => {
      const items = signal([
        { id: 1, name: 'Item 1' },
        { id: 2, name: 'Item 2' },
        { id: 3, name: 'Item 3' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(3);
      expect(spans[0].textContent).toBe('Item 1');
      expect(spans[1].textContent).toBe('Item 2');
      expect(spans[2].textContent).toBe('Item 3');
    });

    it('should render empty for loop with no items', () => {
      const items = signal<{ id: number; name: string }[]>([]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(0);
    });

    it('should render single item', () => {
      const items = signal([{ id: 1, name: 'Only Item' }]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(1);
      expect(spans[0].textContent).toBe('Only Item');
    });
  });

  describe('Dynamic Operations', () => {
    // @codex:example pithy.directive.for
    it('should add items dynamically', () => {
      const items = signal([
        { id: 1, name: 'Item 1' },
        { id: 2, name: 'Item 2' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      expect(container.querySelectorAll('span').length).toBe(2);

      // Add item
      items.set([...items(), { id: 3, name: 'Item 3' }]);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(3);
      expect(spans[2].textContent).toBe('Item 3');
    });

    // @codex:example pithy.directive.for
    it('should remove items dynamically', () => {
      const items = signal([
        { id: 1, name: 'Item 1' },
        { id: 2, name: 'Item 2' },
        { id: 3, name: 'Item 3' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      expect(container.querySelectorAll('span').length).toBe(3);

      // Remove middle item
      items.set(items().filter(item => item.id !== 2));

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(2);
      expect(spans[0].textContent).toBe('Item 1');
      expect(spans[1].textContent).toBe('Item 3');
    });

    it('should update existing items', () => {
      const items = signal([
        { id: 1, name: 'Item 1' },
        { id: 2, name: 'Item 2' },
        { id: 3, name: 'Item 3' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      // Update middle item
      items.set(
        items().map(item =>
          item.id === 2 ? { ...item, name: 'Updated Item 2' } : item
        )
      );

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(3);
      expect(spans[0].textContent).toBe('Item 1');
      expect(spans[1].textContent).toBe('Updated Item 2');
      expect(spans[2].textContent).toBe('Item 3');
    });

    it('should handle clearing all items', () => {
      const items = signal([
        { id: 1, name: 'Item 1' },
        { id: 2, name: 'Item 2' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      expect(container.querySelectorAll('span').length).toBe(2);

      // Clear all
      items.set([]);

      expect(container.querySelectorAll('span').length).toBe(0);
    });

    it('should handle replacing all items', () => {
      const items = signal([
        { id: 1, name: 'Item 1' },
        { id: 2, name: 'Item 2' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      // Replace all items
      items.set([
        { id: 3, name: 'New Item 1' },
        { id: 4, name: 'New Item 2' },
        { id: 5, name: 'New Item 3' },
      ]);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(3);
      expect(spans[0].textContent).toBe('New Item 1');
      expect(spans[1].textContent).toBe('New Item 2');
      expect(spans[2].textContent).toBe('New Item 3');
    });
  });

  describe('Reordering', () => {
    // @codex:example pithy.directive.for
    it('should reorder items (reverse)', () => {
      const items = signal([
        { id: 1, name: 'Item 1' },
        { id: 2, name: 'Item 2' },
        { id: 3, name: 'Item 3' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      // Reverse order
      items.set([...items()].reverse());

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(3);
      expect(spans[0].textContent).toBe('Item 3');
      expect(spans[1].textContent).toBe('Item 2');
      expect(spans[2].textContent).toBe('Item 1');
    });

    it('should reorder items (complex shuffle)', () => {
      const items = signal([
        { id: 1, name: 'A' },
        { id: 2, name: 'B' },
        { id: 3, name: 'C' },
        { id: 4, name: 'D' },
        { id: 5, name: 'E' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      // Shuffle: [A,B,C,D,E] -> [C,A,E,B,D]
      items.set([items()[2], items()[0], items()[4], items()[1], items()[3]]);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(5);
      expect(spans[0].textContent).toBe('C');
      expect(spans[1].textContent).toBe('A');
      expect(spans[2].textContent).toBe('E');
      expect(spans[3].textContent).toBe('B');
      expect(spans[4].textContent).toBe('D');
    });
  });

  describe('Helper Signals', () => {
    // @codex:example pithy.directive.for
    it('should provide index() signal', () => {
      const items = signal(['A', 'B', 'C']);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="i">
            <span>{{ i() }}: {{ item() }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans[0].textContent).toBe('0: A');
      expect(spans[1].textContent).toBe('1: B');
      expect(spans[2].textContent).toBe('2: C');
    });

    it('should provide count() signal', () => {
      const items = signal(['A', 'B', 'C']);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="i">
            <span>{{ i() + 1 }} of {{ count() }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans[0].textContent).toBe('1 of 3');
      expect(spans[1].textContent).toBe('2 of 3');
      expect(spans[2].textContent).toBe('3 of 3');
    });

    it('should provide first() signal', () => {
      const items = signal(['A', 'B', 'C']);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="i">
            <span>{{ first() ? 'FIRST' : 'NOT_FIRST' }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(3);
      expect(spans[0].textContent).toBe('FIRST');
      expect(spans[1].textContent).toBe('NOT_FIRST');
      expect(spans[2].textContent).toBe('NOT_FIRST');
    });

    it('should provide last() signal', () => {
      const items = signal(['A', 'B', 'C']);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="i">
            <span>{{ last() ? 'LAST' : 'NOT_LAST' }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(3);
      expect(spans[0].textContent).toBe('NOT_LAST');
      expect(spans[1].textContent).toBe('NOT_LAST');
      expect(spans[2].textContent).toBe('LAST');
    });

    it('should provide even() signal', () => {
      const items = signal(['A', 'B', 'C', 'D']);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="i">
            <span>{{ even() ? 'EVEN' : 'ODD' }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(4);
      expect(spans[0].textContent).toBe('EVEN'); // index 0
      expect(spans[1].textContent).toBe('ODD'); // index 1
      expect(spans[2].textContent).toBe('EVEN'); // index 2
      expect(spans[3].textContent).toBe('ODD'); // index 3
    });

    it('should provide odd() signal', () => {
      const items = signal(['A', 'B', 'C', 'D']);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="i">
            <span>{{ odd() ? 'ODD' : 'EVEN' }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(4);
      expect(spans[0].textContent).toBe('EVEN'); // index 0
      expect(spans[1].textContent).toBe('ODD'); // index 1
      expect(spans[2].textContent).toBe('EVEN'); // index 2
      expect(spans[3].textContent).toBe('ODD'); // index 3
    });

    it('should update helper signals when items change', () => {
      const items = signal(['A', 'B']);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="i">
            <span>{{ i() + 1 }} of {{ count() }} {{ first() ? 'F' : '' }} {{ last() ? 'L' : '' }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      let spans = container.querySelectorAll('span[data-pid]');
      expect((spans[0].textContent ?? '').trim().replace(/\s+/g, ' ')).toBe(
        '1 of 2 F'
      ); // First only
      expect((spans[1].textContent ?? '').trim().replace(/\s+/g, ' ')).toBe(
        '2 of 2 L'
      ); // Last only

      // Add item
      items.set([...items(), 'C']);

      spans = container.querySelectorAll('span[data-pid]');
      expect((spans[0].textContent ?? '').trim().replace(/\s+/g, ' ')).toBe(
        '1 of 3 F'
      ); // Only first
      expect((spans[1].textContent ?? '').trim().replace(/\s+/g, ' ')).toBe(
        '2 of 3'
      ); // Neither
      expect((spans[2].textContent ?? '').trim().replace(/\s+/g, ' ')).toBe(
        '3 of 3 L'
      ); // Only last
    });
  });

  describe('Track By Key', () => {
    it('should track by object property', () => {
      const items = signal([
        { id: 1, name: 'A' },
        { id: 2, name: 'B' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      // Update item with same id - should update, not recreate
      items.set([
        { id: 1, name: 'A_Updated' },
        { id: 2, name: 'B' },
      ]);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans[0].textContent).toBe('A_Updated');
      expect(spans[1].textContent).toBe('B');
    });

    it('should track by index', () => {
      const items = signal(['A', 'B', 'C']);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="i">
            <span>{{ item() }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans[0].textContent).toBe('A');
      expect(spans[1].textContent).toBe('B');
      expect(spans[2].textContent).toBe('C');
    });

    it('should track by complex expression', () => {
      const items = signal([
        { category: 'fruit', id: 1, name: 'Apple' },
        { category: 'vegetable', id: 1, name: 'Carrot' },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="\`\${item.category}-\${item.id}\`">
            <span>{{ item().name }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans[0].textContent).toBe('Apple');
      expect(spans[1].textContent).toBe('Carrot');
    });
  });

  describe('Nested Loops', () => {
    it('should render nested loops', () => {
      const categories = signal([
        { id: 1, name: 'Fruits', items: ['Apple', 'Banana'] },
        { id: 2, name: 'Vegetables', items: ['Carrot', 'Broccoli'] },
      ]);

      const component = html(
        `<div>
          <div @for="(cat, i) of categories()" track="cat.id">
            <h3>{{ cat().name }}</h3>
            <div @for="(item, j) of cat().items" track="j">
              <span>{{ item() }}</span>
            </div>
          </div>
        </div>`,
        { categories }
      );

      container.appendChild(component.el);

      const h3s = container.querySelectorAll('h3');
      const spans = container.querySelectorAll('span[data-pid]');

      expect(h3s.length).toBe(2);
      expect(h3s[0].textContent).toBe('Fruits');
      expect(h3s[1].textContent).toBe('Vegetables');

      expect(spans.length).toBe(4);
      expect(spans[0].textContent).toBe('Apple');
      expect(spans[1].textContent).toBe('Banana');
      expect(spans[2].textContent).toBe('Carrot');
      expect(spans[3].textContent).toBe('Broccoli');
    });

    it('should handle updates in nested loops', () => {
      const categories = signal([
        { id: 1, name: 'Fruits', items: ['Apple', 'Banana'] },
      ]);

      const component = html(
        `<div>
          <div @for="(cat, i) of categories()" track="cat.id">
            <div @for="(item, j) of cat().items" track="j">
              <span>{{ item() }}</span>
            </div>
          </div>
        </div>`,
        { categories }
      );

      container.appendChild(component.el);

      expect(container.querySelectorAll('span[data-pid]').length).toBe(2);

      // Add item to nested array
      categories.set([
        { id: 1, name: 'Fruits', items: ['Apple', 'Banana', 'Orange'] },
      ]);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(3);
      expect(spans[2].textContent).toBe('Orange');
    });

    it('should render 3-level deep nested loops', () => {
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
            {
              id: 1,
              name: 'Task A1',
              subtasks: [
                { id: 1, name: 'Subtask A1.1' },
                { id: 2, name: 'Subtask A1.2' },
              ],
            },
            {
              id: 2,
              name: 'Task A2',
              subtasks: [{ id: 3, name: 'Subtask A2.1' }],
            },
          ],
        },
        {
          id: 2,
          name: 'Category B',
          tasks: [
            {
              id: 3,
              name: 'Task B1',
              subtasks: [{ id: 4, name: 'Subtask B1.1' }],
            },
          ],
        },
      ]);

      const component = html(
        `<div>
          <div @for="(cat, i) of categories()" track="cat.id" class="category">
            <h2>{{ cat().name }}</h2>
            <div @for="(task, j) of cat().tasks" track="task.id" class="task">
              <h3>{{ task().name }}</h3>
              <div @for="(subtask, k) of task().subtasks" track="subtask.id" class="subtask">
                <span>{{ subtask().name }}</span>
              </div>
            </div>
          </div>
        </div>`,
        { categories }
      );

      container.appendChild(component.el);

      // Verify structure
      const categoryDivs = container.querySelectorAll('.category');
      expect(categoryDivs.length).toBe(2);

      const taskDivs = container.querySelectorAll('.task');
      expect(taskDivs.length).toBe(3);

      const subtaskSpans = container.querySelectorAll('.subtask span');
      expect(subtaskSpans.length).toBe(4);
      expect(subtaskSpans[0].textContent).toBe('Subtask A1.1');
      expect(subtaskSpans[1].textContent).toBe('Subtask A1.2');
      expect(subtaskSpans[2].textContent).toBe('Subtask A2.1');
      expect(subtaskSpans[3].textContent).toBe('Subtask B1.1');
    });

    it('should render 4-level deep nested loops', () => {
      interface Item {
        id: number;
        name: string;
      }
      interface Subtask {
        id: number;
        name: string;
        items: Item[];
      }
      interface Task {
        id: number;
        name: string;
        subtasks: Subtask[];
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
            {
              id: 1,
              name: 'Task A1',
              subtasks: [
                {
                  id: 1,
                  name: 'Subtask A1.1',
                  items: [
                    { id: 1, name: 'Item 1' },
                    { id: 2, name: 'Item 2' },
                  ],
                },
              ],
            },
          ],
        },
      ]);

      const component = html(
        `<div>
          <div @for="(cat, i) of categories()" track="cat.id" class="category">
            <div @for="(task, j) of cat().tasks" track="task.id" class="task">
              <div @for="(subtask, k) of task().subtasks" track="subtask.id" class="subtask">
                <div @for="(item, l) of subtask().items" track="item.id" class="item">
                  <span>{{ item().name }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>`,
        { categories }
      );

      container.appendChild(component.el);

      const itemSpans = container.querySelectorAll('.item span');
      expect(itemSpans.length).toBe(2);
      expect(itemSpans[0].textContent).toBe('Item 1');
      expect(itemSpans[1].textContent).toBe('Item 2');
    });

    it('should add items at each level of 3-level nested loop', () => {
      interface Subtask {
        id: number;
        name: string;
      }
      interface Task {
        id: number;
        name: string;
        subtasks: Subtask[];
      }
      interface Category {
        id: number;
        name: string;
        tasks: Task[];
      }

      let idCounter = 100;
      const genId = () => ++idCounter;

      const categories = signal<Category[]>([
        {
          id: 1,
          name: 'Category A',
          tasks: [
            {
              id: 1,
              name: 'Task A1',
              subtasks: [{ id: 1, name: 'Subtask A1.1' }],
            },
          ],
        },
      ]);

      const component = html(
        `<div>
          <div @for="(cat, i) of categories()" track="cat.id" class="category">
            <h2>{{ cat().name }}</h2>
            <div @for="(task, j) of cat().tasks" track="task.id" class="task">
              <h3>{{ task().name }}</h3>
              <div @for="(subtask, k) of task().subtasks" track="subtask.id" class="subtask">
                <span>{{ subtask().name }}</span>
              </div>
            </div>
          </div>
        </div>`,
        { categories }
      );

      container.appendChild(component.el);

      // Initial state
      expect(container.querySelectorAll('.category').length).toBe(1);
      expect(container.querySelectorAll('.task').length).toBe(1);
      expect(container.querySelectorAll('.subtask span').length).toBe(1);

      // Add a new category
      categories.set([
        ...categories(),
        {
          id: genId(),
          name: 'Category B',
          tasks: [{ id: genId(), name: 'Task B1', subtasks: [] }],
        },
      ]);

      expect(container.querySelectorAll('.category').length).toBe(2);
      expect(container.querySelectorAll('.task').length).toBe(2);

      // Add a task to Category A
      categories.set(
        categories().map(c =>
          c.id === 1
            ? {
                ...c,
                tasks: [
                  ...c.tasks,
                  { id: genId(), name: 'Task A2', subtasks: [] },
                ],
              }
            : c
        )
      );

      expect(container.querySelectorAll('.task').length).toBe(3);

      // Add a subtask to Task A1
      categories.set(
        categories().map(c =>
          c.id === 1
            ? {
                ...c,
                tasks: c.tasks.map(t =>
                  t.id === 1
                    ? {
                        ...t,
                        subtasks: [
                          ...t.subtasks,
                          { id: genId(), name: 'Subtask A1.2' },
                        ],
                      }
                    : t
                ),
              }
            : c
        )
      );

      expect(container.querySelectorAll('.subtask span').length).toBe(2);
    });

    it('should remove items at each level of nested loop', () => {
      interface Subtask {
        id: number;
        name: string;
      }
      interface Task {
        id: number;
        name: string;
        subtasks: Subtask[];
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
            {
              id: 1,
              name: 'Task A1',
              subtasks: [
                { id: 1, name: 'Subtask A1.1' },
                { id: 2, name: 'Subtask A1.2' },
              ],
            },
            {
              id: 2,
              name: 'Task A2',
              subtasks: [{ id: 3, name: 'Subtask A2.1' }],
            },
          ],
        },
        {
          id: 2,
          name: 'Category B',
          tasks: [
            {
              id: 3,
              name: 'Task B1',
              subtasks: [{ id: 4, name: 'Subtask B1.1' }],
            },
          ],
        },
      ]);

      const component = html(
        `<div>
          <div @for="(cat, i) of categories()" track="cat.id" class="category">
            <h2>{{ cat().name }}</h2>
            <div @for="(task, j) of cat().tasks" track="task.id" class="task">
              <h3>{{ task().name }}</h3>
              <div @for="(subtask, k) of task().subtasks" track="subtask.id" class="subtask">
                <span>{{ subtask().name }}</span>
              </div>
            </div>
          </div>
        </div>`,
        { categories }
      );

      container.appendChild(component.el);

      // Initial counts
      expect(container.querySelectorAll('.category').length).toBe(2);
      expect(container.querySelectorAll('.task').length).toBe(3);
      expect(container.querySelectorAll('.subtask span').length).toBe(4);

      // Remove a subtask from Task A1
      categories.set(
        categories().map(c =>
          c.id === 1
            ? {
                ...c,
                tasks: c.tasks.map(t =>
                  t.id === 1
                    ? { ...t, subtasks: t.subtasks.filter(s => s.id !== 1) }
                    : t
                ),
              }
            : c
        )
      );

      expect(container.querySelectorAll('.subtask span').length).toBe(3);

      // Remove Task A2
      categories.set(
        categories().map(c =>
          c.id === 1 ? { ...c, tasks: c.tasks.filter(t => t.id !== 2) } : c
        )
      );

      expect(container.querySelectorAll('.task').length).toBe(2);
      expect(container.querySelectorAll('.subtask span').length).toBe(2);

      // Remove Category B
      categories.set(categories().filter(c => c.id !== 2));

      expect(container.querySelectorAll('.category').length).toBe(1);
      expect(container.querySelectorAll('.task').length).toBe(1);
      expect(container.querySelectorAll('.subtask span').length).toBe(1);
    });
  });

  describe('Loop with Conditional Inside', () => {
    it('should render @if/@else inside a for loop', () => {
      const items = signal([
        { id: 1, name: 'Visible Item', visible: true },
        { id: 2, name: 'Hidden Item', visible: false },
        { id: 3, name: 'Another Visible', visible: true },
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

      const visibleSpans = container.querySelectorAll('.visible');
      const hiddenSpans = container.querySelectorAll('.hidden');

      expect(visibleSpans.length).toBe(2);
      expect(hiddenSpans.length).toBe(1);
      expect(visibleSpans[0].textContent).toBe('Visible Item');
      expect(visibleSpans[1].textContent).toBe('Another Visible');
    });

    it('should toggle visibility of items inside loop', () => {
      const items = signal([
        { id: 1, name: 'Item 1', visible: true },
        { id: 2, name: 'Item 2', visible: false },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id" class="item-row">
            <span @if="item().visible" class="visible">{{ item().name }}</span>
            <span @else class="hidden">(hidden: {{ item().name }})</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      // Initial state
      expect(container.querySelectorAll('.visible').length).toBe(1);
      expect(container.querySelectorAll('.hidden').length).toBe(1);

      // Toggle visibility of second item
      items.set(
        items().map(item => (item.id === 2 ? { ...item, visible: true } : item))
      );

      expect(container.querySelectorAll('.visible').length).toBe(2);
      expect(container.querySelectorAll('.hidden').length).toBe(0);

      // Toggle visibility of first item
      items.set(
        items().map(item =>
          item.id === 1 ? { ...item, visible: false } : item
        )
      );

      expect(container.querySelectorAll('.visible').length).toBe(1);
      expect(container.querySelectorAll('.hidden').length).toBe(1);
    });

    it('should handle @if with nested loop inside each item', () => {
      const categories = signal([
        { id: 1, name: 'Active Category', active: true, items: ['A', 'B'] },
        { id: 2, name: 'Inactive Category', active: false, items: ['X', 'Y'] },
      ]);

      const component = html(
        `<div>
          <div @for="(cat, i) of categories()" track="cat.id" class="category">
            <h3>{{ cat().name }}</h3>
            <div @if="cat().active" class="items">
              <span @for="(item, j) of cat().items" track="j" class="item">{{ item() }}</span>
            </div>
            <p @else class="inactive">Category is inactive</p>
          </div>
        </div>`,
        { categories }
      );

      container.appendChild(component.el);

      // First category should show items, second should show inactive message
      const itemSpans = container.querySelectorAll('.items .item');
      const inactiveMessages = container.querySelectorAll('.inactive');

      expect(itemSpans.length).toBe(2);
      expect(inactiveMessages.length).toBe(1);
      expect(itemSpans[0].textContent).toBe('A');
      expect(itemSpans[1].textContent).toBe('B');

      // Activate second category
      categories.set(
        categories().map(c => (c.id === 2 ? { ...c, active: true } : c))
      );

      expect(container.querySelectorAll('.items .item').length).toBe(4);
      expect(container.querySelectorAll('.inactive').length).toBe(0);
    });

    it('should handle multiple toggles of conditional inside loop (regression test)', () => {
      // This test is critical - it catches the bug where currentEffect cleanup
      // was captured by reference instead of by value in signal.ts
      const items = signal([
        { id: 1, name: 'Item 1', visible: true },
        { id: 2, name: 'Item 2', visible: false },
        { id: 3, name: 'Item 3', visible: true },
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

      // Toggle item 1 multiple times (was broken - only worked once)
      for (let i = 0; i < 5; i++) {
        // Toggle off
        items.set(
          items().map(item =>
            item.id === 1 ? { ...item, visible: false } : item
          )
        );
        expect(container.querySelectorAll('.visible').length).toBe(1);
        expect(container.querySelectorAll('.hidden').length).toBe(2);

        // Toggle on
        items.set(
          items().map(item =>
            item.id === 1 ? { ...item, visible: true } : item
          )
        );
        expect(container.querySelectorAll('.visible').length).toBe(2);
        expect(container.querySelectorAll('.hidden').length).toBe(1);
      }

      // Toggle item 2 multiple times
      for (let i = 0; i < 5; i++) {
        // Toggle on
        items.set(
          items().map(item =>
            item.id === 2 ? { ...item, visible: true } : item
          )
        );
        expect(container.querySelectorAll('.visible').length).toBe(3);
        expect(container.querySelectorAll('.hidden').length).toBe(0);

        // Toggle off
        items.set(
          items().map(item =>
            item.id === 2 ? { ...item, visible: false } : item
          )
        );
        expect(container.querySelectorAll('.visible').length).toBe(2);
        expect(container.querySelectorAll('.hidden').length).toBe(1);
      }

      // All toggles should still work
      const visible = container.querySelectorAll('.visible');
      expect(visible.length).toBe(2);
      expect(visible[0].textContent).toBe('Item 1');
      expect(visible[1].textContent).toBe('Item 3');
    });
  });

  describe('Multiple Sibling Loops', () => {
    it('should render multiple sibling loops independently', () => {
      const listA = signal(['A1', 'A2', 'A3']);
      const listB = signal(['B1', 'B2']);
      const listC = signal(['C1']);

      const component = html(
        `<div>
          <div class="list-a">
            <span @for="(a, i) of listA()" track="i">{{ a() }}</span>
          </div>
          <div class="list-b">
            <span @for="(b, i) of listB()" track="i">{{ b() }}</span>
          </div>
          <div class="list-c">
            <span @for="(c, i) of listC()" track="i">{{ c() }}</span>
          </div>
        </div>`,
        { listA, listB, listC }
      );

      container.appendChild(component.el);

      expect(container.querySelectorAll('.list-a span').length).toBe(3);
      expect(container.querySelectorAll('.list-b span').length).toBe(2);
      expect(container.querySelectorAll('.list-c span').length).toBe(1);
    });

    it('should update sibling loops independently', () => {
      const listA = signal(['A1', 'A2']);
      const listB = signal(['B1', 'B2']);

      const component = html(
        `<div>
          <div class="list-a">
            <span @for="(a, i) of listA()" track="i">{{ a() }}</span>
          </div>
          <div class="list-b">
            <span @for="(b, i) of listB()" track="i">{{ b() }}</span>
          </div>
        </div>`,
        { listA, listB }
      );

      container.appendChild(component.el);

      // Update only listA
      listA.set([...listA(), 'A3', 'A4']);

      expect(container.querySelectorAll('.list-a span').length).toBe(4);
      expect(container.querySelectorAll('.list-b span').length).toBe(2);

      // Update only listB
      listB.set(['B1']);

      expect(container.querySelectorAll('.list-a span').length).toBe(4);
      expect(container.querySelectorAll('.list-b span').length).toBe(1);
    });

    it('should clear and repopulate sibling loops', () => {
      const listA = signal(['A1', 'A2']);
      const listB = signal(['B1', 'B2', 'B3']);

      const component = html(
        `<div>
          <div class="list-a">
            <span @for="(a, i) of listA()" track="i">{{ a() }}</span>
          </div>
          <div class="list-b">
            <span @for="(b, i) of listB()" track="i">{{ b() }}</span>
          </div>
        </div>`,
        { listA, listB }
      );

      container.appendChild(component.el);

      // Clear listA
      listA.set([]);
      expect(container.querySelectorAll('.list-a span').length).toBe(0);
      expect(container.querySelectorAll('.list-b span').length).toBe(3);

      // Repopulate listA
      listA.set(['New A1', 'New A2', 'New A3']);
      expect(container.querySelectorAll('.list-a span').length).toBe(3);
      expect(container.querySelectorAll('.list-a span')[0].textContent).toBe(
        'New A1'
      );
    });

    it('should render sibling loops in the same container', () => {
      const listA = signal(['A1', 'A2']);
      const listB = signal(['B1', 'B2']);

      const component = html(
        `<ul>
          <li @for="(a, i) of listA()" track="i" class="a-item">{{ a() }}</li>
          <li @for="(b, i) of listB()" track="i" class="b-item">{{ b() }}</li>
        </ul>`,
        { listA, listB }
      );

      container.appendChild(component.el);

      const allItems = container.querySelectorAll('li');
      const aItems = container.querySelectorAll('.a-item');
      const bItems = container.querySelectorAll('.b-item');

      expect(allItems.length).toBe(4);
      expect(aItems.length).toBe(2);
      expect(bItems.length).toBe(2);

      // Verify order is maintained
      expect(aItems[0].textContent).toBe('A1');
      expect(aItems[1].textContent).toBe('A2');
      expect(bItems[0].textContent).toBe('B1');
      expect(bItems[1].textContent).toBe('B2');
    });
  });

  describe('Edge Cases', () => {
    it('should handle single item arrays for first/last signals', () => {
      const items = signal(['Only']);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="i">
            <span>{{ first() ? 'F' : '' }} {{ last() ? 'L' : '' }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(1); // One span for the single item
      const text = (spans[0].textContent ?? '').trim().replace(/\s+/g, ' '); // Normalize whitespace
      expect(text).toBe('F L'); // Both first and last
    });

    it('should handle going from empty to populated', () => {
      const items = signal<string[]>([]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="i">
            <span>{{ item() }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      expect(container.querySelectorAll('span').length).toBe(0);

      // Populate
      items.set(['A', 'B', 'C']);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(3);
      expect(spans[0].textContent).toBe('A');
      expect(spans[1].textContent).toBe('B');
      expect(spans[2].textContent).toBe('C');
    });

    it('should handle primitive values', () => {
      const numbers = signal([1, 2, 3, 4, 5]);

      const component = html(
        `<div>
          <div @for="(num, i) of numbers()" track="i">
            <span>{{ num() }}</span>
          </div>
        </div>`,
        { numbers }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans.length).toBe(5);
      expect(spans[0].textContent).toBe('1');
      expect(spans[4].textContent).toBe('5');
    });

    it('should handle complex objects with nested properties', () => {
      const items = signal([
        { id: 1, user: { name: 'Alice', age: 30 } },
        { id: 2, user: { name: 'Bob', age: 25 } },
      ]);

      const component = html(
        `<div>
          <div @for="(item, i) of items()" track="item.id">
            <span>{{ item().user.name }} - {{ item().user.age }}</span>
          </div>
        </div>`,
        { items }
      );

      container.appendChild(component.el);

      const spans = container.querySelectorAll('span[data-pid]');
      expect(spans[0].textContent).toBe('Alice - 30');
      expect(spans[1].textContent).toBe('Bob - 25');
    });
  });
});
