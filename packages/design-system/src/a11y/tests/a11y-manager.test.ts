// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock window.matchMedia (not implemented in jsdom)
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

import {
  A11yManager,
  initA11y,
  getA11yManager,
  destroyA11y,
} from '../a11y-manager';
import {
  A11Y_CSS_VARS,
  CONTROL_TOKENS,
  DEFAULT_PRESET,
} from '../_generated/tokens';

describe('A11yManager', () => {
  let manager: A11yManager;

  beforeEach(() => {
    destroyA11y();
  });

  afterEach(() => {
    if (manager) {
      manager.destroy();
    }
    destroyA11y();
  });

  describe('constructor', () => {
    // @codex:example pithy.design-system.a11y
    it('initializes with default preset', () => {
      manager = new A11yManager();
      expect(manager.getPreset()).toBe(DEFAULT_PRESET);
    });

    it('initializes with default control size (md)', () => {
      manager = new A11yManager();
      expect(manager.getControlSize()).toBe('md');
    });

    it('initializes with default focus mode (auto)', () => {
      manager = new A11yManager();
      expect(manager.getFocusMode()).toBe('auto');
    });

    it('accepts preset option', () => {
      manager = new A11yManager({ preset: 'strict' });
      expect(manager.getPreset()).toBe('strict');
      expect(manager.getControlSize()).toBe('lg');
      expect(manager.getFocusMode()).toBe('always');
    });

    it('accepts controlSize option', () => {
      manager = new A11yManager({ controlSize: 'lg' });
      expect(manager.getControlSize()).toBe('lg');
    });

    it('accepts focusMode option', () => {
      manager = new A11yManager({ focusMode: 'always' });
      expect(manager.getFocusMode()).toBe('always');
    });

    it('accepts highContrast option', () => {
      manager = new A11yManager({ highContrast: true });
      expect(manager.isHighContrastMode()).toBe(true);
    });

    it('applies CSS variables to documentElement by default', () => {
      manager = new A11yManager();
      const root = document.documentElement;
      expect(root.style.getPropertyValue(A11Y_CSS_VARS.controlMinWidth)).toBe(
        CONTROL_TOKENS['min-width']
      );
    });

    it('accepts custom target element', () => {
      const target = document.createElement('div');
      manager = new A11yManager({ target });
      expect(target.style.getPropertyValue(A11Y_CSS_VARS.controlMinWidth)).toBe(
        CONTROL_TOKENS['min-width']
      );
    });
  });

  describe('setPreset', () => {
    it('switches to strict preset', () => {
      manager = new A11yManager();
      manager.setPreset('strict');
      expect(manager.getPreset()).toBe('strict');
      expect(manager.getControlSize()).toBe('lg');
      expect(manager.getFocusMode()).toBe('always');
    });

    it('switches to compact preset', () => {
      manager = new A11yManager();
      manager.setPreset('compact');
      expect(manager.getPreset()).toBe('compact');
      expect(manager.getControlSize()).toBe('sm');
    });

    it('updates CSS variables when preset changes', () => {
      manager = new A11yManager();
      manager.setPreset('strict');
      const root = document.documentElement;
      expect(root.style.getPropertyValue('--control-padding-x')).toBe(
        CONTROL_TOKENS['padding-x-lg']
      );
    });
  });

  describe('setControlSize', () => {
    it('changes control size to sm', () => {
      manager = new A11yManager();
      manager.setControlSize('sm');
      expect(manager.getControlSize()).toBe('sm');
    });

    it('changes control size to lg', () => {
      manager = new A11yManager();
      manager.setControlSize('lg');
      expect(manager.getControlSize()).toBe('lg');
    });

    it('updates CSS variables when size changes', () => {
      manager = new A11yManager();
      manager.setControlSize('lg');
      const root = document.documentElement;
      expect(root.style.getPropertyValue('--control-padding-x')).toBe(
        CONTROL_TOKENS['padding-x-lg']
      );
      expect(root.style.getPropertyValue('--control-gap')).toBe(
        CONTROL_TOKENS['gap-lg']
      );
    });

    it('ignores invalid sizes', () => {
      manager = new A11yManager();
      manager.setControlSize('invalid' as any);
      expect(manager.getControlSize()).toBe('md');
    });

    it('sets --control-line-height and does NOT scale it with control size', () => {
      manager = new A11yManager();
      const root = document.documentElement;
      // Control heights derive from this × font + padding; the preset scales the
      // padding term, so line-height itself must stay constant across sizes.
      manager.setControlSize('sm');
      const sm = root.style.getPropertyValue('--control-line-height');
      manager.setControlSize('lg');
      const lg = root.style.getPropertyValue('--control-line-height');
      expect(sm).toBe(CONTROL_TOKENS['line-height']);
      expect(lg).toBe(sm);
    });

    it('scales the size-VARIANT tokens so already-sized controls grow/shrink', () => {
      manager = new A11yManager();
      const root = document.documentElement;
      const mdBase = parseFloat(CONTROL_TOKENS['min-height-md']);

      // md (default) leaves the variant tokens at their defaults (no regression).
      manager.setControlSize('md');
      expect(root.style.getPropertyValue('--control-min-height-md')).toBe(
        CONTROL_TOKENS['min-height-md']
      );

      // lg scales the -md variant UP — a Button[data-size=md] reads this token,
      // so it grows even though its own size prop didn't change.
      manager.setControlSize('lg');
      expect(
        parseFloat(root.style.getPropertyValue('--control-min-height-md'))
      ).toBeGreaterThan(mdBase);

      // sm scales it DOWN.
      manager.setControlSize('sm');
      expect(
        parseFloat(root.style.getPropertyValue('--control-min-height-md'))
      ).toBeLessThan(mdBase);
    });
  });

  describe('setFocusMode', () => {
    it('changes focus mode to always', () => {
      manager = new A11yManager();
      manager.setFocusMode('always');
      expect(manager.getFocusMode()).toBe('always');
    });

    it('changes focus mode to auto', () => {
      manager = new A11yManager({ focusMode: 'always' });
      manager.setFocusMode('auto');
      expect(manager.getFocusMode()).toBe('auto');
    });

    it('adds a11y-focus-always class when mode is always', () => {
      manager = new A11yManager();
      manager.setFocusMode('always');
      expect(
        document.documentElement.classList.contains('a11y-focus-always')
      ).toBe(true);
    });

    it('removes a11y-focus-always class when mode is auto', () => {
      manager = new A11yManager({ focusMode: 'always' });
      manager.setFocusMode('auto');
      expect(
        document.documentElement.classList.contains('a11y-focus-always')
      ).toBe(false);
    });

    it('ignores invalid modes', () => {
      manager = new A11yManager();
      manager.setFocusMode('invalid' as any);
      expect(manager.getFocusMode()).toBe('auto');
    });
  });

  describe('setHighContrastMode', () => {
    it('enables high contrast mode', () => {
      manager = new A11yManager();
      manager.setHighContrastMode(true);
      expect(manager.isHighContrastMode()).toBe(true);
    });

    it('disables high contrast mode', () => {
      manager = new A11yManager({ highContrast: true });
      manager.setHighContrastMode(false);
      expect(manager.isHighContrastMode()).toBe(false);
    });

    it('updates CSS variable when high contrast changes', () => {
      manager = new A11yManager();
      manager.setHighContrastMode(true);
      const root = document.documentElement;
      expect(
        root.style.getPropertyValue(A11Y_CSS_VARS.hooksHighContrastMode)
      ).toBe('1');
    });

    it('toggles the .a11y-high-contrast class so the manual override applies', () => {
      manager = new A11yManager();
      const root = document.documentElement;
      manager.setHighContrastMode(true);
      expect(root.classList.contains('a11y-high-contrast')).toBe(true);
      manager.setHighContrastMode(false);
      expect(root.classList.contains('a11y-high-contrast')).toBe(false);
    });
  });

  describe('getState', () => {
    it('returns current state object', () => {
      manager = new A11yManager({ preset: 'strict', highContrast: true });
      const state = manager.getState();
      expect(state.preset).toBe('strict');
      expect(state.controlSize).toBe('lg');
      expect(state.focusMode).toBe('always');
      expect(state.highContrast).toBe(true);
    });

    it('returns a copy of state (immutable)', () => {
      manager = new A11yManager();
      const state1 = manager.getState();
      const state2 = manager.getState();
      expect(state1).not.toBe(state2);
      expect(state1).toEqual(state2);
    });
  });

  describe('reset', () => {
    it('resets to default preset', () => {
      manager = new A11yManager({ preset: 'strict' });
      manager.reset();
      expect(manager.getPreset()).toBe(DEFAULT_PRESET);
      expect(manager.getControlSize()).toBe('md');
      expect(manager.getFocusMode()).toBe('auto');
    });
  });

  describe('destroy', () => {
    it('removes CSS variables from target', () => {
      manager = new A11yManager();
      const root = document.documentElement;
      expect(root.style.getPropertyValue(A11Y_CSS_VARS.controlMinWidth)).toBe(
        CONTROL_TOKENS['min-width']
      );

      manager.destroy();
      expect(root.style.getPropertyValue(A11Y_CSS_VARS.controlMinWidth)).toBe(
        ''
      );
    });

    it('removes dynamic control size variables', () => {
      manager = new A11yManager();
      const root = document.documentElement;
      expect(root.style.getPropertyValue('--control-padding-x')).not.toBe('');

      manager.destroy();
      expect(root.style.getPropertyValue('--control-padding-x')).toBe('');
    });

    it('removes a11y-focus-always class', () => {
      manager = new A11yManager({ focusMode: 'always' });
      expect(
        document.documentElement.classList.contains('a11y-focus-always')
      ).toBe(true);

      manager.destroy();
      expect(
        document.documentElement.classList.contains('a11y-focus-always')
      ).toBe(false);
    });
  });
});

describe('Global A11y Functions', () => {
  beforeEach(() => {
    destroyA11y();
  });

  afterEach(() => {
    destroyA11y();
  });

  describe('initA11y', () => {
    it('creates and returns a manager', () => {
      const manager = initA11y();
      expect(manager).toBeInstanceOf(A11yManager);
    });

    it('accepts options', () => {
      const manager = initA11y({ preset: 'strict' });
      expect(manager.getPreset()).toBe('strict');
    });

    it('destroys previous manager when called again', () => {
      const manager1 = initA11y();
      const manager2 = initA11y();
      expect(manager1).not.toBe(manager2);
    });
  });

  describe('getA11yManager', () => {
    it('returns null before initialization', () => {
      expect(getA11yManager()).toBeNull();
    });

    it('returns manager after initialization', () => {
      initA11y();
      expect(getA11yManager()).toBeInstanceOf(A11yManager);
    });

    it('returns same instance', () => {
      initA11y();
      expect(getA11yManager()).toBe(getA11yManager());
    });
  });

  describe('destroyA11y', () => {
    it('destroys global manager', () => {
      initA11y();
      destroyA11y();
      expect(getA11yManager()).toBeNull();
    });

    it('does not throw if not initialized', () => {
      expect(() => destroyA11y()).not.toThrow();
    });
  });
});

describe('SSR Support', () => {
  const originalDocument = global.document;
  const originalWindow = global.window;

  describe('without document', () => {
    beforeEach(() => {
      // @ts-ignore - simulating SSR
      delete global.document;
    });

    afterEach(() => {
      global.document = originalDocument;
    });

    it('creates manager with null target', () => {
      const manager = new A11yManager();
      expect(manager.getState()).toBeDefined();
      expect(manager.getPreset()).toBe(DEFAULT_PRESET);
    });

    it('does not throw on setPreset', () => {
      const manager = new A11yManager();
      expect(() => manager.setPreset('strict')).not.toThrow();
      expect(manager.getPreset()).toBe('strict');
    });

    it('does not throw on setControlSize', () => {
      const manager = new A11yManager();
      expect(() => manager.setControlSize('lg')).not.toThrow();
      expect(manager.getControlSize()).toBe('lg');
    });

    it('does not throw on setFocusMode', () => {
      const manager = new A11yManager();
      expect(() => manager.setFocusMode('always')).not.toThrow();
      expect(manager.getFocusMode()).toBe('always');
    });

    it('does not throw on setHighContrastMode', () => {
      const manager = new A11yManager();
      expect(() => manager.setHighContrastMode(true)).not.toThrow();
      expect(manager.isHighContrastMode()).toBe(true);
    });

    it('does not throw on destroy', () => {
      const manager = new A11yManager();
      expect(() => manager.destroy()).not.toThrow();
    });

    it('does not throw on reset', () => {
      const manager = new A11yManager({ preset: 'strict' });
      expect(() => manager.reset()).not.toThrow();
      expect(manager.getPreset()).toBe(DEFAULT_PRESET);
    });
  });

  describe('without window', () => {
    beforeEach(() => {
      // @ts-ignore - simulating SSR
      delete global.window;
    });

    afterEach(() => {
      global.window = originalWindow;
    });

    it('creates manager without media query listeners', () => {
      const manager = new A11yManager();
      expect(manager.getState()).toBeDefined();
      // reducedMotion should be false (not detected from OS)
      expect(manager.prefersReducedMotion()).toBe(false);
    });

    it('state reflects defaults without OS preferences', () => {
      const manager = new A11yManager();
      const state = manager.getState();
      expect(state.reducedMotion).toBe(false);
      expect(state.forcedColors).toBe(false);
      expect(state.increasedContrast).toBe(false);
    });
  });

  describe('with custom target in SSR-like environment', () => {
    it('accepts explicit null target', () => {
      // @ts-ignore - explicitly pass null like SSR hydration might
      const manager = new A11yManager({ target: null });
      expect(() => manager.setPreset('strict')).not.toThrow();
    });
  });

  describe('with window but without matchMedia (jsdom-like)', () => {
    const originalMatchMedia = window.matchMedia;

    beforeEach(() => {
      // @ts-ignore - simulating jsdom without matchMedia polyfill
      delete (window as any).matchMedia;
    });

    afterEach(() => {
      window.matchMedia = originalMatchMedia;
    });

    it('creates manager without throwing TypeError', () => {
      expect(() => new A11yManager()).not.toThrow();
    });

    it('initializes with default state', () => {
      const manager = new A11yManager();
      expect(manager.getPreset()).toBe(DEFAULT_PRESET);
      expect(manager.getControlSize()).toBe('md');
      expect(manager.getFocusMode()).toBe('auto');
    });

    it('OS preference states remain at defaults', () => {
      const manager = new A11yManager();
      const state = manager.getState();
      expect(state.reducedMotion).toBe(false);
      expect(state.forcedColors).toBe(false);
      expect(state.increasedContrast).toBe(false);
    });

    it('applies CSS variables normally', () => {
      const manager = new A11yManager();
      const root = document.documentElement;
      expect(root.style.getPropertyValue(A11Y_CSS_VARS.controlMinWidth)).toBe(
        CONTROL_TOKENS['min-width']
      );
      manager.destroy();
    });

    it('destroy does not throw', () => {
      const manager = new A11yManager();
      expect(() => manager.destroy()).not.toThrow();
    });
  });
});
