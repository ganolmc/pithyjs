import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  BorderManager,
  initBorders,
  getBorderManager,
  destroyBorders,
} from '../border-manager';
import { BORDER_PRESETS, SEMANTIC_BORDERS } from '../types';

describe('BorderManager', () => {
  // Mock document.documentElement for tests
  let mockElement: HTMLElement;

  beforeEach(() => {
    mockElement = {
      style: {
        setProperty: vi.fn(),
        removeProperty: vi.fn(),
      },
    } as unknown as HTMLElement;

    // Mock document.documentElement
    vi.stubGlobal('document', {
      documentElement: mockElement,
    });
  });

  afterEach(() => {
    destroyBorders();
    vi.unstubAllGlobals();
  });

  // ============================================
  // Constructor
  // ============================================

  describe('constructor', () => {
    // @codex:example pithy.design-system.borders
    it('should initialize with default preset', () => {
      const manager = new BorderManager();

      expect(manager.getPreset()).toBe('standard');
    });

    it('should initialize with specified preset', () => {
      const manager = new BorderManager({ preset: 'strong' });

      expect(manager.getPreset()).toBe('strong');
    });

    it('should apply CSS variables on initialization', () => {
      new BorderManager({ target: mockElement });

      expect(mockElement.style.setProperty).toHaveBeenCalled();
    });

    it('should apply overrides and set preset to custom', () => {
      const manager = new BorderManager({
        preset: 'standard',
        overrides: {
          card: { width: 'thick', style: 'dashed', colorVar: 'var(--test)' },
        },
      });

      expect(manager.getPreset()).toBe('custom');
      expect(manager.getBorder('card')).toBe('4px dashed var(--test)');
    });
  });

  // ============================================
  // setPreset / getPreset
  // ============================================

  describe('setPreset / getPreset', () => {
    it.each(BORDER_PRESETS)("should set preset to '%s'", preset => {
      const manager = new BorderManager({ target: mockElement });

      manager.setPreset(preset);

      expect(manager.getPreset()).toBe(preset);
    });

    it('should apply CSS variables when preset changes', () => {
      const manager = new BorderManager({ target: mockElement });

      vi.clearAllMocks();
      manager.setPreset('strong');

      expect(mockElement.style.setProperty).toHaveBeenCalled();
    });
  });

  // ============================================
  // getBorder
  // ============================================

  describe('getBorder', () => {
    it.each(SEMANTIC_BORDERS)("should get border for '%s'", semantic => {
      const manager = new BorderManager();
      const border = manager.getBorder(semantic);

      expect(typeof border).toBe('string');
    });

    it('should return formatted border value', () => {
      const manager = new BorderManager({ preset: 'standard' });

      expect(manager.getBorder('card')).toBe('2px solid var(--color-border)');
    });
  });

  // ============================================
  // Preset-specific behavior
  // ============================================

  describe('preset-specific behavior', () => {
    it('minimal preset should have no visible card border', () => {
      const manager = new BorderManager({ preset: 'minimal' });

      expect(manager.getBorder('card')).toBe('none');
    });

    it('strong preset should have medium card border', () => {
      const manager = new BorderManager({ preset: 'strong' });

      expect(manager.getBorder('card')).toContain('3px');
    });

    it('all presets should have visible focus ring for accessibility', () => {
      for (const preset of BORDER_PRESETS) {
        const manager = new BorderManager({ preset });
        const focusRing = manager.getBorder('focus-ring');

        expect(focusRing).not.toBe('none');
      }
    });
  });
});

// ============================================
// Global Functions
// ============================================

describe('Global Functions', () => {
  let mockElement: HTMLElement;

  beforeEach(() => {
    mockElement = {
      style: {
        setProperty: vi.fn(),
        removeProperty: vi.fn(),
      },
    } as unknown as HTMLElement;

    vi.stubGlobal('document', {
      documentElement: mockElement,
    });
  });

  afterEach(() => {
    destroyBorders();
    vi.unstubAllGlobals();
  });

  describe('initBorders', () => {
    it('should create and return a BorderManager', () => {
      const manager = initBorders();

      expect(manager).toBeInstanceOf(BorderManager);
    });

    it('should set the global manager', () => {
      initBorders({ preset: 'strong' });

      const manager = getBorderManager();
      expect(manager).not.toBeNull();
      expect(manager?.getPreset()).toBe('strong');
    });
  });

  describe('getBorderManager', () => {
    it('should return the manager after initialization', () => {
      initBorders({ preset: 'minimal' });

      const manager = getBorderManager();
      expect(manager?.getPreset()).toBe('minimal');
    });
  });

  describe('destroyBorders', () => {
    it('should destroy the global manager', () => {
      initBorders({ preset: 'strong' });
      expect(getBorderManager()).not.toBeNull();

      destroyBorders();

      expect(getBorderManager()).toBeNull();
    });

    it('should be safe to call when no manager exists', () => {
      destroyBorders(); // Should not throw
      expect(getBorderManager()).toBeNull();
    });
  });
});

// ============================================
// SSR Support (document undefined)
// ============================================

describe('SSR Support', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should not throw when document is undefined', () => {
    vi.stubGlobal('document', undefined);

    expect(() => {
      new BorderManager();
    }).not.toThrow();
  });

  it('should have null target when document is undefined', () => {
    vi.stubGlobal('document', undefined);

    const manager = new BorderManager();

    // Manager should still work for getting values
    expect(manager.getPreset()).toBe('standard');
    expect(manager.getBorder('card')).toBeDefined();
  });

  it('should not throw when calling setPreset without target', () => {
    vi.stubGlobal('document', undefined);

    const manager = new BorderManager();

    expect(() => {
      manager.setPreset('strong');
    }).not.toThrow();
  });

  it('should not throw when calling destroy without target', () => {
    vi.stubGlobal('document', undefined);

    const manager = new BorderManager();

    expect(() => {
      manager.destroy();
    }).not.toThrow();
  });
});

// ============================================
// destroy() Method
// ============================================

describe('destroy()', () => {
  let mockElement: HTMLElement;
  let removePropertyMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    removePropertyMock = vi.fn();
    mockElement = {
      style: {
        setProperty: vi.fn(),
        removeProperty: removePropertyMock,
      },
    } as unknown as HTMLElement;

    vi.stubGlobal('document', {
      documentElement: mockElement,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should remove CSS variables from target', () => {
    const manager = new BorderManager({ target: mockElement });

    manager.destroy();

    // Should have called removeProperty for border variables
    expect(removePropertyMock).toHaveBeenCalled();
    expect(removePropertyMock).toHaveBeenCalledWith('--border-card');
    expect(removePropertyMock).toHaveBeenCalledWith('--border-divider');
    expect(removePropertyMock).toHaveBeenCalledWith('--ring-color');
  });

  it('should clear target reference after destroy', () => {
    const manager = new BorderManager({ target: mockElement });

    manager.destroy();

    // Calling setPreset after destroy should not throw
    // but also should not call setProperty again
    vi.clearAllMocks();
    manager.setPreset('strong');
    expect(mockElement.style.setProperty).not.toHaveBeenCalled();
  });

  it('initBorders should destroy previous manager before creating new one', () => {
    const manager1 = initBorders({ preset: 'standard' });
    const destroySpy = vi.spyOn(manager1, 'destroy');

    initBorders({ preset: 'strong' });

    expect(destroySpy).toHaveBeenCalled();
  });

  // ============================================
  // Primitive width scaling per preset
  // ============================================

  describe('primitive --border-width-* scaling', () => {
    const widthFor = (preset: 'minimal' | 'subtle' | 'standard' | 'strong') => {
      const manager = new BorderManager({ preset });
      const calls = (mockElement.style.setProperty as ReturnType<typeof vi.fn>)
        .mock.calls as [string, string][];
      const pick = (name: string) =>
        [...calls].reverse().find(([n]) => n === name)?.[1];
      return {
        hairline: pick('--border-width-hairline'),
        thin: pick('--border-width-thin'),
        thick: pick('--border-width-thick'),
      };
    };

    it('keeps the standard preset at the default widths (no regression)', () => {
      expect(widthFor('standard')).toEqual({
        hairline: '1px',
        thin: '2px',
        thick: '4px',
      });
    });

    it('thickens widths for the strong preset', () => {
      const w = widthFor('strong');
      expect(w.hairline).toBe('2px');
      expect(w.thin).toBe('3px');
    });

    it('drops the hairline to 0 for the minimal preset', () => {
      expect(widthFor('minimal').hairline).toBe('0px');
    });
  });
});
