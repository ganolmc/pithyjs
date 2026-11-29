import { describe, it, expect } from 'vitest';
import {
  type ControlSize,
  type A11yPreset,
  A11Y_CSS_VARS,
  CONTROL_TOKENS,
  STATE_TOKENS,
  FOCUS_TOKENS,
  TIMING_TOKENS,
  HOOKS_TOKENS,
  A11Y_PRESETS,
  DEFAULT_PRESET,
} from '../_generated/tokens';

describe('A11y Tokens', () => {
  describe('CSS Variable Names', () => {
    // @codex:example pithy.design-system.a11y
    it('has control CSS variables', () => {
      expect(A11Y_CSS_VARS.controlMinWidth).toBe('--control-min-width');
      expect(A11Y_CSS_VARS.controlMinHeight).toBe('--control-min-height');
      expect(A11Y_CSS_VARS.controlMinTouch).toBe('--control-min-touch');
      expect(A11Y_CSS_VARS.controlLineHeight).toBe('--control-line-height');
      expect(A11Y_CSS_VARS.controlPaddingXSm).toBe('--control-padding-x-sm');
      expect(A11Y_CSS_VARS.controlPaddingXMd).toBe('--control-padding-x-md');
      expect(A11Y_CSS_VARS.controlPaddingXLg).toBe('--control-padding-x-lg');
    });

    it('has state CSS variables', () => {
      expect(A11Y_CSS_VARS.stateHoverOpacity).toBe('--state-hover-opacity');
      expect(A11Y_CSS_VARS.statePressedOpacity).toBe('--state-pressed-opacity');
      expect(A11Y_CSS_VARS.stateDisabledOpacity).toBe(
        '--state-disabled-opacity'
      );
    });

    it('has focus CSS variables', () => {
      expect(A11Y_CSS_VARS.focusRingWidth).toBe('--focus-ring-width');
      expect(A11Y_CSS_VARS.focusRingOffset).toBe('--focus-ring-offset');
      expect(A11Y_CSS_VARS.focusRingStyle).toBe('--focus-ring-style');
    });

    it('has timing CSS variables', () => {
      expect(A11Y_CSS_VARS.timingToastDuration).toBe(
        '--a11y-timing-toast-duration'
      );
      expect(A11Y_CSS_VARS.timingTooltipDelay).toBe(
        '--a11y-timing-tooltip-delay'
      );
    });

    it('has hook CSS variables', () => {
      expect(A11Y_CSS_VARS.hooksHighContrastMode).toBe(
        '--a11y-high-contrast-mode'
      );
      expect(A11Y_CSS_VARS.hooksFocusVisibleAlways).toBe(
        '--a11y-focus-visible-always'
      );
      expect(A11Y_CSS_VARS.hooksReducedMotion).toBe('--a11y-reduced-motion');
    });
  });

  describe('Control Tokens', () => {
    it('has minimum size tokens', () => {
      expect(CONTROL_TOKENS['min-width']).toBe('2.75rem');
      expect(CONTROL_TOKENS['min-height']).toBe('2.75rem');
      expect(CONTROL_TOKENS['min-touch']).toBe('2.75rem');
    });

    it('has padding tokens for all sizes', () => {
      const sizes: ControlSize[] = ['sm', 'md', 'lg'];
      sizes.forEach(size => {
        expect(CONTROL_TOKENS[`padding-x-${size}`]).toBeDefined();
        expect(CONTROL_TOKENS[`padding-y-${size}`]).toBeDefined();
      });
    });

    it('has gap tokens for all sizes', () => {
      const sizes: ControlSize[] = ['sm', 'md', 'lg'];
      sizes.forEach(size => {
        expect(CONTROL_TOKENS[`gap-${size}`]).toBeDefined();
      });
    });

    it('has progressive padding values', () => {
      const pxSm = parseFloat(CONTROL_TOKENS['padding-x-sm']);
      const pxMd = parseFloat(CONTROL_TOKENS['padding-x-md']);
      const pxLg = parseFloat(CONTROL_TOKENS['padding-x-lg']);
      expect(pxSm).toBeLessThan(pxMd);
      expect(pxMd).toBeLessThan(pxLg);
    });
  });

  describe('State Tokens', () => {
    it('has opacity values between 0 and 1', () => {
      const opacityKeys = Object.keys(STATE_TOKENS) as Array<
        keyof typeof STATE_TOKENS
      >;
      opacityKeys.forEach(key => {
        const value = parseFloat(STATE_TOKENS[key]);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      });
    });

    it('has progressive state opacities', () => {
      const hover = parseFloat(STATE_TOKENS['hover-opacity']);
      const pressed = parseFloat(STATE_TOKENS['pressed-opacity']);
      const selected = parseFloat(STATE_TOKENS['selected-opacity']);
      expect(hover).toBeLessThan(pressed);
      expect(pressed).toBeLessThanOrEqual(selected);
    });

    it('has disabled opacity', () => {
      const disabled = parseFloat(STATE_TOKENS['disabled-opacity']);
      expect(disabled).toBeGreaterThan(0.3);
      expect(disabled).toBeLessThan(0.5);
    });
  });

  describe('Focus Tokens', () => {
    it('has ring width', () => {
      expect(FOCUS_TOKENS['ring-width']).toBe('2px');
    });

    it('has ring offset', () => {
      expect(FOCUS_TOKENS['ring-offset']).toBe('2px');
    });

    it('has ring style', () => {
      expect(FOCUS_TOKENS['ring-style']).toBe('solid');
    });
  });

  describe('Timing Tokens', () => {
    it('has toast duration in reasonable range', () => {
      const duration = parseInt(TIMING_TOKENS['toast-duration']);
      expect(duration).toBeGreaterThanOrEqual(3000);
      expect(duration).toBeLessThanOrEqual(10000);
    });

    it('has long toast duration greater than default', () => {
      const normal = parseInt(TIMING_TOKENS['toast-duration']);
      const long = parseInt(TIMING_TOKENS['toast-duration-long']);
      expect(long).toBeGreaterThan(normal);
    });

    it('has tooltip delay', () => {
      const delay = parseInt(TIMING_TOKENS['tooltip-delay']);
      expect(delay).toBeGreaterThanOrEqual(100);
      expect(delay).toBeLessThanOrEqual(500);
    });
  });

  describe('Hooks Tokens', () => {
    it('has all hook flags defaulted to 0', () => {
      expect(HOOKS_TOKENS['high-contrast-mode']).toBe('0');
      expect(HOOKS_TOKENS['focus-visible-always']).toBe('0');
      expect(HOOKS_TOKENS['reduced-motion']).toBe('0');
      expect(HOOKS_TOKENS['increased-contrast']).toBe('0');
      expect(HOOKS_TOKENS['forced-colors']).toBe('0');
    });
  });

  describe('Presets', () => {
    it('has default preset', () => {
      expect(DEFAULT_PRESET).toBe('default');
      expect(A11Y_PRESETS.default).toBeDefined();
    });

    it('has all expected presets', () => {
      const presets: A11yPreset[] = ['default', 'strict', 'compact'];
      presets.forEach(preset => {
        expect(A11Y_PRESETS[preset]).toBeDefined();
      });
    });

    it('default preset has md control size', () => {
      expect(A11Y_PRESETS.default.controlSize).toBe('md');
      expect(A11Y_PRESETS.default.focusMode).toBe('auto');
    });

    it('strict preset has lg control size and always focus', () => {
      expect(A11Y_PRESETS.strict.controlSize).toBe('lg');
      expect(A11Y_PRESETS.strict.focusMode).toBe('always');
    });

    it('compact preset has sm control size', () => {
      expect(A11Y_PRESETS.compact.controlSize).toBe('sm');
      expect(A11Y_PRESETS.compact.focusMode).toBe('auto');
    });
  });
});
