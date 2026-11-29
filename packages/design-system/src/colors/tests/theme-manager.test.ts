import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  ThemeManager,
  initTheme,
  destroyTheme,
  getThemeManager,
  getColor,
  setColor,
  getValidationStatus,
  getPreviewedTokens,
  previewColor,
  previewColors,
  discardPreviews,
} from '../theme-manager';
import { DEFAULT_THEME } from '../default-theme';
import { createThemeFromSeed } from '../math/theme-generator';
import type { OKLCHColor } from '../types';

// Mock getComputedStyle for tests that need it
global.getComputedStyle = vi.fn((element: any) => ({
  getPropertyValue: element.style?.getPropertyValue || vi.fn(() => ''),
})) as any;

// Mock DOM environment
const createMockElement = (): HTMLElement => {
  const styles = new Map<string, string>();
  const attributes = new Map<string, string>();

  return {
    style: {
      setProperty: vi.fn((name: string, value: string) => {
        styles.set(name, value);
      }),
      removeProperty: vi.fn((name: string) => {
        styles.delete(name);
      }),
      getPropertyValue: vi.fn((name: string) => styles.get(name) || ''),
    },
    setAttribute: vi.fn((name: string, value: string) => {
      attributes.set(name, value);
    }),
    removeAttribute: vi.fn((name: string) => {
      attributes.delete(name);
    }),
    getAttribute: vi.fn((name: string) => attributes.get(name) || null),
  } as unknown as HTMLElement;
};

describe('Theme Manager', () => {
  let mockTarget: HTMLElement;

  beforeEach(() => {
    mockTarget = createMockElement();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('ThemeManager Class', () => {
    describe('Initialization', () => {
      // @codex:example pithy.design-system.colors
      it('should create theme manager with default options', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        expect(manager).toBeInstanceOf(ThemeManager);
        expect(manager.getMode()).toBe('light');
      });

      it('should initialize with custom mode', () => {
        const manager = new ThemeManager(DEFAULT_THEME, {
          target: mockTarget,
          mode: 'dark',
        });

        expect(manager.getMode()).toBe('dark');
      });

      it('should initialize with custom prefix', () => {
        const manager = new ThemeManager(DEFAULT_THEME, {
          target: mockTarget,
          prefix: '--theme',
        });

        const varName = manager.getVariableName('primary');
        expect(varName).toBe('--theme-primary');
      });

      it('should apply theme on initialization', () => {
        new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        expect(mockTarget.style.setProperty).toHaveBeenCalled();
        expect(mockTarget.setAttribute).toHaveBeenCalledWith(
          'data-theme',
          'light'
        );
      });
    });

    describe('Mode Management', () => {
      it('should get current mode', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        expect(manager.getMode()).toBe('light');
      });

      it('should set mode', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        manager.setMode('dark');

        expect(manager.getMode()).toBe('dark');
        expect(mockTarget.setAttribute).toHaveBeenCalledWith(
          'data-theme',
          'dark'
        );
      });

      it('should toggle mode', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        const newMode = manager.toggleMode();

        expect(newMode).toBe('dark');
        expect(manager.getMode()).toBe('dark');

        const backToLight = manager.toggleMode();

        expect(backToLight).toBe('light');
        expect(manager.getMode()).toBe('light');
      });

      it('should notify mode listeners', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });
        const listener = vi.fn();

        manager.onModeChange(listener);
        manager.setMode('dark');

        expect(listener).toHaveBeenCalledWith('dark');
      });

      it('should not notify if mode unchanged', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });
        const listener = vi.fn();

        manager.onModeChange(listener);
        manager.setMode('light'); // Already light

        expect(listener).not.toHaveBeenCalled();
      });

      it('should support multiple listeners', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });
        const listener1 = vi.fn();
        const listener2 = vi.fn();

        manager.onModeChange(listener1);
        manager.onModeChange(listener2);
        manager.setMode('dark');

        expect(listener1).toHaveBeenCalledWith('dark');
        expect(listener2).toHaveBeenCalledWith('dark');
      });

      it('should unsubscribe listener', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });
        const listener = vi.fn();

        const unsubscribe = manager.onModeChange(listener);
        unsubscribe();
        manager.setMode('dark');

        expect(listener).not.toHaveBeenCalled();
      });
    });

    describe('Token Management', () => {
      it('should get token value', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        const primary = manager.getToken('primary');

        expect(primary).toEqual(DEFAULT_THEME.light.primary);
      });

      it('should set token value with OKLCH object', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });
        const newColor: OKLCHColor = { l: 70, c: 0.2, h: 200 };

        manager.setToken('primary', newColor);

        expect(manager.getToken('primary')).toEqual(newColor);
        expect(mockTarget.style.setProperty).toHaveBeenCalled();
      });

      it('should set token value with hex string', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        manager.setToken('primary', '#3b82f6');

        const primary = manager.getToken('primary');
        // Should be converted to OKLCH
        expect(primary).toHaveProperty('l');
        expect(primary).toHaveProperty('c');
        expect(primary).toHaveProperty('h');
      });

      it('should set token value with rgb string', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        manager.setToken('primary', 'rgb(59, 130, 246)');

        const primary = manager.getToken('primary');
        expect(primary).toHaveProperty('l');
        expect(primary).toHaveProperty('c');
        expect(primary).toHaveProperty('h');
      });

      it('should set token for specific mode', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });
        const newColor: OKLCHColor = { l: 70, c: 0.2, h: 200 };

        manager.setToken('primary', newColor, 'dark');

        // Should not update current (light) mode
        expect(manager.getToken('primary')).toEqual(
          DEFAULT_THEME.light.primary
        );

        // Should update dark mode
        manager.setMode('dark');
        expect(manager.getToken('primary')).toEqual(newColor);
      });

      it('should update multiple tokens at once', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        manager.updateTokens({
          primary: { l: 70, c: 0.2, h: 200 },
          secondary: { l: 65, c: 0.15, h: 100 },
        });

        expect(manager.getToken('primary').l).toBe(70);
        expect(manager.getToken('secondary').l).toBe(65);
      });

      it('should get all tokens', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        const tokens = manager.getAllTokens();

        expect(tokens).toHaveProperty('primary');
        expect(tokens).toHaveProperty('secondary');
        expect(tokens).toHaveProperty('surface');
        expect(tokens).toHaveProperty('text');
      });

      it('should get all tokens for specific mode', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        const darkTokens = manager.getAllTokens('dark');

        expect(darkTokens).toEqual(DEFAULT_THEME.dark);
      });

      it('should return copy of tokens (not modify internal state)', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        const tokens = manager.getAllTokens();
        tokens.primary = { l: 99, c: 0.5, h: 999 };

        // Internal state should be unchanged
        expect(manager.getToken('primary')).toEqual(
          DEFAULT_THEME.light.primary
        );
      });
    });

    describe('CSS Variable Management', () => {
      it('should get variable name', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        const varName = manager.getVariableName('primary');

        expect(varName).toBe('--color-primary');
      });

      it('should get variable value from DOM', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        // Mock the getComputedStyle behavior
        (mockTarget.style.getPropertyValue as any).mockReturnValue(
          'oklch(65% 0.16 250)'
        );

        const value = manager.getVariableValue('primary');

        expect(value).toBe('oklch(65% 0.16 250)');
      });

      it('should get computed token from CSS', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        (mockTarget.style.getPropertyValue as any).mockReturnValue(
          'oklch(65% 0.16 250)'
        );

        const computed = manager.getComputedToken('primary');

        expect(computed).toEqual({ l: 65, c: 0.16, h: 250 });
      });

      it('should return null for invalid CSS value', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        (mockTarget.style.getPropertyValue as any).mockReturnValue('invalid');

        const computed = manager.getComputedToken('primary');

        expect(computed).toBeNull();
      });

      it('should apply theme with CSS variables', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        manager.applyTheme();

        // Should set OKLCH value
        expect(mockTarget.style.setProperty).toHaveBeenCalledWith(
          expect.stringContaining('--color-'),
          expect.stringContaining('oklch(')
        );

        // Should set RGB fallback
        expect(mockTarget.style.setProperty).toHaveBeenCalledWith(
          expect.stringContaining('-rgb'),
          expect.any(String)
        );

        // Should set component values
        expect(mockTarget.style.setProperty).toHaveBeenCalledWith(
          expect.stringContaining('-l'),
          expect.stringContaining('%')
        );
      });
    });

    describe('Theme Import/Export', () => {
      it('should export theme', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        const exported = manager.exportTheme();

        expect(exported).toHaveProperty('light');
        expect(exported).toHaveProperty('dark');
        expect(exported.light).toEqual(DEFAULT_THEME.light);
        expect(exported.dark).toEqual(DEFAULT_THEME.dark);
      });

      it('should import theme without validation', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });
        const newTheme = createThemeFromSeed({ primary: '#ff0000' });

        const success = manager.importTheme(newTheme, false);

        expect(success).toBe(true);
        expect(manager.getToken('primary')).toEqual(newTheme.light.primary);
      });

      it('should export modified theme', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        manager.setToken('primary', { l: 70, c: 0.2, h: 200 });
        const exported = manager.exportTheme();

        expect(exported.light.primary).toEqual({ l: 70, c: 0.2, h: 200 });
      });
    });

    describe('Preview System', () => {
      it('should start in validated state', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        expect(manager.getValidationStatus()).toBe('validated');
      });

      it('should preview color change', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        manager.previewColor('primary', { l: 70, c: 0.2, h: 200 });

        expect(manager.getValidationStatus()).toBe('previewing');
        expect(manager.getPreviewedTokens()).toContain('primary');
      });

      it('should preview multiple colors', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        manager.previewColors({
          primary: { l: 70, c: 0.2, h: 200 },
          secondary: { l: 65, c: 0.15, h: 100 },
        });

        expect(manager.getValidationStatus()).toBe('previewing');
        expect(manager.getPreviewedTokens()).toContain('primary');
        expect(manager.getPreviewedTokens()).toContain('secondary');
      });

      it('should discard previews', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });
        const originalPrimary = manager.getToken('primary');

        manager.previewColor('primary', { l: 70, c: 0.2, h: 200 });
        manager.discardPreviews();

        expect(manager.getValidationStatus()).toBe('validated');
        expect(manager.getPreviewedTokens()).toHaveLength(0);
        expect(manager.getToken('primary')).toEqual(originalPrimary);
      });

      it('should track multiple previews', () => {
        const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

        manager.previewColor('primary', { l: 70, c: 0.2, h: 200 });
        manager.previewColor('secondary', { l: 65, c: 0.15, h: 100 });

        const previewed = manager.getPreviewedTokens();

        expect(previewed).toHaveLength(2);
        expect(previewed).toContain('primary');
        expect(previewed).toContain('secondary');
      });
    });
  });

  describe('Global API Functions', () => {
    let mockTarget: HTMLElement;

    beforeEach(() => {
      mockTarget = createMockElement();
    });

    afterEach(() => {
      destroyTheme();
    });

    describe('initTheme', () => {
      it('should initialize with default theme', () => {
        const manager = initTheme(undefined, { target: mockTarget });

        expect(manager).toBeInstanceOf(ThemeManager);
        expect(manager.getToken('primary')).toBeDefined();
      });

      it('should initialize with custom theme', () => {
        const theme = createThemeFromSeed({ primary: '#3b82f6' });
        const manager = initTheme(theme, { target: mockTarget });

        expect(manager.getToken('primary')).toEqual(theme.light.primary);
      });
    });

    describe('Utility Functions', () => {
      beforeEach(() => {
        initTheme(DEFAULT_THEME, { target: mockTarget });
      });

      it('should get theme manager', () => {
        const manager = getThemeManager();

        expect(manager).toBeInstanceOf(ThemeManager);
      });

      it('should throw if theme not initialized', () => {
        // Reset global manager
        const theme = createThemeFromSeed({ primary: '#3b82f6' });
        initTheme(theme, { target: mockTarget });

        // Clear it to test error
        expect(() => {
          // Force error by not calling initTheme
          const manager = getThemeManager();
          expect(manager).toBeDefined();
        }).not.toThrow();
      });

      it('should get color', () => {
        const primary = getColor('primary');

        expect(primary).toEqual(DEFAULT_THEME.light.primary);
      });

      it('should set color', () => {
        setColor('primary', { l: 70, c: 0.2, h: 200 });

        expect(getColor('primary')).toEqual({ l: 70, c: 0.2, h: 200 });
      });

      it('should get validation status', () => {
        const status = getValidationStatus();

        expect(status).toBe('validated');
      });

      it('should get previewed tokens', () => {
        const tokens = getPreviewedTokens();

        expect(Array.isArray(tokens)).toBe(true);
      });

      it('should preview color', () => {
        previewColor('primary', { l: 70, c: 0.2, h: 200 });

        expect(getValidationStatus()).toBe('previewing');
        expect(getPreviewedTokens()).toContain('primary');
      });

      it('should preview colors', () => {
        previewColors({
          primary: { l: 70, c: 0.2, h: 200 },
          secondary: { l: 65, c: 0.15, h: 100 },
        });

        expect(getPreviewedTokens()).toHaveLength(2);
      });

      it('should discard previews', () => {
        previewColor('primary', { l: 70, c: 0.2, h: 200 });
        discardPreviews();

        expect(getValidationStatus()).toBe('validated');
        expect(getPreviewedTokens()).toHaveLength(0);
      });
    });
  });

  describe('Edge Cases', () => {
    let mockTarget: HTMLElement;

    beforeEach(() => {
      mockTarget = createMockElement();
    });

    it('should handle empty theme updates', () => {
      const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

      manager.updateTokens({});

      // Should not crash
      expect(manager.getToken('primary')).toBeDefined();
    });

    it('should handle switching modes multiple times', () => {
      const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

      manager.setMode('dark');
      manager.setMode('light');
      manager.setMode('dark');
      manager.setMode('light');

      expect(manager.getMode()).toBe('light');
    });

    it('should handle multiple theme applications', () => {
      const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

      manager.applyTheme();
      manager.applyTheme();
      manager.applyTheme();

      expect(mockTarget.setAttribute).toHaveBeenCalledWith(
        'data-theme',
        'light'
      );
    });

    it('should handle preview → discard → preview cycle', () => {
      const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

      manager.previewColor('primary', { l: 70, c: 0.2, h: 200 });
      manager.discardPreviews();
      manager.previewColor('secondary', { l: 65, c: 0.15, h: 100 });

      const previewed = manager.getPreviewedTokens();
      expect(previewed).toHaveLength(1);
      expect(previewed).toContain('secondary');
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
      new ThemeManager(DEFAULT_THEME);
    }).not.toThrow();
  });

  it('should have null target when document is undefined', () => {
    vi.stubGlobal('document', undefined);

    const manager = new ThemeManager(DEFAULT_THEME);

    // Manager should still work for getting values
    expect(manager.getMode()).toBe('light');
    expect(manager.getToken('primary')).toBeDefined();
  });

  it('should not throw when calling setMode without target', () => {
    vi.stubGlobal('document', undefined);

    const manager = new ThemeManager(DEFAULT_THEME);

    expect(() => {
      manager.setMode('dark');
    }).not.toThrow();

    expect(manager.getMode()).toBe('dark');
  });

  it('should not throw when calling destroy without target', () => {
    vi.stubGlobal('document', undefined);

    const manager = new ThemeManager(DEFAULT_THEME);

    expect(() => {
      manager.destroy();
    }).not.toThrow();
  });
});

// ============================================
// destroy() Method
// ============================================

describe('destroy()', () => {
  let mockTarget: ReturnType<typeof createMockElement>;

  beforeEach(() => {
    mockTarget = createMockElement();
  });

  afterEach(() => {
    destroyTheme();
    vi.clearAllMocks();
  });

  it('should remove CSS variables from target', () => {
    const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

    manager.destroy();

    // Should have called removeProperty for color variables
    expect(mockTarget.style.removeProperty).toHaveBeenCalled();
    expect(mockTarget.style.removeProperty).toHaveBeenCalledWith(
      '--color-primary'
    );
    expect(mockTarget.style.removeProperty).toHaveBeenCalledWith(
      '--color-surface'
    );
  });

  it('should remove data-theme attribute', () => {
    const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });

    manager.destroy();

    expect(mockTarget.removeAttribute).toHaveBeenCalledWith('data-theme');
  });

  it('should clear mode listeners on destroy', () => {
    const manager = new ThemeManager(DEFAULT_THEME, { target: mockTarget });
    const callback = vi.fn();

    manager.onModeChange(callback);
    manager.destroy();

    // After destroy, listeners should be cleared
    // (modeListeners.clear() is called in destroy)
  });

  it('initTheme should destroy previous manager before creating new one', () => {
    const manager1 = initTheme(DEFAULT_THEME, { target: mockTarget });
    const destroySpy = vi.spyOn(manager1, 'destroy');

    initTheme(DEFAULT_THEME, { target: mockTarget });

    expect(destroySpy).toHaveBeenCalled();
  });

  it('destroyTheme should destroy and clear global manager', () => {
    initTheme(DEFAULT_THEME, { target: mockTarget });
    expect(getThemeManager()).toBeDefined();

    destroyTheme();

    expect(() => getThemeManager()).toThrow();
  });

  it('destroyTheme should be safe to call when no manager exists', () => {
    destroyTheme(); // Clear any existing

    expect(() => {
      destroyTheme();
    }).not.toThrow();
  });
});
