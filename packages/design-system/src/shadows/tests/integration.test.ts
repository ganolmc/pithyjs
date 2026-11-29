import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initShadowsWithSync, type ThemeManagerLike } from '../integration';
import { ShadowManager } from '../shadow-manager';
import type { ThemeMode } from '../types';

// Mock element for DOM tests
const mockElement = {
  style: {
    setProperty: vi.fn(),
    removeProperty: vi.fn(),
  },
  getAttribute: vi.fn(() => null),
};

// Mock ThemeManager
function createMockThemeManager(
  initialMode: ThemeMode = 'light'
): ThemeManagerLike & {
  _listeners: Set<(mode: string) => void>;
  _mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
} {
  const listeners = new Set<(mode: string) => void>();
  let mode: ThemeMode = initialMode;

  return {
    _listeners: listeners,
    _mode: mode,
    getMode: () => mode,
    onModeChange: (callback: (mode: string) => void) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    setMode: (newMode: ThemeMode) => {
      mode = newMode;
      listeners.forEach(cb => cb(newMode));
    },
  };
}

describe('initShadowsWithSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('initializes shadow manager with theme mode', () => {
    const themeManager = createMockThemeManager('dark');

    const { shadowManager } = initShadowsWithSync(themeManager, {
      target: mockElement as any,
    });

    expect(shadowManager).toBeInstanceOf(ShadowManager);
    expect(shadowManager.getMode()).toBe('dark');
  });

  it('initializes shadow manager with light mode by default', () => {
    const themeManager = createMockThemeManager('light');

    const { shadowManager } = initShadowsWithSync(themeManager, {
      target: mockElement as any,
    });

    expect(shadowManager.getMode()).toBe('light');
  });

  it('applies shadow options', () => {
    const themeManager = createMockThemeManager();

    const { shadowManager } = initShadowsWithSync(themeManager, {
      target: mockElement as any,
      preset: 'dramatic',
    });

    expect(shadowManager.getPreset()).toBe('dramatic');
  });

  // @codex:example pithy.design-system.shadows
  it('syncs mode changes from theme manager to shadow manager', () => {
    const themeManager = createMockThemeManager('light');

    const { shadowManager } = initShadowsWithSync(themeManager, {
      target: mockElement as any,
    });

    expect(shadowManager.getMode()).toBe('light');

    // Simulate theme mode change
    themeManager.setMode('dark');

    expect(shadowManager.getMode()).toBe('dark');
  });

  it('returns unsubscribe function that stops sync', () => {
    const themeManager = createMockThemeManager('light');

    const { shadowManager, unsubscribe } = initShadowsWithSync(themeManager, {
      target: mockElement as any,
    });

    // Unsubscribe
    unsubscribe();

    // Mode change should not affect shadow manager
    themeManager.setMode('dark');

    expect(shadowManager.getMode()).toBe('light');
  });

  it('handles multiple mode changes', () => {
    const themeManager = createMockThemeManager('light');

    const { shadowManager } = initShadowsWithSync(themeManager, {
      target: mockElement as any,
    });

    themeManager.setMode('dark');
    expect(shadowManager.getMode()).toBe('dark');

    themeManager.setMode('light');
    expect(shadowManager.getMode()).toBe('light');

    themeManager.setMode('dark');
    expect(shadowManager.getMode()).toBe('dark');
  });

  it('updates shadow values when mode changes', () => {
    const themeManager = createMockThemeManager('light');

    const { shadowManager } = initShadowsWithSync(themeManager, {
      target: mockElement as any,
    });

    const lightShadow = shadowManager.getShadow('md');
    expect(lightShadow).toContain('rgba(0, 0, 0'); // Black shadow in light mode

    themeManager.setMode('dark');

    const darkShadow = shadowManager.getShadow('md');
    expect(darkShadow).toContain('rgba(255, 255, 255'); // White glow in dark mode
  });
});

describe('ThemeManagerLike interface', () => {
  it('works with minimal implementation', () => {
    // Test that any object matching the interface works
    const minimalManager: ThemeManagerLike = {
      getMode: () => 'light',
      onModeChange: () => () => {},
    };

    const { shadowManager } = initShadowsWithSync(minimalManager, {
      target: mockElement as any,
    });

    expect(shadowManager).toBeInstanceOf(ShadowManager);
  });
});
