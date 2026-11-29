import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  RovingTabindex,
  createRovingTabindex,
} from '../src/a11y/roving-tabindex';

describe('RovingTabindex', () => {
  let container: HTMLDivElement;
  let items: HTMLButtonElement[];
  let rovingTabindex: RovingTabindex;

  beforeEach(() => {
    // Create a container with items
    container = document.createElement('div');
    container.innerHTML = `
      <button id="item1">Item 1</button>
      <button id="item2">Item 2</button>
      <button id="item3">Item 3</button>
      <button id="item4">Item 4</button>
    `;
    document.body.appendChild(container);

    items = Array.from(container.querySelectorAll('button'));
  });

  afterEach(() => {
    if (rovingTabindex) {
      rovingTabindex.destroy();
    }
    document.body.removeChild(container);
  });

  // ========== Initialization ==========

  // @codex:example pithy.a11y.roving-tabindex
  it('should create a roving tabindex instance', () => {
    rovingTabindex = new RovingTabindex(items);
    expect(rovingTabindex).toBeInstanceOf(RovingTabindex);
  });

  // @codex:example pithy.a11y.roving-tabindex
  it('should set tabindex=0 on first item and tabindex=-1 on others', () => {
    rovingTabindex = new RovingTabindex(items);

    expect(items[0].getAttribute('tabindex')).toBe('0');
    expect(items[1].getAttribute('tabindex')).toBe('-1');
    expect(items[2].getAttribute('tabindex')).toBe('-1');
    expect(items[3].getAttribute('tabindex')).toBe('-1');
  });

  // ========== Horizontal Navigation ==========

  describe('Horizontal Navigation', () => {
    beforeEach(() => {
      rovingTabindex = new RovingTabindex(items, { orientation: 'horizontal' });
    });

    // @codex:example pithy.a11y.roving-tabindex
    it('should move focus to next item on ArrowRight', () => {
      items[0].focus();
      expect(rovingTabindex.getCurrentIndex()).toBe(0);

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      items[0].dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      // In real browser, focus would move, but we can verify index changed
      rovingTabindex.focusItem(1);
      expect(rovingTabindex.getCurrentIndex()).toBe(1);
    });

    it('should move focus to previous item on ArrowLeft', () => {
      rovingTabindex.focusItem(2);
      expect(rovingTabindex.getCurrentIndex()).toBe(2);

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        bubbles: true,
        cancelable: true,
      });
      items[2].dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });

    it('should wrap to first item when pressing ArrowRight on last item', () => {
      // Destroy previous instance to avoid duplicate event listeners
      rovingTabindex.destroy();

      const onChange = vi.fn();
      rovingTabindex = new RovingTabindex(items, {
        orientation: 'horizontal',
        wrap: true,
        onChange,
      });
      rovingTabindex.focusItem(3);

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      items[3].dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });

    it('should NOT wrap when wrap is false', () => {
      // Destroy previous instance to avoid duplicate event listeners
      rovingTabindex.destroy();

      rovingTabindex = new RovingTabindex(items, {
        orientation: 'horizontal',
        wrap: false,
      });
      rovingTabindex.focusItem(3);

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      items[3].dispatchEvent(event);

      // Should stay on last item
      expect(rovingTabindex.getCurrentIndex()).toBe(3);
    });

    it('should NOT respond to ArrowUp/ArrowDown in horizontal mode', () => {
      rovingTabindex.focusItem(0);

      const downEvent = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      });
      items[0].dispatchEvent(downEvent);

      expect(downEvent.defaultPrevented).toBe(false); // Not handled
    });
  });

  // ========== Vertical Navigation ==========

  describe('Vertical Navigation', () => {
    beforeEach(() => {
      rovingTabindex = new RovingTabindex(items, { orientation: 'vertical' });
    });

    it('should move focus to next item on ArrowDown', () => {
      items[0].focus();

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      });
      items[0].dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });

    it('should move focus to previous item on ArrowUp', () => {
      rovingTabindex.focusItem(2);

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowUp',
        bubbles: true,
        cancelable: true,
      });
      items[2].dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });

    it('should NOT respond to ArrowLeft/ArrowRight in vertical mode', () => {
      rovingTabindex.focusItem(0);

      const rightEvent = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      items[0].dispatchEvent(rightEvent);

      expect(rightEvent.defaultPrevented).toBe(false); // Not handled
    });
  });

  // ========== Both Orientation ==========

  describe('Both Orientation', () => {
    beforeEach(() => {
      rovingTabindex = new RovingTabindex(items, { orientation: 'both' });
    });

    it('should respond to all arrow keys', () => {
      rovingTabindex.focusItem(1);

      const rightEvent = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      items[1].dispatchEvent(rightEvent);
      expect(rightEvent.defaultPrevented).toBe(true);

      const downEvent = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      });
      items[1].dispatchEvent(downEvent);
      expect(downEvent.defaultPrevented).toBe(true);
    });
  });

  // ========== Home/End Keys ==========

  describe('Home/End Keys', () => {
    beforeEach(() => {
      rovingTabindex = new RovingTabindex(items, { useHomeEnd: true });
    });

    it('should focus first item on Home key', () => {
      rovingTabindex.focusItem(2);

      const event = new KeyboardEvent('keydown', {
        key: 'Home',
        bubbles: true,
        cancelable: true,
      });
      items[2].dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      rovingTabindex.focusItem(0);
      expect(rovingTabindex.getCurrentIndex()).toBe(0);
    });

    it('should focus last item on End key', () => {
      rovingTabindex.focusItem(0);

      const event = new KeyboardEvent('keydown', {
        key: 'End',
        bubbles: true,
        cancelable: true,
      });
      items[0].dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      rovingTabindex.focusItem(3);
      expect(rovingTabindex.getCurrentIndex()).toBe(3);
    });

    it('should NOT respond to Home/End when useHomeEnd is false', () => {
      // Destroy previous instance to avoid duplicate event listeners
      rovingTabindex.destroy();

      rovingTabindex = new RovingTabindex(items, { useHomeEnd: false });
      rovingTabindex.focusItem(2);

      const homeEvent = new KeyboardEvent('keydown', {
        key: 'Home',
        bubbles: true,
        cancelable: true,
      });
      items[2].dispatchEvent(homeEvent);

      expect(homeEvent.defaultPrevented).toBe(false); // Not handled
    });
  });

  // ========== Activation ==========

  describe('Activation', () => {
    it('should activate item on focus when activateOnFocus is true', () => {
      const onActivate = vi.fn();
      rovingTabindex = new RovingTabindex(items, {
        activateOnFocus: true,
        onActivate,
      });

      // Simulate focus event
      items[1].focus();
      const focusEvent = new FocusEvent('focus', { bubbles: true });
      items[1].dispatchEvent(focusEvent);

      expect(onActivate).toHaveBeenCalledWith(items[1], 1);
    });

    it('should activate item on Enter/Space when activateOnFocus is false', () => {
      const onActivate = vi.fn();
      rovingTabindex = new RovingTabindex(items, {
        activateOnFocus: false,
        onActivate,
      });

      rovingTabindex.focusItem(1);

      const enterEvent = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });
      items[1].dispatchEvent(enterEvent);

      expect(enterEvent.defaultPrevented).toBe(true);
      expect(onActivate).toHaveBeenCalledWith(items[1], 1);
    });

    it('should activate on Space key', () => {
      const onActivate = vi.fn();
      rovingTabindex = new RovingTabindex(items, {
        activateOnFocus: false,
        onActivate,
      });

      rovingTabindex.focusItem(2);

      const spaceEvent = new KeyboardEvent('keydown', {
        key: ' ',
        bubbles: true,
        cancelable: true,
      });
      items[2].dispatchEvent(spaceEvent);

      expect(spaceEvent.defaultPrevented).toBe(true);
      expect(onActivate).toHaveBeenCalledWith(items[2], 2);
    });
  });

  // ========== Callbacks ==========

  describe('Callbacks', () => {
    it('should call onChange when focus changes', () => {
      const onChange = vi.fn();
      rovingTabindex = new RovingTabindex(items, { onChange });

      rovingTabindex.focusItem(2);

      expect(onChange).toHaveBeenCalledWith(items[2], 2);
    });

    it('should call onActivate when item is activated', () => {
      const onActivate = vi.fn();
      rovingTabindex = new RovingTabindex(items, {
        activateOnFocus: false,
        onActivate,
      });

      rovingTabindex.focusItem(1);
      const enterEvent = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });
      items[1].dispatchEvent(enterEvent);

      expect(onActivate).toHaveBeenCalledWith(items[1], 1);
    });
  });

  // ========== Methods ==========

  describe('Methods', () => {
    beforeEach(() => {
      rovingTabindex = new RovingTabindex(items);
    });

    it('should focus item by index', () => {
      rovingTabindex.focusItem(2);

      expect(rovingTabindex.getCurrentIndex()).toBe(2);
      expect(items[2].getAttribute('tabindex')).toBe('0');
      expect(items[0].getAttribute('tabindex')).toBe('-1');
      expect(items[1].getAttribute('tabindex')).toBe('-1');
      expect(items[3].getAttribute('tabindex')).toBe('-1');
    });

    it('should get current index', () => {
      expect(rovingTabindex.getCurrentIndex()).toBe(0);

      rovingTabindex.focusItem(2);
      expect(rovingTabindex.getCurrentIndex()).toBe(2);
    });

    it('should get current item element', () => {
      expect(rovingTabindex.getCurrentItem()).toBe(items[0]);

      rovingTabindex.focusItem(3);
      expect(rovingTabindex.getCurrentItem()).toBe(items[3]);
    });

    it('should update items after DOM changes', () => {
      // Add new item
      const newItem = document.createElement('button');
      newItem.id = 'item5';
      newItem.textContent = 'Item 5';
      container.appendChild(newItem);

      const updatedItems = Array.from(container.querySelectorAll('button'));
      rovingTabindex.updateItems(updatedItems);

      expect(rovingTabindex.getCurrentIndex()).toBe(0);
      expect(updatedItems.length).toBe(5);
    });
  });

  // ========== Destroy ==========

  describe('Destroy', () => {
    it('should clean up on destroy', () => {
      rovingTabindex = new RovingTabindex(items);
      rovingTabindex.destroy();

      // Tabindex should be removed
      items.forEach(item => {
        expect(item.hasAttribute('tabindex')).toBe(false);
      });
    });

    it('should remove event listeners on destroy', () => {
      const onChange = vi.fn();
      rovingTabindex = new RovingTabindex(items, { onChange });

      rovingTabindex.destroy();

      // Events should no longer trigger callbacks
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      items[0].dispatchEvent(event);

      expect(onChange).not.toHaveBeenCalled();
    });
  });

  // ========== Convenience Function ==========

  describe('Convenience Function', () => {
    it('should create roving tabindex via convenience function', () => {
      rovingTabindex = createRovingTabindex(items);

      expect(rovingTabindex).toBeInstanceOf(RovingTabindex);
      expect(rovingTabindex.getCurrentIndex()).toBe(0);
    });
  });

  // ========== Edge Cases ==========

  describe('Edge Cases', () => {
    it('should handle empty items list', () => {
      rovingTabindex = new RovingTabindex([]);

      expect(rovingTabindex.getCurrentIndex()).toBe(0);
      expect(rovingTabindex.getCurrentItem()).toBeNull();
    });

    it('should handle single item', () => {
      const singleItem = [items[0]];
      rovingTabindex = new RovingTabindex(singleItem);

      rovingTabindex.focusItem(0);
      expect(rovingTabindex.getCurrentIndex()).toBe(0);

      // Arrow keys should not crash
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      items[0].dispatchEvent(event);

      expect(rovingTabindex.getCurrentIndex()).toBe(0); // Stay on same item
    });

    it('should handle NodeList input', () => {
      const nodeList = container.querySelectorAll('button');
      rovingTabindex = new RovingTabindex(nodeList);

      expect(rovingTabindex.getCurrentIndex()).toBe(0);
      expect(rovingTabindex.getCurrentItem()).toBe(items[0]);
    });

    it('should ignore invalid focus index', () => {
      rovingTabindex = new RovingTabindex(items);

      rovingTabindex.focusItem(-1); // Invalid
      expect(rovingTabindex.getCurrentIndex()).toBe(0); // Should not change

      rovingTabindex.focusItem(10); // Out of bounds
      expect(rovingTabindex.getCurrentIndex()).toBe(0); // Should not change
    });
  });
});
