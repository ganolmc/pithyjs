import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initDesignSystem } from '../init';

// Create mock element factory for DOM tests
function createMockElement() {
  return {
    style: {
      setProperty: vi.fn(),
      removeProperty: vi.fn(),
    },
    getAttribute: vi.fn(() => null),
    setAttribute: vi.fn(),
    removeAttribute: vi.fn(),
    classList: {
      add: vi.fn(),
      remove: vi.fn(),
      toggle: vi.fn(),
      contains: vi.fn(() => false),
    },
  };
}

// Mock head element for style injection
function createMockHead() {
  const styles: HTMLElement[] = [];
  return {
    appendChild: vi.fn((el: HTMLElement) => styles.push(el)),
    removeChild: vi.fn((el: HTMLElement) => {
      const index = styles.indexOf(el);
      if (index > -1) styles.splice(index, 1);
    }),
    querySelector: vi.fn(() => null),
  };
}

describe('initDesignSystem', () => {
  let mockDocumentElement: ReturnType<typeof createMockElement>;
  let mockHead: ReturnType<typeof createMockHead>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDocumentElement = createMockElement();
    mockHead = createMockHead();

    // Stub document for all tests
    vi.stubGlobal('document', {
      documentElement: mockDocumentElement,
      head: mockHead,
      body: createMockElement(),
      getElementById: vi.fn(() => null),
      createElement: vi.fn((tag: string) => {
        const el = createMockElement();
        return {
          ...el,
          tagName: tag.toUpperCase(),
          textContent: '',
          id: '',
          parentNode: null,
        };
      }),
      querySelector: vi.fn(() => null),
    });

    // Stub getComputedStyle for color resolution
    vi.stubGlobal(
      'getComputedStyle',
      vi.fn(() => ({
        getPropertyValue: () => '',
      }))
    );

    // Stub window for matchMedia
    vi.stubGlobal('window', {
      matchMedia: vi.fn(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('default initialization', () => {
    // @codex:example pithy.design-system.init
    it('initializes all modules by default', () => {
      const ds = initDesignSystem();

      expect(ds.modules.colors).toBe(true);
      expect(ds.modules.typography).toBe(true);
      expect(ds.modules.shadows).toBe(true);
      expect(ds.modules.radius).toBe(true);
      expect(ds.modules.borders).toBe(true);
      expect(ds.modules.spacing).toBe(true);
      expect(ds.modules.motion).toBe(true);
      expect(ds.modules.a11y).toBe(true);

      ds.destroy();
    });

    it('returns all managers when all modules enabled', () => {
      const ds = initDesignSystem();

      expect(ds.theme).not.toBeNull();
      expect(ds.typography).not.toBeNull();
      expect(ds.shadows).not.toBeNull();
      expect(ds.radius).not.toBeNull();
      expect(ds.borders).not.toBeNull();
      expect(ds.spacing).not.toBeNull();
      expect(ds.motion).not.toBeNull();
      expect(ds.a11y).not.toBeNull();

      ds.destroy();
    });

    it('returns destroy function', () => {
      const ds = initDesignSystem();

      expect(typeof ds.destroy).toBe('function');

      ds.destroy();
    });
  });

  describe('selective initialization', () => {
    // @codex:example pithy.design-system.init
    it('skips modules when set to false', () => {
      const ds = initDesignSystem({
        colors: true,
        typography: false,
        shadows: false,
        radius: false,
        borders: false,
        spacing: false,
        motion: false,
        a11y: false,
      });

      expect(ds.modules.colors).toBe(true);
      expect(ds.modules.typography).toBe(false);
      expect(ds.modules.shadows).toBe(false);
      expect(ds.modules.radius).toBe(false);
      expect(ds.modules.borders).toBe(false);
      expect(ds.modules.spacing).toBe(false);
      expect(ds.modules.motion).toBe(false);
      expect(ds.modules.a11y).toBe(false);

      expect(ds.theme).not.toBeNull();
      expect(ds.typography).toBeNull();
      expect(ds.shadows).toBeNull();
      expect(ds.radius).toBeNull();
      expect(ds.borders).toBeNull();
      expect(ds.spacing).toBeNull();
      expect(ds.motion).toBeNull();
      expect(ds.a11y).toBeNull();

      ds.destroy();
    });

    it('initializes only colors and typography', () => {
      const ds = initDesignSystem({
        colors: true,
        typography: true,
        shadows: false,
        radius: false,
        borders: false,
        spacing: false,
        motion: false,
        a11y: false,
      });

      expect(ds.modules.colors).toBe(true);
      expect(ds.modules.typography).toBe(true);
      expect(ds.modules.shadows).toBe(false);

      expect(ds.theme).not.toBeNull();
      expect(ds.typography).not.toBeNull();
      expect(ds.shadows).toBeNull();

      ds.destroy();
    });

    it('initializes shadows without colors (no theme sync)', () => {
      const ds = initDesignSystem({
        colors: false,
        typography: false,
        shadows: true,
        radius: false,
        borders: false,
        spacing: false,
        motion: false,
        a11y: false,
      });

      expect(ds.modules.colors).toBe(false);
      expect(ds.modules.shadows).toBe(true);

      expect(ds.theme).toBeNull();
      expect(ds.shadows).not.toBeNull();

      ds.destroy();
    });
  });

  describe('custom configuration', () => {
    it('accepts colors config with mode', () => {
      const ds = initDesignSystem({
        colors: { mode: 'dark' },
        typography: false,
        shadows: false,
        radius: false,
        borders: false,
        spacing: false,
        motion: false,
        a11y: false,
      });

      expect(ds.theme).not.toBeNull();
      expect(ds.theme?.getMode()).toBe('dark');

      ds.destroy();
    });

    it('accepts shadows config with preset', () => {
      const ds = initDesignSystem({
        colors: false,
        typography: false,
        shadows: { preset: 'soft' },
        radius: false,
        borders: false,
        spacing: false,
        motion: false,
        a11y: false,
      });

      expect(ds.shadows).not.toBeNull();
      expect(ds.shadows?.getPreset()).toBe('soft');

      ds.destroy();
    });

    it('accepts radius config with preset', () => {
      const ds = initDesignSystem({
        colors: false,
        typography: false,
        shadows: false,
        radius: { preset: 'sharp' },
        borders: false,
        spacing: false,
        motion: false,
        a11y: false,
      });

      expect(ds.radius).not.toBeNull();
      expect(ds.radius?.getPreset()).toBe('sharp');

      ds.destroy();
    });

    it('accepts borders config with preset', () => {
      const ds = initDesignSystem({
        colors: false,
        typography: false,
        shadows: false,
        radius: false,
        borders: { preset: 'subtle' },
        spacing: false,
        motion: false,
        a11y: false,
      });

      expect(ds.borders).not.toBeNull();
      expect(ds.borders?.getPreset()).toBe('subtle');

      ds.destroy();
    });

    it('accepts spacing config with density', () => {
      const ds = initDesignSystem({
        colors: false,
        typography: false,
        shadows: false,
        radius: false,
        borders: false,
        spacing: { density: 'compact' },
        motion: false,
        a11y: false,
      });

      expect(ds.spacing).not.toBeNull();
      expect(ds.spacing?.getDensity()).toBe('compact');

      ds.destroy();
    });

    it('accepts motion config with preset', () => {
      const ds = initDesignSystem({
        colors: false,
        typography: false,
        shadows: false,
        radius: false,
        borders: false,
        spacing: false,
        motion: { preset: 'calm' },
        a11y: false,
      });

      expect(ds.motion).not.toBeNull();
      expect(ds.motion?.getPreset()).toBe('calm');

      ds.destroy();
    });

    it('accepts a11y config with preset and options', () => {
      const ds = initDesignSystem({
        colors: false,
        typography: false,
        shadows: false,
        radius: false,
        borders: false,
        spacing: false,
        motion: false,
        a11y: { preset: 'strict', controlSize: 'lg', focusMode: 'always' },
      });

      expect(ds.a11y).not.toBeNull();
      expect(ds.a11y?.getPreset()).toBe('strict');
      expect(ds.a11y?.getControlSize()).toBe('lg');
      expect(ds.a11y?.getFocusMode()).toBe('always');

      ds.destroy();
    });

    it('uses global target for all modules', () => {
      const customTarget = createMockElement() as unknown as HTMLElement;

      const ds = initDesignSystem({
        target: customTarget,
        colors: false,
        typography: false,
        shadows: true,
        radius: false,
        borders: false,
        spacing: false,
        motion: false,
        a11y: false,
      });

      // Verify CSS variables were set on the custom target
      expect(customTarget.style.setProperty).toHaveBeenCalled();

      ds.destroy();
    });
  });

  describe('destroy()', () => {
    it('cleans up all managers', () => {
      const ds = initDesignSystem();

      // Spy on destroy methods
      const themeDestroy = vi.spyOn(ds.theme!, 'destroy');
      const typographyDestroy = vi.spyOn(ds.typography!, 'destroy');
      const shadowsDestroy = vi.spyOn(ds.shadows!, 'destroy');
      const radiusDestroy = vi.spyOn(ds.radius!, 'destroy');
      const bordersDestroy = vi.spyOn(ds.borders!, 'destroy');
      const motionDestroy = vi.spyOn(ds.motion!, 'destroy');
      const a11yDestroy = vi.spyOn(ds.a11y!, 'destroy');

      ds.destroy();

      expect(themeDestroy).toHaveBeenCalled();
      expect(typographyDestroy).toHaveBeenCalled();
      expect(shadowsDestroy).toHaveBeenCalled();
      expect(radiusDestroy).toHaveBeenCalled();
      expect(bordersDestroy).toHaveBeenCalled();
      expect(motionDestroy).toHaveBeenCalled();
      expect(a11yDestroy).toHaveBeenCalled();
    });

    it('can be called multiple times safely', () => {
      const ds = initDesignSystem();

      expect(() => {
        ds.destroy();
        ds.destroy();
        ds.destroy();
      }).not.toThrow();
    });

    it('cleans up only initialized managers', () => {
      const ds = initDesignSystem({
        colors: true,
        typography: false,
        shadows: false,
        radius: false,
        borders: false,
        spacing: false,
        motion: false,
        a11y: false,
      });

      const themeDestroy = vi.spyOn(ds.theme!, 'destroy');

      ds.destroy();

      expect(themeDestroy).toHaveBeenCalled();
      // Typography was not initialized, so no destroy spy needed
      expect(ds.typography).toBeNull();
    });
  });

  describe('shadows with theme sync', () => {
    it('syncs shadows with theme mode changes', () => {
      const ds = initDesignSystem({
        colors: { mode: 'light' },
        typography: false,
        shadows: true,
        radius: false,
        borders: false,
        spacing: false,
        motion: false,
        a11y: false,
      });

      expect(ds.shadows?.getMode()).toBe('light');

      // Change theme mode
      ds.theme?.setMode('dark');

      // Shadows should sync
      expect(ds.shadows?.getMode()).toBe('dark');

      ds.destroy();
    });
  });

  describe('manager access', () => {
    it('allows using managers after initialization', () => {
      const ds = initDesignSystem({
        colors: true,
        typography: false,
        shadows: { preset: 'elevated' },
        radius: { preset: 'rounded' },
        borders: { preset: 'standard' },
        spacing: { density: 'comfortable' },
        motion: { preset: 'snappy' },
        a11y: { preset: 'default' },
      });

      // Theme manager
      ds.theme?.setMode('dark');
      expect(ds.theme?.getMode()).toBe('dark');

      // Shadows manager
      ds.shadows?.setPreset('soft');
      expect(ds.shadows?.getPreset()).toBe('soft');

      // Radius manager
      ds.radius?.setPreset('sharp');
      expect(ds.radius?.getPreset()).toBe('sharp');

      // Borders manager
      ds.borders?.setPreset('subtle');
      expect(ds.borders?.getPreset()).toBe('subtle');

      // Spacing manager
      ds.spacing?.setDensity('compact');
      expect(ds.spacing?.getDensity()).toBe('compact');

      // Motion manager
      ds.motion?.setPreset('calm');
      expect(ds.motion?.getPreset()).toBe('calm');

      // A11y manager
      ds.a11y?.setPreset('strict');
      expect(ds.a11y?.getPreset()).toBe('strict');

      ds.destroy();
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
      const ds = initDesignSystem({
        colors: false,
        typography: false,
        shadows: true,
        radius: true,
        borders: true,
        spacing: true,
        motion: true,
        a11y: true,
      });
      ds.destroy();
    }).not.toThrow();
  });

  it('should create managers without DOM target in SSR', () => {
    vi.stubGlobal('document', undefined);

    const ds = initDesignSystem({
      colors: false,
      typography: false,
      shadows: true,
      radius: false,
      borders: false,
      spacing: false,
      motion: false,
      a11y: false,
    });

    // Manager should still be created and functional
    expect(ds.shadows).not.toBeNull();
    expect(ds.shadows?.getPreset()).toBe('elevated');
    expect(ds.shadows?.getShadow('md')).toBeDefined();

    ds.destroy();
  });
});
