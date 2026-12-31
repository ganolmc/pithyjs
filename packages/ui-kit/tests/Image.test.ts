import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { Image, type ImageProps } from '../src/atoms/content/image/Image';
import { IMAGE_FIT_VALUES, ASPECT_RATIO_PRESETS } from '../src/shared/image';
import { RADIUS_LEVELS } from '@pithyjs/design-system/radius';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderImage(
  props: Partial<ImageProps> & { src?: string; alt?: string } = {}
) {
  const {
    src = '/test.jpg',
    alt = 'Test image',
    width = 800,
    height = 600,
    loading = 'lazy',
    decoding = 'async',
    fetchPriority = 'auto',
    aspectRatio = undefined,
    fit = 'cover',
    sizing = undefined,
    sizes = undefined,
    srcset = undefined,
    sources = undefined,
    rounded = undefined,
  } = props;

  const result = html`
        <Image src="src" alt="alt" width="width" height="height" loading="loading" decoding="decoding" fetchPriority="fetchPriority" aspectRatio="aspectRatio" fit="fit" sizing="sizing" sizes="sizes" srcset="srcset" sources="sources" rounded="rounded" />
      `;

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

/** Get the wrapper .ui-image element */
function getWrapper(container: HTMLElement): HTMLElement {
  const el = container.querySelector('.ui-image') as HTMLElement | null;
  if (!el) throw new Error('Image did not render a .ui-image wrapper');
  return el;
}

/** Get the <img> element */
function getImg(container: HTMLElement): HTMLImageElement {
  const el = container.querySelector('img') as HTMLImageElement | null;
  if (!el) throw new Error('Image did not render an <img> element');
  return el;
}

/** Get the <picture> element */
function getPicture(container: HTMLElement): HTMLPictureElement | null {
  return container.querySelector('picture') as HTMLPictureElement | null;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Image> Content Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.image
    it('renders an <img> inside a .ui-image wrapper', () => {
      const { container } = renderImage();
      const wrapper = getWrapper(container);
      const img = getImg(container);
      expect(wrapper).toBeDefined();
      expect(img).toBeDefined();
      expect(wrapper.contains(img)).toBe(true);
    });

    it('applies ui-image class to wrapper', () => {
      const { container } = renderImage();
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('ui-image')).toBe(true);
    });

    it('applies ui-image-img class to img', () => {
      const { container } = renderImage();
      const img = getImg(container);
      expect(img.classList.contains('ui-image-img')).toBe(true);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = renderImage();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // src and alt (required props)
  // ================================================================
  describe('src and alt props', () => {
    // @codex:example pithy.ui-kit.image
    it('sets src attribute on img', () => {
      const { container } = renderImage({ src: '/photo.jpg' });
      const img = getImg(container);
      expect(img.src).toContain('/photo.jpg');
    });

    it('sets alt attribute on img', () => {
      const { container } = renderImage({ alt: 'A beautiful sunset' });
      const img = getImg(container);
      expect(img.alt).toBe('A beautiful sunset');
    });

    it('allows empty alt for decorative images', () => {
      const { container } = renderImage({ alt: '' });
      const img = getImg(container);
      expect(img.alt).toBe('');
    });
  });

  // ================================================================
  // width and height (CLS prevention)
  // ================================================================
  describe('width and height props', () => {
    it('sets width attribute on img', () => {
      const { container } = renderImage({ width: 800 });
      const img = getImg(container);
      expect(img.width).toBe(800);
    });

    it('sets height attribute on img', () => {
      const { container } = renderImage({ height: 600 });
      const img = getImg(container);
      expect(img.height).toBe(600);
    });

    it('sets both width and height for CLS prevention', () => {
      const { container } = renderImage({ width: 1200, height: 800 });
      const img = getImg(container);
      expect(img.width).toBe(1200);
      expect(img.height).toBe(800);
    });

    it('sets max-inline-size on wrapper when width is provided without aspectRatio', () => {
      const { container } = renderImage({ width: 600 });
      const wrapper = getWrapper(container);
      expect(wrapper.style.maxInlineSize).toBe('600px');
    });

    it('does not set max-inline-size when aspectRatio is provided', () => {
      const { container } = renderImage({ width: 600, aspectRatio: '16/9' });
      const wrapper = getWrapper(container);
      expect(wrapper.style.maxInlineSize).toBe('');
    });
  });

  // ================================================================
  // loading prop
  // ================================================================
  describe('loading prop', () => {
    it('defaults to lazy loading', () => {
      const { container } = renderImage();
      const img = getImg(container);
      expect(img.loading).toBe('lazy');
    });

    // cloneNode() copies attributes in order, and a `src` that comes before
    // `loading` starts the clone's download at once.
    it('sets src after the attributes that decide how it loads', () => {
      const { container } = renderImage({
        fetchPriority: 'low',
        sizes: '100vw',
        srcset: '/test.jpg 1x',
      });
      const names = getImg(container).getAttributeNames();
      const src = names.indexOf('src');
      for (const name of ['loading', 'fetchpriority', 'sizes', 'srcset']) {
        expect(names, name).toContain(name);
        expect(names.indexOf(name), name).toBeLessThan(src);
      }
      expect(names.indexOf('loading')).toBeLessThan(names.indexOf('srcset'));
    });

    it("sets loading='eager' when specified", () => {
      const { container } = renderImage({ loading: 'eager' });
      const img = getImg(container);
      expect(img.loading).toBe('eager');
    });
  });

  // ================================================================
  // decoding prop
  // ================================================================
  describe('decoding prop', () => {
    it('defaults to async decoding', () => {
      const { container } = renderImage();
      const img = getImg(container);
      expect(img.decoding).toBe('async');
    });

    it("sets decoding='sync' when specified", () => {
      const { container } = renderImage({ decoding: 'sync' });
      const img = getImg(container);
      expect(img.decoding).toBe('sync');
    });

    it("sets decoding='auto' when specified", () => {
      const { container } = renderImage({ decoding: 'auto' });
      const img = getImg(container);
      expect(img.decoding).toBe('auto');
    });
  });

  // ================================================================
  // fetchPriority prop
  // ================================================================
  describe('fetchPriority prop', () => {
    it('does not set fetchpriority attribute by default (auto)', () => {
      const { container } = renderImage();
      const img = getImg(container);
      expect(img.hasAttribute('fetchpriority')).toBe(false);
    });

    it("sets fetchpriority='high' for LCP images", () => {
      const { container } = renderImage({ fetchPriority: 'high' });
      const img = getImg(container);
      expect(img.getAttribute('fetchpriority')).toBe('high');
    });

    it("sets fetchpriority='low' for below-fold images", () => {
      const { container } = renderImage({ fetchPriority: 'low' });
      const img = getImg(container);
      expect(img.getAttribute('fetchpriority')).toBe('low');
    });
  });

  // ================================================================
  // aspectRatio prop
  // ================================================================
  describe('aspectRatio prop', () => {
    for (const [key, value] of Object.entries(ASPECT_RATIO_PRESETS)) {
      it(`sets aspect-ratio style for ${key} preset`, () => {
        const { container } = renderImage({ aspectRatio: key });
        const wrapper = getWrapper(container);
        expect(wrapper.style.aspectRatio).toBe(value);
      });
    }

    it('passes through custom aspect ratio values', () => {
      const { container } = renderImage({ aspectRatio: '2.35 / 1' });
      const wrapper = getWrapper(container);
      expect(wrapper.style.aspectRatio).toBe('2.35 / 1');
    });

    it('does not set aspect-ratio when not provided', () => {
      const { container } = renderImage();
      const wrapper = getWrapper(container);
      expect(wrapper.style.aspectRatio).toBe('');
    });
  });

  // ================================================================
  // fit prop
  // ================================================================
  describe('fit prop', () => {
    for (const fitValue of IMAGE_FIT_VALUES) {
      it(`sets object-fit: ${fitValue}`, () => {
        const { container } = renderImage({ fit: fitValue });
        const img = getImg(container);
        expect(img.style.objectFit).toBe(fitValue);
      });
    }
  });

  // ================================================================
  // sizing prop
  // ================================================================
  describe('sizing prop', () => {
    it('omits data-sizing for auto (default)', () => {
      const { container } = renderImage({});
      expect(getWrapper(container).dataset.sizing).toBeUndefined();
    });

    it('sets data-sizing="fill" when sizing="fill"', () => {
      const { container } = renderImage({ sizing: 'fill' });
      expect(getWrapper(container).dataset.sizing).toBe('fill');
    });

    it('falls back to auto for an invalid sizing value', () => {
      const { container } = renderImage({ sizing: 'wat' as never });
      expect(getWrapper(container).dataset.sizing).toBeUndefined();
    });
  });

  // ================================================================
  // sizes and srcset props (responsive)
  // ================================================================
  describe('Responsive props', () => {
    it('sets sizes attribute on img', () => {
      const { container } = renderImage({
        sizes: '(max-width: 600px) 100vw, 50vw',
      });
      const img = getImg(container);
      expect(img.sizes).toBe('(max-width: 600px) 100vw, 50vw');
    });

    it('sets srcset attribute on img', () => {
      const srcsetValue = 'img-400.jpg 400w, img-800.jpg 800w';
      const { container } = renderImage({ srcset: srcsetValue });
      const img = getImg(container);
      expect(img.srcset).toBe(srcsetValue);
    });
  });

  // ================================================================
  // <picture> + <source> rendering
  // ================================================================
  describe('<picture> with sources', () => {
    // @codex:example pithy.ui-kit.image
    it('renders <picture> when sources are provided', () => {
      const { container } = renderImage({
        sources: [
          { src: '/photo.avif', type: 'image/avif' },
          { src: '/photo.webp', type: 'image/webp' },
        ],
      });
      const picture = getPicture(container);
      expect(picture).not.toBeNull();
    });

    it('renders <source> elements for each source', () => {
      const { container } = renderImage({
        sources: [
          { src: '/photo.avif', type: 'image/avif' },
          { src: '/photo.webp', type: 'image/webp' },
        ],
      });
      const sourceEls = container.querySelectorAll('source');
      expect(sourceEls.length).toBe(2);
    });

    it('sets type attribute on <source>', () => {
      const { container } = renderImage({
        sources: [{ src: '/photo.avif', type: 'image/avif' }],
      });
      const sourceEl = container.querySelector('source')!;
      expect(sourceEl.type).toBe('image/avif');
    });

    it('sets srcset on <source> from src', () => {
      const { container } = renderImage({
        sources: [{ src: '/photo.avif', type: 'image/avif' }],
      });
      const sourceEl = container.querySelector('source')!;
      expect(sourceEl.srcset).toBe('/photo.avif');
    });

    it('uses explicit srcset on <source> when provided', () => {
      const { container } = renderImage({
        sources: [
          {
            src: '/photo.avif',
            type: 'image/avif',
            srcset: '/photo-400.avif 400w, /photo-800.avif 800w',
          },
        ],
      });
      const sourceEl = container.querySelector('source')!;
      expect(sourceEl.srcset).toBe(
        '/photo-400.avif 400w, /photo-800.avif 800w'
      );
    });

    it('sets media attribute on <source>', () => {
      const { container } = renderImage({
        sources: [{ src: '/photo-mobile.jpg', media: '(max-width: 600px)' }],
      });
      const sourceEl = container.querySelector('source')!;
      expect(sourceEl.media).toBe('(max-width: 600px)');
    });

    it('passes sizes to <source> elements', () => {
      const { container } = renderImage({
        sizes: '(max-width: 600px) 100vw, 50vw',
        sources: [{ src: '/photo.avif', type: 'image/avif' }],
      });
      const sourceEl = container.querySelector('source')!;
      expect(sourceEl.sizes).toBe('(max-width: 600px) 100vw, 50vw');
    });

    it('keeps <img> as fallback inside <picture>', () => {
      const { container } = renderImage({
        src: '/photo.jpg',
        sources: [{ src: '/photo.avif', type: 'image/avif' }],
      });
      const picture = getPicture(container)!;
      const img = picture.querySelector('img');
      expect(img).not.toBeNull();
      expect(img!.src).toContain('/photo.jpg');
    });

    it('does not render <picture> when no sources are provided', () => {
      const { container } = renderImage();
      const picture = getPicture(container);
      expect(picture).toBeNull();
    });

    it('preserves source order (AVIF before WebP before fallback)', () => {
      const { container } = renderImage({
        sources: [
          { src: '/photo.avif', type: 'image/avif' },
          { src: '/photo.webp', type: 'image/webp' },
        ],
      });
      const sourceEls = container.querySelectorAll('source');
      expect(sourceEls[0].type).toBe('image/avif');
      expect(sourceEls[1].type).toBe('image/webp');
    });
  });

  // ================================================================
  // rounded prop
  // ================================================================
  describe('rounded prop', () => {
    // @codex:example pithy.ui-kit.image
    it('applies u-radius-md for rounded=true', () => {
      const { container } = renderImage({ rounded: true });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-radius-md')).toBe(true);
    });

    for (const level of RADIUS_LEVELS) {
      it(`applies u-radius-${level}`, () => {
        const { container } = renderImage({ rounded: level });
        const wrapper = getWrapper(container);
        expect(wrapper.classList.contains(`u-radius-${level}`)).toBe(true);
      });
    }

    it('does not apply radius class when rounded is not set', () => {
      const { container } = renderImage();
      const wrapper = getWrapper(container);
      const classes = Array.from(wrapper.classList);
      expect(classes.some(c => c.startsWith('u-radius-'))).toBe(false);
    });

    it('ignores invalid rounded value', () => {
      const { container } = renderImage({ rounded: 'banana' as any });
      const wrapper = getWrapper(container);
      const classes = Array.from(wrapper.classList);
      expect(classes.some(c => c.startsWith('u-radius-'))).toBe(false);
    });
  });

  // ================================================================
  // Accessibility
  // ================================================================
  describe('Accessibility', () => {
    it('always renders alt attribute (even empty for decorative)', () => {
      const { container } = renderImage({ alt: '' });
      const img = getImg(container);
      expect(img.hasAttribute('alt')).toBe(true);
    });

    it('sets descriptive alt text', () => {
      const { container } = renderImage({
        alt: 'Photo of mountains at sunrise',
      });
      const img = getImg(container);
      expect(img.alt).toBe('Photo of mountains at sunrise');
    });

    it('wrapper is not focusable (img handles focus)', () => {
      const { container } = renderImage();
      const wrapper = getWrapper(container);
      expect(wrapper.hasAttribute('tabindex')).toBe(false);
    });

    it("sets role='none' on img when alt is empty (decorative)", () => {
      const { container } = renderImage({ alt: '' });
      const img = getImg(container);
      expect(img.getAttribute('role')).toBe('none');
    });

    it('does not set aria-hidden on wrapper when alt is empty (decorative images use role=none on img)', () => {
      const { container } = renderImage({ alt: '' });
      const wrapper = getWrapper(container);
      expect(wrapper.hasAttribute('aria-hidden')).toBe(false);
    });

    it("does not set role='none' when alt has text", () => {
      const { container } = renderImage({ alt: 'A photo' });
      const img = getImg(container);
      expect(img.hasAttribute('role')).toBe(false);
    });

    it('does not set aria-hidden when alt has text', () => {
      const { container } = renderImage({ alt: 'A photo' });
      const wrapper = getWrapper(container);
      expect(wrapper.hasAttribute('aria-hidden')).toBe(false);
    });

    it("does not set role='none' when alt is missing (not decorative)", () => {
      const { el } = Image({ src: '/test.jpg' } as any);
      const img = (el as HTMLElement).querySelector('img')!;
      expect(img.hasAttribute('role')).toBe(false);
    });

    it('does not set aria-hidden when alt is missing (not decorative)', () => {
      const { el } = Image({ src: '/test.jpg' } as any);
      expect((el as HTMLElement).hasAttribute('aria-hidden')).toBe(false);
    });

    it('treats whitespace-only alt as missing (warns in DEV)', () => {
      const { el } = Image({ src: '/test.jpg', alt: '   ' } as any);
      const img = (el as HTMLElement).querySelector('img')!;
      // whitespace-only alt should NOT be set on the img
      expect(img.getAttribute('alt')).toBeNull();
      // should not be treated as decorative either
      expect(img.hasAttribute('role')).toBe(false);
    });
  });

  // ================================================================
  // Content projection
  // ================================================================
  describe('Content projection', () => {
    // NOTE: Content projection via html`<Image>...</Image>` template is limited
    // because parse5 treats <image> as an SVG void element (drops children).
    // Same collision as <Link> → <NavLink>. For captions, use <figure>/<figcaption>.
    // The renderChildren() API itself works — this tests it via direct invocation.
    it('renderChildren is called during construction', () => {
      // Verify the component calls renderChildren (returns empty fragment outside context)
      const { el } = Image({
        src: '/photo.jpg',
        alt: 'Test',
        width: 800,
        height: 600,
      });
      // The wrapper should exist and contain the img
      expect((el as HTMLElement).classList.contains('ui-image')).toBe(true);
      expect((el as HTMLElement).querySelector('img')).not.toBeNull();
    });
  });

  // ================================================================
  // Combined props
  // ================================================================
  describe('Combined props', () => {
    it('applies all props together', () => {
      const { container } = renderImage({
        src: '/hero.jpg',
        alt: 'Hero image',
        width: 1920,
        height: 1080,
        loading: 'eager',
        fetchPriority: 'high',
        aspectRatio: '16/9',
        fit: 'cover',
        rounded: 'lg',
      });
      const wrapper = getWrapper(container);
      const img = getImg(container);

      expect(img.src).toContain('/hero.jpg');
      expect(img.alt).toBe('Hero image');
      expect(img.width).toBe(1920);
      expect(img.height).toBe(1080);
      expect(img.loading).toBe('eager');
      expect(img.getAttribute('fetchpriority')).toBe('high');
      expect(wrapper.style.aspectRatio).toBe('16 / 9');
      expect(img.style.objectFit).toBe('cover');
      expect(wrapper.classList.contains('u-radius-lg')).toBe(true);
    });

    it('renders picture with all responsive features', () => {
      const { container } = renderImage({
        src: '/photo.jpg',
        alt: 'Responsive photo',
        width: 800,
        height: 600,
        sizes: '(max-width: 600px) 100vw, 50vw',
        srcset: 'photo-400.jpg 400w, photo-800.jpg 800w',
        sources: [
          {
            src: '/photo.avif',
            type: 'image/avif',
            srcset: '/photo-400.avif 400w, /photo-800.avif 800w',
          },
          {
            src: '/photo.webp',
            type: 'image/webp',
            srcset: '/photo-400.webp 400w, /photo-800.webp 800w',
          },
        ],
      });

      const picture = getPicture(container)!;
      expect(picture).not.toBeNull();

      const sourceEls = picture.querySelectorAll('source');
      expect(sourceEls.length).toBe(2);

      const img = getImg(container);
      expect(img.sizes).toBe('(max-width: 600px) 100vw, 50vw');
      expect(img.srcset).toBe('photo-400.jpg 400w, photo-800.jpg 800w');
    });
  });

  // ================================================================
  // LCP image pattern
  // ================================================================
  describe('LCP image pattern', () => {
    it('supports eager loading + high priority for above-fold images', () => {
      const { container } = renderImage({
        loading: 'eager',
        fetchPriority: 'high',
        decoding: 'sync',
      });
      const img = getImg(container);
      expect(img.loading).toBe('eager');
      expect(img.getAttribute('fetchpriority')).toBe('high');
      expect(img.decoding).toBe('sync');
    });
  });

  // ================================================================
  // DEV validation warnings
  // ================================================================
  describe('DEV validation', () => {
    let warnSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      warnSpy.mockRestore();
    });

    it('warns when alt is missing', () => {
      // Call component directly to bypass template prop defaults
      Image({ src: '/test.jpg' } as any);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Missing "alt" prop')
      );
    });

    it('warns when src is missing', () => {
      // Call component directly to bypass template prop defaults
      Image({ alt: 'test' } as any);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Missing or empty "src" prop')
      );
    });

    it('warns when src is empty string', () => {
      renderImage({ src: '' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Missing or empty "src" prop')
      );
    });

    it('does not render <img> when src is missing (avoids spurious request)', () => {
      const { container } = renderImage({ src: '' });
      const img = container.querySelector('img');
      expect(img).toBeNull();
    });

    it('adds ui-image-empty class when src is missing', () => {
      const { container } = renderImage({ src: '' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('ui-image-empty')).toBe(true);
    });

    it('does not render <picture> when src is missing even with sources', () => {
      const { container } = renderImage({
        src: '',
        sources: [{ src: '/photo.avif', type: 'image/avif' }],
      });
      const picture = container.querySelector('picture');
      expect(picture).toBeNull();
    });

    it('warns on invalid loading value', () => {
      renderImage({ loading: 'auto' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid loading')
      );
    });

    it('warns on invalid decoding value', () => {
      renderImage({ decoding: 'fast' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid decoding')
      );
    });

    it('warns on invalid fetchPriority value', () => {
      renderImage({ fetchPriority: 'urgent' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid fetchPriority')
      );
    });

    it('warns on invalid fit value', () => {
      renderImage({ fit: 'stretch' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid fit')
      );
    });

    it('warns on contradictory lazy + high priority', () => {
      renderImage({ loading: 'lazy', fetchPriority: 'high' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('contradictory')
      );
    });

    it('warns when width/height are missing', () => {
      Image({ src: '/test.jpg', alt: 'Test' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Missing width/height')
      );
    });

    it('does not warn for valid props', () => {
      renderImage({
        src: '/photo.jpg',
        alt: 'Photo',
        width: 800,
        height: 600,
        loading: 'eager',
        fetchPriority: 'high',
        fit: 'cover',
      });
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('warns on NaN width', () => {
      renderImage({ width: NaN, height: 600 });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid width')
      );
    });

    it('warns on negative height', () => {
      renderImage({ width: 800, height: -100 });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid height')
      );
    });

    it('warns on Infinity width', () => {
      renderImage({ width: Infinity, height: 600 });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid width')
      );
    });

    it('warns on invalid rounded value', () => {
      renderImage({ rounded: 'banana' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid rounded')
      );
    });

    it('warns when sources is not an array', () => {
      renderImage({ sources: 'not-an-array' as any });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid "sources" prop')
      );
    });

    it('warns when sources contains invalid entries', () => {
      renderImage({ sources: [{ src: '' }, null as any] });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Some entries in')
      );
    });

    it('falls back to plain <img> when sources is not an array', () => {
      const { container } = renderImage({ sources: 'not-an-array' as any });
      expect(getPicture(container)).toBeNull();
      expect(getImg(container)).toBeDefined();
    });

    it('skips invalid source entries without crashing', () => {
      const { container } = renderImage({
        sources: [
          null as any,
          { src: '/photo.avif', type: 'image/avif' },
          { src: '' },
        ],
      });
      const sourceEls = container.querySelectorAll('source');
      expect(sourceEls.length).toBe(1);
      expect(sourceEls[0].type).toBe('image/avif');
    });

    it('falls back on invalid loading', () => {
      const { container } = renderImage({ loading: 'deferred' as any });
      const img = getImg(container);
      expect(img.loading).toBe('lazy');
    });

    it('falls back on invalid fit', () => {
      const { container } = renderImage({ fit: 'stretch' as any });
      const img = getImg(container);
      expect(img.style.objectFit).toBe('cover');
    });

    it('ignores NaN width on img element', () => {
      const { container } = renderImage({ width: NaN, height: 600 });
      const img = getImg(container);
      expect(img.hasAttribute('width')).toBe(false);
    });

    it('ignores negative height on img element', () => {
      const { container } = renderImage({ width: 800, height: -100 });
      const img = getImg(container);
      expect(img.hasAttribute('height')).toBe(false);
    });

    it('rounds fractional width', () => {
      const { container } = renderImage({ width: 800.7, height: 600 });
      const img = getImg(container);
      expect(img.width).toBe(801);
    });

    it('clamps sub-pixel width to 1', () => {
      const { container } = renderImage({ width: 0.3, height: 600 });
      const img = getImg(container);
      expect(img.width).toBe(1);
    });

    it('clamps sub-pixel height to 1', () => {
      const { container } = renderImage({ width: 800, height: 0.2 });
      const img = getImg(container);
      expect(img.height).toBe(1);
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('destroy() clears children from the wrapper', () => {
      const { container, destroy } = renderImage();
      const wrapper = getWrapper(container);
      expect(wrapper.childNodes.length).toBeGreaterThan(0);

      destroy();
      expect(wrapper.childNodes.length).toBe(0);
    });

    it('destroy() can be called multiple times safely', () => {
      const { destroy } = renderImage();
      expect(() => {
        destroy();
        destroy();
      }).not.toThrow();
    });
  });

  describe('Reactive src / alt', () => {
    it('updates <img> src when signal changes', () => {
      const src = signal('/a.jpg');
      const { el, destroy } = Image({ src: () => src(), alt: 'Picture' });
      const root = el as HTMLElement;
      document.body.appendChild(root);

      const img = root.querySelector('img')!;
      expect(img.getAttribute('src')).toBe('/a.jpg');
      src.set('/b.jpg');
      expect(img.getAttribute('src')).toBe('/b.jpg');
      destroy();
    });

    it('updates <img> alt when signal changes', () => {
      const alt = signal('First');
      const { el, destroy } = Image({ src: '/x.jpg', alt: () => alt() });
      const root = el as HTMLElement;
      document.body.appendChild(root);

      const img = root.querySelector('img')!;
      expect(img.getAttribute('alt')).toBe('First');
      alt.set('Second');
      expect(img.getAttribute('alt')).toBe('Second');
      destroy();
    });
  });
});
