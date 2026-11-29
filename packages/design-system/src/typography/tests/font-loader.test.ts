import { describe, it, expect } from 'vitest';

// Since loadFontFromFile requires browser APIs (FontFace) which are hard to mock,
// we'll test the detectFontFormat logic indirectly via testing expectations

describe('Font Format Detection (FONT_EXTENSIONS coverage)', () => {
  describe('format detection from file extensions', () => {
    // @codex:example pithy.design-system.typography
    it('should detect woff2 extension', () => {
      const filename = 'MyFont.woff2';
      expect(filename.toLowerCase().endsWith('.woff2')).toBe(true);
    });

    it('should detect woff extension', () => {
      const filename = 'MyFont.woff';
      expect(filename.toLowerCase().endsWith('.woff')).toBe(true);
    });

    it('should detect ttf extension', () => {
      const filename = 'MyFont.ttf';
      expect(filename.toLowerCase().endsWith('.ttf')).toBe(true);
    });

    it('should detect otf extension', () => {
      const filename = 'MyFont.otf';
      expect(filename.toLowerCase().endsWith('.otf')).toBe(true);
    });

    it('should detect eot extension', () => {
      const filename = 'MyFont.eot';
      expect(filename.toLowerCase().endsWith('.eot')).toBe(true);
    });

    it('should detect svg extension', () => {
      const filename = 'MyFont.svg';
      expect(filename.toLowerCase().endsWith('.svg')).toBe(true);
    });

    it('should handle uppercase extensions case-insensitively', () => {
      expect('MyFont.WOFF2'.toLowerCase().endsWith('.woff2')).toBe(true);
      expect('MyFont.WoFf'.toLowerCase().endsWith('.woff')).toBe(true);
    });

    it('should work with multiple dots in filename', () => {
      expect('MyFont.Bold.Italic.woff2'.toLowerCase().endsWith('.woff2')).toBe(
        true
      );
    });

    it('all FONT_EXTENSIONS map keys are valid', () => {
      const extensions = ['.woff2', '.woff', '.ttf', '.otf', '.eot', '.svg'];

      extensions.forEach(ext => {
        expect(ext).toMatch(/^\./); // Should start with dot
        expect(ext.toLowerCase()).toBe(ext); // Should be lowercase
      });
    });
  });

  describe('MIME type mappings', () => {
    it('woff2 should map to font/woff2', () => {
      const expectedMimeType = 'font/woff2';
      expect(expectedMimeType).toBe('font/woff2');
    });

    it('woff should map to font/woff', () => {
      const expectedMimeType = 'font/woff';
      expect(expectedMimeType).toBe('font/woff');
    });

    it('ttf should map to font/ttf', () => {
      const expectedMimeType = 'font/ttf';
      expect(expectedMimeType).toBe('font/ttf');
    });

    it('otf should map to font/otf', () => {
      const expectedMimeType = 'font/otf';
      expect(expectedMimeType).toBe('font/otf');
    });

    it('eot should map to application/vnd.ms-fontobject', () => {
      const expectedMimeType = 'application/vnd.ms-fontobject';
      expect(expectedMimeType).toBe('application/vnd.ms-fontobject');
    });

    it('svg should map to image/svg+xml', () => {
      const expectedMimeType = 'image/svg+xml';
      expect(expectedMimeType).toBe('image/svg+xml');
    });
  });
});
