/**
 * Tests for Google Fonts integration
 */

import { describe, it, expect } from 'vitest';
import { POPULAR_GOOGLE_FONTS } from '../fonts/google-fonts';

describe('Google Fonts', () => {
  describe('POPULAR_GOOGLE_FONTS', () => {
    // @codex:example pithy.design-system.typography
    it('contains popular fonts', () => {
      expect(POPULAR_GOOGLE_FONTS).toContain('Inter');
      expect(POPULAR_GOOGLE_FONTS).toContain('Roboto');
      expect(POPULAR_GOOGLE_FONTS).toContain('Open Sans');
    });

    it('has at least 10 fonts', () => {
      expect(POPULAR_GOOGLE_FONTS.length).toBeGreaterThanOrEqual(10);
    });
  });
});
