// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { HeroSection } from '../src/sections/hero/HeroSection';
import { ContactSection } from '../src/sections/contact/ContactSection';
import { FooterSection } from '../src/sections/footer/FooterSection';
import { compileScss, ruleBody } from './helpers/compiled-scss';

vi.stubGlobal(
  'IntersectionObserver',
  vi.fn(() => ({ observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }))
);

const mount = (el: HTMLElement | DocumentFragment): HTMLElement => {
  const host = document.createElement('div');
  host.appendChild(el);
  document.body.appendChild(host);
  return host;
};

describe('features card icon pill (BUG-171)', () => {
  it('pads outside the icon box, so the glyph keeps the icon size', () => {
    const css = compileScss('sections/features/features-section.scss');
    expect(ruleBody(css, '.ui-features-card .ui-icon')).toContain(
      'box-sizing:content-box'
    );
  });
});

describe('two-column sections with one column (BUG-173)', () => {
  describe('split hero without an image', () => {
    const css = compileScss('sections/hero/hero-section.scss');
    const split = '.ui-hero-content[data-variant=split]';
    const scopes = [
      `${split}:not(:has(>.ui-hero-image-side))`,
      `${split}:has(>.ui-hero-image-side>.ui-image-empty)`,
    ];

    it.each(scopes)('lays out as one centred column: %s', scope => {
      const side = ruleBody(css, `${scope} .ui-hero-text-side`);
      expect(side).toContain('text-align:center');
      expect(side.some(d => d.startsWith('align-items'))).toBe(false);
      expect(side).toContain('min-inline-size:0');
      expect(side).toContain('max-inline-size:48rem');
      const sub = ruleBody(css, `${scope} .ui-hero-text-block .ui-text`);
      expect(sub).toContain('margin-inline:auto');
      expect(sub).toContain('max-inline-size:min(100%,60ch)');
      expect(ruleBody(css, `${scope} .ui-hero-actions`)).toContain(
        'justify-content:center'
      );
    });

    it('hides an image side whose source is empty', () => {
      expect(
        ruleBody(css, '.ui-hero-image-side:has(>.ui-image-empty)')
      ).toContain('display:none');
    });

    it('renders no image side without imageSrc, and one with it', () => {
      const bare = mount(HeroSection({ heading: 'Hi', variant: 'split' }).el);
      expect(bare.querySelector('.ui-hero-content > .ui-hero-image-side')).toBe(
        null
      );
      const withImage = mount(
        HeroSection({
          heading: 'Hi',
          variant: 'split',
          imageSrc: '/a.png',
          imageAlt: 'A',
        }).el
      );
      expect(
        withImage.querySelector(
          '.ui-hero-content > .ui-hero-image-side > .ui-image-empty'
        )
      ).toBe(null);
    });

    it('marks an image accessor that resolves empty, and clears the mark when it fills', () => {
      const src = signal('');
      const host = mount(
        HeroSection({
          heading: 'Hi',
          variant: 'split',
          imageSrc: () => src(),
          imageAlt: 'A',
        }).el
      );
      const empty = '.ui-hero-content > .ui-hero-image-side > .ui-image-empty';
      expect(host.querySelector(empty)).not.toBe(null);
      src.set('/a.png');
      expect(host.querySelector(empty)).toBe(null);
    });
  });

  it('a contact section without a form centres its info column', () => {
    const css = compileScss('sections/contact/contact-section.scss');
    const scope = '.ui-contact-layout:has(>.ui-contact-form:empty)';
    const info = ruleBody(css, `${scope} .ui-contact-info`);
    expect(info).toContain('text-align:center');
    expect(info).toContain('max-inline-size:48rem');
    expect(ruleBody(css, `${scope} .ui-contact-item`)).toContain(
      'justify-content:center'
    );

    const host = mount(ContactSection({ heading: 'Contact' }).el);
    const form = host.querySelector('.ui-contact-layout > .ui-contact-form')!;
    expect(form.childNodes.length).toBe(0);
  });

  it('a footer with one link group renders it as the only grid child', () => {
    const host = mount(
      FooterSection({
        groups: [{ title: 'Product', links: [{ label: 'A', href: '/a' }] }],
      }).el
    );
    expect(host.querySelectorAll('.ui-footer-nav-grid > *').length).toBe(1);
    expect(
      host.querySelector('.ui-footer-nav-grid > .ui-footer-group:only-child')
    ).not.toBe(null);
  });
});
