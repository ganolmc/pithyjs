# Keyboard Navigation Patterns - PithyJS

This document describes keyboard navigation patterns and utilities in PithyJS, ensuring WCAG 2.1 Level AA compliance.

---

## Table of Contents

1. [Overview](#overview)
2. [Focus Trap](#focus-trap)
3. [Skip Links](#skip-links)
4. [Roving Tabindex](#roving-tabindex)
5. [Keyboard Event Utilities](#keyboard-event-utilities)
6. [Common Patterns](#common-patterns)
7. [Testing](#testing)

---

## Overview

PithyJS provides comprehensive keyboard navigation utilities for building accessible web applications. All utilities are designed to meet **WCAG 2.1 Level AA** requirements.

### Import

```typescript
import {
  // Focus Management
  FocusTrap,
  createFocusTrap,

  // Skip Links
  SkipLink,
  SkipLinks,

  // Roving Tabindex
  RovingTabindex,
  createRovingTabindex,

  // Keyboard Utilities
  onEscape,
  onEnter,
  onSpace,
  onActivation,
  onArrowKeys,
  onKeyboardShortcut,
  makeKeyboardAccessible,
  isActivationKey,
  isKey,
  hasModifierKeys,
} from '@pithyjs/core';
```

---

## Focus Trap

Focus traps contain keyboard focus within a specific element, preventing users from tabbing out. Essential for modals, dialogs, and overlays.

### Basic Usage

```typescript
import { createFocusTrap } from '@pithyjs/core';

// Create a modal with focus trap
const modal = document.querySelector('.modal');
const focusTrap = createFocusTrap(modal, {
  initialFocus: '.modal__close-button', // Focus close button first
  returnFocus: document.activeElement, // Return focus when closed
  escapeDeactivates: true, // Allow Escape to close
  clickOutsideDeactivates: true, // Allow click outside to close
  onActivate: () => console.log('Modal opened'),
  onDeactivate: () => console.log('Modal closed'),
});

// Activate the trap when modal opens
function openModal() {
  modal.classList.add('visible');
  focusTrap.activate();
}

// Deactivate when modal closes
function closeModal() {
  modal.classList.remove('visible');
  focusTrap.deactivate();
}
```

### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `initialFocus` | `HTMLElement \| string` | First focusable | Element to focus on activation |
| `returnFocus` | `HTMLElement \| string` | Previous element | Element to focus on deactivation |
| `clickOutsideDeactivates` | `boolean` | `false` | Allow clicking outside to close |
| `escapeDeactivates` | `boolean` | `true` | Allow Escape key to close |
| `preventScroll` | `boolean` | `true` | Prevent body scroll when active |
| `onActivate` | `() => void` | `undefined` | Callback on activation |
| `onDeactivate` | `() => void` | `undefined` | Callback on deactivation |

### Methods

```typescript
focusTrap.activate();                // Activate the trap
focusTrap.deactivate();              // Deactivate the trap
focusTrap.updateFocusableElements(); // Update after DOM changes
focusTrap.isActivated();            // Check if active
focusTrap.destroy();                 // Clean up resources
```

### Example: Accessible Modal Component

```typescript
import { html, createFocusTrap, onEscape } from '@pithyjs/core';

function Modal({ title, content, onClose }) {
  let modalElement: HTMLElement;
  let focusTrap: FocusTrap;

  function handleMount(el: HTMLElement) {
    modalElement = el;
    focusTrap = createFocusTrap(el, {
      initialFocus: '.modal__close',
      escapeDeactivates: true,
      onDeactivate: onClose,
    });
    focusTrap.activate();
  }

  function handleClose() {
    focusTrap.deactivate();
    onClose();
  }

  return html(`
    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      @ref="handleMount"
    >
      <div class="modal__content">
        <h2 id="modal-title">{{ title }}</h2>
        <div>{{ content }}</div>
        <button class="modal__close" @click="handleClose">
          Close
        </button>
      </div>
    </div>
  `, { title, content, handleMount, handleClose });
}
```

---

## Skip Links

Skip links allow keyboard users to bypass repetitive content and jump directly to main sections. Required for **WCAG 2.4.1 (Level A)**.

### Basic Usage

```typescript
import { SkipLink } from '@pithyjs/core';

// Single skip link
const skipLink = SkipLink({
  targetId: 'main-content',
  text: 'Skip to main content',
});

// Add to top of body
document.body.insertBefore(skipLink.el, document.body.firstChild);
```

### Multiple Skip Links

```typescript
import { SkipLinks } from '@pithyjs/core';

const skipLinks = SkipLinks([
  { targetId: 'main-content', text: 'Skip to main content' },
  { targetId: 'navigation', text: 'Skip to navigation' },
  { targetId: 'search', text: 'Skip to search' },
  { targetId: 'footer', text: 'Skip to footer' },
]);

document.body.insertBefore(skipLinks.el, document.body.firstChild);
```

### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `targetId` | `string` | `"main-content"` | ID of target element |
| `text` | `string` | `"Skip to main content"` | Link text |
| `className` | `string` | `"skip-link"` | CSS class name |

### Styling

Skip links are visually hidden until focused:

```css
.skip-link {
  position: absolute;
  top: -40px; /* Hidden above viewport */
  left: 0;
  z-index: 10000;
  padding: 8px 16px;
  background: #000;
  color: #fff;
}

.skip-link:focus {
  top: 0; /* Visible on focus */
}
```

---

## Roving Tabindex

Roving tabindex enables keyboard navigation within composite widgets like tabs, menus, toolbars, and listboxes using arrow keys.

### Basic Usage

```typescript
import { createRovingTabindex } from '@pithyjs/core';

// Get all tab elements
const tabs = document.querySelectorAll('[role="tab"]');

// Create roving tabindex
const roving = createRovingTabindex(tabs, {
  orientation: 'horizontal', // Arrow left/right
  activateOnFocus: true,     // Activate tab on focus
  onChange: (item, index) => {
    console.log(`Focus on tab ${index}`);
  },
  onActivate: (item, index) => {
    showTabPanel(index);
  },
});
```

### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `orientation` | `'horizontal' \| 'vertical' \| 'both'` | `'horizontal'` | Navigation direction |
| `wrap` | `boolean` | `true` | Wrap to first/last item |
| `activateOnFocus` | `boolean` | `false` | Auto-activate on focus |
| `useHomeEnd` | `boolean` | `true` | Enable Home/End keys |
| `onChange` | `(item, index) => void` | `undefined` | Focus change callback |
| `onActivate` | `(item, index) => void` | `undefined` | Activation callback |

### Keyboard Support

| Key | Action (Horizontal) | Action (Vertical) |
|-----|---------------------|-------------------|
| **Arrow Right** | Focus next item | - |
| **Arrow Left** | Focus previous item | - |
| **Arrow Down** | - | Focus next item |
| **Arrow Up** | - | Focus previous item |
| **Home** | Focus first item | Focus first item |
| **End** | Focus last item | Focus last item |
| **Enter/Space** | Activate item (if `activateOnFocus: false`) | - |

### Methods

```typescript
roving.focusItem(2);           // Focus item at index 2
roving.getCurrentIndex();       // Get current index
roving.getCurrentItem();        // Get current item element
roving.updateItems(newItems);   // Update items after DOM changes
roving.destroy();               // Clean up
```

### Example: Accessible Tabs Component

```typescript
import { html, createRovingTabindex } from '@pithyjs/core';

function Tabs({ tabs }) {
  let rovingTabindex: RovingTabindex;
  let activeTab = signal(0);

  function setupRoving(container: HTMLElement) {
    const tabElements = container.querySelectorAll('[role="tab"]');

    rovingTabindex = createRovingTabindex(tabElements, {
      orientation: 'horizontal',
      activateOnFocus: true,
      onActivate: (item, index) => {
        activeTab.set(index);
      },
    });
  }

  return html(`
    <div @ref="setupRoving">
      <div role="tablist" aria-label="Content tabs">
        @for="tab, index in tabs"
          <button
            role="tab"
            [aria-selected]="activeTab() === index"
            [tabindex]="activeTab() === index ? 0 : -1"
            @click="() => activeTab.set(index)"
          >
            {{ tab.label }}
          </button>
        @endfor
      </div>

      @for="tab, index in tabs"
        <div
          role="tabpanel"
          [aria-hidden]="activeTab() !== index"
          @if="activeTab() === index"
        >
          {{ tab.content }}
        </div>
      @endfor
    </div>
  `, { tabs, activeTab, setupRoving });
}
```

---

## Keyboard Event Utilities

Utilities for handling common keyboard patterns.

### onEscape - Close Dialogs

```typescript
import { onEscape } from '@pithyjs/core';

// Close modal on Escape
const cleanup = onEscape(() => {
  closeModal();
});

// Clean up when no longer needed
cleanup();
```

### onActivation - Custom Buttons

```typescript
import { onActivation, makeKeyboardAccessible } from '@pithyjs/core';

// Make a div behave like a button
const customButton = document.querySelector('.custom-button');

// Method 1: onActivation (manual)
const cleanup = onActivation(customButton, () => {
  performAction();
});

// Method 2: makeKeyboardAccessible (automatic)
const cleanup2 = makeKeyboardAccessible(customButton, () => {
  performAction();
});
```

### onArrowKeys - Custom Navigation

```typescript
import { onArrowKeys } from '@pithyjs/core';

const cleanup = onArrowKeys(listContainer, {
  up: () => selectPreviousItem(),
  down: () => selectNextItem(),
  left: () => navigateToParent(),
  right: () => navigateToChild(),
});
```

### onKeyboardShortcut - Global Shortcuts

```typescript
import { onKeyboardShortcut } from '@pithyjs/core';

// Save document with Ctrl+S (Windows/Linux) or Cmd+S (Mac)
const cleanup1 = onKeyboardShortcut('Mod+S', (e) => {
  saveDocument();
});

// Open command palette with Ctrl+K or Cmd+K
const cleanup2 = onKeyboardShortcut('Mod+K', (e) => {
  openCommandPalette();
});

// Search with "/"
const cleanup3 = onKeyboardShortcut('/', (e) => {
  focusSearchInput();
});
```

### Helper Functions

```typescript
import { isKey, isActivationKey, hasModifierKeys } from '@pithyjs/core';

element.addEventListener('keydown', (e) => {
  // Check for specific key
  if (isKey(e, 'Escape')) {
    closeDialog();
  }

  // Check for activation keys (Enter/Space)
  if (isActivationKey(e)) {
    activateItem();
  }

  // Check for modifiers
  if (hasModifierKeys(e)) {
    // Ctrl, Alt, Shift, or Meta pressed
  }
});
```

---

## Common Patterns

### Accessible Button

```typescript
// Native button (preferred)
<button @click="handleClick">Click me</button>

// Custom element (if absolutely necessary)
import { makeKeyboardAccessible } from '@pithyjs/core';

const div = document.querySelector('.custom-button');
div.setAttribute('role', 'button');
const cleanup = makeKeyboardAccessible(div, handleClick);
```

### Accessible Dropdown Menu

```typescript
import { createRovingTabindex, onEscape } from '@pithyjs/core';

function DropdownMenu({ items, onSelect }) {
  let isOpen = signal(false);
  let rovingTabindex: RovingTabindex;

  function setupKeyboard(menu: HTMLElement) {
    const menuItems = menu.querySelectorAll('[role="menuitem"]');

    rovingTabindex = createRovingTabindex(menuItems, {
      orientation: 'vertical',
      activateOnFocus: false,
      onActivate: (item, index) => {
        onSelect(items[index]);
        isOpen.set(false);
      },
    });

    // Close on Escape
    const escapeCleanup = onEscape(() => {
      isOpen.set(false);
    });
  }

  return html(`
    <div class="dropdown">
      <button
        @click="() => isOpen.set(!isOpen())"
        aria-haspopup="menu"
        [aria-expanded]="isOpen()"
      >
        Menu
      </button>

      <div
        @if="isOpen()"
        role="menu"
        @ref="setupKeyboard"
      >
        @for="item in items"
          <button role="menuitem">
            {{ item.label }}
          </button>
        @endfor
      </div>
    </div>
  `, { items, isOpen, onSelect, setupKeyboard });
}
```

### Accessible Tooltip

```typescript
import { onEscape } from '@pithyjs/core';

function Tooltip({ trigger, content }) {
  let isVisible = signal(false);
  let escapeCleanup: (() => void) | null = null;

  function show() {
    isVisible.set(true);
    escapeCleanup = onEscape(() => hide());
  }

  function hide() {
    isVisible.set(false);
    if (escapeCleanup) {
      escapeCleanup();
      escapeCleanup = null;
    }
  }

  return html(`
    <div class="tooltip-container">
      <button
        @mouseenter="show"
        @mouseleave="hide"
        @focus="show"
        @blur="hide"
        aria-describedby="tooltip-content"
      >
        {{ trigger }}
      </button>

      <div
        @if="isVisible()"
        id="tooltip-content"
        role="tooltip"
      >
        {{ content }}
      </div>
    </div>
  `, { trigger, content, isVisible, show, hide });
}
```

---

## Testing

### Manual Testing

1. **Keyboard-Only Navigation**
   - Unplug mouse
   - Tab through all interactive elements
   - Verify Tab order is logical
   - Test Shift+Tab for reverse navigation

2. **Screen Reader Testing**
   - NVDA (Windows, free)
   - JAWS (Windows, paid)
   - VoiceOver (Mac, built-in)
   - Verify all actions are announced

3. **Focus Indicators**
   - Ensure all focusable elements have visible focus indicators
   - Test in high-contrast mode

### Automated Testing

```typescript
import { test, expect } from 'vitest';
import { createFocusTrap, onEscape } from '@pithyjs/core';

test('Focus trap should contain tab navigation', () => {
  const container = document.createElement('div');
  container.innerHTML = `
    <button id="btn1">Button 1</button>
    <button id="btn2">Button 2</button>
  `;
  document.body.appendChild(container);

  const trap = createFocusTrap(container);
  trap.activate();

  const btn1 = document.getElementById('btn1')!;
  const btn2 = document.getElementById('btn2')!;

  // Focus first button
  btn1.focus();
  expect(document.activeElement).toBe(btn1);

  // Simulate Tab to second button
  const tabEvent = new KeyboardEvent('keydown', { key: 'Tab' });
  document.dispatchEvent(tabEvent);

  // Should wrap to first button (focus trap active)
  expect(document.activeElement).toBe(btn1);

  trap.destroy();
  document.body.removeChild(container);
});
```

---

## Best Practices

1. **Always test with keyboard only**
   - Ensure all functionality is accessible via keyboard
   - Verify Tab order is logical

2. **Provide visible focus indicators**
   - Use `:focus-visible` for keyboard-only focus styles
   - Ensure 4.5:1 contrast ratio for focus indicators

3. **Use semantic HTML when possible**
   - Prefer `<button>` over `<div role="button">`
   - Use `<nav>`, `<main>`, `<aside>` for landmarks

4. **Document keyboard shortcuts**
   - Provide a "Keyboard Shortcuts" help page
   - Use consistent shortcuts across the app

5. **Clean up event listeners**
   - Always call cleanup functions returned by utilities
   - Prevents memory leaks

6. **Test with assistive technologies**
   - Screen readers announce all actions
   - Focus is managed correctly
   - Shortcuts don't conflict with AT

---

## Additional Resources

- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
- [WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/)
- [Keyboard Navigation Patterns (MDN)](https://developer.mozilla.org/en-US/docs/Web/Accessibility/Keyboard-navigable_JavaScript_widgets)
- [Focus Management (WebAIM)](https://webaim.org/techniques/keyboard/)
