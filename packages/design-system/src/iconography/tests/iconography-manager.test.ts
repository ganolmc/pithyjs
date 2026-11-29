import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type IconButtonLevel,
  type IconSizeLevel,
  type IconStrokeLevel,
  defaultButtonSizes,
  defaultSizes,
  defaultStrokes,
  defaultWeights,
  iconographyPresets,
} from '../_generated/tokens';
import {
  IconographyManager,
  destroyIconography,
  getIconographyManager,
  initIconography,
} from '../iconography-manager';

// Mock element for DOM tests
const createMockElement = () => ({
  style: {
    setProperty: vi.fn(),
    removeProperty: vi.fn(),
  },
});

describe('IconographyManager', () => {
  let mockElement: ReturnType<typeof createMockElement>;

  beforeEach(() => {
    mockElement = createMockElement();
    vi.clearAllMocks();
  });

  describe('constructor', () => {
    // @codex:example pithy.design-system.iconography
    it('initializes with default preset (comfortable)', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      expect(manager.getPreset()).toBe('comfortable');
    });

    it('accepts custom preset', () => {
      const manager = new IconographyManager({
        target: mockElement as any,
        preset: 'compact',
      });

      expect(manager.getPreset()).toBe('compact');
    });

    it('applies CSS variables on init', () => {
      new IconographyManager({ target: mockElement as any });

      expect(mockElement.style.setProperty).toHaveBeenCalled();
      expect(mockElement.style.setProperty).toHaveBeenCalledWith(
        '--icon-size-md',
        expect.any(String)
      );
    });

    it('handles null target (SSR mode)', () => {
      const manager = new IconographyManager({ target: null as any });

      expect(manager.getPreset()).toBe('comfortable');
      // Should not throw
    });

    it('accepts custom scale factor', () => {
      const manager = new IconographyManager({
        target: mockElement as any,
        scaleFactor: 1.5,
      });

      expect(manager.getScaleFactor()).toBe(1.5);
      expect(manager.getPreset()).toBe('custom');
    });

    it('accepts custom sizes', () => {
      const manager = new IconographyManager({
        target: mockElement as any,
        sizes: { md: 24 },
      });

      expect(manager.getBaseSize('md')).toBe(24);
    });
  });

  describe('setPreset / getPreset', () => {
    it('changes preset', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.setPreset('compact');

      expect(manager.getPreset()).toBe('compact');
    });

    it('updates scale factor when preset changes', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.setPreset('compact');
      expect(manager.getScaleFactor()).toBe(
        iconographyPresets.compact.scaleFactor
      );

      manager.setPreset('spacious');
      expect(manager.getScaleFactor()).toBe(
        iconographyPresets.spacious.scaleFactor
      );
    });

    it('applies changes to DOM', () => {
      const manager = new IconographyManager({ target: mockElement as any });
      vi.clearAllMocks();

      manager.setPreset('spacious');

      expect(mockElement.style.setProperty).toHaveBeenCalled();
    });

    it('cycles through all presets', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.setPreset('compact');
      expect(manager.getPreset()).toBe('compact');

      manager.setPreset('comfortable');
      expect(manager.getPreset()).toBe('comfortable');

      manager.setPreset('spacious');
      expect(manager.getPreset()).toBe('spacious');
    });
  });

  describe('setScaleFactor / getScaleFactor', () => {
    it('sets custom scale factor', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.setScaleFactor(1.5);

      expect(manager.getScaleFactor()).toBe(1.5);
    });

    it('marks preset as custom when scale factor changes', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.setScaleFactor(0.8);

      expect(manager.getPreset()).toBe('custom');
    });
  });

  describe('getSize / setSize / getBaseSize', () => {
    it('returns effective size (after scaling)', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      const size = manager.getSize('md');

      expect(size).toBe(defaultSizes.md); // scaleFactor = 1 for comfortable
    });

    it('applies scale factor to size', () => {
      const manager = new IconographyManager({
        target: mockElement as any,
        preset: 'compact',
      });

      const size = manager.getSize('md');
      const expected = Math.round(
        defaultSizes.md * iconographyPresets.compact.scaleFactor
      );

      expect(size).toBe(expected);
    });

    it('returns base size (before scaling)', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      expect(manager.getBaseSize('md')).toBe(defaultSizes.md);
    });

    it('sets custom size', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.setSize('md', 24);

      expect(manager.getBaseSize('md')).toBe(24);
      expect(manager.getPreset()).toBe('custom');
    });

    it('returns correct values for all levels', () => {
      const manager = new IconographyManager({ target: mockElement as any });
      const levels: IconSizeLevel[] = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl'];

      for (const level of levels) {
        const size = manager.getSize(level);
        expect(size).toBe(defaultSizes[level]);
      }
    });

    it('sizes increase with level', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      const xs = manager.getSize('xs');
      const sm = manager.getSize('sm');
      const md = manager.getSize('md');
      const lg = manager.getSize('lg');
      const xl = manager.getSize('xl');
      const xxl = manager.getSize('xxl');

      expect(sm).toBeGreaterThan(xs);
      expect(md).toBeGreaterThan(sm);
      expect(lg).toBeGreaterThan(md);
      expect(xl).toBeGreaterThan(lg);
      expect(xxl).toBeGreaterThan(xl);
    });
  });

  describe('getButtonSize / setButtonSize', () => {
    it('returns button size for level', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      const size = manager.getButtonSize('md');

      expect(size).toBe(defaultButtonSizes.md);
    });

    it('applies scale factor to button size', () => {
      const manager = new IconographyManager({
        target: mockElement as any,
        preset: 'spacious',
      });

      const size = manager.getButtonSize('md');
      const expected = Math.round(
        defaultButtonSizes.md * iconographyPresets.spacious.scaleFactor
      );

      expect(size).toBe(expected);
    });

    it('sets custom button size', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.setButtonSize('md', 44);

      expect(manager.getButtonSize('md')).toBe(44);
      expect(manager.getPreset()).toBe('custom');
    });

    it('returns correct values for all levels', () => {
      const manager = new IconographyManager({ target: mockElement as any });
      const levels: IconButtonLevel[] = ['sm', 'md', 'lg'];

      for (const level of levels) {
        const size = manager.getButtonSize(level);
        expect(size).toBe(defaultButtonSizes[level]);
      }
    });
  });

  describe('getWeight / setWeight', () => {
    it('returns weight for level', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      expect(manager.getWeight('md')).toBe(defaultWeights.md);
    });

    it('sets custom weight', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.setWeight('md', 500);

      expect(manager.getWeight('md')).toBe(500);
      expect(manager.getPreset()).toBe('custom');
    });
  });

  describe('getStroke / setStroke', () => {
    it('returns stroke for level', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      expect(manager.getStroke('regular')).toBe(defaultStrokes.regular);
    });

    it('sets custom stroke', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.setStroke('regular', 2);

      expect(manager.getStroke('regular')).toBe(2);
      expect(manager.getPreset()).toBe('custom');
    });

    it('returns correct values for all levels', () => {
      const manager = new IconographyManager({ target: mockElement as any });
      const levels: IconStrokeLevel[] = ['thin', 'regular', 'medium', 'bold'];

      for (const level of levels) {
        const stroke = manager.getStroke(level);
        expect(stroke).toBe(defaultStrokes[level]);
      }
    });
  });

  describe('getVariables', () => {
    it('returns all CSS variables', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      const vars = manager.getVariables();

      expect(vars['--icon-size-xs']).toBeDefined();
      expect(vars['--icon-size-md']).toBeDefined();
      expect(vars['--icon-size-xxl']).toBeDefined();
      expect(vars['--icon-scale-factor']).toBeDefined();
    });

    it('includes weight variables', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      const vars = manager.getVariables();

      expect(vars['--icon-weight-xs']).toBeDefined();
      expect(vars['--icon-weight-md']).toBeDefined();
    });

    it('includes button variables', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      const vars = manager.getVariables();

      expect(vars['--icon-button-sm']).toBeDefined();
      expect(vars['--icon-button-md']).toBeDefined();
      expect(vars['--icon-button-lg']).toBeDefined();
    });

    it('includes stroke variables', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      const vars = manager.getVariables();

      expect(vars['--icon-stroke-thin']).toBeDefined();
      expect(vars['--icon-stroke-regular']).toBeDefined();
      expect(vars['--icon-stroke-bold']).toBeDefined();
    });

    it('variables update when preset changes', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      const comfortableVars = manager.getVariables();
      expect(comfortableVars['--icon-scale-factor']).toBe('1');

      manager.setPreset('compact');
      const compactVars = manager.getVariables();
      expect(compactVars['--icon-scale-factor']).toBe('0.875');
    });
  });

  describe('export / import', () => {
    it('exports current configuration', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      const config = manager.export();

      expect(config.preset).toBe('comfortable');
      expect(config.scaleFactor).toBe(1);
      expect(config.sizes).toEqual(defaultSizes);
      expect(config.weights).toEqual(defaultWeights);
      expect(config.buttonSizes).toEqual(defaultButtonSizes);
      expect(config.strokes).toEqual(defaultStrokes);
    });

    it('imports configuration', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.import({
        preset: 'compact',
        sizes: { md: 24 },
      });

      expect(manager.getPreset()).toBe('compact');
      expect(manager.getBaseSize('md')).toBe(24);
    });

    it('round-trips configuration', () => {
      const manager1 = new IconographyManager({
        target: mockElement as any,
        preset: 'spacious',
      });

      const exported = manager1.export();

      const manager2 = new IconographyManager({ target: mockElement as any });
      manager2.import(exported);

      expect(manager2.getPreset()).toBe('spacious');
      expect(manager2.getScaleFactor()).toBe(
        iconographyPresets.spacious.scaleFactor
      );
    });

    it('imports custom sizes', () => {
      const manager = new IconographyManager({ target: mockElement as any });

      manager.import({ sizes: { ...defaultSizes, lg: 28 } });

      expect(manager.getBaseSize('lg')).toBe(28);
    });
  });
});

describe('Global functions', () => {
  let mockElement: ReturnType<typeof createMockElement>;

  beforeEach(() => {
    mockElement = createMockElement();
    vi.clearAllMocks();
    destroyIconography();
  });

  afterEach(() => {
    destroyIconography();
  });

  describe('initIconography / getIconographyManager', () => {
    it('creates global manager', () => {
      const manager = initIconography({ target: mockElement as any });

      expect(manager).toBeInstanceOf(IconographyManager);
      expect(getIconographyManager()).toBe(manager);
    });

    it('replaces existing global manager', () => {
      const manager1 = initIconography({ target: mockElement as any });
      const manager2 = initIconography({
        target: mockElement as any,
        preset: 'compact',
      });

      expect(getIconographyManager()).toBe(manager2);
      expect(manager2).not.toBe(manager1);
    });

    it('initIconography with preset option', () => {
      const manager = initIconography({
        target: mockElement as any,
        preset: 'spacious',
      });

      expect(manager.getPreset()).toBe('spacious');
    });

    it('getIconographyManager returns null before init', () => {
      expect(getIconographyManager()).toBeNull();
    });
  });

  describe('destroyIconography', () => {
    it('destroys global manager and sets it to null', () => {
      initIconography({ target: mockElement as any });
      expect(getIconographyManager()).not.toBeNull();

      destroyIconography();

      expect(getIconographyManager()).toBeNull();
    });

    it('removes CSS variables from target', () => {
      initIconography({ target: mockElement as any });
      vi.clearAllMocks();

      destroyIconography();

      expect(mockElement.style.removeProperty).toHaveBeenCalled();
      expect(mockElement.style.removeProperty).toHaveBeenCalledWith(
        '--icon-size-md'
      );
    });
  });
});

describe('IconographyManager preset calculations', () => {
  let mockElement: ReturnType<typeof createMockElement>;

  beforeEach(() => {
    mockElement = createMockElement();
  });

  it('compact preset reduces all sizes by ~12.5%', () => {
    const comfortableManager = new IconographyManager({
      target: mockElement as any,
      preset: 'comfortable',
    });
    const compactManager = new IconographyManager({
      target: mockElement as any,
      preset: 'compact',
    });

    const levels: IconSizeLevel[] = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl'];

    for (const level of levels) {
      const comfortable = comfortableManager.getSize(level);
      const compact = compactManager.getSize(level);

      expect(compact / comfortable).toBeCloseTo(0.875, 1);
    }
  });

  it('spacious preset increases all sizes by ~12.5%', () => {
    const comfortableManager = new IconographyManager({
      target: mockElement as any,
      preset: 'comfortable',
    });
    const spaciousManager = new IconographyManager({
      target: mockElement as any,
      preset: 'spacious',
    });

    const levels: IconSizeLevel[] = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl'];

    for (const level of levels) {
      const comfortable = comfortableManager.getSize(level);
      const spacious = spaciousManager.getSize(level);

      expect(spacious / comfortable).toBeCloseTo(1.125, 1);
    }
  });
});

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
      new IconographyManager();
    }).not.toThrow();
  });

  it('should have null target when document is undefined', () => {
    vi.stubGlobal('document', undefined);

    const manager = new IconographyManager();

    expect(manager.getPreset()).toBe('comfortable');
    expect(manager.getSize('md')).toBeDefined();
  });

  it('should not throw when calling setPreset without target', () => {
    vi.stubGlobal('document', undefined);

    const manager = new IconographyManager();

    expect(() => {
      manager.setPreset('compact');
    }).not.toThrow();
  });

  it('should not throw when calling destroy without target', () => {
    vi.stubGlobal('document', undefined);

    const manager = new IconographyManager();

    expect(() => {
      manager.destroy();
    }).not.toThrow();
  });
});
