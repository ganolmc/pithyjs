import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  isKey,
  isActivationKey,
  onEscape,
  onEnter,
  onSpace,
  onActivation,
  onArrowKeys,
  hasModifierKeys,
  onKeyboardShortcut,
  makeKeyboardAccessible,
} from '../src/a11y/keyboard-utils';

describe('Keyboard Utilities', () => {
  let element: HTMLDivElement;
  let cleanup: (() => void) | null = null;

  beforeEach(() => {
    element = document.createElement('div');
    document.body.appendChild(element);
  });

  afterEach(() => {
    if (cleanup) {
      cleanup();
      cleanup = null;
    }
    document.body.removeChild(element);
  });

  // ========== isKey ==========

  describe('isKey', () => {
    // @codex:example pithy.a11y.keyboard-utils
    it('should return true for matching key', () => {
      const event = new KeyboardEvent('keydown', { key: 'Enter' });
      expect(isKey(event, 'Enter')).toBe(true);
    });

    it('should return true for matching code', () => {
      const event = new KeyboardEvent('keydown', { code: 'Enter' });
      expect(isKey(event, 'Enter')).toBe(true);
    });

    it('should return false for non-matching key', () => {
      const event = new KeyboardEvent('keydown', { key: 'a' });
      expect(isKey(event, 'Enter')).toBe(false);
    });

    it('should match Escape key', () => {
      const event = new KeyboardEvent('keydown', { key: 'Escape' });
      expect(isKey(event, 'Escape')).toBe(true);
    });

    it('should match Space key', () => {
      const event1 = new KeyboardEvent('keydown', { key: ' ' });
      const event2 = new KeyboardEvent('keydown', { key: 'Space' });

      expect(isKey(event1, ' ')).toBe(true);
      expect(isKey(event2, 'Space')).toBe(true);
    });
  });

  // ========== isActivationKey ==========

  describe('isActivationKey', () => {
    // @codex:example pithy.a11y.keyboard-utils
    it('should return true for Enter key', () => {
      const event = new KeyboardEvent('keydown', { key: 'Enter' });
      expect(isActivationKey(event)).toBe(true);
    });

    it('should return true for Space key', () => {
      const event = new KeyboardEvent('keydown', { key: ' ' });
      expect(isActivationKey(event)).toBe(true);
    });

    it('should return false for other keys', () => {
      const event = new KeyboardEvent('keydown', { key: 'a' });
      expect(isActivationKey(event)).toBe(false);
    });
  });

  // ========== onEscape ==========

  describe('onEscape', () => {
    // @codex:example pithy.a11y.keyboard-utils
    it('should call handler on Escape key', () => {
      const handler = vi.fn();
      cleanup = onEscape(handler);

      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
      });
      document.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should prevent default by default', () => {
      const handler = vi.fn();
      cleanup = onEscape(handler);

      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });

    it('should NOT prevent default when preventDefault is false', () => {
      const handler = vi.fn();
      cleanup = onEscape(handler, { preventDefault: false });

      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
    });

    it('should stop propagation when stopPropagation is true', () => {
      const handler = vi.fn();
      cleanup = onEscape(handler, { stopPropagation: true });

      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
      });
      const stopPropagationSpy = vi.spyOn(event, 'stopPropagation');
      document.dispatchEvent(event);

      expect(stopPropagationSpy).toHaveBeenCalled();
    });

    it('should skip handler if modifier keys are pressed and noModifiers is true', () => {
      const handler = vi.fn();
      cleanup = onEscape(handler, { noModifiers: true });

      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        ctrlKey: true,
        bubbles: true,
      });
      document.dispatchEvent(event);

      expect(handler).not.toHaveBeenCalled();
    });

    it('should call handler if modifier keys are pressed and noModifiers is false', () => {
      const handler = vi.fn();
      cleanup = onEscape(handler, { noModifiers: false });

      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        ctrlKey: true,
        bubbles: true,
      });
      document.dispatchEvent(event);

      expect(handler).toHaveBeenCalled();
    });

    it('should clean up on cleanup function call', () => {
      const handler = vi.fn();
      cleanup = onEscape(handler);

      // Call cleanup
      cleanup();
      cleanup = null;

      // Event should no longer trigger handler
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
      });
      document.dispatchEvent(event);

      expect(handler).not.toHaveBeenCalled();
    });
  });

  // ========== onEnter ==========

  describe('onEnter', () => {
    it('should call handler on Enter key', () => {
      const handler = vi.fn();
      cleanup = onEnter(element, handler);

      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
      });
      element.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should prevent default by default', () => {
      const handler = vi.fn();
      cleanup = onEnter(element, handler);

      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });
      element.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });
  });

  // ========== onSpace ==========

  describe('onSpace', () => {
    it('should call handler on Space key', () => {
      const handler = vi.fn();
      cleanup = onSpace(element, handler);

      const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
      element.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should prevent default by default', () => {
      const handler = vi.fn();
      cleanup = onSpace(element, handler);

      const event = new KeyboardEvent('keydown', {
        key: ' ',
        bubbles: true,
        cancelable: true,
      });
      element.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });
  });

  // ========== onActivation ==========

  describe('onActivation', () => {
    it('should call handler on Enter key', () => {
      const handler = vi.fn();
      cleanup = onActivation(element, handler);

      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
      });
      element.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should call handler on Space key', () => {
      const handler = vi.fn();
      cleanup = onActivation(element, handler);

      const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
      element.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should NOT call handler on other keys', () => {
      const handler = vi.fn();
      cleanup = onActivation(element, handler);

      const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true });
      element.dispatchEvent(event);

      expect(handler).not.toHaveBeenCalled();
    });
  });

  // ========== onArrowKeys ==========

  describe('onArrowKeys', () => {
    it('should call up handler on ArrowUp', () => {
      const upHandler = vi.fn();
      cleanup = onArrowKeys(element, { up: upHandler });

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowUp',
        bubbles: true,
      });
      element.dispatchEvent(event);

      expect(upHandler).toHaveBeenCalledOnce();
    });

    it('should call down handler on ArrowDown', () => {
      const downHandler = vi.fn();
      cleanup = onArrowKeys(element, { down: downHandler });

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
      });
      element.dispatchEvent(event);

      expect(downHandler).toHaveBeenCalledOnce();
    });

    it('should call left handler on ArrowLeft', () => {
      const leftHandler = vi.fn();
      cleanup = onArrowKeys(element, { left: leftHandler });

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        bubbles: true,
      });
      element.dispatchEvent(event);

      expect(leftHandler).toHaveBeenCalledOnce();
    });

    it('should call right handler on ArrowRight', () => {
      const rightHandler = vi.fn();
      cleanup = onArrowKeys(element, { right: rightHandler });

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
      });
      element.dispatchEvent(event);

      expect(rightHandler).toHaveBeenCalledOnce();
    });

    it('should handle all arrow keys', () => {
      const handlers = {
        up: vi.fn(),
        down: vi.fn(),
        left: vi.fn(),
        right: vi.fn(),
      };
      cleanup = onArrowKeys(element, handlers);

      element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })
      );
      element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
      );
      element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
      );
      element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      );

      expect(handlers.up).toHaveBeenCalledOnce();
      expect(handlers.down).toHaveBeenCalledOnce();
      expect(handlers.left).toHaveBeenCalledOnce();
      expect(handlers.right).toHaveBeenCalledOnce();
    });
  });

  // ========== hasModifierKeys ==========

  describe('hasModifierKeys', () => {
    it('should return true when Ctrl is pressed', () => {
      const event = new KeyboardEvent('keydown', { ctrlKey: true });
      expect(hasModifierKeys(event)).toBe(true);
    });

    it('should return true when Alt is pressed', () => {
      const event = new KeyboardEvent('keydown', { altKey: true });
      expect(hasModifierKeys(event)).toBe(true);
    });

    it('should return true when Shift is pressed', () => {
      const event = new KeyboardEvent('keydown', { shiftKey: true });
      expect(hasModifierKeys(event)).toBe(true);
    });

    it('should return true when Meta is pressed', () => {
      const event = new KeyboardEvent('keydown', { metaKey: true });
      expect(hasModifierKeys(event)).toBe(true);
    });

    it('should return false when no modifiers are pressed', () => {
      const event = new KeyboardEvent('keydown');
      expect(hasModifierKeys(event)).toBe(false);
    });
  });

  // ========== onKeyboardShortcut ==========

  describe('onKeyboardShortcut', () => {
    it('should handle simple key shortcut', () => {
      const handler = vi.fn();
      cleanup = onKeyboardShortcut('/', handler);

      const event = new KeyboardEvent('keydown', { key: '/', bubbles: true });
      document.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    // @codex:example pithy.a11y.keyboard-utils
    it('should handle Ctrl+S shortcut', () => {
      const handler = vi.fn();
      cleanup = onKeyboardShortcut('Ctrl+S', handler);

      const event = new KeyboardEvent('keydown', {
        key: 's',
        ctrlKey: true,
        bubbles: true,
      });
      document.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should handle Alt+K shortcut', () => {
      const handler = vi.fn();
      cleanup = onKeyboardShortcut('Alt+K', handler);

      const event = new KeyboardEvent('keydown', {
        key: 'K',
        altKey: true,
        bubbles: true,
      });
      document.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should handle Shift+Enter shortcut', () => {
      const handler = vi.fn();
      cleanup = onKeyboardShortcut('Shift+Enter', handler);

      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        shiftKey: true,
        bubbles: true,
      });
      document.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should NOT trigger when wrong modifiers are pressed', () => {
      const handler = vi.fn();
      cleanup = onKeyboardShortcut('Ctrl+S', handler);

      // Press S without Ctrl
      const event = new KeyboardEvent('keydown', { key: 'S', bubbles: true });
      document.dispatchEvent(event);

      expect(handler).not.toHaveBeenCalled();
    });

    it('should NOT trigger when extra modifiers are pressed', () => {
      const handler = vi.fn();
      cleanup = onKeyboardShortcut('Ctrl+S', handler);

      // Press Ctrl+Alt+S (extra Alt)
      const event = new KeyboardEvent('keydown', {
        key: 'S',
        ctrlKey: true,
        altKey: true,
        bubbles: true,
      });
      document.dispatchEvent(event);

      expect(handler).not.toHaveBeenCalled();
    });

    it('should handle multiple modifiers', () => {
      const handler = vi.fn();
      cleanup = onKeyboardShortcut('Ctrl+Shift+K', handler);

      const event = new KeyboardEvent('keydown', {
        key: 'K',
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
      });
      document.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    // Note: Testing Mod key (Cmd on Mac, Ctrl on Windows) would require platform detection mocking
    // For now, we'll skip that edge case in this test suite
  });

  // ========== makeKeyboardAccessible ==========

  describe('makeKeyboardAccessible', () => {
    it('should add tabindex=0 to element', () => {
      expect(element.hasAttribute('tabindex')).toBe(false);

      cleanup = makeKeyboardAccessible(element, vi.fn());

      expect(element.getAttribute('tabindex')).toBe('0');
    });

    it('should NOT override existing tabindex', () => {
      element.setAttribute('tabindex', '5');

      cleanup = makeKeyboardAccessible(element, vi.fn());

      expect(element.getAttribute('tabindex')).toBe('5');
    });

    it('should call handler on Enter key', () => {
      const handler = vi.fn();
      cleanup = makeKeyboardAccessible(element, handler);

      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
      });
      element.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should call handler on Space key', () => {
      const handler = vi.fn();
      cleanup = makeKeyboardAccessible(element, handler);

      const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
      element.dispatchEvent(event);

      expect(handler).toHaveBeenCalledOnce();
    });

    it('should remove tabindex on cleanup if it was added', () => {
      cleanup = makeKeyboardAccessible(element, vi.fn());

      expect(element.getAttribute('tabindex')).toBe('0');

      cleanup();
      cleanup = null;

      expect(element.hasAttribute('tabindex')).toBe(false);
    });

    it('should NOT remove tabindex on cleanup if it existed before', () => {
      element.setAttribute('tabindex', '5');

      cleanup = makeKeyboardAccessible(element, vi.fn());
      cleanup();
      cleanup = null;

      expect(element.getAttribute('tabindex')).toBe('5'); // Should remain
    });
  });
});
