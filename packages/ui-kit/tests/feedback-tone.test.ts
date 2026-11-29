import { describe, it, expect, vi } from 'vitest';
import {
  TONES,
  TONE_COLOR,
  TONE_ICON,
  TONE_LABEL,
  TONE_ALIASES,
  resolveTone,
  type Tone,
} from '../src/shared/feedback-tone';
import { BUILTIN_ICONS } from '../src/icons/builtin-icons';

describe('feedback-tone foundation', () => {
  it('defines the canonical tone set', () => {
    expect([...TONES]).toEqual(['info', 'success', 'tip', 'warning', 'danger']);
  });

  it('every tone has a color, icon, and label', () => {
    for (const tone of TONES) {
      expect(TONE_COLOR[tone]).toMatch(/^--color-/);
      expect(TONE_ICON[tone]).toBeTruthy();
      expect(TONE_LABEL[tone]).toBeTruthy();
    }
  });

  // Guards against a tone pointing at a glyph the Icon fallback can't resolve.
  it('every tone icon exists in the built-in registry', () => {
    for (const tone of TONES) {
      expect(BUILTIN_ICONS[TONE_ICON[tone]]).toBeTruthy();
    }
  });

  it('tip reuses the success accent (distinguished by icon + label, not hue)', () => {
    expect(TONE_COLOR.tip).toBe(TONE_COLOR.success);
    expect(TONE_ICON.tip).not.toBe(TONE_ICON.success);
    expect(TONE_LABEL.tip).not.toBe(TONE_LABEL.success);
  });

  it('warning and danger use distinct icon shapes (WCAG 1.4.1)', () => {
    expect(TONE_ICON.warning).not.toBe(TONE_ICON.danger);
  });

  describe('resolveTone', () => {
    it('passes through a valid tone', () => {
      expect(resolveTone('warning')).toBe('warning');
    });

    it('falls back for an invalid tone', () => {
      expect(resolveTone('nope')).toBe('info');
      expect(resolveTone(undefined, { fallback: 'danger' })).toBe('danger');
    });

    it('respects a restricted subset', () => {
      const calloutTones: readonly Tone[] = [
        'info',
        'tip',
        'warning',
        'danger',
      ];
      expect(resolveTone('success', { valid: calloutTones })).toBe('info');
      expect(resolveTone('tip', { valid: calloutTones })).toBe('tip');
    });

    it('normalises the deprecated `warn` alias in production, not just DEV', () => {
      // The alias must survive a production build — otherwise a persisted
      // tone: "warn" silently renders as info and loses caution semantics.
      expect(resolveTone('warn')).toBe('warning');
      expect(TONE_ALIASES.warn).toBe('warning');
    });

    it('DEV-warns when an alias is used, but still resolves it', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(resolveTone('warn', { component: '[<Callout>]' })).toBe('warning');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('deprecated'));
      warn.mockRestore();
    });

    it("DEV-warns on an unsupported tone using the component's own noun", () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      resolveTone('tip', {
        valid: ['info', 'danger'],
        component: '[Toast]',
        noun: 'variant',
      });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Invalid variant')
      );
      warn.mockRestore();
    });

    it('stays silent when no component label is given', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      resolveTone('nope');
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });
  });
});
