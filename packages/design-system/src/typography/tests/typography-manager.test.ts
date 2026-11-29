import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  TypographyManager,
  initTypography,
  getTypographyManager,
  destroyTypography,
} from '../core/typography-manager';

describe('TypographyManager', () => {
  let manager: TypographyManager;
  let testElement: HTMLElement;

  beforeEach(() => {
    testElement = document.createElement('div');
    document.body.appendChild(testElement);
  });

  afterEach(() => {
    if (manager) {
      manager.destroy();
    }
    document.body.removeChild(testElement);
  });

  // @codex:example pithy.design-system.typography
  it('creates a typography manager with default config', () => {
    manager = new TypographyManager({}, { target: testElement });
    expect(manager).toBeDefined();

    const config = manager.getConfig();
    expect(config.baseSize).toBe(16);
    expect(config.lineHeight).toBe(1.5);
    expect(config.scale).toBe('minor-third');
  });

  it('applies typography styles to target element', () => {
    manager = new TypographyManager(
      {},
      { target: testElement, immediate: true }
    );

    const style = getComputedStyle(testElement);
    expect(style.getPropertyValue('--base-font-size')).toBe('16px');
    expect(style.getPropertyValue('--base-line-height')).toBe('1.5');
  });

  it('computes font sizes from modular scale', () => {
    manager = new TypographyManager(
      {
        baseSize: 16,
        scale: 'major-third', // 1.25
      },
      { target: testElement, immediate: true }
    );

    const computed = manager.getComputed();
    expect(computed).toBeDefined();
    expect(computed?.fontSizes.body).toBe('1.0000rem');
    expect(computed?.fontSizes.h1).toBeDefined();
  });

  it('updates configuration and re-applies styles', () => {
    manager = new TypographyManager(
      {},
      { target: testElement, immediate: true }
    );

    manager.updateConfig({ baseSize: 18 });

    const style = getComputedStyle(testElement);
    expect(style.getPropertyValue('--base-font-size')).toBe('18px');
  });

  it('exports and imports configuration', () => {
    manager = new TypographyManager(
      {
        baseSize: 20,
        lineHeight: 1.6,
      },
      { target: testElement }
    );

    const exported = manager.exportConfig();
    expect(exported).toContain('"baseSize": 20');

    manager.importConfig(exported);
    const config = manager.getConfig();
    expect(config.baseSize).toBe(20);
    expect(config.lineHeight).toBe(1.6);
  });

  it('supports fluid typography (modular mode)', () => {
    manager = new TypographyManager(
      {
        fluid: {
          enabled: true,
          mode: 'modular',
          minViewport: 320,
          maxViewport: 1920,
          minScale: 1.2,
          maxScale: 1.333,
        },
      },
      { target: testElement, immediate: true }
    );

    const computed = manager.getComputed();
    expect(computed?.fluidValues).toBeDefined();
    expect(computed?.fluidValues?.h1).toContain('clamp');
  });

  it('supports fluid typography (proportional mode)', () => {
    manager = new TypographyManager(
      {
        fluid: {
          enabled: true,
          mode: 'proportional',
          ratio: 0.35,
          headingAmplification: 3,
        },
      },
      { target: testElement, immediate: true }
    );

    const computed = manager.getComputed();
    expect(computed?.fluidValues).toBeDefined();

    // All sizes should have clamp values
    expect(computed?.fluidValues?.body).toContain('clamp');
    expect(computed?.fluidValues?.xs).toContain('clamp');
    expect(computed?.fluidValues?.h1).toContain('clamp');
  });

  it('defaults to proportional mode when fluid: true', () => {
    manager = new TypographyManager(
      {
        fluid: true,
      },
      { target: testElement, immediate: true }
    );

    const computed = manager.getComputed();
    expect(computed?.fluidValues).toBeDefined();

    // Should use proportional mode, so all utility sizes scale
    expect(computed?.fluidValues?.xs).toContain('clamp');
    expect(computed?.fluidValues?.sm).toContain('clamp');
    expect(computed?.fluidValues?.body).toContain('clamp');
    expect(computed?.fluidValues?.lg).toContain('clamp');
    expect(computed?.fluidValues?.xl).toContain('clamp');
  });

  it('applies --fluid-ratio CSS variable in proportional mode', () => {
    manager = new TypographyManager(
      {
        fluid: {
          enabled: true,
          mode: 'proportional',
          ratio: 0.4,
        },
      },
      { target: testElement, immediate: true }
    );

    const style = getComputedStyle(testElement);
    expect(style.getPropertyValue('--fluid-ratio')).toBe('0.4');
  });

  it('uses default fluid config from DEFAULT_TYPOGRAPHY_CONFIG', () => {
    manager = new TypographyManager(
      {},
      { target: testElement, immediate: true }
    );

    // Default config has fluid enabled with proportional mode
    const computed = manager.getComputed();
    expect(computed?.fluidValues).toBeDefined();
    expect(computed?.fluidValues?.body).toContain('clamp');
  });

  it('resets to default configuration', () => {
    manager = new TypographyManager(
      {
        baseSize: 20,
      },
      { target: testElement, immediate: true }
    );

    manager.reset();

    const config = manager.getConfig();
    expect(config.baseSize).toBe(16); // Default
  });

  it('applies OpenType features as CSS variables', () => {
    manager = new TypographyManager(
      {
        openType: {
          liga: true,
          calt: true,
          smcp: true,
          tnum: true,
        },
      },
      { target: testElement, immediate: true }
    );

    const style = getComputedStyle(testElement);

    // Check font-feature-settings
    const featureSettings = style.getPropertyValue('--font-feature-settings');
    expect(featureSettings).toContain('"liga" 1');
    expect(featureSettings).toContain('"calt" 1');
    expect(featureSettings).toContain('"smcp" 1');
    expect(featureSettings).toContain('"tnum" 1');

    // Check heading-specific features
    const headingFeatures = style.getPropertyValue(
      '--heading-font-feature-settings'
    );
    expect(headingFeatures).toContain('"smcp" 1');

    // Check font-variant-caps for small caps
    const variantCaps = style.getPropertyValue('--heading-font-variant-caps');
    expect(variantCaps).toBe('small-caps');

    // Check font-variant-numeric for tabular nums
    const variantNumeric = style.getPropertyValue('--font-variant-numeric');
    expect(variantNumeric).toContain('tabular-nums');
  });

  it('sets font-variant-caps to normal when smcp is disabled', () => {
    manager = new TypographyManager(
      {
        openType: {
          liga: true,
          smcp: false,
        },
      },
      { target: testElement, immediate: true }
    );

    const style = getComputedStyle(testElement);
    const variantCaps = style.getPropertyValue('--heading-font-variant-caps');
    expect(variantCaps).toBe('normal');
  });

  it('cleans up OpenType CSS variables on dispose', () => {
    manager = new TypographyManager(
      {
        openType: {
          liga: true,
          smcp: true,
        },
      },
      { target: testElement, immediate: true }
    );

    // Verify variables are set
    expect(
      testElement.style.getPropertyValue('--font-feature-settings')
    ).not.toBe('');

    manager.destroy();

    // Verify variables are removed
    expect(testElement.style.getPropertyValue('--font-feature-settings')).toBe(
      ''
    );
    expect(
      testElement.style.getPropertyValue('--heading-font-variant-caps')
    ).toBe('');
  });
});

describe('Global typography manager', () => {
  beforeEach(() => {
    // Reset global manager before each test
    destroyTypography();
  });

  afterEach(() => {
    // Clean up global manager
    destroyTypography();
  });

  it('initializes global typography manager', () => {
    const manager = initTypography({
      baseSize: 16,
    });

    expect(manager).toBeDefined();
    expect(manager.getConfig().baseSize).toBe(16);
  });

  it('throws error when accessing uninitialized global manager', () => {
    expect(() => getTypographyManager()).toThrow('Typography not initialized');
  });

  it('retrieves global typography manager after init', () => {
    initTypography();
    const manager = getTypographyManager();

    expect(manager).toBeDefined();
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
      new TypographyManager();
    }).not.toThrow();
  });

  it('should still provide config when document is undefined', () => {
    vi.stubGlobal('document', undefined);

    const manager = new TypographyManager();

    // Manager should still work for getting values
    expect(manager.getConfig()).toBeDefined();
    expect(manager.getConfig().baseSize).toBe(16);
  });

  it('should not throw when calling destroy without target', () => {
    vi.stubGlobal('document', undefined);

    const manager = new TypographyManager();

    expect(() => {
      manager.destroy();
    }).not.toThrow();
  });
});

// ============================================
// destroy() Method
// ============================================

describe('destroy()', () => {
  let testElement: HTMLElement;

  beforeEach(() => {
    testElement = document.createElement('div');
    document.body.appendChild(testElement);
  });

  afterEach(() => {
    document.body.removeChild(testElement);
  });

  it('should remove CSS variables from target', () => {
    const manager = new TypographyManager(
      {},
      { target: testElement, immediate: true }
    );

    // Verify variable was set
    expect(testElement.style.getPropertyValue('--base-font-size')).toBe('16px');

    manager.destroy();

    // Verify variable was removed
    expect(testElement.style.getPropertyValue('--base-font-size')).toBe('');
  });

  it('initTypography should destroy previous manager before creating new one', () => {
    const manager1 = initTypography();
    const destroySpy = vi.spyOn(manager1, 'destroy');

    initTypography();

    expect(destroySpy).toHaveBeenCalled();
  });

  it('destroyTypography should destroy and clear global manager', () => {
    initTypography();
    expect(getTypographyManager()).toBeDefined();

    destroyTypography();

    expect(() => getTypographyManager()).toThrow();
  });

  it('destroyTypography should be safe to call when no manager exists', () => {
    destroyTypography(); // Clear any existing

    expect(() => {
      destroyTypography();
    }).not.toThrow();
  });
});
