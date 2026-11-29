import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

/**
 * Tests for nested conditionals inside switch cases inside for loops.
 * This mirrors Test 6 from the loops page UI test.
 */
describe('For loop with switch containing conditional', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  // @codex:example pithy.directive.switch
  it('should toggle conditional inside switch inside for loop', () => {
    // Exactly mirrors Test 6 from the UI
    const switchItems = signal([
      { id: 1, name: 'Switch-1', type: 'a' as 'a' | 'b' | 'c', expanded: true },
      {
        id: 2,
        name: 'Switch-2',
        type: 'b' as 'a' | 'b' | 'c',
        expanded: false,
      },
    ]);

    const toggleSwitchExpanded = (id: number) => {
      switchItems.set(
        switchItems().map(item =>
          item.id === id ? { ...item, expanded: !item.expanded } : item
        )
      );
    };

    const component = html(
      `<div>
        <div @for="(item, i) of switchItems()" track="item.id" class="item">
          <div>
            <strong>[ID:{{ item().id }}] {{ item().name }}</strong>
          </div>

          <div @switch="item().type">
            <div @case="'a'" class="case-a">
              <strong>Type A Content</strong>
              <div @if="item().expanded" class="expanded-a">
                EXPANDED: Type A detailed content for {{ item().name }}
              </div>
              <div @else class="collapsed-a">
                (collapsed - click to show)
              </div>
            </div>
            <div @case="'b'" class="case-b">
              <strong>Type B Content</strong>
              <div @if="item().expanded" class="expanded-b">
                EXPANDED: Type B detailed content for {{ item().name }}
              </div>
              <div @else class="collapsed-b">
                (collapsed - click to show)
              </div>
            </div>
            <div @case="'c'" class="case-c">
              <strong>Type C Content</strong>
            </div>
          </div>
        </div>
      </div>`,
      { switchItems, toggleSwitchExpanded }
    );

    container.appendChild(component.el);

    console.log('=== INITIAL STATE ===');
    console.log('HTML:', container.innerHTML);

    // Initial state verification
    // Item 1 (type 'a', expanded: true) should show expanded content
    expect(container.querySelector('.case-a')).not.toBeNull();
    expect(container.querySelector('.expanded-a')).not.toBeNull();
    expect(container.querySelector('.collapsed-a')).toBeNull();

    // Item 2 (type 'b', expanded: false) should show collapsed content
    expect(container.querySelector('.case-b')).not.toBeNull();
    expect(container.querySelector('.collapsed-b')).not.toBeNull();
    expect(container.querySelector('.expanded-b')).toBeNull();

    console.log('=== TOGGLING ITEM 1 EXPANDED TO FALSE ===');

    // Toggle item 1 from expanded to collapsed
    toggleSwitchExpanded(1);

    console.log('HTML after toggle:', container.innerHTML);

    // Item 1 should now show collapsed content
    expect(container.querySelector('.collapsed-a')).not.toBeNull();
    expect(container.querySelector('.expanded-a')).toBeNull();

    console.log('=== TOGGLING ITEM 2 EXPANDED TO TRUE ===');

    // Toggle item 2 from collapsed to expanded
    toggleSwitchExpanded(2);

    console.log('HTML after toggle:', container.innerHTML);

    // Item 2 should now show expanded content
    expect(container.querySelector('.expanded-b')).not.toBeNull();
    expect(container.querySelector('.collapsed-b')).toBeNull();
  });

  // @codex:example pithy.directive.switch
  it('should handle type change in switch while preserving conditional state', () => {
    const switchItems = signal([
      { id: 1, name: 'Switch-1', type: 'a' as 'a' | 'b' | 'c', expanded: true },
    ]);

    const cycleSwitchType = (id: number) => {
      const types: Array<'a' | 'b' | 'c'> = ['a', 'b', 'c'];
      switchItems.set(
        switchItems().map(item => {
          if (item.id !== id) return item;
          const currentIndex = types.indexOf(item.type);
          const nextType = types[(currentIndex + 1) % types.length];
          return { ...item, type: nextType };
        })
      );
    };

    const toggleSwitchExpanded = (id: number) => {
      switchItems.set(
        switchItems().map(item =>
          item.id === id ? { ...item, expanded: !item.expanded } : item
        )
      );
    };

    const component = html(
      `<div>
        <div @for="(item, i) of switchItems()" track="item.id" class="item">
          <div @switch="item().type">
            <div @case="'a'" class="case-a">
              <div @if="item().expanded" class="expanded">EXPANDED A</div>
              <div @else class="collapsed">COLLAPSED A</div>
            </div>
            <div @case="'b'" class="case-b">
              <div @if="item().expanded" class="expanded">EXPANDED B</div>
              <div @else class="collapsed">COLLAPSED B</div>
            </div>
            <div @case="'c'" class="case-c">
              <div @if="item().expanded" class="expanded">EXPANDED C</div>
              <div @else class="collapsed">COLLAPSED C</div>
            </div>
          </div>
        </div>
      </div>`,
      { switchItems, cycleSwitchType, toggleSwitchExpanded }
    );

    container.appendChild(component.el);

    // Initial: type 'a', expanded true
    expect(container.querySelector('.case-a')).not.toBeNull();
    expect(container.querySelector('.expanded')).not.toBeNull();
    expect(container.querySelector('.expanded')?.textContent).toBe(
      'EXPANDED A'
    );

    // Cycle type to 'b' (expanded stays true)
    cycleSwitchType(1);
    expect(container.querySelector('.case-b')).not.toBeNull();
    expect(container.querySelector('.case-a')).toBeNull();
    expect(container.querySelector('.expanded')).not.toBeNull();
    expect(container.querySelector('.expanded')?.textContent).toBe(
      'EXPANDED B'
    );

    // Toggle expanded to false
    toggleSwitchExpanded(1);
    expect(container.querySelector('.collapsed')).not.toBeNull();
    expect(container.querySelector('.collapsed')?.textContent).toBe(
      'COLLAPSED B'
    );
    expect(container.querySelector('.expanded')).toBeNull();

    // Cycle type to 'c' (expanded stays false)
    cycleSwitchType(1);
    expect(container.querySelector('.case-c')).not.toBeNull();
    expect(container.querySelector('.collapsed')).not.toBeNull();
    expect(container.querySelector('.collapsed')?.textContent).toBe(
      'COLLAPSED C'
    );
  });
});
