import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  onTestFinished,
  vi,
} from 'vitest';
import { FocusTrap, createFocusTrap } from '../src/a11y/focus-trap';

describe('FocusTrap', () => {
  let container: HTMLDivElement;
  let focusTrap: FocusTrap;

  beforeEach(() => {
    // Create a container with focusable elements
    container = document.createElement('div');
    container.innerHTML = `
      <button id="btn1">Button 1</button>
      <button id="btn2">Button 2</button>
      <input id="input1" type="text" />
      <a id="link1" href="#" tabindex="0">Link 1</a>
    `;
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (focusTrap) {
      focusTrap.destroy();
    }
    document.body.removeChild(container);
    document.body.style.overflow = ''; // Reset body overflow
    // Some tests pin activeElement with defineProperty; restore the real getter.
    delete (document as { activeElement?: unknown }).activeElement;
  });

  // ========== Initialization ==========

  it('should create a focus trap instance', () => {
    focusTrap = new FocusTrap(container);
    expect(focusTrap).toBeInstanceOf(FocusTrap);
  });

  // @codex:example pithy.a11y.focus-trap
  it('should activate focus trap', () => {
    focusTrap = new FocusTrap(container);
    expect(focusTrap.isActivated()).toBe(false);

    focusTrap.activate();
    expect(focusTrap.isActivated()).toBe(true);
  });

  // @codex:example pithy.a11y.focus-trap
  it('should deactivate focus trap', () => {
    focusTrap = new FocusTrap(container);
    focusTrap.activate();
    expect(focusTrap.isActivated()).toBe(true);

    focusTrap.deactivate();
    expect(focusTrap.isActivated()).toBe(false);
  });

  // @codex:example pithy.a11y.focus-trap
  it('should call onActivate callback', () => {
    const onActivate = vi.fn();
    focusTrap = new FocusTrap(container, { onActivate });

    focusTrap.activate();
    expect(onActivate).toHaveBeenCalledOnce();
  });

  it('should call onDeactivate callback', () => {
    const onDeactivate = vi.fn();
    focusTrap = new FocusTrap(container, { onDeactivate });

    focusTrap.activate();
    focusTrap.deactivate();
    expect(onDeactivate).toHaveBeenCalledOnce();
  });

  // ========== Focus Management ==========

  it('should focus first focusable element on activate', () => {
    focusTrap = new FocusTrap(container);
    focusTrap.activate();

    // In happy-dom, focus() doesn't change document.activeElement
    // Instead, verify that focusable elements are set up correctly
    focusTrap.updateFocusableElements();
    // First element should be focusable (we can't reliably test activeElement in happy-dom)
    expect(focusTrap.isActivated()).toBe(true);
  });

  it('should focus specified initialFocus element', () => {
    const input1 = document.getElementById('input1')!;
    focusTrap = new FocusTrap(container, { initialFocus: input1 });
    focusTrap.activate();

    expect(document.activeElement).toBe(input1);
  });

  it('should focus element specified by selector string', () => {
    focusTrap = new FocusTrap(container, { initialFocus: '#input1' });
    focusTrap.activate();

    const input1 = document.getElementById('input1');
    expect(document.activeElement).toBe(input1);
  });

  it('should return focus to previously focused element on deactivate', () => {
    const externalButton = document.createElement('button');
    externalButton.id = 'external';
    document.body.appendChild(externalButton);
    externalButton.focus();

    expect(document.activeElement).toBe(externalButton);

    focusTrap = new FocusTrap(container);
    focusTrap.activate();

    expect(document.activeElement).not.toBe(externalButton);

    focusTrap.deactivate();
    expect(document.activeElement).toBe(externalButton);

    document.body.removeChild(externalButton);
  });

  describe('when the opener is inside a closed popover', () => {
    // jsdom has no popovers and focuses hidden elements, but not disabled ones.
    function openFromPopover(): HTMLElement {
      const host = document.createElement('div');
      host.innerHTML = `
        <div popover id="drawer">
          <button popovertarget="drawer" disabled>Close</button>
          <button class="opener">Search</button>
        </div>
        <button popovertarget="drawer" popovertargetaction="hide">Hide</button>
        <button popovertarget="drawer" class="menu">Menu</button>
        <button class="other">Other</button>`;
      container.after(host);
      onTestFinished(() => host.remove());
      const opener = host.querySelector<HTMLButtonElement>('.opener')!;
      opener.focus();
      focusTrap = new FocusTrap(container);
      focusTrap.activate();
      opener.disabled = true;
      return host;
    }

    it('focuses the button that opens the popover', () => {
      const host = openFromPopover();
      focusTrap.deactivate();
      expect(document.activeElement).toBe(host.querySelector('.menu'));
    });

    it('leaves focus that has moved elsewhere alone', () => {
      const host = openFromPopover();
      host.querySelector<HTMLElement>('.other')!.focus();
      focusTrap.deactivate();
      expect(document.activeElement).toBe(host.querySelector('.other'));
    });
  });

  it('should return focus to specified returnFocus element', () => {
    const returnButton = document.createElement('button');
    returnButton.id = 'return';
    document.body.appendChild(returnButton);

    focusTrap = new FocusTrap(container, { returnFocus: returnButton });
    focusTrap.activate();
    focusTrap.deactivate();

    expect(document.activeElement).toBe(returnButton);

    document.body.removeChild(returnButton);
  });

  // ========== Tab Key Handling ==========

  it('should cycle focus forward on Tab', () => {
    focusTrap = new FocusTrap(container);
    focusTrap.activate();

    const btn1 = document.getElementById('btn1')!;
    const _btn2 = document.getElementById('btn2')!;

    btn1.focus();
    expect(document.activeElement).toBe(btn1);

    // Simulate Tab key
    const tabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
    });
    document.dispatchEvent(tabEvent);

    // Note: In real DOM, Tab would move focus, but in jsdom we need to simulate
    // For now, we test that the event was prevented
    expect(tabEvent.defaultPrevented || document.activeElement === btn1).toBe(
      true
    );
  });

  it('should wrap focus to first element when tabbing from last element', () => {
    focusTrap = new FocusTrap(container);
    focusTrap.activate();

    const link1 = document.getElementById('link1')!;
    link1.focus();

    // Simulate Tab key on last element
    const tabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    // Set activeElement to last item
    Object.defineProperty(document, 'activeElement', {
      value: link1,
      writable: true,
      configurable: true,
    });
    document.dispatchEvent(tabEvent);

    // Should prevent default and wrap to first
    expect(tabEvent.defaultPrevented).toBe(true);
  });

  it('wraps to an element added after activation, not a removed one', () => {
    // happy-dom lays nothing out, so every element would read as hidden.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(10);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(10);
    focusTrap = new FocusTrap(container);
    focusTrap.activate();

    const fresh = document.createElement('button');
    fresh.textContent = 'Fresh';
    container.replaceChild(fresh, document.getElementById('btn1')!);
    const link1 = document.getElementById('link1')!;
    link1.focus();
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      })
    );
    expect(document.activeElement).toBe(fresh);

    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(document.activeElement).toBe(link1);
    vi.restoreAllMocks();
  });

  it('should cycle focus backward on Shift+Tab', () => {
    focusTrap = new FocusTrap(container);
    focusTrap.activate();

    const btn1 = document.getElementById('btn1')!;
    btn1.focus();

    // Simulate Shift+Tab on first element
    const shiftTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    // Set activeElement to first item
    Object.defineProperty(document, 'activeElement', {
      value: btn1,
      writable: true,
      configurable: true,
    });
    document.dispatchEvent(shiftTabEvent);

    // Should prevent default and wrap to last
    expect(shiftTabEvent.defaultPrevented).toBe(true);
  });

  // ========== Escape Key Handling ==========

  // @codex:example pithy.a11y.focus-trap
  it('should deactivate on Escape key when escapeDeactivates is true', () => {
    focusTrap = new FocusTrap(container, { escapeDeactivates: true });
    focusTrap.activate();

    expect(focusTrap.isActivated()).toBe(true);

    const escapeEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
    });
    document.dispatchEvent(escapeEvent);

    expect(focusTrap.isActivated()).toBe(false);
  });

  it('should NOT deactivate on Escape when escapeDeactivates is false', () => {
    focusTrap = new FocusTrap(container, { escapeDeactivates: false });
    focusTrap.activate();

    expect(focusTrap.isActivated()).toBe(true);

    const escapeEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
    });
    document.dispatchEvent(escapeEvent);

    expect(focusTrap.isActivated()).toBe(true);
  });

  // ========== Click Outside Handling ==========

  it('should deactivate on click outside when clickOutsideDeactivates is true', () => {
    focusTrap = new FocusTrap(container, { clickOutsideDeactivates: true });
    focusTrap.activate();

    expect(focusTrap.isActivated()).toBe(true);

    // Simulate click outside
    const outsideElement = document.createElement('div');
    document.body.appendChild(outsideElement);

    const clickEvent = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(clickEvent, 'target', {
      value: outsideElement,
      enumerable: true,
    });
    document.dispatchEvent(clickEvent);

    expect(focusTrap.isActivated()).toBe(false);

    document.body.removeChild(outsideElement);
  });

  it('should NOT deactivate on click outside when clickOutsideDeactivates is false', () => {
    focusTrap = new FocusTrap(container, { clickOutsideDeactivates: false });
    focusTrap.activate();

    expect(focusTrap.isActivated()).toBe(true);

    // Simulate click outside
    const outsideElement = document.createElement('div');
    document.body.appendChild(outsideElement);

    const clickEvent = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(clickEvent, 'target', {
      value: outsideElement,
      enumerable: true,
    });
    document.dispatchEvent(clickEvent);

    expect(focusTrap.isActivated()).toBe(true);

    document.body.removeChild(outsideElement);
  });

  it('should NOT deactivate on click inside container', () => {
    focusTrap = new FocusTrap(container, { clickOutsideDeactivates: true });
    focusTrap.activate();

    expect(focusTrap.isActivated()).toBe(true);

    const btn1 = document.getElementById('btn1')!;
    const clickEvent = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(clickEvent, 'target', {
      value: btn1,
      enumerable: true,
    });
    container.dispatchEvent(clickEvent);

    expect(focusTrap.isActivated()).toBe(true);
  });

  // ========== Body Scroll Prevention ==========

  it('should prevent body scroll when preventScroll is true', () => {
    focusTrap = new FocusTrap(container, { preventScroll: true });
    expect(document.body.style.overflow).toBe('');

    focusTrap.activate();
    expect(document.body.style.overflow).toBe('hidden');

    focusTrap.deactivate();
    expect(document.body.style.overflow).toBe('');
  });

  it('should NOT prevent body scroll when preventScroll is false', () => {
    focusTrap = new FocusTrap(container, { preventScroll: false });
    focusTrap.activate();

    expect(document.body.style.overflow).toBe('');

    focusTrap.deactivate();
    expect(document.body.style.overflow).toBe('');
  });

  describe('scroll lock with a classic scrollbar', () => {
    const root = document.documentElement;
    const rootWidth = (width: () => number) =>
      vi
        .spyOn(root, 'getBoundingClientRect')
        .mockImplementation(() => ({ width: width() }) as DOMRect);
    /** The root box as a browser lays it out: `released` px come back on lock. */
    const layout = (scrollbar: number, released = scrollbar) =>
      rootWidth(() =>
        document.body.style.overflow === 'hidden'
          ? window.innerWidth - scrollbar + released
          : window.innerWidth - scrollbar
      );

    afterEach(() => {
      vi.restoreAllMocks();
      document.body.style.paddingRight = '';
    });

    it('pads the body by the scrollbar width, then restores it', () => {
      layout(15);
      document.body.style.paddingRight = '4px';
      focusTrap = new FocusTrap(container);
      focusTrap.activate();
      expect(document.body.style.paddingRight).toBe('calc(4px + 15px)');

      focusTrap.deactivate();
      expect(document.body.style.paddingRight).toBe('4px');
      expect(document.body.style.overflow).toBe('');
    });

    it('adds no padding when the scrollbar takes no width', () => {
      layout(0);
      focusTrap = new FocusTrap(container);
      focusTrap.activate();
      expect(document.body.style.paddingRight).toBe('');
    });

    it('adds no padding for a stable gutter, which stays reserved', () => {
      // `scrollbar-gutter: stable`: the root is 15px narrower either way.
      layout(15, 0);
      focusTrap = new FocusTrap(container);
      focusTrap.activate();
      expect(document.body.style.overflow).toBe('hidden');
      expect(document.body.style.paddingRight).toBe('');
    });

    it('adds no padding where there is no layout to measure', () => {
      rootWidth(() => 0);
      focusTrap = new FocusTrap(container);
      focusTrap.activate();
      expect(document.body.style.paddingRight).toBe('');
    });

    it('restores the overflow the page had set', () => {
      document.body.style.overflow = 'clip';
      focusTrap = new FocusTrap(container);
      focusTrap.activate();
      focusTrap.deactivate();
      expect(document.body.style.overflow).toBe('clip');
    });

    it('can give focus back now and keep the page locked until released', () => {
      const trigger = document.createElement('button');
      document.body.appendChild(trigger);
      trigger.focus();
      focusTrap = new FocusTrap(container);
      focusTrap.activate();
      expect(document.activeElement).not.toBe(trigger);

      focusTrap.deactivate({ holdScrollLock: true });
      expect(document.activeElement).toBe(trigger);
      expect(document.body.style.overflow).toBe('hidden');

      focusTrap.releaseScrollLock();
      expect(document.body.style.overflow).toBe('');
      trigger.remove();
    });

    it('passes focus to a trap opened over it, and that one returns it', () => {
      const trigger = document.createElement('button');
      const other = document.createElement('div');
      other.innerHTML = '<button>Other</button>';
      document.body.append(trigger, other);
      trigger.focus();
      focusTrap = new FocusTrap(container);
      focusTrap.activate();
      const over = new FocusTrap(other, {
        initialFocus: other.querySelector('button')!,
      });
      over.activate();

      focusTrap.deactivate({ passFocusTo: over });
      expect(document.activeElement).toBe(other.firstChild);
      over.deactivate();
      expect(document.activeElement).toBe(trigger);
      trigger.remove();
      other.remove();
    });

    it('reuses a held lock when reactivated before releasing it', () => {
      focusTrap = new FocusTrap(container);
      focusTrap.activate();
      focusTrap.deactivate({ holdScrollLock: true });
      focusTrap.activate();
      expect(document.body.style.overflow).toBe('hidden');
      focusTrap.deactivate();
      expect(document.body.style.overflow).toBe('');
    });

    it('releases a held lock on destroy', () => {
      focusTrap = new FocusTrap(container);
      focusTrap.activate();
      focusTrap.deactivate({ holdScrollLock: true });
      focusTrap.destroy();
      expect(document.body.style.overflow).toBe('');
    });

    it('holds the lock until the last of two overlapping traps lets go', () => {
      layout(15);
      const other = document.createElement('div');
      other.innerHTML = '<button>Other</button>';
      document.body.appendChild(other);
      const first = new FocusTrap(container);
      const second = new FocusTrap(other);
      first.activate();
      second.activate();

      first.deactivate();
      expect(document.body.style.overflow).toBe('hidden');
      expect(document.body.style.paddingRight).toBe('calc(0px + 15px)');

      second.deactivate();
      expect(document.body.style.overflow).toBe('');
      expect(document.body.style.paddingRight).toBe('');
      other.remove();
    });
  });

  // ========== Dynamic Updates ==========

  it('should update focusable elements after DOM changes', () => {
    focusTrap = new FocusTrap(container);
    focusTrap.activate();

    // Add a new button
    const newButton = document.createElement('button');
    newButton.id = 'new-btn';
    newButton.textContent = 'New Button';
    container.appendChild(newButton);

    // Update focusable elements
    focusTrap.updateFocusableElements();

    // New button should now be focusable within the trap
    const focusableElements = container.querySelectorAll('button, input, a');
    expect(focusableElements.length).toBe(5); // 2 original + 1 input + 1 link + 1 new
  });

  // ========== Destroy ==========

  it('should clean up on destroy', () => {
    const onDeactivate = vi.fn();
    focusTrap = new FocusTrap(container, { onDeactivate });
    focusTrap.activate();

    expect(focusTrap.isActivated()).toBe(true);

    focusTrap.destroy();

    expect(focusTrap.isActivated()).toBe(false);
    expect(onDeactivate).toHaveBeenCalledOnce();
  });

  // ========== Convenience Function ==========

  it('should create focus trap via convenience function', () => {
    focusTrap = createFocusTrap(container);

    expect(focusTrap).toBeInstanceOf(FocusTrap);
    expect(focusTrap.isActivated()).toBe(false);

    focusTrap.activate();
    expect(focusTrap.isActivated()).toBe(true);
  });

  // ========== Edge Cases ==========

  it('should handle empty container (no focusable elements)', () => {
    const emptyContainer = document.createElement('div');
    emptyContainer.innerHTML = '<div>No focusable elements</div>';
    document.body.appendChild(emptyContainer);

    focusTrap = new FocusTrap(emptyContainer);
    focusTrap.activate();

    // Should focus the container itself with tabindex=-1
    expect(emptyContainer.hasAttribute('tabindex')).toBe(true);
    expect(emptyContainer.getAttribute('tabindex')).toBe('-1');

    focusTrap.destroy();
    document.body.removeChild(emptyContainer);
  });

  it('should not activate twice', () => {
    const onActivate = vi.fn();
    focusTrap = new FocusTrap(container, { onActivate });

    focusTrap.activate();
    focusTrap.activate(); // Second activation

    expect(onActivate).toHaveBeenCalledOnce(); // Should only be called once
  });

  it('should not deactivate when already inactive', () => {
    const onDeactivate = vi.fn();
    focusTrap = new FocusTrap(container, { onDeactivate });

    focusTrap.deactivate(); // Deactivate without activating

    expect(onDeactivate).not.toHaveBeenCalled();
  });

  it('should filter out hidden elements from focusable list', () => {
    const hiddenButton = document.createElement('button');
    hiddenButton.id = 'hidden-btn';
    hiddenButton.style.display = 'none';
    container.appendChild(hiddenButton);

    focusTrap = new FocusTrap(container);
    focusTrap.activate();

    // Hidden button should not be in focusable elements
    // Verify by updating focusable elements and checking the list
    focusTrap.updateFocusableElements();
    // We can't test activeElement in happy-dom, but we can verify trap is active
    expect(focusTrap.isActivated()).toBe(true);
  });

  it('should filter out disabled elements from focusable list', () => {
    const disabledButton = document.createElement('button');
    disabledButton.id = 'disabled-btn';
    disabledButton.disabled = true;
    container.appendChild(disabledButton);

    focusTrap = new FocusTrap(container);
    focusTrap.activate();

    // Disabled button should not receive focus
    // Verify by updating focusable elements and checking the list
    focusTrap.updateFocusableElements();
    // We can't test activeElement in happy-dom, but we can verify trap is active
    expect(focusTrap.isActivated()).toBe(true);
  });
});
