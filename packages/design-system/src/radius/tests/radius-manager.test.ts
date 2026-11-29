import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getPresetScale,
  RadiusManager,
  getRadiusManager,
  initRadius,
  destroyRadius,
} from '../radius-manager';

// Mock document for DOM tests
const mockElement = {
  style: {
    setProperty: vi.fn(),
    removeProperty: vi.fn(),
  },
};

describe('RadiusManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('constructor', () => {
    // @codex:example pithy.design-system.radius
    it('initializes with default preset (rounded)', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      expect(manager.getPreset()).toBe('rounded');
      expect(manager.getScale()).toEqual(getPresetScale('rounded'));
    });

    it('accepts custom preset', () => {
      const manager = new RadiusManager({
        target: mockElement as any,
        preset: 'bubble',
      });

      expect(manager.getPreset()).toBe('bubble');
      expect(manager.getScale()).toEqual(getPresetScale('bubble'));
    });

    it('accepts custom scale', () => {
      const manager = new RadiusManager({
        target: mockElement as any,
        scale: { baseRadius: 6 },
      });

      expect(manager.getPreset()).toBe('custom');
      expect(manager.getScale().baseRadius).toBe(6);
    });

    it('applies CSS variables on init', () => {
      new RadiusManager({ target: mockElement as any });

      expect(mockElement.style.setProperty).toHaveBeenCalled();
      expect(mockElement.style.setProperty).toHaveBeenCalledWith(
        '--radius-md',
        expect.any(String)
      );
    });

    it('handles null target (SSR mode)', () => {
      const manager = new RadiusManager({ target: null as any });

      expect(manager.getPreset()).toBe('rounded');
      expect(manager.getTarget()).toBeNull();
    });
  });

  describe('setPreset / getPreset', () => {
    it('changes preset and updates scale', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      manager.setPreset('sharp');

      expect(manager.getPreset()).toBe('sharp');
      expect(manager.getScale()).toEqual(getPresetScale('sharp'));
    });

    it('applies changes to DOM', () => {
      const manager = new RadiusManager({ target: mockElement as any });
      vi.clearAllMocks();

      manager.setPreset('bubble');

      expect(mockElement.style.setProperty).toHaveBeenCalled();
    });

    it('cycles through all presets', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      manager.setPreset('sharp');
      expect(manager.getPreset()).toBe('sharp');

      manager.setPreset('subtle');
      expect(manager.getPreset()).toBe('subtle');

      manager.setPreset('rounded');
      expect(manager.getPreset()).toBe('rounded');

      manager.setPreset('bubble');
      expect(manager.getPreset()).toBe('bubble');
    });
  });

  describe('setScale / getScale', () => {
    it('sets custom scale', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      manager.setScale({ baseRadius: 6, scaleFactor: 2.0 });

      const scale = manager.getScale();
      expect(scale.baseRadius).toBe(6);
      expect(scale.scaleFactor).toBe(2.0);
    });

    it('merges with existing scale', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      manager.setScale({ baseRadius: 6 });

      const scale = manager.getScale();
      expect(scale.baseRadius).toBe(6);
      expect(scale.scaleFactor).toBe(1.5); // Default rounded value
    });

    it('changes preset to custom', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      manager.setScale({ baseRadius: 6 });

      expect(manager.getPreset()).toBe('custom');
    });

    it('returns a copy of scale', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      const scale = manager.getScale();
      scale.baseRadius = 999;

      expect(manager.getScale().baseRadius).toBe(4); // Original value
    });
  });

  describe('getRadius', () => {
    it('returns radius value for level', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      const radius = manager.getRadius('md');

      expect(radius).toMatch(/^\d+px$/);
    });

    it('returns correct values for rounded preset', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      expect(manager.getRadius('xs')).toBe('4px');
      expect(manager.getRadius('sm')).toBe('6px');
      expect(manager.getRadius('md')).toBe('9px');
      expect(manager.getRadius('xl')).toBe('9999px');
    });

    it('returns all zeros for sharp preset', () => {
      const manager = new RadiusManager({
        target: mockElement as any,
        preset: 'sharp',
      });

      expect(manager.getRadius('xs')).toBe('0px');
      expect(manager.getRadius('sm')).toBe('0px');
      expect(manager.getRadius('md')).toBe('0px');
      expect(manager.getRadius('lg')).toBe('0px');
      expect(manager.getRadius('xl')).toBe('0px');
    });
  });

  describe('getAllRadii', () => {
    it('returns all tokens', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      const radii = manager.getAllRadii();

      expect(radii).toHaveProperty('xs');
      expect(radii).toHaveProperty('sm');
      expect(radii).toHaveProperty('md');
      expect(radii).toHaveProperty('lg');
      expect(radii).toHaveProperty('xl');
    });

    it('returns a copy', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      const radii = manager.getAllRadii();
      radii.xs = '999px';

      expect(manager.getAllRadii().xs).toBe('4px');
    });
  });

  describe('applyToElement', () => {
    it('applies variables to specific element', () => {
      const manager = new RadiusManager({ target: mockElement as any });
      const otherElement = { style: { setProperty: vi.fn() } };

      manager.applyToElement(otherElement as any);

      expect(otherElement.style.setProperty).toHaveBeenCalledWith(
        '--radius-md',
        expect.any(String)
      );
    });

    it('applies all radius variables', () => {
      const manager = new RadiusManager({ target: mockElement as any });
      const otherElement = { style: { setProperty: vi.fn() } };

      manager.applyToElement(otherElement as any);

      expect(otherElement.style.setProperty).toHaveBeenCalledWith(
        '--radius-xs',
        expect.any(String)
      );
      expect(otherElement.style.setProperty).toHaveBeenCalledWith(
        '--radius-xl',
        expect.any(String)
      );
    });
  });

  describe('getVariables', () => {
    it('returns all CSS variables', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      const vars = manager.getVariables();

      expect(vars['--radius-xs']).toBeDefined();
      expect(vars['--radius-md']).toBeDefined();
      expect(vars['--radius-base']).toBeDefined();
      expect(vars['--radius-scale-factor']).toBeDefined();
    });

    it('returns 9 variables total', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      const vars = manager.getVariables();

      expect(Object.keys(vars)).toHaveLength(9);
    });
  });

  describe('reset', () => {
    it('resets to default preset (rounded)', () => {
      const manager = new RadiusManager({
        target: mockElement as any,
        preset: 'bubble',
      });

      manager.reset();

      expect(manager.getPreset()).toBe('rounded');
      expect(manager.getScale()).toEqual(getPresetScale('rounded'));
    });

    it('resets custom scale to defaults', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      manager.setScale({ baseRadius: 100 });
      manager.reset();

      expect(manager.getScale().baseRadius).toBe(4);
    });
  });

  describe('export / import', () => {
    it('exports configuration', () => {
      const manager = new RadiusManager({
        target: mockElement as any,
        preset: 'bubble',
      });

      const exported = manager.export();

      expect(exported.preset).toBe('bubble');
      expect(exported.scale).toEqual(getPresetScale('bubble'));
    });

    it('imports preset configuration', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      manager.import({ preset: 'sharp' });

      expect(manager.getPreset()).toBe('sharp');
      expect(manager.getScale()).toEqual(getPresetScale('sharp'));
    });

    it('imports custom scale configuration', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      manager.import({ scale: { baseRadius: 10 } });

      expect(manager.getPreset()).toBe('custom');
      expect(manager.getScale().baseRadius).toBe(10);
    });

    it('round-trips configuration', () => {
      const manager = new RadiusManager({
        target: mockElement as any,
        preset: 'subtle',
      });

      const exported = manager.export();

      const manager2 = new RadiusManager({ target: mockElement as any });
      manager2.import(exported);

      expect(manager2.getPreset()).toBe('subtle');
      expect(manager2.getScale()).toEqual(getPresetScale('subtle'));
    });
  });

  describe('setTarget / getTarget', () => {
    it('changes target element', () => {
      const manager = new RadiusManager({ target: mockElement as any });
      const newElement = { style: { setProperty: vi.fn() } };

      manager.setTarget(newElement as any);

      expect(manager.getTarget()).toBe(newElement);
      expect(newElement.style.setProperty).toHaveBeenCalled();
    });

    it('sets target to null', () => {
      const manager = new RadiusManager({ target: mockElement as any });

      manager.setTarget(null);

      expect(manager.getTarget()).toBeNull();
    });
  });
});

describe('Global functions', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    destroyRadius();
  });

  describe('initRadius / getRadiusManager', () => {
    it('creates global manager', () => {
      const manager = initRadius({ target: mockElement as any });

      expect(manager).toBeInstanceOf(RadiusManager);
      expect(getRadiusManager()).toBe(manager);
    });

    it('replaces existing global manager', () => {
      const manager1 = initRadius({ target: mockElement as any });
      const manager2 = initRadius({
        target: mockElement as any,
        preset: 'bubble',
      });

      expect(getRadiusManager()).toBe(manager2);
      expect(manager2).not.toBe(manager1);
    });
  });

  describe('destroyRadius', () => {
    it('destroys the global manager', () => {
      initRadius({ target: mockElement as any });
      expect(getRadiusManager()).not.toBeNull();

      destroyRadius();

      expect(getRadiusManager()).toBeNull();
    });

    it('is safe to call when no manager exists', () => {
      destroyRadius();
      expect(getRadiusManager()).toBeNull();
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
      new RadiusManager();
    }).not.toThrow();
  });

  it('should have null target when document is undefined', () => {
    vi.stubGlobal('document', undefined);

    const manager = new RadiusManager();

    // Manager should still work for getting values
    expect(manager.getPreset()).toBe('rounded');
    expect(manager.getRadius('md')).toBeDefined();
    expect(manager.getTarget()).toBeNull();
  });

  it('should not throw when calling setPreset without target', () => {
    vi.stubGlobal('document', undefined);

    const manager = new RadiusManager();

    expect(() => {
      manager.setPreset('bubble');
    }).not.toThrow();
  });

  it('should not throw when calling destroy without target', () => {
    vi.stubGlobal('document', undefined);

    const manager = new RadiusManager();

    expect(() => {
      manager.destroy();
    }).not.toThrow();
  });
});

// ============================================
// destroy() Method
// ============================================

describe('destroy()', () => {
  let mockElementWithRemove: {
    style: {
      setProperty: ReturnType<typeof vi.fn>;
      removeProperty: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(() => {
    mockElementWithRemove = {
      style: {
        setProperty: vi.fn(),
        removeProperty: vi.fn(),
      },
    };

    vi.stubGlobal('document', {
      documentElement: mockElementWithRemove,
    });
  });

  afterEach(() => {
    destroyRadius();
    vi.unstubAllGlobals();
  });

  it('should remove CSS variables from target', () => {
    const manager = new RadiusManager({ target: mockElementWithRemove as any });

    manager.destroy();

    // Should have called removeProperty for radius variables
    expect(mockElementWithRemove.style.removeProperty).toHaveBeenCalled();
    expect(mockElementWithRemove.style.removeProperty).toHaveBeenCalledWith(
      '--radius-md'
    );
    expect(mockElementWithRemove.style.removeProperty).toHaveBeenCalledWith(
      '--radius-base'
    );
    expect(mockElementWithRemove.style.removeProperty).toHaveBeenCalledWith(
      '--radius-scale-factor'
    );
  });

  it('should clear target reference after destroy', () => {
    const manager = new RadiusManager({ target: mockElementWithRemove as any });

    manager.destroy();

    expect(manager.getTarget()).toBeNull();

    // Calling setPreset after destroy should not throw
    vi.clearAllMocks();
    manager.setPreset('bubble');
    expect(mockElementWithRemove.style.setProperty).not.toHaveBeenCalled();
  });

  it('initRadius should destroy previous manager before creating new one', () => {
    const manager1 = initRadius({ target: mockElementWithRemove as any });
    const destroySpy = vi.spyOn(manager1, 'destroy');

    initRadius({ target: mockElementWithRemove as any, preset: 'bubble' });

    expect(destroySpy).toHaveBeenCalled();
  });
});
